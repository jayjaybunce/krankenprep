package handlers

import (
	"encoding/json"
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Player night reviews. Built from each report's summary tables, which
// Warcraft Logs returns for every player at once over a set of pulls, so
// one request per report (~19 points) covers the whole raid. Tables are
// fetched the first time anyone opens a player review for the night, then
// stored; every later view, for any player, is free.

var tankSpecs = map[string]bool{
	"DeathKnight-Blood": true, "DemonHunter-Vengeance": true, "Druid-Guardian": true,
	"Monk-Brewmaster": true, "Paladin-Protection": true, "Warrior-Protection": true,
}

var healerSpecs = map[string]bool{
	"Druid-Restoration": true, "Evoker-Preservation": true, "Monk-Mistweaver": true,
	"Paladin-Holy": true, "Priest-Discipline": true, "Priest-Holy": true, "Shaman-Restoration": true,
}

func specRole(spec string) string {
	switch {
	case tankSpecs[spec]:
		return "tank"
	case healerSpecs[spec]:
		return "healer"
	default:
		return "dps"
	}
}

// ── Stored per-report tables ─────────────────────────────────────────────

type rtAbility struct {
	Name  string  `json:"n"`
	Icon  string  `json:"i"`
	Total float64 `json:"t"`
}

type rtPlayer struct {
	Name      string             `json:"name"`
	Class     string             `json:"class"`
	Spec      string             `json:"spec"`
	ItemLevel float64            `json:"ilvl"`
	Damage    float64            `json:"damage"`
	Healing   float64            `json:"healing"`
	ActiveMs  int64              `json:"active_ms"`
	Taken     map[int]*rtAbility `json:"taken"`
}

type rtSpell struct {
	ID       int            `json:"id"`
	Name     string         `json:"name"`
	Icon     string         `json:"icon"`
	ByPlayer map[string]int `json:"by_player"`
}

type rtRank struct {
	FightID        int     `json:"fight"`
	Role           string  `json:"role"`
	Name           string  `json:"name"`
	RankPercent    float64 `json:"rank"`
	BracketPercent float64 `json:"bracket"`
	Amount         float64 `json:"amount"`
}

type reportTables struct {
	Players      map[string]*rtPlayer `json:"players"`
	FightPlayers map[int][]string     `json:"fight_players"`
	Interrupts   []rtSpell            `json:"interrupts"`
	Dispels      []rtSpell            `json:"dispels"`
	Ranks        []rtRank             `json:"ranks"`
}

const wclPlayerTablesQuery = `query($code: String!, $fights: [Int]!) {
  reportData { report(code: $code) {
    fights(fightIDs: $fights) { id friendlyPlayers }
    masterData { actors(type: "Player") { id name } }
    done: table(dataType: DamageDone, fightIDs: $fights)
    healing: table(dataType: Healing, fightIDs: $fights)
    taken: table(dataType: DamageTaken, fightIDs: $fights)
    interrupts: table(dataType: Interrupts, fightIDs: $fights)
    dispels: table(dataType: Dispels, fightIDs: $fights)
    rankings(fightIDs: $fights)
  } }
}`

type wclTableEntry struct {
	Name       string  `json:"name"`
	Type       string  `json:"type"`
	Icon       string  `json:"icon"`
	ItemLevel  float64 `json:"itemLevel"`
	Total      float64 `json:"total"`
	ActiveTime int64   `json:"activeTime"`
	Abilities  []struct {
		GUID  int     `json:"guid"`
		Name  string  `json:"name"`
		Icon  string  `json:"icon"`
		Total float64 `json:"total"`
	} `json:"abilities"`
}

type wclEntriesTable struct {
	Data struct {
		Entries []wclTableEntry `json:"entries"`
	} `json:"data"`
}

// Interrupts and dispels: groups of spells, each with per-player counts.
type wclSpellTable struct {
	Data struct {
		Entries []struct {
			Entries []struct {
				GUID        int    `json:"guid"`
				Name        string `json:"name"`
				AbilityIcon string `json:"abilityIcon"`
				Details     []struct {
					Name  string `json:"name"`
					Total int    `json:"total"`
				} `json:"details"`
			} `json:"entries"`
		} `json:"entries"`
	} `json:"data"`
}

type wclRankChar struct {
	Name           string  `json:"name"`
	RankPercent    float64 `json:"rankPercent"`
	BracketPercent float64 `json:"bracketPercent"`
	Amount         float64 `json:"amount"`
}

type wclRankings struct {
	Data []struct {
		FightID int `json:"fightID"`
		Roles   map[string]struct {
			Characters []wclRankChar `json:"characters"`
		} `json:"roles"`
	} `json:"data"`
}

func spellsFrom(t wclSpellTable) []rtSpell {
	var out []rtSpell
	for _, group := range t.Data.Entries {
		for _, sp := range group.Entries {
			s := rtSpell{ID: sp.GUID, Name: sp.Name, Icon: sp.AbilityIcon, ByPlayer: map[string]int{}}
			for _, d := range sp.Details {
				s.ByPlayer[d.Name] += d.Total
			}
			out = append(out, s)
		}
	}
	return out
}

func fetchReportTables(code string, fightIDs []int) (*reportTables, error) {
	var data struct {
		ReportData struct {
			Report *struct {
				Fights []struct {
					ID              int   `json:"id"`
					FriendlyPlayers []int `json:"friendlyPlayers"`
				} `json:"fights"`
				MasterData struct {
					Actors []struct {
						ID   int    `json:"id"`
						Name string `json:"name"`
					} `json:"actors"`
				} `json:"masterData"`
				Done       wclEntriesTable `json:"done"`
				Healing    wclEntriesTable `json:"healing"`
				Taken      wclEntriesTable `json:"taken"`
				Interrupts wclSpellTable   `json:"interrupts"`
				Dispels    wclSpellTable   `json:"dispels"`
				Rankings   wclRankings     `json:"rankings"`
			} `json:"report"`
		} `json:"reportData"`
	}
	if err := wclQuery(wclPlayerTablesQuery, map[string]any{"code": code, "fights": fightIDs}, &data); err != nil {
		return nil, err
	}
	r := data.ReportData.Report
	if r == nil {
		return nil, fmt.Errorf("report not available")
	}

	t := &reportTables{Players: map[string]*rtPlayer{}, FightPlayers: map[int][]string{}}
	names := map[int]string{}
	for _, a := range r.MasterData.Actors {
		names[a.ID] = a.Name
	}
	for _, f := range r.Fights {
		for _, id := range f.FriendlyPlayers {
			if n, ok := names[id]; ok {
				t.FightPlayers[f.ID] = append(t.FightPlayers[f.ID], n)
			}
		}
	}

	player := func(e wclTableEntry) *rtPlayer {
		p := t.Players[e.Name]
		if p == nil {
			p = &rtPlayer{Name: e.Name, Class: e.Type, Spec: e.Icon, Taken: map[int]*rtAbility{}}
			t.Players[e.Name] = p
		}
		if e.ItemLevel > p.ItemLevel {
			p.ItemLevel = e.ItemLevel
		}
		// Healers' casting time shows in the healing table, others' in
		// damage done; the larger is their active time.
		p.ActiveMs = max(p.ActiveMs, e.ActiveTime)
		return p
	}
	for _, e := range r.Done.Data.Entries {
		player(e).Damage = e.Total
	}
	for _, e := range r.Healing.Data.Entries {
		player(e).Healing = e.Total
	}
	for _, e := range r.Taken.Data.Entries {
		p := player(e)
		for _, a := range e.Abilities {
			p.Taken[a.GUID] = &rtAbility{Name: a.Name, Icon: a.Icon, Total: a.Total}
		}
	}
	t.Interrupts = spellsFrom(r.Interrupts)
	t.Dispels = spellsFrom(r.Dispels)
	for _, f := range r.Rankings.Data {
		for role, group := range f.Roles {
			for _, ch := range group.Characters {
				t.Ranks = append(t.Ranks, rtRank{
					FightID: f.FightID, Role: role, Name: ch.Name,
					RankPercent: ch.RankPercent, BracketPercent: ch.BracketPercent, Amount: ch.Amount,
				})
			}
		}
	}
	return t, nil
}

func fightsKey(ids []int) string {
	sorted := append([]int(nil), ids...)
	sort.Ints(sorted)
	parts := make([]string, len(sorted))
	for i, id := range sorted {
		parts[i] = strconv.Itoa(id)
	}
	return strings.Join(parts, ",")
}

// ensureNightTables makes sure every report in the night has tables stored
// for exactly the night's pulls in it, and returns them by report code.
func ensureNightTables(teamID uint, pulls []reviewPull) (map[string]*reportTables, error) {
	byReport := map[string][]int{}
	for _, p := range pulls {
		byReport[p.fight.ReportCode] = append(byReport[p.fight.ReportCode], p.fight.FightID)
	}
	codes := make([]string, 0, len(byReport))
	for c := range byReport {
		codes = append(codes, c)
	}
	var rows []models.WCLReportTables
	if err := database.DB.Where("team_id = ? AND report_code IN ?", teamID, codes).Find(&rows).Error; err != nil {
		return nil, err
	}
	stored := map[string]models.WCLReportTables{}
	for _, r := range rows {
		stored[r.ReportCode+"|"+r.FightsKey] = r
	}

	out := map[string]*reportTables{}
	var firstErr error
	for code, ids := range byReport {
		key := fightsKey(ids)
		if row, ok := stored[code+"|"+key]; ok {
			var t reportTables
			if err := json.Unmarshal(row.Data, &t); err == nil {
				out[code] = &t
				continue
			}
		}
		t, err := fetchReportTables(code, ids)
		if err != nil {
			if firstErr == nil {
				firstErr = fmt.Errorf("report %s: %w", code, err)
			}
			continue
		}
		raw, err := json.Marshal(t)
		if err != nil {
			return nil, err
		}
		err = database.DB.Transaction(func(tx *gorm.DB) error {
			// Tables for an older set of this report's pulls are stale.
			if err := tx.Where("team_id = ? AND report_code = ?", teamID, code).
				Delete(&models.WCLReportTables{}).Error; err != nil {
				return err
			}
			return tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&models.WCLReportTables{
				TeamID: teamID, ReportCode: code, FightsKey: key,
				Data: datatypes.JSON(raw), FetchedAt: time.Now(), Source: models.WCLSourcePublic,
			}).Error
		})
		if err != nil {
			return nil, err
		}
		out[code] = t
	}
	return out, firstErr
}

