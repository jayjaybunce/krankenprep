package handlers

import (
	"errors"
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Guild progression overview for one season: kill dates per boss and
// difficulty (Raider.IO) plus guild rankings from both Raider.IO and
// Warcraft Logs, which rank guilds differently.
//
// Results are cached per team (not per guild). Everything here is public
// today, but once private-log data is added, a per-guild cache could hand
// one team's private data to another team tracking the same guild.

var progressionDifficulties = []string{"normal", "heroic", "mythic"}

const (
	progressionTTL        = 15 * time.Minute
	progressionPartialTTL = 2 * time.Minute // retry sooner when a source failed
	progressionMinRefresh = 1 * time.Minute // floor for manual refreshes
)

type rankTriple struct {
	World  *int `json:"world"`
	Region *int `json:"region"`
	Realm  *int `json:"realm"`
}

type progressionBoss struct {
	ID          uint `json:"id"`
	EncounterID uint `json:"-"`
	// Heroic/mythic pull stats from synced Warcraft Logs data. Added per
	// request (not cached), so a finished sync shows up immediately.
	Pulls map[string]pullStats `json:"pulls"`
	// Warcraft Logs first-kill ranks per difficulty (heroic/mythic).
	KillRanks  map[string]models.BossKillRank `json:"kill_ranks"`
	Name       string                         `json:"name"`
	ShortName  string                         `json:"short_name"`
	IconImgUrl string                         `json:"icon_img_url"`
	Kills      map[string]*time.Time          `json:"kills"` // difficulty -> first kill (nil = not killed)
}

type progressionRaid struct {
	ID           uint              `json:"id"`
	Name         string            `json:"name"`
	SplashImgUrl string            `json:"splash_img_url"`
	Bosses       []progressionBoss `json:"bosses"`
	Killed       map[string]int    `json:"killed"` // difficulty -> bosses killed
}

type progressionRaiderIORanking struct {
	Label        string                `json:"label"`
	Difficulties map[string]rankTriple `json:"difficulties"`
}

type progressionWCLRanking struct {
	Label    string      `json:"label"`
	Progress *rankTriple `json:"progress"`
	Speed    *rankTriple `json:"speed"`
}

type progressionGuild struct {
	Name        string `json:"name"`
	Realm       string `json:"realm"`
	Region      string `json:"region"`
	RaiderIOURL string `json:"raiderio_url"`
	WCLURL      string `json:"wcl_url,omitempty"`
}

type progressionResponse struct {
	// "ok", or "not_configured" when the team has no usable Raider.IO link.
	Status           string                       `json:"status"`
	Guild            *progressionGuild            `json:"guild,omitempty"`
	SeasonID         uint                         `json:"season_id"`
	SeasonName       string                       `json:"season_name"`
	Raids            []progressionRaid            `json:"raids"`
	RaiderIORankings []progressionRaiderIORanking `json:"raiderio_rankings"`
	WCLRankings      []progressionWCLRanking      `json:"wcl_rankings"`
	// User-facing notes about sources that couldn't be loaded. Deliberately
	// generic: no upstream error text reaches the client.
	Warnings  []string        `json:"warnings"`
	FetchedAt time.Time       `json:"fetched_at"`
	PullSync  *pullSyncStatus `json:"pull_sync,omitempty"`

	wclZones []uint // zones to sync pulls for; internal
}

type pullSyncStatus struct {
	// "never", "syncing", "ok" or "failed" (last attempt failed; the data
	// shown is from the last successful sync).
	Status       string     `json:"status"`
	LastSyncedAt *time.Time `json:"last_synced_at"`
}

type progressionCacheEntry struct {
	resp      progressionResponse
	expiresAt time.Time
}

var (
	progressionCacheMu sync.Mutex
	progressionCache   = map[string]progressionCacheEntry{}
)

// GetTeamProgression handles GET /teams/:teamId/progression[?season_id=&refresh=1].
func GetTeamProgression(c *gin.Context) {
	user, ok := getRequestingUser(c)
	if !ok {
		return
	}
	teamID, err := strconv.ParseUint(c.Param("teamId"), 10, 32)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid team ID"})
		return
	}
	if !isTeamMember(uint(teamID), user.ID) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var team models.Team
	if err := database.DB.First(&team, teamID).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Team not found"})
		return
	}

	var season models.Season
	if q := c.Query("season_id"); q != "" {
		id, err := strconv.ParseUint(q, 10, 32)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid season ID"})
			return
		}
		err = database.DB.First(&season, id).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Season not found"})
			return
		} else if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load season"})
			return
		}
	} else if err := database.DB.Where("is_current = ?", true).First(&season).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "No current season"})
		return
	}

	ref, err := parseRaiderIOGuildURL(team.RioUrl)
	if err != nil {
		c.JSON(http.StatusOK, progressionResponse{
			Status:     "not_configured",
			SeasonID:   season.Id,
			SeasonName: season.Name,
			Raids:      []progressionRaid{},
			Warnings:   []string{},
		})
		return
	}

	key := fmt.Sprintf("%d:%d:%s", team.ID, season.Id, strings.ToLower(team.RioUrl))
	now := time.Now()
	progressionCacheMu.Lock()
	entry, cached := progressionCache[key]
	progressionCacheMu.Unlock()

	wantsRefresh := c.Query("refresh") == "1" &&
		cached && now.Sub(entry.resp.FetchedAt) >= progressionMinRefresh
	respond := func(base progressionResponse) {
		started := tryStartPullSync(team.ID, ref, base.wclZones)
		c.JSON(http.StatusOK, withPullData(base, team, started))
	}

	if cached && now.Before(entry.expiresAt) && !wantsRefresh {
		respond(entry.resp)
		return
	}

	resp, err := buildProgression(ref, season)
	if err != nil {
		log.Printf("progression: team %d season %d: %v", team.ID, season.Id, err)
		if cached {
			respond(entry.resp) // stale beats nothing
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load progression"})
		return
	}

	ttl := progressionTTL
	if len(resp.Warnings) > 0 {
		ttl = progressionPartialTTL
	}
	progressionCacheMu.Lock()
	progressionCache[key] = progressionCacheEntry{resp: resp, expiresAt: now.Add(ttl)}
	progressionCacheMu.Unlock()

	respond(resp)
}

