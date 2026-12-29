package handlers

import (
	"krankenprep/database"
	"krankenprep/models"
	"sort"
	"time"
)

// When several raiders upload logs of the same night, one pull appears in
// several reports with start times a few seconds apart (each uploader's
// clock and log start differ slightly). Pulls of the same boss and
// difficulty starting this close together are treated as one.
const duplicatePullWindow = 20 * time.Second

var wclDifficultyName = map[int]string{3: "normal", 4: "heroic", 5: "mythic"}

type pullStats struct {
	Pulls int `json:"pulls"`
	Kills int `json:"kills"`
	// Pull number of the first kill (nil = not killed yet).
	PullsToKill *int       `json:"pulls_to_kill"`
	FirstKillAt *time.Time `json:"first_kill_at"`
	// Best (lowest) encounter % remaining among wipes before the first
	// kill, with the phase that pull ended in. Nil once killed or with no wipes.
	BestPercent        *float64 `json:"best_percent"`
	BestPhase          int      `json:"best_phase"`
	BestPhaseLabel     string   `json:"best_phase_label"`
	BestPhaseName      string   `json:"best_phase_name"`
	BestIsIntermission bool     `json:"best_is_intermission"`
	// Time spent in pulls up to and including the first kill (or all
	// pulls if not killed), in seconds.
	TimeSpentSeconds int64     `json:"time_spent_seconds"`
	LastPullAt       time.Time `json:"last_pull_at"`
}

// dedupePulls merges duplicate uploads of the same pull. Input must be one
// encounter and difficulty; output is ordered by start time.
func dedupePulls(fights []models.WCLFight) []models.WCLFight {
	sort.Slice(fights, func(i, j int) bool { return fights[i].StartAt.Before(fights[j].StartAt) })
	out := make([]models.WCLFight, 0, len(fights))
	for _, f := range fights {
		if n := len(out); n > 0 && f.StartAt.Sub(out[n-1].StartAt) <= duplicatePullWindow {
			prev := &out[n-1]
			// Keep whichever copy saw more of the pull (a log can start
			// late or end early), and never lose a kill.
			kill := prev.Kill || f.Kill
			if f.EndAt.Sub(f.StartAt) > prev.EndAt.Sub(prev.StartAt) {
				*prev = f
			}
			prev.Kill = kill
			continue
		}
		out = append(out, f)
	}
	return out
}

func computePullStats(pulls []models.WCLFight) pullStats {
	var s pullStats
	s.Pulls = len(pulls)
	for i, p := range pulls {
		if p.EndAt.After(s.LastPullAt) {
			s.LastPullAt = p.EndAt
		}
		if p.Kill {
			s.Kills++
		}
		beforeFirstKill := s.PullsToKill == nil
		if !beforeFirstKill {
			continue
		}
		s.TimeSpentSeconds += int64(p.EndAt.Sub(p.StartAt).Seconds())
		if p.Kill {
			n := i + 1
			at := p.EndAt
			s.PullsToKill, s.FirstKillAt = &n, &at
			continue
		}
		if s.BestPercent == nil || p.FightPercentage < *s.BestPercent {
			pct := p.FightPercentage
			s.BestPercent = &pct
			last := lastPullPhase(p)
			s.BestPhase = last.ID
			s.BestPhaseLabel = last.Label
			s.BestPhaseName = last.Name
			s.BestIsIntermission = last.Intermission
		}
	}
	if s.PullsToKill != nil {
		s.BestPercent = nil // the kill is the best pull
		s.BestPhase, s.BestPhaseLabel, s.BestPhaseName, s.BestIsIntermission = 0, "", "", false
	}
	return s
}

// groupPullStats returns encounter ID -> difficulty name -> stats.
func groupPullStats(fights []models.WCLFight) map[uint]map[string]pullStats {
	type key struct {
		enc  uint
		diff int
	}
	groups := map[key][]models.WCLFight{}
	for _, f := range fights {
		k := key{f.EncounterID, f.Difficulty}
		groups[k] = append(groups[k], f)
	}
	out := map[uint]map[string]pullStats{}
	for k, fs := range groups {
		name, ok := wclDifficultyName[k.diff]
		if !ok {
			continue
		}
		if out[k.enc] == nil {
			out[k.enc] = map[string]pullStats{}
		}
		out[k.enc][name] = computePullStats(dedupePulls(fs))
	}
	return out
}

// loadTeamFights returns the team's stored pulls on the given bosses and
// difficulties, limited to its Warcraft Logs team tag when one is set.
func loadTeamFights(team models.Team, encounterIDs []uint, difficulties []int) ([]models.WCLFight, error) {
	var fights []models.WCLFight
	q := database.DB.Table("wcl_fights").
		Select("wcl_fights.*").
		Joins("JOIN wcl_reports ON wcl_reports.team_id = wcl_fights.team_id AND wcl_reports.code = wcl_fights.report_code").
		Where("wcl_fights.team_id = ? AND wcl_fights.encounter_id IN ? AND wcl_fights.difficulty IN ?",
			team.ID, encounterIDs, difficulties)
	if team.WCLGuildTagID != 0 {
		q = q.Where("wcl_reports.guild_tag_id = ?", team.WCLGuildTagID)
	}
	err := q.Scan(&fights).Error
	return fights, err
}
