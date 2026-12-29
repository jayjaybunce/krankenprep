package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"strings"
	"time"

	"gorm.io/gorm/clause"
)

// Per-boss kill ranks: where the guild placed in Warcraft Logs' first-kill
// order ("progress" fight rankings) for each boss it has killed, in the
// world, its region and its realm.
//
// Warcraft Logs has no "rank of guild X" lookup: the rankings are a list
// ordered by kill time, 50 per page, and the API stops at page 20. So we
// binary-search the pages for our kill time and find the guild on the page
// it lands on. Guilds outside the first 1000 of a list get no rank there.
// Lookups run inside the background pull sync and are stored, since kill
// ranks barely change once set.

const (
	wclRankMaxPage = 20
	// Our kill time comes from our own synced report; the ranking may use
	// another raider's log of the same pull, a few seconds off.
	killRankTimeTolerance = 5 * time.Minute
	killRankRefreshAfter  = 24 * time.Hour
	// Bound the Warcraft Logs points one sync spends on ranks; any left
	// over are looked up by the next sync.
	killRankLookupsPerSync = 12
)

type rankEntry struct {
	KillTime int64 `json:"killTime"`
	Guild    struct {
		ID int `json:"id"`
	} `json:"guild"`
}

type rankPage struct {
	Rankings     []rankEntry `json:"rankings"`
	HasMorePages bool        `json:"hasMorePages"`
	Error        string      `json:"error"`
}

// findKillRank returns the 1-based position of guildID in a kill-time
// ordered ranking, or nil if it isn't within the pages the API serves.
// target is the guild's kill time in epoch ms.
func findKillRank(fetch func(page int) (rankPage, error), guildID int, target int64) (*int, error) {
	pages := map[int]rankPage{}
	get := func(p int) (rankPage, error) {
		if pg, ok := pages[p]; ok {
			return pg, nil
		}
		pg, err := fetch(p)
		if err == nil {
			pages[p] = pg
		}
		return pg, err
	}
	pageSize := 0
	find := func(p int) *int {
		pg := pages[p]
		for i, e := range pg.Rankings {
			if e.Guild.ID == guildID {
				n := (p-1)*pageSize + i + 1
				return &n
			}
		}
		return nil
	}

	first, err := get(1)
	if err != nil {
		return nil, err
	}
	pageSize = len(first.Rankings)
	if pageSize == 0 {
		return nil, nil
	}
	if r := find(1); r != nil || !first.HasMorePages {
		return r, nil
	}

	tol := killRankTimeTolerance.Milliseconds()
	startsBy := func(pg rankPage) bool {
		return len(pg.Rankings) > 0 && pg.Rankings[0].KillTime <= target+tol
	}

	// Largest page whose first kill is no later than ours.
	lo, hi := 1, wclRankMaxPage
	for lo < hi {
		mid := (lo + hi + 1) / 2
		pg, err := get(mid)
		if err != nil {
			return nil, err
		}
		if startsBy(pg) {
			lo = mid
		} else {
			hi = mid - 1
		}
	}

	// The guild sits on that page, or a neighbour if kill times straddle
	// the page edge.
	for _, p := range []int{lo, lo + 1, lo - 1} {
		if p < 1 || p > wclRankMaxPage {
			continue
		}
		if _, err := get(p); err != nil {
			return nil, err
		}
		if r := find(p); r != nil {
			return r, nil
		}
	}
	return nil, nil
}

const wclKillRankingQuery = `query($enc: Int!, $diff: Int!, $page: Int!, $region: String, $server: String) {
  worldData { encounter(id: $enc) {
    fightRankings(difficulty: $diff, metric: progress, page: $page, serverRegion: $region, serverSlug: $server)
  } }
}`

func wclFetchRankPage(encounterID uint, difficulty int, region, server string, page int) (rankPage, error) {
	var data struct {
		WorldData struct {
			Encounter *struct {
				FightRankings json.RawMessage `json:"fightRankings"`
			} `json:"encounter"`
		} `json:"worldData"`
	}
	vars := map[string]any{"enc": encounterID, "diff": difficulty, "page": page}
	if region != "" {
		vars["region"] = region
	}
	if server != "" {
		vars["server"] = server
	}
	if err := wclQuery(wclKillRankingQuery, vars, &data); err != nil {
		return rankPage{}, err
	}
	if data.WorldData.Encounter == nil {
		return rankPage{}, errors.New("encounter not found")
	}
	var pg rankPage
	if err := json.Unmarshal(data.WorldData.Encounter.FightRankings, &pg); err != nil {
		return rankPage{}, fmt.Errorf("decode rankings: %w", err)
	}
	if pg.Error != "" {
		return rankPage{}, fmt.Errorf("rankings: %s", pg.Error)
	}
	return pg, nil
}