// ── Assembling a night per player ────────────────────────────────────────

type playerNight struct {
	Name, Class, Spec, Role string
	ItemLevel               float64
	PullsPresent            int
	PresentMs, DeadMs       int64
	Deaths, FirstDeaths     int
	Damage, Healing         float64
	ActiveMs                int64
	Taken                   map[int]*rtAbility
}

func (p *playerNight) aliveMs() int64 { return max(p.PresentMs-p.DeadMs, 0) }

func (p *playerNight) activePercent() *float64 {
	alive := p.aliveMs()
	if alive < 60_000 {
		return nil
	}
	pct := min(float64(p.ActiveMs)/float64(alive)*100, 100)
	return &pct
}

type nightData struct {
	pulls   []reviewPull
	tables  map[string]*reportTables
	deaths  map[fightKey][]reviewDeath
	players map[string]*playerNight
}

func buildPlayerNights(pulls []reviewPull, tables map[string]*reportTables, rawDeaths map[fightKey][]models.WCLDeath) nightData {
	nd := nightData{pulls: pulls, tables: tables, deaths: map[fightKey][]reviewDeath{}, players: map[string]*playerNight{}}
	get := func(name string) *playerNight {
		p := nd.players[name]
		if p == nil {
			p = &playerNight{Name: name, Taken: map[int]*rtAbility{}}
			nd.players[name] = p
		}
		return p
	}

	for _, t := range tables {
		for name, rp := range t.Players {
			p := get(name)
			if p.Spec == "" {
				p.Class, p.Spec, p.Role = rp.Class, rp.Spec, specRole(rp.Spec)
			}
			p.ItemLevel = max(p.ItemLevel, rp.ItemLevel)
			p.Damage += rp.Damage
			p.Healing += rp.Healing
			p.ActiveMs += rp.ActiveMs
			for id, a := range rp.Taken {
				if cur := p.Taken[id]; cur != nil {
					cur.Total += a.Total
				} else {
					c := *a
					p.Taken[id] = &c
				}
			}
		}
	}

	for _, pull := range pulls {
		f := pull.fight
		fk := fightKey{f.ReportCode, f.FightID}
		ds := toReviewDeaths(rawDeaths[fk])
		nd.deaths[fk] = ds
		dur := f.EndAt.Sub(f.StartAt).Milliseconds()
		t := tables[f.ReportCode]
		if t == nil {
			continue
		}
		for _, name := range t.FightPlayers[f.FightID] {
			p := get(name)
			p.PullsPresent++
			p.PresentMs += dur
		}
		seen := map[string]bool{}
		for _, d := range ds {
			p := get(d.Player)
			p.Deaths++
			if d.First {
				p.FirstDeaths++
			}
			if !seen[d.Player] {
				seen[d.Player] = true
				p.DeadMs += max(dur-int64(d.AtSeconds*1000), 0)
			}
		}
	}
	// Drop names only seen in deaths but not in any table (shouldn't happen).
	for name, p := range nd.players {
		if p.Spec == "" && p.PullsPresent == 0 {
			delete(nd.players, name)
		}
	}
	return nd
}