func buildProgression(ref guildRef, season models.Season) (progressionResponse, error) {
	var raids []models.Raid
	err := database.DB.
		Where("season_id = ?", season.Id).
		Preload("Bosses", func(db *gorm.DB) *gorm.DB { return db.Order(`"order" ASC`) }).
		Order(`"order" ASC`).
		Find(&raids).Error
	if err != nil {
		return progressionResponse{}, fmt.Errorf("load raids: %w", err)
	}

	// Several of our raids can share one Raider.IO tier or one WCL zone.
	// Keep first-seen order so rankings follow the raid order.
	var rioSlugs []string
	var wclZones []uint
	labels := map[string][]string{}
	for _, r := range raids {
		if r.RaiderIOSlug != "" {
			k := "rio:" + r.RaiderIOSlug
			if _, seen := labels[k]; !seen {
				rioSlugs = append(rioSlugs, r.RaiderIOSlug)
			}
			labels[k] = append(labels[k], r.Name)
		}
		if r.WCLZoneID != 0 {
			k := fmt.Sprintf("wcl:%d", r.WCLZoneID)
			if _, seen := labels[k]; !seen {
				wclZones = append(wclZones, r.WCLZoneID)
			}
			labels[k] = append(labels[k], r.Name)
		}
	}

	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		warnings = map[string]bool{}
		warn     = func(msg string) { mu.Lock(); warnings[msg] = true; mu.Unlock() }

		profile *raiderIOProfile
		// rio slug -> difficulty -> boss slug -> kill time
		kills      = map[string]map[string]map[string]*time.Time{}
		wclGuildID int
		wclRanks   = map[uint]*progressionWCLRanking{}
	)

	wg.Add(1)
	go func() {
		defer wg.Done()
		p, err := raiderIOFetchProfile(ref)
		if err != nil {
			logSourceError("raider.io profile", err)
			if errors.Is(err, errRaiderIOGuildNotFound) {
				warn("Raider.IO couldn't find this guild. Check the team's Raider.IO link.")
			} else {
				warn("Raider.IO is unavailable right now, so some data may be missing.")
			}
			return
		}
		mu.Lock()
		profile = p
		mu.Unlock()
	}()

	for _, slug := range rioSlugs {
		for _, diff := range progressionDifficulties {
			wg.Add(1)
			go func(slug, diff string) {
				defer wg.Done()
				encounters, err := raiderIOFetchKills(ref, slug, diff)
				if err != nil {
					if !errors.Is(err, errRaiderIOGuildNotFound) { // covered by the profile warning
						logSourceError("raider.io kills", err)
						warn("Raider.IO is unavailable right now, so some data may be missing.")
					}
					return
				}
				mu.Lock()
				defer mu.Unlock()
				if kills[slug] == nil {
					kills[slug] = map[string]map[string]*time.Time{}
				}
				byBoss := map[string]*time.Time{}
				for _, e := range encounters {
					if e.DefeatedAt != nil {
						byBoss[e.Slug] = e.DefeatedAt
					}
				}
				kills[slug][diff] = byBoss
			}(slug, diff)
		}
	}

	for _, zone := range wclZones {
		wg.Add(1)
		go func(zone uint) {
			defer wg.Done()
			id, ranking, err := wclFetchGuildRanking(ref, zone)
			if err != nil {
				if errors.Is(err, errWCLNotConfigured) {
					warn("Warcraft Logs rankings aren't set up on this server.")
				} else if errors.Is(err, errWCLGuildNotFound) {
					warn("Warcraft Logs couldn't find this guild.")
				} else {
					logSourceError("wcl ranking", err)
					warn("Warcraft Logs is unavailable right now, so its rankings may be missing.")
				}
				return
			}
			mu.Lock()
			wclGuildID = id
			wclRanks[zone] = ranking
			mu.Unlock()
		}(zone)
	}

	wg.Wait()

	resp := progressionResponse{
		Status:           "ok",
		SeasonID:         season.Id,
		SeasonName:       season.Name,
		Raids:            make([]progressionRaid, 0, len(raids)),
		RaiderIORankings: []progressionRaiderIORanking{},
		WCLRankings:      []progressionWCLRanking{},
		Warnings:         []string{},
		FetchedAt:        time.Now(),
		wclZones:         wclZones,
	}

	guild := &progressionGuild{
		Name:        ref.Name,
		Realm:       ref.Realm,
		Region:      strings.ToUpper(ref.Region),
		RaiderIOURL: fmt.Sprintf("https://raider.io/guilds/%s/%s/%s", ref.Region, ref.Realm, ref.Name),
	}
	if profile != nil {
		guild.Name, guild.Realm = profile.Name, profile.Realm
		if profile.ProfileURL != "" {
			guild.RaiderIOURL = profile.ProfileURL
		}
	}
	if wclGuildID != 0 {
		guild.WCLURL = fmt.Sprintf("https://www.warcraftlogs.com/guild/id/%d", wclGuildID)
	}
	resp.Guild = guild

	for _, r := range raids {
		pr := progressionRaid{
			ID:           r.Id,
			Name:         r.Name,
			SplashImgUrl: r.SplashImgUrl,
			Bosses:       make([]progressionBoss, 0, len(r.Bosses)),
			Killed:       map[string]int{},
		}
		for _, b := range r.Bosses {
			pb := progressionBoss{
				ID:          b.ID,
				EncounterID: b.EncounterID,
				Name:        b.Name,
				ShortName:   b.ShortName,
				IconImgUrl:  b.IconImgUrl,
				Kills:       map[string]*time.Time{},
			}
			for _, diff := range progressionDifficulties {
				var at *time.Time
				if r.RaiderIOSlug != "" && b.RaiderIOSlug != "" {
					at = kills[r.RaiderIOSlug][diff][b.RaiderIOSlug]
				}
				pb.Kills[diff] = at
				if at != nil {
					pr.Killed[diff]++
				}
			}
			pr.Bosses = append(pr.Bosses, pb)
		}
		resp.Raids = append(resp.Raids, pr)
	}

	if profile != nil {
		for _, slug := range rioSlugs {
			byDiff, ok := profile.RaidRanking[slug]
			if !ok {
				continue
			}
			ranking := progressionRaiderIORanking{
				Label:        strings.Join(labels["rio:"+slug], " · "),
				Difficulties: map[string]rankTriple{},
			}
			for _, diff := range progressionDifficulties {
				if rk, ok := byDiff[diff]; ok {
					ranking.Difficulties[diff] = rankTriple{
						World:  rankOrNil(rk.World),
						Region: rankOrNil(rk.Region),
						Realm:  rankOrNil(rk.Realm),
					}
				}
			}
			resp.RaiderIORankings = append(resp.RaiderIORankings, ranking)
		}
	}

	for _, zone := range wclZones {
		if rk, ok := wclRanks[zone]; ok {
			rk.Label = strings.Join(labels[fmt.Sprintf("wcl:%d", zone)], " · ")
			resp.WCLRankings = append(resp.WCLRankings, *rk)
		}
	}

	for msg := range warnings {
		resp.Warnings = append(resp.Warnings, msg)
	}
	sort.Strings(resp.Warnings)
	return resp, nil
}