const wclGuildIDQuery = `query($name: String!, $realm: String!, $region: String!) {
  guildData { guild(name: $name, serverSlug: $realm, serverRegion: $region) { id } }
}`

func wclFetchGuildID(ref guildRef) (int, error) {
	var data struct {
		GuildData struct {
			Guild *struct {
				ID int `json:"id"`
			} `json:"guild"`
		} `json:"guildData"`
	}
	err := wclQuery(wclGuildIDQuery, map[string]any{
		"name": ref.Name, "realm": ref.Realm, "region": strings.ToUpper(ref.Region),
	}, &data)
	if err != nil {
		return 0, err
	}
	if data.GuildData.Guild == nil {
		return 0, errWCLGuildNotFound
	}
	return data.GuildData.Guild.ID, nil
}

type firstKill struct {
	EncounterID uint
	Difficulty  int
	KillAt      time.Time
}

// syncKillRanks looks up ranks for the team's heroic/mythic first kills in
// the given zones that have no rank yet, a different first kill, or a rank
// older than killRankRefreshAfter.
func syncKillRanks(teamID uint, ref guildRef, zones []uint) error {
	var team models.Team
	if err := database.DB.First(&team, teamID).Error; err != nil {
		return fmt.Errorf("load team: %w", err)
	}

	var kills []firstKill
	q := database.DB.Table("wcl_fights").
		Select("wcl_fights.encounter_id, wcl_fights.difficulty, MIN(wcl_fights.start_at) AS kill_at").
		Joins("JOIN wcl_reports ON wcl_reports.team_id = wcl_fights.team_id AND wcl_reports.code = wcl_fights.report_code").
		Where("wcl_fights.team_id = ? AND wcl_fights.kill AND wcl_fights.difficulty IN ? AND wcl_reports.zone_id IN ?",
			teamID, []int{4, 5}, zones).
		Group("wcl_fights.encounter_id, wcl_fights.difficulty")
	if team.WCLGuildTagID != 0 {
		q = q.Where("wcl_reports.guild_tag_id = ?", team.WCLGuildTagID)
	}
	if err := q.Scan(&kills).Error; err != nil {
		return fmt.Errorf("load first kills: %w", err)
	}
	if len(kills) == 0 {
		return nil
	}

	var existing []models.BossKillRank
	if err := database.DB.Where("team_id = ?", teamID).Find(&existing).Error; err != nil {
		return fmt.Errorf("load kill ranks: %w", err)
	}
	type key struct {
		enc  uint
		diff int
	}
	have := map[key]models.BossKillRank{}
	for _, r := range existing {
		have[key{r.EncounterID, r.Difficulty}] = r
	}

	now := time.Now()
	var due []firstKill
	for _, k := range kills {
		r, ok := have[key{k.EncounterID, k.Difficulty}]
		if !ok || !r.KillAt.Equal(k.KillAt) || now.Sub(r.ComputedAt) > killRankRefreshAfter {
			due = append(due, k)
		}
	}
	if len(due) == 0 {
		return nil
	}
	if len(due) > killRankLookupsPerSync {
		due = due[:killRankLookupsPerSync]
	}

	guildID, err := wclFetchGuildID(ref)
	if err != nil {
		return fmt.Errorf("guild id: %w", err)
	}
	region := strings.ToUpper(ref.Region)
	for _, k := range due {
		target := k.KillAt.UnixMilli()
		lookup := func(region, server string) (*int, error) {
			return findKillRank(func(p int) (rankPage, error) {
				return wclFetchRankPage(k.EncounterID, k.Difficulty, region, server, p)
			}, guildID, target)
		}
		row := models.BossKillRank{
			TeamID:      teamID,
			EncounterID: k.EncounterID,
			Difficulty:  k.Difficulty,
			KillAt:      k.KillAt,
			ComputedAt:  now,
			Source:      models.WCLSourcePublic,
		}
		if row.Realm, err = lookup(region, ref.Realm); err != nil {
			return fmt.Errorf("realm rank %d/%d: %w", k.EncounterID, k.Difficulty, err)
		}
		if row.Region, err = lookup(region, ""); err != nil {
			return fmt.Errorf("region rank %d/%d: %w", k.EncounterID, k.Difficulty, err)
		}
		if row.World, err = lookup("", ""); err != nil {
			return fmt.Errorf("world rank %d/%d: %w", k.EncounterID, k.Difficulty, err)
		}
		if err := database.DB.Clauses(clause.OnConflict{UpdateAll: true}).Create(&row).Error; err != nil {
			return fmt.Errorf("store kill rank: %w", err)
		}
	}
	return nil
}
