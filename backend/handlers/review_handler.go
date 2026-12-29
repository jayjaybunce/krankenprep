package handlers

import (
	"fmt"
	"krankenprep/database"
	"krankenprep/models"
	"log"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// Night reviews: every heroic/mythic pull of a raid night, with who died
// first and to what. Built from synced Warcraft Logs data; deaths are
// fetched from Warcraft Logs the first time a night is opened, then stored.

// Deaths this close to a pull's first death count as first deaths too: a
// raid-wide hit can kill several people in the same instant.
const firstDeathWindowMs = 1000

type reviewBossInfo struct {
	ID       uint   `json:"boss_id"`
	Name     string `json:"name"`
	Icon     string `json:"icon_img_url"`
	RaidName string `json:"raid_name"`
}

// reviewPull is one deduplicated pull with its number on that boss and
// difficulty (matching the boss pull history page).
type reviewPull struct {
	fight      models.WCLFight
	number     int
	boss       reviewBossInfo
	difficulty string
}

type reviewNight struct {
	pulls []reviewPull
}

func (n reviewNight) id() int64 { return n.pulls[0].fight.StartAt.Unix() }

// loadSeasonBosses maps encounter ID -> boss for the current season.
func loadSeasonBosses() (map[uint]reviewBossInfo, error) {
	seasonID, ok := currentSeasonID()
	if !ok {
		return nil, fmt.Errorf("no current season")
	}
	var raids []models.Raid
	err := database.DB.Where("season_id = ?", seasonID).
		Preload("Bosses", func(db *gorm.DB) *gorm.DB { return db.Order(`"order" ASC`) }).
		Order(`"order" ASC`).Find(&raids).Error
	if err != nil {
		return nil, err
	}
	bosses := map[uint]reviewBossInfo{}
	for _, r := range raids {
		for _, b := range r.Bosses {
			if b.EncounterID == 0 {
				continue
			}
			if _, dup := bosses[b.EncounterID]; dup {
				continue
			}
			bosses[b.EncounterID] = reviewBossInfo{ID: b.ID, Name: b.Name, Icon: b.IconImgUrl, RaidName: r.Name}
		}
	}
	return bosses, nil
}

// loadReviewNights returns the team's season pulls grouped into nights,
// oldest first.
func loadReviewNights(team models.Team) ([]reviewNight, error) {
	bosses, err := loadSeasonBosses()
	if err != nil {
		return nil, err
	}
	if len(bosses) == 0 {
		return nil, nil
	}
	encIDs := make([]uint, 0, len(bosses))
	for id := range bosses {
		encIDs = append(encIDs, id)
	}
	fights, err := loadTeamFights(team, encIDs, []int{4, 5})
	if err != nil {
		return nil, err
	}
	return groupReviewNights(fights, bosses), nil
}

func groupReviewNights(fights []models.WCLFight, bosses map[uint]reviewBossInfo) []reviewNight {
	type key struct {
		enc  uint
		diff int
	}
	groups := map[key][]models.WCLFight{}
	for _, f := range fights {
		k := key{f.EncounterID, f.Difficulty}
		groups[k] = append(groups[k], f)
	}
	var all []reviewPull
	for k, fs := range groups {
		diffName, ok := wclDifficultyName[k.diff]
		if !ok {
			continue
		}
		for i, f := range dedupePulls(fs) {
			all = append(all, reviewPull{fight: f, number: i + 1, boss: bosses[k.enc], difficulty: diffName})
		}
	}
	sort.Slice(all, func(i, j int) bool { return all[i].fight.StartAt.Before(all[j].fight.StartAt) })

	var nights []reviewNight
	var lastEnd time.Time
	for _, p := range all {
		if len(nights) == 0 || p.fight.StartAt.Sub(lastEnd) > raidNightGap {
			nights = append(nights, reviewNight{})
		}
		if p.fight.EndAt.After(lastEnd) {
			lastEnd = p.fight.EndAt
		}
		n := &nights[len(nights)-1]
		n.pulls = append(n.pulls, p)
	}
	return nights
}

// ── Night list ───────────────────────────────────────────────────────────

type nightBossSummary struct {
	reviewBossInfo
	Difficulty  string   `json:"difficulty"`
	Pulls       int      `json:"pulls"`
	Kills       int      `json:"kills"`
	BestPercent *float64 `json:"best_percent"`
}

type nightSummary struct {
	ID            int64              `json:"id"`
	StartAt       time.Time          `json:"start_at"`
	EndAt         time.Time          `json:"end_at"`
	Pulls         int                `json:"pulls"`
	Kills         int                `json:"kills"`
	CombatSeconds int64              `json:"combat_seconds"`
	Bosses        []nightBossSummary `json:"bosses"`
}

func summarizeNight(n reviewNight) nightSummary {
	s := nightSummary{ID: n.id(), StartAt: n.pulls[0].fight.StartAt, Bosses: []nightBossSummary{}}
	type key struct {
		enc  uint
		diff string
	}
	idx := map[key]int{}
	for _, p := range n.pulls {
		f := p.fight
		s.Pulls++
		s.CombatSeconds += int64(f.EndAt.Sub(f.StartAt).Seconds())
		if f.EndAt.After(s.EndAt) {
			s.EndAt = f.EndAt
		}
		k := key{f.EncounterID, p.difficulty}
		i, ok := idx[k]
		if !ok {
			i = len(s.Bosses)
			idx[k] = i
			s.Bosses = append(s.Bosses, nightBossSummary{reviewBossInfo: p.boss, Difficulty: p.difficulty})
		}
		b := &s.Bosses[i]
		b.Pulls++
		if f.Kill {
			b.Kills++
			s.Kills++
		} else if b.BestPercent == nil || f.FightPercentage < *b.BestPercent {
			pct := f.FightPercentage
			b.BestPercent = &pct
		}
	}
	return s
}

// GetTeamReviewNights handles GET /teams/:teamId/reviews/nights: the
// season's raid nights, newest first.
func GetTeamReviewNights(c *gin.Context) {
	team, ok := loadTeamForMember(c)
	if !ok {
		return
	}
	nights, err := loadReviewNights(team)
	if err != nil {
		log.Printf("review nights: team %d: %v", team.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load raid nights"})
		return
	}
	out := make([]nightSummary, 0, len(nights))
	for i := len(nights) - 1; i >= 0; i-- {
		out = append(out, summarizeNight(nights[i]))
	}
	c.JSON(http.StatusOK, gin.H{"nights": out, "pull_sync": loadPullSyncStatus(team.ID, false)})
}

// ── Night detail ─────────────────────────────────────────────────────────

type reviewDeath struct {
	Player      string  `json:"player"`
	Class       string  `json:"class"`
	Spec        string  `json:"spec"`
	AtSeconds   float64 `json:"at_seconds"`
	AbilityID   int     `json:"ability_id"`
	AbilityName string  `json:"ability_name"`
	AbilityIcon string  `json:"ability_icon"`
	First       bool    `json:"first"`
}

type reviewPullOut struct {
	Number          int       `json:"number"`
	StartAt         time.Time `json:"start_at"`
	DurationSeconds int64     `json:"duration_seconds"`
	Kill            bool      `json:"kill"`
	Percent         float64   `json:"percent"`
	Phase           int       `json:"phase"`
	PhaseLabel      string    `json:"phase_label"` // "" for a single-phase boss
	PhaseName       string    `json:"phase_name"`
	IsIntermission  bool      `json:"is_intermission"`
	WCLUrl          string    `json:"wcl_url"`
	phaseStartMs    int64
	DeathsLoaded    bool          `json:"deaths_loaded"`
	Deaths          []reviewDeath `json:"deaths"`
}

type abilityCount struct {
	ID    int    `json:"ability_id"`
	Name  string `json:"name"`
	Icon  string `json:"icon"`
	Count int    `json:"count"`
}

type playerCount struct {
	Player      string `json:"player"`
	Class       string `json:"class"`
	Spec        string `json:"spec"`
	FirstDeaths int    `json:"first_deaths"`
	Deaths      int    `json:"deaths"`
}

type phaseCount struct {
	Label   string `json:"label"` // "P2", "Int", "Main (2)"
	Name    string `json:"name"`
	Count   int    `json:"count"`
	startMs int64  // earliest start seen, for ordering
}

type reviewBossOut struct {
	reviewBossInfo
	Difficulty          string          `json:"difficulty"`
	Pulls               []reviewPullOut `json:"pulls"`
	Kills               int             `json:"kills"`
	BestPercent         *float64        `json:"best_percent"`
	FirstDeathAbilities []abilityCount  `json:"first_death_abilities"`
	Players             []playerCount   `json:"players"`
	WipePhases          []phaseCount    `json:"wipe_phases"`
}

type nightDetail struct {
	nightSummary
	Bosses   []reviewBossOut `json:"bosses"`
	Warnings []string        `json:"warnings"`
}

// GetTeamReviewNight handles GET /teams/:teamId/reviews/nights/:nightId,
// where nightId is the first pull's start time in unix seconds.
func GetTeamReviewNight(c *gin.Context) {
	team, ok := loadTeamForMember(c)
	if !ok {
		return
	}
	nightID, err := strconv.ParseInt(c.Param("nightId"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid night"})
		return
	}
	nights, err := loadReviewNights(team)
	if err != nil {
		log.Printf("review night: team %d: %v", team.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load raid night"})
		return
	}
	var night *reviewNight
	for i := range nights {
		if nights[i].id() == nightID {
			night = &nights[i]
			break
		}
	}
	if night == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Raid night not found"})
		return
	}

	warnings := []string{}
	if err := ensureDeaths(team.ID, night.pulls); err != nil {
		log.Printf("review night: team %d: fetch deaths: %v", team.ID, err)
		warnings = append(warnings, "Some deaths couldn't be loaded from Warcraft Logs. Try again in a few minutes.")
	}
	deaths, loaded, err := loadNightDeaths(team.ID, night.pulls)
	if err != nil {
		log.Printf("review night: team %d: load deaths: %v", team.ID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load raid night"})
		return
	}

	summary := summarizeNight(*night)
	c.JSON(http.StatusOK, nightDetail{
		nightSummary: summary,
		Bosses:       buildReviewBosses(night.pulls, deaths, loaded),
		Warnings:     warnings,
	})
}

type fightKey struct {
	code string
	id   int
}

func buildReviewBosses(pulls []reviewPull, deaths map[fightKey][]models.WCLDeath, loaded map[fightKey]bool) []reviewBossOut {
	type key struct {
		enc  uint
		diff string
	}
	idx := map[key]int{}
	out := []reviewBossOut{}
	for _, p := range pulls {
		f := p.fight
		k := key{f.EncounterID, p.difficulty}
		i, ok := idx[k]
		if !ok {
			i = len(out)
			idx[k] = i
			out = append(out, reviewBossOut{reviewBossInfo: p.boss, Difficulty: p.difficulty, Pulls: []reviewPullOut{}})
		}
		b := &out[i]
		fk := fightKey{f.ReportCode, f.FightID}
		percent := f.FightPercentage
		if f.Kill {
			percent = 0
			b.Kills++
		} else if b.BestPercent == nil || percent < *b.BestPercent {
			pct := percent
			b.BestPercent = &pct
		}
		last := lastPullPhase(f)
		b.Pulls = append(b.Pulls, reviewPullOut{
			Number:          p.number,
			StartAt:         f.StartAt,
			DurationSeconds: int64(f.EndAt.Sub(f.StartAt).Seconds()),
			Kill:            f.Kill,
			Percent:         percent,
			Phase:           last.ID,
			PhaseLabel:      last.Label,
			PhaseName:       last.Name,
			IsIntermission:  last.Intermission,
			phaseStartMs:    last.StartMs,
			WCLUrl:          fmt.Sprintf("https://www.warcraftlogs.com/reports/%s#fight=%d", f.ReportCode, f.FightID),
			DeathsLoaded:    loaded[fk],
			Deaths:          toReviewDeaths(deaths[fk]),
		})
	}
	for i := range out {
		aggregateBoss(&out[i])
	}
	return out
}

func toReviewDeaths(ds []models.WCLDeath) []reviewDeath {
	sorted := append([]models.WCLDeath(nil), ds...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].AtMs < sorted[j].AtMs })
	out := make([]reviewDeath, 0, len(sorted))
	for _, d := range sorted {
		out = append(out, reviewDeath{
			Player:      d.PlayerName,
			Class:       d.PlayerClass,
			Spec:        d.PlayerSpec,
			AtSeconds:   float64(d.AtMs) / 1000,
			AbilityID:   d.AbilityID,
			AbilityName: d.AbilityName,
			AbilityIcon: d.AbilityIcon,
			First:       d.AtMs-sorted[0].AtMs <= firstDeathWindowMs,
		})
	}
	return out
}

// aggregateBoss fills in first-death, per-player and wipe-phase counts.
func aggregateBoss(b *reviewBossOut) {
	abilities := map[int]*abilityCount{}
	players := map[string]*playerCount{}
	phases := map[string]*phaseCount{}
	var phaseOrder []string
	for _, p := range b.Pulls {
		for _, d := range p.Deaths {
			pc := players[d.Player]
			if pc == nil {
				pc = &playerCount{Player: d.Player, Class: d.Class, Spec: d.Spec}
				players[d.Player] = pc
			}
			pc.Deaths++
			if d.First {
				pc.FirstDeaths++
				ac := abilities[d.AbilityID]
				if ac == nil {
					ac = &abilityCount{ID: d.AbilityID, Name: d.AbilityName, Icon: d.AbilityIcon}
					abilities[d.AbilityID] = ac
				}
				ac.Count++
			}
		}
		if !p.Kill && p.PhaseLabel != "" {
			// Short labels can repeat (two different intermissions are both
			// "Int"), so the full name is part of the key.
			k := p.PhaseLabel + "\x00" + p.PhaseName
			pc := phases[k]
			if pc == nil {
				pc = &phaseCount{Label: p.PhaseLabel, Name: p.PhaseName, startMs: p.phaseStartMs}
				phases[k] = pc
				phaseOrder = append(phaseOrder, k)
			}
			pc.startMs = min(pc.startMs, p.phaseStartMs)
			pc.Count++
		}
	}

	b.FirstDeathAbilities = []abilityCount{}
	for _, a := range abilities {
		b.FirstDeathAbilities = append(b.FirstDeathAbilities, *a)
	}
	sort.Slice(b.FirstDeathAbilities, func(i, j int) bool {
		x, y := b.FirstDeathAbilities[i], b.FirstDeathAbilities[j]
		return x.Count > y.Count || (x.Count == y.Count && x.Name < y.Name)
	})

	b.Players = []playerCount{}
	for _, p := range players {
		b.Players = append(b.Players, *p)
	}
	sort.Slice(b.Players, func(i, j int) bool {
		x, y := b.Players[i], b.Players[j]
		if x.FirstDeaths != y.FirstDeaths {
			return x.FirstDeaths > y.FirstDeaths
		}
		if x.Deaths != y.Deaths {
			return x.Deaths > y.Deaths
		}
		return x.Player < y.Player
	})

	b.WipePhases = []phaseCount{}
	// In fight order: phases that start earlier come first.
	sort.SliceStable(phaseOrder, func(i, j int) bool { return phases[phaseOrder[i]].startMs < phases[phaseOrder[j]].startMs })
	for _, l := range phaseOrder {
		b.WipePhases = append(b.WipePhases, *phases[l])
	}
}

// ── Fetching deaths ──────────────────────────────────────────────────────

func loadNightDeaths(teamID uint, pulls []reviewPull) (map[fightKey][]models.WCLDeath, map[fightKey]bool, error) {
	wanted := map[fightKey]bool{}
	codes := map[string]bool{}
	loaded := map[fightKey]bool{}
	for _, p := range pulls {
		k := fightKey{p.fight.ReportCode, p.fight.FightID}
		wanted[k] = true
		codes[p.fight.ReportCode] = true
	}
	codeList := make([]string, 0, len(codes))
	for c := range codes {
		codeList = append(codeList, c)
	}

	// Pulls' fetch markers may have changed since the pulls were loaded.
	var fetched []models.WCLFight
	if err := database.DB.Select("report_code", "fight_id").
		Where("team_id = ? AND report_code IN ? AND deaths_fetched_at IS NOT NULL", teamID, codeList).
		Find(&fetched).Error; err != nil {
		return nil, nil, err
	}
	for _, f := range fetched {
		k := fightKey{f.ReportCode, f.FightID}
		if wanted[k] {
			loaded[k] = true
		}
	}

	var rows []models.WCLDeath
	if err := database.DB.Where("team_id = ? AND report_code IN ?", teamID, codeList).Find(&rows).Error; err != nil {
		return nil, nil, err
	}
	out := map[fightKey][]models.WCLDeath{}
	for _, d := range rows {
		k := fightKey{d.ReportCode, d.FightID}
		if wanted[k] {
			out[k] = append(out[k], d)
		}
	}
	return out, loaded, nil
}

// ensureDeaths fetches deaths for any of the pulls not fetched yet, one
// Warcraft Logs request per report.
func ensureDeaths(teamID uint, pulls []reviewPull) error {
	byReport := map[string][]models.WCLFight{}
	for _, p := range pulls {
		if p.fight.DeathsFetchedAt == nil {
			byReport[p.fight.ReportCode] = append(byReport[p.fight.ReportCode], p.fight)
		}
	}
	var firstErr error
	for code, fights := range byReport {
		if err := fetchReportDeaths(teamID, code, fights); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("report %s: %w", code, err)
		}
	}
	return firstErr
}

const wclDeathsQuery = `query($code: String!, $fights: [Int]!, $start: Float!, $end: Float!) {
  reportData { report(code: $code) {
    masterData { actors(type: "Player") { id name subType icon } abilities { gameID name icon } }
    events(fightIDs: $fights, dataType: Deaths, hostilityType: Friendlies, startTime: $start, endTime: $end, limit: 10000) { data nextPageTimestamp }
  } }
}`

type wclDeathEvent struct {
	Timestamp            int64  `json:"timestamp"`
	Type                 string `json:"type"`
	TargetID             int    `json:"targetID"`
	Fight                int    `json:"fight"`
	KillingAbilityGameID int    `json:"killingAbilityGameID"`
}

func fetchReportDeaths(teamID uint, code string, fights []models.WCLFight) error {
	var report models.WCLReport
	if err := database.DB.Where("team_id = ? AND code = ?", teamID, code).First(&report).Error; err != nil {
		return fmt.Errorf("load report: %w", err)
	}
	fightStart := map[int]int64{} // report-relative ms
	ids := make([]int, 0, len(fights))
	for _, f := range fights {
		ids = append(ids, f.FightID)
		fightStart[f.FightID] = f.StartAt.Sub(report.StartTime).Milliseconds()
	}

	type actor struct {
		ID      int    `json:"id"`
		Name    string `json:"name"`
		SubType string `json:"subType"`
		Icon    string `json:"icon"`
	}
	type ability struct {
		GameID int    `json:"gameID"`
		Name   string `json:"name"`
		Icon   string `json:"icon"`
	}
	players := map[int]actor{}
	abilities := map[int]ability{}
	var events []wclDeathEvent
	// Report-relative window covering all of the report; paging moves start.
	start := float64(0)
	end := float64(report.EndTime.Sub(report.StartTime).Milliseconds() + 1)
	for page := 0; page < 20; page++ {
		var data struct {
			ReportData struct {
				Report *struct {
					MasterData struct {
						Actors    []actor   `json:"actors"`
						Abilities []ability `json:"abilities"`
					} `json:"masterData"`
					Events struct {
						Data              []wclDeathEvent `json:"data"`
						NextPageTimestamp *float64        `json:"nextPageTimestamp"`
					} `json:"events"`
				} `json:"report"`
			} `json:"reportData"`
		}
		vars := map[string]any{"code": code, "fights": ids, "start": start, "end": end}
		if err := wclQuery(wclDeathsQuery, vars, &data); err != nil {
			return err
		}
		r := data.ReportData.Report
		if r == nil {
			return fmt.Errorf("report not available")
		}
		if page == 0 {
			for _, a := range r.MasterData.Actors {
				players[a.ID] = a
			}
			for _, a := range r.MasterData.Abilities {
				abilities[a.GameID] = a
			}
		}
		events = append(events, r.Events.Data...)
		if r.Events.NextPageTimestamp == nil {
			break
		}
		start = *r.Events.NextPageTimestamp
	}

	var rows []models.WCLDeath
	for _, e := range events {
		p, isPlayer := players[e.TargetID]
		fs, ok := fightStart[e.Fight]
		if e.Type != "death" || !isPlayer || !ok {
			continue // pets, other fights
		}
		ab := abilities[e.KillingAbilityGameID]
		name := ab.Name
		if name == "" {
			name = "Unknown"
		}
		rows = append(rows, models.WCLDeath{
			TeamID:      teamID,
			ReportCode:  code,
			FightID:     e.Fight,
			PlayerName:  p.Name,
			PlayerClass: p.SubType,
			PlayerSpec:  p.Icon,
			AtMs:        max(e.Timestamp-fs, 0),
			AbilityID:   e.KillingAbilityGameID,
			AbilityName: name,
			AbilityIcon: ab.Icon,
			Source:      models.WCLSourcePublic,
		})
	}

	now := time.Now()
	return database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("team_id = ? AND report_code = ? AND fight_id IN ?", teamID, code, ids).
			Delete(&models.WCLDeath{}).Error; err != nil {
			return err
		}
		if len(rows) > 0 {
			if err := tx.CreateInBatches(rows, 200).Error; err != nil {
				return err
			}
		}
		return tx.Model(&models.WCLFight{}).
			Where("team_id = ? AND report_code = ? AND fight_id IN ?", teamID, code, ids).
			Update("deaths_fetched_at", now).Error
	})
}