func median(xs []float64) float64 {
	if len(xs) == 0 {
		return 0
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	n := len(s)
	if n%2 == 1 {
		return s[n/2]
	}
	return (s[n/2-1] + s[n/2]) / 2
}

// ── Responses ────────────────────────────────────────────────────────────

type playerListItem struct {
	Name         string `json:"name"`
	Class        string `json:"class"`
	Spec         string `json:"spec"`
	Role         string `json:"role"`
	PullsPresent int    `json:"pulls_present"`
	Deaths       int    `json:"deaths"`
	FirstDeaths  int    `json:"first_deaths"`
}

type playerPullOut struct {
	BossID          uint     `json:"boss_id"`
	EncounterID     uint     `json:"encounter_id"` // Warcraft Logs encounter
	BossName        string   `json:"boss_name"`
	BossIcon        string   `json:"boss_icon"`
	Difficulty      string   `json:"difficulty"`
	Number          int      `json:"number"`
	DurationSeconds int64    `json:"duration_seconds"`
	Kill            bool     `json:"kill"`
	Percent         float64  `json:"percent"`
	Present         bool     `json:"present"`
	DiedAtSeconds   *float64 `json:"died_at_seconds"`
	DeathAbility    string   `json:"death_ability"`
	DeathIcon       string   `json:"death_icon"`
	FirstDeath      bool     `json:"first_death"`
	Deaths          int      `json:"deaths"`
	WCLUrl          string   `json:"wcl_url"`
}

type takenRow struct {
	AbilityID   int     `json:"ability_id"`
	Name        string  `json:"name"`
	Icon        string  `json:"icon"`
	PerPull     float64 `json:"per_pull"`
	RoleMedian  float64 `json:"role_median_per_pull"`
	RolePlayers int     `json:"role_players"`
}

type spellRow struct {
	AbilityID int    `json:"ability_id"`
	Name      string `json:"name"`
	Icon      string `json:"icon"`
	Yours     int    `json:"yours"`
	RaidTotal int    `json:"raid_total"`
}

type parseRow struct {
	BossName       string  `json:"boss_name"`
	Difficulty     string  `json:"difficulty"`
	Number         int     `json:"number"`
	Metric         string  `json:"metric"` // "dps" or "hps"
	RankPercent    float64 `json:"rank_percent"`
	BracketPercent float64 `json:"bracket_percent"`
	Amount         float64 `json:"amount"`
	WCLUrl         string  `json:"wcl_url"`
}

type playerReview struct {
	Player struct {
		Name      string  `json:"name"`
		Class     string  `json:"class"`
		Spec      string  `json:"spec"`
		Role      string  `json:"role"`
		ItemLevel float64 `json:"item_level"`
	} `json:"player"`
	NightPulls       int             `json:"night_pulls"`
	PullsPresent     int             `json:"pulls_present"`
	PresentSeconds   int64           `json:"present_seconds"`
	AliveSeconds     int64           `json:"alive_seconds"`
	Deaths           int             `json:"deaths"`
	FirstDeaths      int             `json:"first_deaths"`
	ActivePercent    *float64        `json:"active_percent"`
	RoleActiveMedian *float64        `json:"role_active_median"`
	Pulls            []playerPullOut `json:"pulls"`
	DamageTaken      []takenRow      `json:"damage_taken"`
	Interrupts       []spellRow      `json:"interrupts"`
	Dispels          []spellRow      `json:"dispels"`
	Parses           []parseRow      `json:"parses"`
	Warnings         []string        `json:"warnings"`
}

// loadNightForReview resolves the night and makes sure its deaths and
// tables are stored. Writes the error response itself when it fails.
func loadNightForReview(c *gin.Context) (models.Team, nightData, []string, bool) {
	team, ok := loadTeamForMember(c)
	if !ok {
		return team, nightData{}, nil, false
	}
	nightID, err := strconv.ParseInt(c.Param("nightId"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid night"})
		return team, nightData{}, nil, false
	}
	nights, err := loadReviewNights(team)
	if err != nil {
		log.Printf("player review: team %d: %v", team.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load raid night"})
		return team, nightData{}, nil, false
	}
	var night *reviewNight
	for i := range nights {
		if nights[i].id() == nightID {
			night = &nights[i]
		}
	}
	if night == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Raid night not found"})
		return team, nightData{}, nil, false
	}

	warnings := []string{}
	if err := ensureDeaths(team.ID, night.pulls); err != nil {
		log.Printf("player review: team %d: deaths: %v", team.ID, err)
		warnings = append(warnings, "Some deaths couldn't be loaded from Warcraft Logs.")
	}
	tables, err := ensureNightTables(team.ID, night.pulls)
	if err != nil {
		log.Printf("player review: team %d: tables: %v", team.ID, err)
		warnings = append(warnings, "Some stats couldn't be loaded from Warcraft Logs. Try again in a few minutes.")
	}
	rawDeaths, _, err := loadNightDeaths(team.ID, night.pulls)
	if err != nil {
		log.Printf("player review: team %d: load deaths: %v", team.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load raid night"})
		return team, nightData{}, nil, false
	}
	return team, buildPlayerNights(night.pulls, tables, rawDeaths), warnings, true
}

// GetTeamNightPlayers handles GET /teams/:teamId/reviews/nights/:nightId/players.
func GetTeamNightPlayers(c *gin.Context) {
	user, ok := getRequestingUser(c)
	if !ok {
		return
	}
	team, nd, warnings, ok := loadNightForReview(c)
	if !ok {
		return
	}
	roleOrder := map[string]int{"tank": 0, "healer": 1, "dps": 2}
	list := make([]playerListItem, 0, len(nd.players))
	for _, p := range nd.players {
		list = append(list, playerListItem{
			Name: p.Name, Class: p.Class, Spec: p.Spec, Role: p.Role,
			PullsPresent: p.PullsPresent, Deaths: p.Deaths, FirstDeaths: p.FirstDeaths,
		})
	}
	sort.Slice(list, func(i, j int) bool {
		if roleOrder[list[i].Role] != roleOrder[list[j].Role] {
			return roleOrder[list[i].Role] < roleOrder[list[j].Role]
		}
		return list[i].Name < list[j].Name
	})
	c.JSON(http.StatusOK, gin.H{
		"players":  list,
		"me":       findMyCharacter(team.ID, user.ID, nd.players),
		"warnings": warnings,
	})
}

// findMyCharacter returns the name of the requesting user's roster
// character that played this night (mains first), or nil.
func findMyCharacter(teamID, userID uint, players map[string]*playerNight) *string {
	var chars []models.Character
	err := database.DB.Joins("JOIN players ON players.id = characters.player_id").
		Where("players.team_id = ? AND players.user_id = ?", teamID, userID).
		Order("characters.is_main DESC").Find(&chars).Error
	if err != nil {
		return nil
	}
	best := ""
	bestPulls := -1
	for _, ch := range chars {
		for name, p := range players {
			// Most pulls wins; mains come first, so they win ties.
			if strings.EqualFold(name, ch.Name) && p.PullsPresent > bestPulls {
				best, bestPulls = name, p.PullsPresent
			}
		}
	}
	if best == "" {
		return nil
	}
	return &best
}

// GetTeamNightPlayer handles GET /teams/:teamId/reviews/nights/:nightId/players/:name.
func GetTeamNightPlayer(c *gin.Context) {
	_, nd, warnings, ok := loadNightForReview(c)
	if !ok {
		return
	}
	var p *playerNight
	for name, pn := range nd.players {
		if strings.EqualFold(name, c.Param("name")) {
			p = pn
		}
	}
	if p == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "That player wasn't in this night's logs"})
		return
	}
	resp := buildPlayerReview(nd, p)
	resp.Warnings = warnings
	c.JSON(http.StatusOK, resp)
}

