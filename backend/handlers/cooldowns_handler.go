package handlers

import (
	"encoding/json"
	"errors"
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

// Cooldown reviews: when a player used their major cooldowns and personal
// defensives on each pull of a boss, next to top-ranked players of the same
// spec on kills of that boss.
//
// Costs: the raid's casts are one filtered events request per report
// (~2 points), stored per team like the other review data. The benchmark is
// a rankings page plus one request for the top logs (~12 points per spec,
// boss and difficulty), shared by all teams and refreshed weekly.

const (
	benchmarkLogs       = 5
	benchmarkRefreshAge = 7 * 24 * time.Hour
)

// canonicalCooldown maps every tracked spell id, variants included, to the
// id it's listed under.
var canonicalCooldown = func() map[int]int {
	m := map[int]int{}
	for _, spells := range specCooldowns {
		for _, s := range spells {
			m[s.ID] = s.ID
			for _, v := range s.Variants {
				m[v] = s.ID
			}
		}
	}
	return m
}()

func castFilter(ids []int) string {
	parts := make([]string, len(ids))
	for i, id := range ids {
		parts[i] = strconv.Itoa(id)
	}
	return fmt.Sprintf("type = 'cast' and ability.id in (%s)", strings.Join(parts, ", "))
}

func trackedIDs() []int {
	ids := make([]int, 0, len(canonicalCooldown))
	for id := range canonicalCooldown {
		ids = append(ids, id)
	}
	sort.Ints(ids)
	return ids
}

// castAt is one cast: [canonical spell id, ms from pull start].
type castAt [2]int64

type wclCastEvent struct {
	Timestamp     int64 `json:"timestamp"`
	SourceID      int   `json:"sourceID"`
	AbilityGameID int   `json:"abilityGameID"`
	Fight         int   `json:"fight"`
}

// ── The raid's casts ─────────────────────────────────────────────────────

// reportCasts is stored per report: fight id -> player name -> casts.
type reportCasts struct {
	Fights map[int]map[string][]castAt `json:"fights"`
}

const wclCastsQuery = `query($code: String!, $fights: [Int]!, $filter: String!, $start: Float!, $end: Float!) {
  reportData { report(code: $code) {
    masterData { actors(type: "Player") { id name } }
    events(fightIDs: $fights, dataType: Casts, hostilityType: Friendlies,
           filterExpression: $filter, startTime: $start, endTime: $end, limit: 10000) {
      data nextPageTimestamp
    }
  } }
}`

func fetchReportCasts(teamID uint, code string, fights []models.WCLFight) (*reportCasts, error) {
	var report models.WCLReport
	if err := database.DB.Where("team_id = ? AND code = ?", teamID, code).First(&report).Error; err != nil {
		return nil, fmt.Errorf("load report: %w", err)
	}
	ids := make([]int, 0, len(fights))
	fightStart := map[int]int64{} // report-relative ms
	for _, f := range fights {
		ids = append(ids, f.FightID)
		fightStart[f.FightID] = f.StartAt.Sub(report.StartTime).Milliseconds()
	}

	out := &reportCasts{Fights: map[int]map[string][]castAt{}}
	players := map[int]string{}
	start := float64(0)
	end := float64(report.EndTime.Sub(report.StartTime).Milliseconds() + 1)
	filter := castFilter(trackedIDs())
	for page := 0; page < 20; page++ {
		var data struct {
			ReportData struct {
				Report *struct {
					MasterData struct {
						Actors []struct {
							ID   int    `json:"id"`
							Name string `json:"name"`
						} `json:"actors"`
					} `json:"masterData"`
					Events struct {
						Data              []wclCastEvent `json:"data"`
						NextPageTimestamp *float64       `json:"nextPageTimestamp"`
					} `json:"events"`
				} `json:"report"`
			} `json:"reportData"`
		}
		vars := map[string]any{"code": code, "fights": ids, "filter": filter, "start": start, "end": end}
		if err := wclQuery(wclCastsQuery, vars, &data); err != nil {
			return nil, err
		}
		r := data.ReportData.Report
		if r == nil {
			return nil, errors.New("report not available")
		}
		if page == 0 {
			for _, a := range r.MasterData.Actors {
				players[a.ID] = a.Name
			}
		}
		for _, e := range r.Events.Data {
			name, ok := players[e.SourceID]
			fs, inFight := fightStart[e.Fight]
			spell, tracked := canonicalCooldown[e.AbilityGameID]
			if !ok || !inFight || !tracked {
				continue
			}
			byPlayer := out.Fights[e.Fight]
			if byPlayer == nil {
				byPlayer = map[string][]castAt{}
				out.Fights[e.Fight] = byPlayer
			}
			byPlayer[name] = append(byPlayer[name], castAt{int64(spell), e.Timestamp - fs})
		}
		if r.Events.NextPageTimestamp == nil {
			return out, nil
		}
		start = *r.Events.NextPageTimestamp
	}
	return out, errors.New("too many cast events")
}

// ensureNightCasts makes sure every report in the night has casts stored
// for exactly the night's pulls in it, and returns them by report code.
func ensureNightCasts(teamID uint, pulls []reviewPull) (map[string]*reportCasts, error) {
	byReport := map[string][]models.WCLFight{}
	for _, p := range pulls {
		byReport[p.fight.ReportCode] = append(byReport[p.fight.ReportCode], p.fight)
	}
	codes := make([]string, 0, len(byReport))
	for c := range byReport {
		codes = append(codes, c)
	}
	var rows []models.WCLReportCasts
	if err := database.DB.Where("team_id = ? AND report_code IN ?", teamID, codes).Find(&rows).Error; err != nil {
		return nil, err
	}
	stored := map[string]models.WCLReportCasts{}
	for _, r := range rows {
		stored[r.ReportCode+"|"+r.FightsKey] = r
	}

	out := map[string]*reportCasts{}
	var firstErr error
	for code, fights := range byReport {
		ids := make([]int, len(fights))
		for i, f := range fights {
			ids[i] = f.FightID
		}
		key := fightsKey(ids)
		if row, ok := stored[code+"|"+key]; ok {
			var rc reportCasts
			if err := json.Unmarshal(row.Data, &rc); err == nil {
				out[code] = &rc
				continue
			}
		}
		rc, err := fetchReportCasts(teamID, code, fights)
		if err != nil {
			if firstErr == nil {
				firstErr = fmt.Errorf("report %s: %w", code, err)
			}
			continue
		}
		raw, err := json.Marshal(rc)
		if err != nil {
			return nil, err
		}
		err = database.DB.Transaction(func(tx *gorm.DB) error {
			// Casts for an older set of this report's pulls are stale.
			if err := tx.Where("team_id = ? AND report_code = ?", teamID, code).
				Delete(&models.WCLReportCasts{}).Error; err != nil {
				return err
			}
			return tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&models.WCLReportCasts{
				TeamID: teamID, ReportCode: code, FightsKey: key,
				Data: datatypes.JSON(raw), FetchedAt: time.Now(), Source: models.WCLSourcePublic,
			}).Error
		})
		if err != nil {
			return nil, err
		}
		out[code] = rc
	}
	return out, firstErr
}