var errWCLGuildNotFound = errors.New("warcraft logs guild not found")

const wclGuildRankingQuery = `query($name: String!, $realm: String!, $region: String!, $zone: Int!) {
  guildData {
    guild(name: $name, serverSlug: $realm, serverRegion: $region) {
      id
      zoneRanking(zoneId: $zone) {
        progress { worldRank { number } regionRank { number } serverRank { number } }
        speed { worldRank { number } regionRank { number } serverRank { number } }
      }
    }
  }
}`

type wclRank struct {
	Number int `json:"number"`
}

type wclRankPositions struct {
	WorldRank  *wclRank `json:"worldRank"`
	RegionRank *wclRank `json:"regionRank"`
	ServerRank *wclRank `json:"serverRank"`
}

func (p *wclRankPositions) triple() *rankTriple {
	if p == nil {
		return nil
	}
	num := func(r *wclRank) *int {
		if r == nil {
			return nil
		}
		return rankOrNil(r.Number)
	}
	t := &rankTriple{World: num(p.WorldRank), Region: num(p.RegionRank), Realm: num(p.ServerRank)}
	if t.World == nil && t.Region == nil && t.Realm == nil {
		return nil
	}
	return t
}

func wclFetchGuildRanking(ref guildRef, zone uint) (int, *progressionWCLRanking, error) {
	var data struct {
		GuildData struct {
			Guild *struct {
				ID          int `json:"id"`
				ZoneRanking *struct {
					Progress *wclRankPositions `json:"progress"`
					Speed    *wclRankPositions `json:"speed"`
				} `json:"zoneRanking"`
			} `json:"guild"`
		} `json:"guildData"`
	}
	err := wclQuery(wclGuildRankingQuery, map[string]any{
		"name":   ref.Name,
		"realm":  ref.Realm,
		"region": strings.ToUpper(ref.Region),
		"zone":   zone,
	}, &data)
	if err != nil {
		return 0, nil, err
	}
	g := data.GuildData.Guild
	if g == nil {
		return 0, nil, errWCLGuildNotFound
	}
	ranking := &progressionWCLRanking{}
	if g.ZoneRanking != nil {
		ranking.Progress = g.ZoneRanking.Progress.triple()
		ranking.Speed = g.ZoneRanking.Speed.triple()
	}
	return g.ID, ranking, nil
}

