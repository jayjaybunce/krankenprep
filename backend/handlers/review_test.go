package handlers

import (
	"krankenprep/models"
	"testing"
)

func TestGroupReviewNightsNumbersPerBossAcrossNights(t *testing.T) {
	a1 := pull(0, 300, 50, false, 1) // night 1, boss 3492
	a2 := pull(10, 300, 40, false, 2)
	b1 := pull(20, 300, 60, false, 1) // night 1, other boss
	b1.EncounterID = 3420
	a3 := pull(60*24, 300, 30, false, 2) // night 2, boss 3492 pull #3
	bosses := map[uint]reviewBossInfo{3492: {Name: "Ula'tek"}, 3420: {Name: "Sszorak"}}
	nights := groupReviewNights([]models.WCLFight{a3, b1, a2, a1}, bosses)
	if len(nights) != 2 || len(nights[0].pulls) != 3 || len(nights[1].pulls) != 1 {
		t.Fatalf("unexpected nights %+v", nights)
	}
	if got := nights[1].pulls[0]; got.number != 3 || got.boss.Name != "Ula'tek" || got.difficulty != "mythic" {
		t.Errorf("night 2 pull should be Ula'tek mythic #3, got %+v", got)
	}
}

func TestFirstDeathsIncludeSimultaneousDeaths(t *testing.T) {
	ds := toReviewDeaths([]models.WCLDeath{
		{PlayerName: "C", AtMs: 95_000},
		{PlayerName: "A", AtMs: 90_000},
		{PlayerName: "B", AtMs: 90_600}, // same raid-wide hit
	})
	if !ds[0].First || !ds[1].First || ds[2].First || ds[0].Player != "A" {
		t.Errorf("unexpected first flags %+v", ds)
	}
}

func TestAggregateBoss(t *testing.T) {
	b := reviewBossOut{Pulls: []reviewPullOut{
		{Phase: 1, PhaseLabel: "Main (2)", PhaseName: "Sszorak (2)", phaseStartMs: 125_000, Deaths: []reviewDeath{
			{Player: "A", AbilityID: 1, AbilityName: "Debris", First: true},
			{Player: "B", AbilityID: 2, AbilityName: "Melee"},
		}},
		{Phase: 1, PhaseLabel: "Main (2)", PhaseName: "Sszorak (2)", phaseStartMs: 125_000, Deaths: []reviewDeath{{Player: "A", AbilityID: 1, AbilityName: "Debris", First: true}}},
		{Phase: 2, PhaseLabel: "Maelstrom (1)", phaseStartMs: 100_000},
		{Phase: 2, PhaseLabel: "Maelstrom (2)", phaseStartMs: 227_000},
		{Kill: true, Phase: 1, PhaseLabel: "Main (3)", Deaths: []reviewDeath{{Player: "B", AbilityID: 2, AbilityName: "Melee", First: true}}},
		{PhaseLabel: ""}, // single-phase boss: no phase to count
		// Two different intermissions share the short label.
		{Phase: 2, PhaseLabel: "Int", PhaseName: "Intermission: Crushing Singularity", phaseStartMs: 111_000},
		{Phase: 4, PhaseLabel: "Int", PhaseName: "Intermission: Shattering Singularity", phaseStartMs: 289_000},
	}}
	aggregateBoss(&b)
	if b.FirstDeathAbilities[0].Name != "Debris" || b.FirstDeathAbilities[0].Count != 2 {
		t.Errorf("abilities %+v", b.FirstDeathAbilities)
	}
	if b.Players[0].Player != "A" || b.Players[0].FirstDeaths != 2 || b.Players[1].Deaths != 2 {
		t.Errorf("players %+v", b.Players)
	}
	// Kills don't count as wipes; phases are in fight order.
	var got []string
	for _, p := range b.WipePhases {
		got = append(got, p.Label)
	}
	if !sameStrings(got, []string{"Maelstrom (1)", "Int", "Main (2)", "Maelstrom (2)", "Int"}) || b.WipePhases[2].Count != 2 {
		t.Errorf("phases %+v", b.WipePhases)
	}
}