// ── Top-log benchmark ────────────────────────────────────────────────────

type benchPlayer struct {
	Name       string                  `json:"name"`
	Server     string                  `json:"server"`
	Region     string                  `json:"region"`
	Amount     float64                 `json:"amount"`
	ItemLevel  float64                 `json:"ilvl"`
	DurationMs int64                   `json:"duration_ms"`
	ReportCode string                  `json:"code"`
	FightID    int                     `json:"fight"`
	Phases     []models.WCLPhaseMarker `json:"phases"`
	Casts      []castAt                `json:"casts"`
}

type benchmarkData struct {
	Metric  string        `json:"metric"` // "dps" or "hps"
	Players []benchPlayer `json:"players"`
}

type wclCharacterRanking struct {
	Name     string  `json:"name"`
	Amount   float64 `json:"amount"`
	Duration int64   `json:"duration"`
	Bracket  float64 `json:"bracketData"`
	Server   struct {
		Name   string `json:"name"`
		Region string `json:"region"`
	} `json:"server"`
	Report struct {
		Code    string `json:"code"`
		FightID int    `json:"fightID"`
	} `json:"report"`
}

const wclSpecRankingsQuery = `query($enc: Int!, $diff: Int!, $class: String!, $spec: String!, $metric: CharacterRankingMetricType!) {
  worldData { encounter(id: $enc) {
    characterRankings(className: $class, specName: $spec, difficulty: $diff, metric: $metric, page: 1)
  } }
}`

