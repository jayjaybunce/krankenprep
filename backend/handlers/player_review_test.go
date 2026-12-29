package handlers

import (
	"krankenprep/models"
	"testing"
)

func TestBuildPlayerNights(t *testing.T) {
	p1 := pull(0, 300, 40, false, 2) // 5 min
	p1.ReportCode, p1.FightID = "r1", 1
	p2 := pull(10, 200, 0.01, true, 3)
	p2.ReportCode, p2.FightID = "r1", 2
	pulls := []reviewPull{{fight: p1, number: 1}, {fight: p2, number: 2}}
	tables := map[string]*reportTables{"r1": {
		Players: map[string]*rtPlayer{
			"Ann": {Name: "Ann", Class: "Mage", Spec: "Mage-Frost", ActiveMs: 300_000, Taken: map[int]*rtAbility{7: {Name: "Debris", Total: 900}}},
			"Bo":  {Name: "Bo", Class: "Priest", Spec: "Priest-Holy", ActiveMs: 450_000, Taken: map[int]*rtAbility{}},
		},
		FightPlayers: map[int][]string{1: {"Ann", "Bo"}, 2: {"Ann", "Bo"}},
		Interrupts:   []rtSpell{{ID: 9, Name: "Shriek", ByPlayer: map[string]int{"Ann": 2, "Bo": 1}}},
	}}
	deaths := map[fightKey][]models.WCLDeath{{"r1", 1}: {{PlayerName: "Ann", AtMs: 100_000, AbilityName: "Debris"}}}

	nd := buildPlayerNights(pulls, tables, deaths)
	ann := nd.players["Ann"]
	if ann.PullsPresent != 2 || ann.Deaths != 1 || ann.FirstDeaths != 1 || ann.Role != "dps" {
		t.Fatalf("unexpected Ann %+v", ann)
	}
	// Present 500s, dead for the last 200s of pull 1 -> alive 300s, active 300s.
	if ann.aliveMs() != 300_000 || *ann.activePercent() != 100 {
		t.Errorf("alive %d active %v", ann.aliveMs(), *ann.activePercent())
	}
	if nd.players["Bo"].Role != "healer" || *nd.players["Bo"].activePercent() != 90 {
		t.Errorf("unexpected Bo %+v", nd.players["Bo"])
	}

	r := buildPlayerReview(nd, ann)
	if len(r.Pulls) != 2 || r.Pulls[0].DiedAtSeconds == nil || *r.Pulls[0].DiedAtSeconds != 100 || r.Pulls[1].DiedAtSeconds != nil {
		t.Errorf("pulls %+v", r.Pulls)
	}
	if len(r.DamageTaken) != 1 || r.DamageTaken[0].PerPull != 450 {
		t.Errorf("damage taken %+v", r.DamageTaken)
	}
	if len(r.Interrupts) != 1 || r.Interrupts[0].Yours != 2 || r.Interrupts[0].RaidTotal != 3 {
		t.Errorf("interrupts %+v", r.Interrupts)
	}
}

func TestDamageTakenMedianCountsPlayersWhoAvoidedIt(t *testing.T) {
	mk := func(name string, taken float64) *playerNight {
		p := &playerNight{Name: name, Role: "dps", PullsPresent: 1, Taken: map[int]*rtAbility{}}
		if taken > 0 {
			p.Taken[1] = &rtAbility{Name: "Debris", Total: taken}
		}
		return p
	}
	nd := nightData{players: map[string]*playerNight{
		"A": mk("A", 1000), "B": mk("B", 0), "C": mk("C", 0), "D": mk("D", 100),
	}}
	r := buildPlayerReview(nd, nd.players["A"])
	if r.DamageTaken[0].RoleMedian != 50 || r.DamageTaken[0].RolePlayers != 4 {
		t.Errorf("want median 50 over 4 players, got %+v", r.DamageTaken[0])
	}
}
