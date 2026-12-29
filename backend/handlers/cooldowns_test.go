package handlers

import (
	"testing"
	"time"

	"krankenprep/models"
)

func TestCooldownListIsConsistent(t *testing.T) {
	if len(specCooldowns) != 40 {
		t.Errorf("specs = %d, want 40", len(specCooldowns))
	}
	for spec, spells := range specCooldowns {
		seen := map[int]bool{}
		hasDefensive := false
		for _, s := range spells {
			if s.ID == 0 || s.Name == "" || s.Icon == "" || (s.Kind != cdMajor && s.Kind != cdDefensive) {
				t.Errorf("%s: incomplete spell %+v", spec, s)
			}
			if seen[s.ID] {
				t.Errorf("%s: %d listed twice", spec, s.ID)
			}
			seen[s.ID] = true
			hasDefensive = hasDefensive || s.Kind == cdDefensive
		}
		if !hasDefensive {
			t.Errorf("%s: no defensives", spec)
		}
	}
	// A variant must not be some other listed spell.
	for _, spells := range specCooldowns {
		for _, s := range spells {
			for _, v := range s.Variants {
				if canonicalCooldown[v] != s.ID {
					t.Errorf("variant %d of %d maps to %d", v, s.ID, canonicalCooldown[v])
				}
			}
		}
	}
}

func TestEffectiveCooldownUsesTypicalShortestGap(t *testing.T) {
	s := cooldownSpell{ID: 1, BaseCooldownSec: 120, Charges: 1}
	bench := []map[int][]int64{
		{1: {0, 61_000, 125_000}}, // shortest 61s (talented)
		{1: {5_000, 65_000}},      // 60s
		{1: {0, 90_000}},          // 90s
		{1: {10_000}},             // cast once: no gap
	}
	ms, src := effectiveCooldownMs(s, bench)
	if ms != 61_000 || src != "top_logs" {
		t.Errorf("got %d %s, want 61000 top_logs", ms, src)
	}
	// Never longer than the base cooldown.
	if ms, _ := effectiveCooldownMs(s, []map[int][]int64{{1: {0, 200_000}}, {1: {0, 300_000}}}); ms != 120_000 {
		t.Errorf("capped = %d", ms)
	}
	// Too little data, or charges: base.
	if ms, src := effectiveCooldownMs(s, bench[:1]); ms != 120_000 || src != "base" {
		t.Errorf("one player: %d %s", ms, src)
	}
	if _, src := effectiveCooldownMs(cooldownSpell{ID: 1, BaseCooldownSec: 60, Charges: 2}, bench); src != "base" {
		t.Errorf("charges: %s", src)
	}
}

func TestPossibleUsesAndReadyAt(t *testing.T) {
	if got := possibleUses(250_000, 120_000, 1); got != 3 { // 0s, 120s, 240s
		t.Errorf("possible = %d, want 3", got)
	}
	if got := possibleUses(100_000, 60_000, 2); got != 3 {
		t.Errorf("with charges = %d, want 3", got)
	}
	casts := []int64{10_000, 100_000}
	if readyAt(casts, 150_000, 120_000, 1) {
		t.Error("cast 50s before a 120s cooldown: not ready")
	}
	if !readyAt(casts, 230_000, 120_000, 1) {
		t.Error("cast 130s before: ready")
	}
	if !readyAt(casts, 150_000, 120_000, 2) {
		t.Error("one of two charges left: ready")
	}
	if !readyAt(nil, 5_000, 120_000, 1) {
		t.Error("never cast: ready")
	}
}

func TestBuildCooldownReview(t *testing.T) {
	start := time.Date(2026, 12, 1, 20, 0, 0, 0, time.UTC)
	mk := func(id int, durS int, kill bool) models.WCLFight {
		return models.WCLFight{
			ReportCode: "abc", FightID: id, EncounterID: 3455, Difficulty: 5, Kill: kill, FightPercentage: 40,
			StartAt: start, EndAt: start.Add(time.Duration(durS) * time.Second),
		}
	}
	pulls := []reviewPull{
		{fight: mk(1, 200, false), number: 1},
		{fight: mk(2, 300, false), number: 2}, // sat out
		{fight: mk(3, 250, true), number: 3},
	}
	nd := nightData{
		tables: map[string]*reportTables{"abc": {FightPlayers: map[int][]string{
			1: {"Krank", "Other"}, 2: {"Other"}, 3: {"krank"},
		}}},
		deaths: map[fightKey][]reviewDeath{
			{"abc", 1}: {{Player: "Krank", AtSeconds: 150}, {Player: "Krank", AtSeconds: 190}},
		},
	}
	// Arcane: Arcane Surge (major) and Ice Cold (defensive, Ice Block as a variant).
	casts := map[string]*reportCasts{"abc": {Fights: map[int]map[string][]castAt{
		1: {"Krank": {{365350, 5_000}, {414658, 100_000}}},
		3: {"Krank": {{365350, 3_000}, {365350, 95_000}}},
	}}}
	r := buildCooldownReview("Mage-Arcane", pulls, casts, nd, "Krank", nil)
	if !r.Supported || len(r.Pulls) != 2 || r.Pulls[0].Number != 1 || r.Pulls[1].Number != 3 {
		t.Fatalf("pulls = %+v", r.Pulls)
	}
	p1 := r.Pulls[0]
	if p1.DiedAtSeconds == nil || *p1.DiedAtSeconds != 150 {
		t.Fatalf("died at %v, want first death 150", p1.DiedAtSeconds)
	}
	// Alive 150s on a 90s cooldown: 2 possible, 1 used.
	if u := p1.Uses[365350]; u.Used != 1 || u.Possible != 2 {
		t.Errorf("surge uses %+v", u)
	}
	// Ice Cold used at 100s, died at 150s: still on cooldown. Mirror Image
	// was never pressed, so it was ready.
	ready := map[int]bool{}
	for _, id := range p1.ReadyAtDeath {
		ready[id] = true
	}
	if ready[414658] || !ready[55342] || ready[365350] {
		t.Errorf("ready at death %v", p1.ReadyAtDeath)
	}
	if r.Pulls[1].DiedAtSeconds != nil || len(r.Pulls[1].ReadyAtDeath) != 0 || r.Pulls[1].Casts[365350][1] != 95 {
		t.Errorf("kill pull %+v", r.Pulls[1])
	}
	if r.Benchmark != nil {
		t.Errorf("no benchmark loaded, got %+v", r.Benchmark)
	}

	// Unknown spec: nothing to show, but no crash.
	if r := buildCooldownReview("Mage", pulls, casts, nd, "Krank", nil); r.Supported || len(r.Spells) != 0 {
		t.Errorf("unsupported spec: %+v", r)
	}
}