// safeFilterName reports whether a character name can go into a filter
// expression as a quoted string.
func safeFilterName(name string) bool {
	return name != "" && !strings.ContainsAny(name, `'"\`)
}

func fetchBenchmark(enc uint, difficulty int, spec string) (*benchmarkData, error) {
	class, specName, ok := strings.Cut(spec, "-")
	if !ok {
		return nil, fmt.Errorf("bad spec %q", spec)
	}
	metric := "dps"
	if healerSpecs[spec] {
		metric = "hps"
	}
	var rk struct {
		WorldData struct {
			Encounter *struct {
				CharacterRankings struct {
					Rankings []wclCharacterRanking `json:"rankings"`
				} `json:"characterRankings"`
			} `json:"encounter"`
		} `json:"worldData"`
	}
	vars := map[string]any{"enc": enc, "diff": difficulty, "class": class, "spec": specName, "metric": metric}
	if err := wclQuery(wclSpecRankingsQuery, vars, &rk); err != nil {
		return nil, fmt.Errorf("rankings: %w", err)
	}
	if rk.WorldData.Encounter == nil {
		return nil, errors.New("encounter not found")
	}

	// One log per report, so the benchmark isn't one guild five times.
	var picked []wclCharacterRanking
	seen := map[string]bool{}
	for _, r := range rk.WorldData.Encounter.CharacterRankings.Rankings {
		if seen[r.Report.Code] || !safeFilterName(r.Name) {
			continue
		}
		seen[r.Report.Code] = true
		picked = append(picked, r)
		if len(picked) == benchmarkLogs {
			break
		}
	}
	out := &benchmarkData{Metric: metric, Players: []benchPlayer{}}
	if len(picked) == 0 {
		return out, nil
	}

	var params, fields []string
	qv := map[string]any{}
	tracked := castFilter(trackedIDs())
	for i, r := range picked {
		params = append(params, fmt.Sprintf("$c%d: String!, $f%d: [Int]!, $e%d: String!", i, i, i))
		fields = append(fields, fmt.Sprintf(`r%d: report(code: $c%d) {
      phases { encounterID phases { id name isIntermission } }
      fights(fightIDs: $f%d) { id startTime endTime phaseTransitions { id startTime } }
      events(fightIDs: $f%d, dataType: Casts, hostilityType: Friendlies, filterExpression: $e%d, limit: 10000) { data }
    }`, i, i, i, i, i))
		qv[fmt.Sprintf("c%d", i)] = r.Report.Code
		qv[fmt.Sprintf("f%d", i)] = []int{r.Report.FightID}
		qv[fmt.Sprintf("e%d", i)] = fmt.Sprintf("source.name = '%s' and %s", r.Name, tracked)
	}
	query := fmt.Sprintf("query(%s) { reportData { %s } }", strings.Join(params, ", "), strings.Join(fields, "\n    "))

	type phaseDefs struct {
		EncounterID uint `json:"encounterID"`
		Phases      []struct {
			ID             int    `json:"id"`
			Name           string `json:"name"`
			IsIntermission bool   `json:"isIntermission"`
		} `json:"phases"`
	}
	var data struct {
		ReportData map[string]*struct {
			Phases []phaseDefs `json:"phases"`
			Fights []struct {
				ID               int   `json:"id"`
				StartTime        int64 `json:"startTime"`
				EndTime          int64 `json:"endTime"`
				PhaseTransitions []struct {
					ID        int   `json:"id"`
					StartTime int64 `json:"startTime"`
				} `json:"phaseTransitions"`
			} `json:"fights"`
			Events struct {
				Data []wclCastEvent `json:"data"`
			} `json:"events"`
		} `json:"reportData"`
	}
	if err := wclQuery(query, qv, &data); err != nil {
		return nil, fmt.Errorf("benchmark logs: %w", err)
	}

	for i, r := range picked {
		rep := data.ReportData[fmt.Sprintf("r%d", i)]
		if rep == nil || len(rep.Fights) == 0 {
			continue // log made private or removed since it was ranked
		}
		f := rep.Fights[0]
		names := map[int]models.WCLPhaseMarker{}
		for _, enc2 := range rep.Phases {
			if enc2.EncounterID != enc {
				continue
			}
			for _, p := range enc2.Phases {
				names[p.ID] = models.WCLPhaseMarker{ID: p.ID, Name: p.Name, Intermission: p.IsIntermission}
			}
		}
		bp := benchPlayer{
			Name: r.Name, Server: r.Server.Name, Region: r.Server.Region,
			Amount: r.Amount, ItemLevel: r.Bracket,
			DurationMs: f.EndTime - f.StartTime, ReportCode: r.Report.Code, FightID: r.Report.FightID,
			Phases: []models.WCLPhaseMarker{}, Casts: []castAt{},
		}
		for _, t := range f.PhaseTransitions {
			m := names[t.ID]
			m.ID, m.StartMs = t.ID, max(t.StartTime-f.StartTime, 0)
			bp.Phases = append(bp.Phases, m)
		}
		for _, e := range rep.Events.Data {
			if spell, ok := canonicalCooldown[e.AbilityGameID]; ok {
				bp.Casts = append(bp.Casts, castAt{int64(spell), e.Timestamp - f.StartTime})
			}
		}
		out.Players = append(out.Players, bp)
	}
	return out, nil
}

// ensureBenchmark returns the stored benchmark, fetching it when missing or
// older than a week. A stale copy is used if refreshing fails.
func ensureBenchmark(enc uint, difficulty int, spec string) (*benchmarkData, error) {
	var row models.CooldownBenchmark
	err := database.DB.Where("encounter_id = ? AND difficulty = ? AND spec = ?", enc, difficulty, spec).
		Limit(1).Find(&row).Error
	if err != nil {
		return nil, err
	}
	var stored *benchmarkData
	if row.EncounterID != 0 {
		var b benchmarkData
		if json.Unmarshal(row.Data, &b) == nil {
			stored = &b
			if time.Since(row.FetchedAt) < benchmarkRefreshAge {
				return stored, nil
			}
		}
	}
	fresh, err := fetchBenchmark(enc, difficulty, spec)
	if err != nil {
		if stored != nil {
			log.Printf("cooldown benchmark %d/%d/%s: refresh failed, using stored: %v", enc, difficulty, spec, err)
			return stored, nil
		}
		return nil, err
	}
	raw, err := json.Marshal(fresh)
	if err != nil {
		return nil, err
	}
	err = database.DB.Clauses(clause.OnConflict{UpdateAll: true}).Create(&models.CooldownBenchmark{
		EncounterID: enc, Difficulty: difficulty, Spec: spec, Data: datatypes.JSON(raw), FetchedAt: time.Now(),
	}).Error
	return fresh, err
}

// ── Building the review ──────────────────────────────────────────────────

type cdSpellOut struct {
	ID              int     `json:"id"`
	Name            string  `json:"name"`
	Icon            string  `json:"icon"`
	Kind            cdKind  `json:"kind"`
	CooldownSeconds float64 `json:"cooldown_seconds"`
	// "top_logs" when taken from the gaps between casts in the benchmark,
	// "base" for the spell's listed cooldown.
	CooldownSource string `json:"cooldown_source"`
	Charges        int    `json:"charges"`
}

type cdPhaseOut struct {
	Label        string  `json:"label"`
	Name         string  `json:"name"`
	Intermission bool    `json:"intermission"`
	Start        float64 `json:"start"`
	End          float64 `json:"end"`
}

type cdUses struct {
	Used     int `json:"used"`
	Possible int `json:"possible"`
}

type cdPullOut struct {
	Number          int               `json:"number"`
	DurationSeconds float64           `json:"duration_seconds"`
	Kill            bool              `json:"kill"`
	Percent         float64           `json:"percent"`
	Phases          []cdPhaseOut      `json:"phases"`
	DiedAtSeconds   *float64          `json:"died_at_seconds"`
	Casts           map[int][]float64 `json:"casts"` // spell id -> seconds
	Uses            map[int]cdUses    `json:"uses"`
	ReadyAtDeath    []int             `json:"ready_at_death"` // defensives off cooldown when they died
	WCLUrl          string            `json:"wcl_url"`
}

type cdBenchOut struct {
	Name            string            `json:"name"`
	Server          string            `json:"server"`
	Region          string            `json:"region"`
	Amount          float64           `json:"amount"`
	ItemLevel       float64           `json:"item_level"`
	DurationSeconds float64           `json:"duration_seconds"`
	Phases          []cdPhaseOut      `json:"phases"`
	Casts           map[int][]float64 `json:"casts"`
	WCLUrl          string            `json:"wcl_url"`
}

type cooldownReview struct {
	Spec       string       `json:"spec"`
	Supported  bool         `json:"supported"` // false when the spec has no cooldown list
	Encounter  uint         `json:"encounter_id"`
	BossName   string       `json:"boss_name"`
	Difficulty string       `json:"difficulty"`
	Metric     string       `json:"metric"`
	Spells     []cdSpellOut `json:"spells"`
	Pulls      []cdPullOut  `json:"pulls"`
	// Nil when the benchmark couldn't be loaded.
	Benchmark []cdBenchOut `json:"benchmark"`
	Warnings  []string     `json:"warnings"`
}

func phasesOut(f models.WCLFight) []cdPhaseOut {
	ps := resolvePullPhases(f)
	out := make([]cdPhaseOut, 0, len(ps))
	for _, p := range ps {
		out = append(out, cdPhaseOut{
			Label: p.Label, Name: p.Name, Intermission: p.Intermission,
			Start: float64(p.StartMs) / 1000, End: float64(p.EndMs) / 1000,
		})
	}
	return out
}

func groupCasts(casts []castAt) map[int][]int64 {
	out := map[int][]int64{}
	for _, c := range casts {
		out[int(c[0])] = append(out[int(c[0])], c[1])
	}
	for id := range out {
		sort.Slice(out[id], func(i, j int) bool { return out[id][i] < out[id][j] })
	}
	return out
}

func toSeconds(byID map[int][]int64) map[int][]float64 {
	out := map[int][]float64{}
	for id, ms := range byID {
		s := make([]float64, len(ms))
		for i, m := range ms {
			s[i] = float64(m) / 1000
		}
		out[id] = s
	}
	return out
}

// effectiveCooldownMs is the typical gap top players manage between casts
// (the median of each player's shortest gap), capped at the base cooldown.
// Talents shorten many cooldowns, so the base value alone overstates them.
// Falls back to the base when fewer than two top players cast it twice.
func effectiveCooldownMs(s cooldownSpell, bench []map[int][]int64) (int64, string) {
	base := int64(s.BaseCooldownSec) * 1000
	if s.Charges > 1 {
		return base, "base" // gaps between charges say nothing about the recharge
	}
	var mins []float64
	for _, casts := range bench {
		ts := casts[s.ID]
		if len(ts) < 2 {
			continue
		}
		m := ts[1] - ts[0]
		for i := 2; i < len(ts); i++ {
			m = min(m, ts[i]-ts[i-1])
		}
		mins = append(mins, float64(m))
	}
	if len(mins) < 2 {
		return base, "base"
	}
	eff := int64(median(mins))
	if base > 0 && eff > base {
		eff = base
	}
	return eff, "top_logs"
}

// possibleUses is how many casts fit in aliveMs: the charges up front, then
// one per cooldown.
func possibleUses(aliveMs, cdMs int64, charges int) int {
	if cdMs <= 0 {
		return 0
	}
	return max(charges, 1) + int(aliveMs/cdMs)
}

// readyAt reports whether a cooldown had a charge available at atMs, given
// the casts before it.
func readyAt(casts []int64, atMs, cdMs int64, charges int) bool {
	inUse := 0
	for _, t := range casts {
		if t <= atMs && atMs-t < cdMs {
			inUse++
		}
	}
	return inUse < max(charges, 1)
}

func buildCooldownReview(spec string, pulls []reviewPull, casts map[string]*reportCasts, nd nightData,
	player string, bench *benchmarkData) cooldownReview {
	spells := specCooldowns[spec]
	r := cooldownReview{Spec: spec, Supported: len(spells) > 0, Spells: []cdSpellOut{}, Pulls: []cdPullOut{}}

	var benchCasts []map[int][]int64
	if bench != nil {
		for _, bp := range bench.Players {
			benchCasts = append(benchCasts, groupCasts(bp.Casts))
		}
	}
	cdMs := map[int]int64{}
	for _, s := range spells {
		eff, src := effectiveCooldownMs(s, benchCasts)
		cdMs[s.ID] = eff
		r.Spells = append(r.Spells, cdSpellOut{
			ID: s.ID, Name: s.Name, Icon: s.Icon, Kind: s.Kind,
			CooldownSeconds: float64(eff) / 1000, CooldownSource: src, Charges: max(s.Charges, 1),
		})
	}

	for _, pull := range pulls {
		f := pull.fight
		t := nd.tables[f.ReportCode]
		if t == nil {
			continue
		}
		present := false
		for _, name := range t.FightPlayers[f.FightID] {
			if strings.EqualFold(name, player) {
				present = true
			}
		}
		if !present {
			continue
		}
		durMs := f.EndAt.Sub(f.StartAt).Milliseconds()
		var mine []castAt
		if rc := casts[f.ReportCode]; rc != nil {
			for name, cs := range rc.Fights[f.FightID] {
				if strings.EqualFold(name, player) {
					mine = cs
				}
			}
		}
		byID := groupCasts(mine)
		percent := f.FightPercentage
		if f.Kill {
			percent = 0
		}
		po := cdPullOut{
			Number: pull.number, DurationSeconds: float64(durMs) / 1000, Kill: f.Kill, Percent: percent,
			Phases: phasesOut(f), Casts: toSeconds(byID), Uses: map[int]cdUses{}, ReadyAtDeath: []int{},
			WCLUrl: fmt.Sprintf("https://www.warcraftlogs.com/reports/%s#fight=%d", f.ReportCode, f.FightID),
		}
		aliveMs := durMs
		for _, d := range nd.deaths[fightKey{f.ReportCode, f.FightID}] {
			if strings.EqualFold(d.Player, player) {
				at := d.AtSeconds
				po.DiedAtSeconds = &at
				aliveMs = min(int64(at*1000), durMs)
				break // deaths are in time order; the first is what counts
			}
		}
		for _, s := range spells {
			po.Uses[s.ID] = cdUses{Used: len(byID[s.ID]), Possible: possibleUses(aliveMs, cdMs[s.ID], s.Charges)}
			if po.DiedAtSeconds != nil && s.Kind == cdDefensive && cdMs[s.ID] > 0 &&
				readyAt(byID[s.ID], aliveMs, cdMs[s.ID], s.Charges) {
				po.ReadyAtDeath = append(po.ReadyAtDeath, s.ID)
			}
		}
		r.Pulls = append(r.Pulls, po)
	}

	if bench != nil {
		r.Metric = bench.Metric
		r.Benchmark = []cdBenchOut{}
		for i, bp := range bench.Players {
			start := time.Unix(0, 0)
			fight := models.WCLFight{EncounterID: 0, StartAt: start, EndAt: start.Add(time.Duration(bp.DurationMs) * time.Millisecond)}
			if len(pulls) > 0 {
				fight.EncounterID = pulls[0].fight.EncounterID
			}
			if raw, err := json.Marshal(bp.Phases); err == nil {
				fight.Phases = raw
			}
			r.Benchmark = append(r.Benchmark, cdBenchOut{
				Name: bp.Name, Server: bp.Server, Region: bp.Region, Amount: bp.Amount, ItemLevel: bp.ItemLevel,
				DurationSeconds: float64(bp.DurationMs) / 1000, Phases: phasesOut(fight), Casts: toSeconds(benchCasts[i]),
				WCLUrl: fmt.Sprintf("https://www.warcraftlogs.com/reports/%s#fight=%d", bp.ReportCode, bp.FightID),
			})
		}
	}
	return r
}

// GetTeamNightPlayerCooldowns handles
// GET /teams/:teamId/reviews/nights/:nightId/players/:name/cooldowns?encounter=&difficulty=heroic|mythic.
func GetTeamNightPlayerCooldowns(c *gin.Context) {
	team, nd, warnings, ok := loadNightForReview(c)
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
	enc64, err := strconv.ParseUint(c.Query("encounter"), 10, 32)
	diffName := c.Query("difficulty")
	difficulty, okDiff := difficultyByName[diffName]
	if err != nil || !okDiff {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Pick a boss and difficulty"})
		return
	}
	enc := uint(enc64)

	var pulls []reviewPull
	for _, pull := range nd.pulls {
		if pull.fight.EncounterID == enc && pull.fight.Difficulty == difficulty {
			pulls = append(pulls, pull)
		}
	}
	if len(pulls) == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "No pulls of that boss this night"})
		return
	}

	var casts map[string]*reportCasts
	var bench *benchmarkData
	if len(specCooldowns[p.Spec]) > 0 {
		casts, err = ensureNightCasts(team.ID, pulls)
		if err != nil {
			log.Printf("cooldowns: team %d: casts: %v", team.ID, err)
			warnings = append(warnings, "Some casts couldn't be loaded from Warcraft Logs. Try again in a few minutes.")
		}
		bench, err = ensureBenchmark(enc, difficulty, p.Spec)
		if err != nil {
			log.Printf("cooldowns: benchmark %d/%d/%s: %v", enc, difficulty, p.Spec, err)
			warnings = append(warnings, "Top logs couldn't be loaded from Warcraft Logs. Try again in a few minutes.")
		}
	}
	r := buildCooldownReview(p.Spec, pulls, casts, nd, p.Name, bench)
	r.Encounter, r.Difficulty, r.BossName = enc, diffName, pulls[0].boss.Name
	r.Warnings = warnings
	c.JSON(http.StatusOK, r)
}