func buildPlayerReview(nd nightData, p *playerNight) playerReview {
	var r playerReview
	r.Player.Name, r.Player.Class, r.Player.Spec, r.Player.Role, r.Player.ItemLevel = p.Name, p.Class, p.Spec, p.Role, p.ItemLevel
	r.NightPulls = len(nd.pulls)
	r.PullsPresent = p.PullsPresent
	r.PresentSeconds = p.PresentMs / 1000
	r.AliveSeconds = p.aliveMs() / 1000
	r.Deaths, r.FirstDeaths = p.Deaths, p.FirstDeaths
	r.ActivePercent = p.activePercent()

	var peers []*playerNight
	for _, o := range nd.players {
		if o.Role == p.Role && o.PullsPresent > 0 {
			peers = append(peers, o)
		}
	}
	var actives []float64
	for _, o := range peers {
		if a := o.activePercent(); a != nil {
			actives = append(actives, *a)
		}
	}
	if len(actives) > 0 {
		m := median(actives)
		r.RoleActiveMedian = &m
	}

	// Pulls
	byFight := map[fightKey]reviewPull{}
	for _, pull := range nd.pulls {
		f := pull.fight
		fk := fightKey{f.ReportCode, f.FightID}
		byFight[fk] = pull
		out := playerPullOut{
			BossID: pull.boss.ID, EncounterID: f.EncounterID, BossName: pull.boss.Name, BossIcon: pull.boss.Icon,
			Difficulty: pull.difficulty, Number: pull.number,
			DurationSeconds: int64(f.EndAt.Sub(f.StartAt).Seconds()),
			Kill:            f.Kill, Percent: f.FightPercentage,
			WCLUrl: fmt.Sprintf("https://www.warcraftlogs.com/reports/%s#fight=%d", f.ReportCode, f.FightID),
		}
		if f.Kill {
			out.Percent = 0
		}
		if t := nd.tables[f.ReportCode]; t != nil {
			for _, n := range t.FightPlayers[f.FightID] {
				if n == p.Name {
					out.Present = true
				}
			}
		}
		for _, d := range nd.deaths[fk] {
			if d.Player != p.Name {
				continue
			}
			out.Deaths++
			if out.DiedAtSeconds == nil {
				at := d.AtSeconds
				out.DiedAtSeconds = &at
				out.DeathAbility, out.DeathIcon, out.FirstDeath = d.AbilityName, d.AbilityIcon, d.First
				out.Present = true
			}
		}
		r.Pulls = append(r.Pulls, out)
	}

	// Damage taken per pull present, against the median of same-role
	// players (counting those who took none of it as zero).
	r.DamageTaken = []takenRow{}
	if p.PullsPresent > 0 {
		for id, a := range p.Taken {
			var peerVals []float64
			for _, o := range peers {
				v := 0.0
				if oa := o.Taken[id]; oa != nil {
					v = oa.Total / float64(o.PullsPresent)
				}
				peerVals = append(peerVals, v)
			}
			r.DamageTaken = append(r.DamageTaken, takenRow{
				AbilityID: id, Name: a.Name, Icon: a.Icon,
				PerPull:     a.Total / float64(p.PullsPresent),
				RoleMedian:  median(peerVals),
				RolePlayers: len(peerVals),
			})
		}
		sort.Slice(r.DamageTaken, func(i, j int) bool { return r.DamageTaken[i].PerPull > r.DamageTaken[j].PerPull })
	}

	r.Interrupts = spellRows(nd.tables, p.Name, func(t *reportTables) []rtSpell { return t.Interrupts })
	r.Dispels = spellRows(nd.tables, p.Name, func(t *reportTables) []rtSpell { return t.Dispels })

	r.Parses = []parseRow{}
	for code, t := range nd.tables {
		for _, rk := range t.Ranks {
			if rk.Name != p.Name {
				continue
			}
			pull, ok := byFight[fightKey{code, rk.FightID}]
			if !ok {
				continue
			}
			metric := "dps"
			if rk.Role == "healers" {
				metric = "hps"
			}
			r.Parses = append(r.Parses, parseRow{
				BossName: pull.boss.Name, Difficulty: pull.difficulty, Number: pull.number,
				Metric: metric, RankPercent: rk.RankPercent, BracketPercent: rk.BracketPercent, Amount: rk.Amount,
				WCLUrl: fmt.Sprintf("https://www.warcraftlogs.com/reports/%s#fight=%d", code, rk.FightID),
			})
		}
	}
	sort.Slice(r.Parses, func(i, j int) bool { return r.Parses[i].BossName < r.Parses[j].BossName })
	return r
}

// spellRows merges one spell table across reports: the player's count and
// the raid's total per spell, most-handled spells first.
func spellRows(tables map[string]*reportTables, player string, pick func(*reportTables) []rtSpell) []spellRow {
	rows := map[int]*spellRow{}
	for _, t := range tables {
		for _, sp := range pick(t) {
			row := rows[sp.ID]
			if row == nil {
				row = &spellRow{AbilityID: sp.ID, Name: sp.Name, Icon: sp.Icon}
				rows[sp.ID] = row
			}
			for name, n := range sp.ByPlayer {
				row.RaidTotal += n
				if name == player {
					row.Yours += n
				}
			}
		}
	}
	out := make([]spellRow, 0, len(rows))
	for _, r := range rows {
		if r.RaidTotal > 0 {
			out = append(out, *r)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].RaidTotal != out[j].RaidTotal {
			return out[i].RaidTotal > out[j].RaidTotal
		}
		return out[i].Name < out[j].Name
	})
	return out
}
