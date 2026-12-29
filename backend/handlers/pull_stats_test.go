package handlers

import (
	"krankenprep/models"
	"testing"
	"time"
)

var t0 = time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC)

func pull(startMin float64, durSec int, pct float64, kill bool, phase int) models.WCLFight {
	start := t0.Add(time.Duration(startMin * float64(time.Minute)))
	return models.WCLFight{
		EncounterID:     3492,
		Difficulty:      5,
		StartAt:         start,
		EndAt:           start.Add(time.Duration(durSec) * time.Second),
		FightPercentage: pct,
		Kill:            kill,
		LastPhase:       phase,
	}
}

func TestDedupeMergesUploadsOfTheSamePull(t *testing.T) {
	a := pull(0, 300, 40, false, 2)
	b := pull(0.1, 310, 40, false, 2) // second uploader, 6s later, saw more
	c := pull(10, 200, 60, false, 1)
	got := dedupePulls([]models.WCLFight{c, b, a})
	if len(got) != 2 {
		t.Fatalf("want 2 pulls, got %d", len(got))
	}
	if !got[0].StartAt.Equal(b.StartAt) {
		t.Errorf("expected the longer copy to be kept")
	}
}

func TestDedupeNeverLosesAKill(t *testing.T) {
	a := pull(0, 400, 0.01, true, 3)
	b := pull(0.05, 410, 0.5, false, 3) // longer copy, but missed the kill
	got := dedupePulls([]models.WCLFight{a, b})
	if len(got) != 1 || !got[0].Kill {
		t.Fatalf("expected one pull marked as a kill, got %+v", got)
	}
}

func TestStatsBeforeKill(t *testing.T) {
	s := computePullStats([]models.WCLFight{
		pull(0, 120, 80, false, 1),
		pull(10, 300, 35.5, false, 2),
		pull(20, 200, 50, false, 2),
	})
	if s.Pulls != 3 || s.Kills != 0 || s.PullsToKill != nil {
		t.Fatalf("unexpected counts %+v", s)
	}
	if s.BestPercent == nil || *s.BestPercent != 35.5 || s.BestPhase != 2 {
		t.Errorf("unexpected best %+v", s)
	}
	if s.TimeSpentSeconds != 620 {
		t.Errorf("want 620s, got %d", s.TimeSpentSeconds)
	}
}

func TestStatsAfterKillStopAtFirstKill(t *testing.T) {
	s := computePullStats([]models.WCLFight{
		pull(0, 100, 20, false, 2),
		pull(10, 400, 0.01, true, 3),
		pull(60, 380, 0.01, true, 3), // farm kill next week
		pull(70, 50, 90, false, 1),   // farm wipe
	})
	if s.Pulls != 4 || s.Kills != 2 {
		t.Fatalf("unexpected counts %+v", s)
	}
	if s.PullsToKill == nil || *s.PullsToKill != 2 {
		t.Fatalf("want first kill on pull 2, got %v", s.PullsToKill)
	}
	if s.BestPercent != nil {
		t.Errorf("best %% should be cleared once killed")
	}
	if s.TimeSpentSeconds != 500 {
		t.Errorf("time should stop at the first kill: want 500s, got %d", s.TimeSpentSeconds)
	}
}

func TestGroupPullStatsSplitsDifficulties(t *testing.T) {
	h := pull(0, 100, 10, true, 1)
	h.Difficulty = 4
	m := pull(30, 100, 50, false, 1)
	other := pull(40, 100, 30, false, 1)
	other.EncounterID = 3420
	got := groupPullStats([]models.WCLFight{h, m, other})
	if got[3492]["heroic"].Kills != 1 || got[3492]["mythic"].Pulls != 1 || got[3420]["mythic"].Pulls != 1 {
		t.Errorf("unexpected grouping %+v", got)
	}
}

func TestGroupNightsSplitsOnLongGaps(t *testing.T) {
	pulls := []models.WCLFight{
		pull(0, 300, 50, false, 1),
		pull(10, 300, 40, false, 2),
		pull(60*24, 300, 30, false, 2), // next day
		pull(60*24+10, 400, 0.01, true, 3),
	}
	pulls[3].ReportCode, pulls[3].FightID = "abc", 7
	nights := groupNights(pulls)
	if len(nights) != 2 {
		t.Fatalf("want 2 nights, got %d", len(nights))
	}
	if *nights[0].BestPercent != 40 || nights[1].Kills != 1 || *nights[1].BestPercent != 30 {
		t.Errorf("unexpected nights %+v", nights)
	}
	last := nights[1].Pulls[1]
	if last.Number != 4 || last.Percent != 0 || last.WCLUrl != "https://www.warcraftlogs.com/reports/abc#fight=7" {
		t.Errorf("unexpected pull %+v", last)
	}
}