// rankOrNil treats 0 (the sources' "unranked") as no rank.
func rankOrNil(n int) *int {
	if n <= 0 {
		return nil
	}
	return &n
}

// logSourceError logs a failed upstream call server-side only. Upstream
// messages never go to the client.
func logSourceError(source string, err error) {
	log.Printf("progression: %s: %v", source, err)
}

// withPullData returns a copy of the (possibly cached) response with the
// team's current pull stats and sync status attached.
func withPullData(base progressionResponse, team models.Team, syncStarted bool) progressionResponse {
	out := base
	out.Raids = make([]progressionRaid, len(base.Raids))

	var encounterIDs []uint
	for _, r := range base.Raids {
		for _, b := range r.Bosses {
			if b.EncounterID != 0 {
				encounterIDs = append(encounterIDs, b.EncounterID)
			}
		}
	}

	stats := map[uint]map[string]pullStats{}
	if len(encounterIDs) > 0 {
		fights, err := loadTeamFights(team, encounterIDs, []int{4, 5})
		if err != nil {
			log.Printf("progression: team %d: load fights: %v", team.ID, err)
		} else {
			stats = groupPullStats(fights)
		}
	}

	ranks := map[uint]map[string]models.BossKillRank{}
	var rankRows []models.BossKillRank
	if err := database.DB.Where("team_id = ?", team.ID).Find(&rankRows).Error; err != nil {
		log.Printf("progression: team %d: load kill ranks: %v", team.ID, err)
	}
	for _, r := range rankRows {
		name, ok := wclDifficultyName[r.Difficulty]
		if !ok {
			continue
		}
		if ranks[r.EncounterID] == nil {
			ranks[r.EncounterID] = map[string]models.BossKillRank{}
		}
		ranks[r.EncounterID][name] = r
	}

	for i, r := range base.Raids {
		raid := r
		raid.Bosses = make([]progressionBoss, len(r.Bosses))
		for j, b := range r.Bosses {
			boss := b
			boss.Pulls = map[string]pullStats{}
			boss.KillRanks = ranks[b.EncounterID]
			if boss.KillRanks == nil {
				boss.KillRanks = map[string]models.BossKillRank{}
			}
			for diff, st := range stats[b.EncounterID] {
				if diff == "heroic" || diff == "mythic" {
					boss.Pulls[diff] = st
				}
			}
			raid.Bosses[j] = boss
		}
		out.Raids[i] = raid
	}

	out.PullSync = loadPullSyncStatus(team.ID, syncStarted)
	return out
}

func loadPullSyncStatus(teamID uint, syncStarted bool) *pullSyncStatus {
	var state models.TeamPullSync
	err := database.DB.Where("team_id = ?", teamID).Limit(1).Find(&state).Error
	status := &pullSyncStatus{Status: "never"}
	if err != nil {
		return status
	}
	status.LastSyncedAt = state.LastSuccessAt
	switch {
	case syncStarted || (state.LockedUntil != nil && state.LockedUntil.After(time.Now())):
		status.Status = "syncing"
	case state.LastFailed:
		status.Status = "failed"
	case state.LastSuccessAt != nil:
		status.Status = "ok"
	}
	return status
}
