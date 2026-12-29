package handlers

import (
	"encoding/json"
	"testing"
	"time"

	"krankenprep/models"
)

func phaseFight(enc uint, durMs int64, markers ...models.WCLPhaseMarker) models.WCLFight {
	start := time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC)
	f := models.WCLFight{
		EncounterID: enc,
		StartAt:     start,
		EndAt:       start.Add(time.Duration(durMs) * time.Millisecond),
	}
	if markers != nil {
		f.Phases, _ = json.Marshal(markers)
	}
	return f
}

func labels(ps []pullPhase) []string {
	out := make([]string, len(ps))
	for i, p := range ps {
		out[i] = p.Label
	}
	return out
}

func sameStrings(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func TestResolvePullPhasesUsesStageNumbersNotIDs(t *testing.T) {
	// Ula'tek Mythic kill: ids count the intermission, so Stage Three is id 4.
	f := phaseFight(3492, 459000,
		models.WCLPhaseMarker{ID: 1, Name: "Stage One: Fury of the Serpent Mother", StartMs: 0},
		models.WCLPhaseMarker{ID: 2, Name: "Stage Two: Children of the Doomscale", StartMs: 174000},
		models.WCLPhaseMarker{ID: 3, Name: "Intermission: The Shattering", Intermission: true, StartMs: 318000},
		models.WCLPhaseMarker{ID: 4, Name: "Stage Three: Ula'tek's Ascension", StartMs: 372000},
	)
	ps := resolvePullPhases(f)
	if got := labels(ps); !sameStrings(got, []string{"P1", "P2", "Int", "P3"}) {
		t.Fatalf("labels = %v", got)
	}
	if ps[1].StartMs != 174000 || ps[1].EndMs != 318000 || ps[3].EndMs != 459000 {
		t.Fatalf("windows = %+v", ps)
	}
}

func TestResolvePullPhasesNumbersRepeatsAndDropsZeroLength(t *testing.T) {
	// Sszorak Mythic kill that ended during the second Maelstrom: Warcraft
	// Logs adds a 0s main phase at the kill.
	f := phaseFight(3420, 251100,
		models.WCLPhaseMarker{ID: 1, Name: "Sszorak", StartMs: 0},
		models.WCLPhaseMarker{ID: 2, Name: "Howling Maelstrom", StartMs: 100000},
		models.WCLPhaseMarker{ID: 1, Name: "Sszorak", StartMs: 125000},
		models.WCLPhaseMarker{ID: 2, Name: "Howling Maelstrom", StartMs: 227100},
		models.WCLPhaseMarker{ID: 1, Name: "Sszorak", StartMs: 251100},
	)
	ps := resolvePullPhases(f)
	want := []string{"Main (1)", "Maelstrom (1)", "Main (2)", "Maelstrom (2)"}
	if got := labels(ps); !sameStrings(got, want) {
		t.Fatalf("labels = %v, want %v", got, want)
	}
	last := lastPullPhase(f)
	if last.Key() != "2.2" || last.Name != "Howling Maelstrom (2)" || last.EndMs != 251100 {
		t.Fatalf("last = %+v", last)
	}
}

func TestResolvePullPhasesLostExplorersNamesTheEmpoweredBoss(t *testing.T) {
	f := phaseFight(3497, 196900,
		models.WCLPhaseMarker{ID: 1, Name: "The Lost Explorers", StartMs: 0},
		models.WCLPhaseMarker{ID: 2, Name: "Scrollsage Iku: Binding Anguish", StartMs: 63700},
		models.WCLPhaseMarker{ID: 1, Name: "The Lost Explorers", StartMs: 123700},
		models.WCLPhaseMarker{ID: 4, Name: "Trader Gebbo: Binding Anguish", StartMs: 188800},
	)
	want := []string{"Main (1)", "Iku", "Main (2)", "Gebbo"}
	if got := labels(resolvePullPhases(f)); !sameStrings(got, want) {
		t.Fatalf("labels = %v, want %v", got, want)
	}
}

func TestResolvePullPhasesSinglePhaseBoss(t *testing.T) {
	// Vashnik: even a stray marker is ignored.
	f := phaseFight(3455, 185000, models.WCLPhaseMarker{ID: 1, Name: "Stage One", StartMs: 0})
	ps := resolvePullPhases(f)
	if len(ps) != 1 || ps[0].Label != "" || ps[0].EndMs != 185000 {
		t.Fatalf("phases = %+v", ps)
	}
}

func TestResolvePullPhasesFallsBackToLastPhase(t *testing.T) {
	// Pulls stored before markers were synced.
	f := phaseFight(3492, 300000)
	f.LastPhase, f.LastPhaseName, f.LastPhaseIsIntermission = 4, "Stage Three: Ula'tek's Ascension", false
	ps := resolvePullPhases(f)
	if len(ps) != 1 || ps[0].Label != "P3" || ps[0].ID != 4 {
		t.Fatalf("phases = %+v", ps)
	}
	f.LastPhase, f.LastPhaseName = 0, ""
	if ps := resolvePullPhases(f); len(ps) != 1 || ps[0].Label != "" {
		t.Fatalf("no phase: %+v", ps)
	}
}
