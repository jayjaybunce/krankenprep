package handlers

import (
	"encoding/json"
	"fmt"
	"strings"

	"krankenprep/models"
)

// Phases come from Warcraft Logs' markers, which follow each boss's real
// triggers (timers, health, casts, add deaths). A description only covers
// what the markers get wrong or leave ambiguous. Each one was checked
// against kill logs (December 2026):
//
//   - Nek'zali, Ula'tek, The Coiled Altar: markers match the fight's rules
//     (e.g. Nek'zali's intermission = Ritual of Awakening + 23s; Coiled
//     Altar's Stage Three = end of the 35s Soulbinding cast). No description.
//   - Sszorak, The Lost Explorers, Entombed Sentinels: markers are right but
//     a phase repeats, so its stretches are numbered to tell them apart.
//   - Vashnik, The Twin Fangs, Nymrissa Wavecaller: one phase, no markers.
//   - Kith'ix: not described yet; markers used as they are.
type bossPhaseDesc struct {
	// The whole pull is one phase.
	SinglePhase bool
	// Phase ids (Warcraft Logs') that repeat within a pull; each stretch is
	// numbered in order: "Main (1)", "Main (2)".
	Numbered map[int]bool
	// Short labels by phase id, used instead of "P2"/"Int".
	Short map[int]string
}

// Keyed by Warcraft Logs encounter id.
var bossPhaseDescs = map[uint]bossPhaseDesc{
	3455: {SinglePhase: true}, // Vashnik the Malignant
	3421: {SinglePhase: true}, // The Twin Fangs
	3379: {SinglePhase: true}, // Nymrissa Wavecaller
	// Fixed timers: main 1:40 (Heroic 1:51), Howling Maelstrom 25s.
	3420: { // Sszorak
		Numbered: map[int]bool{1: true, 2: true},
		Short:    map[int]string{1: "Main", 2: "Maelstrom"},
	},
	// Each empowered phase is named after the empowered boss (order is the
	// raid's choice) and lasts 60s; the main phase runs until the next empower.
	3497: { // The Lost Explorers
		Numbered: map[int]bool{1: true},
		Short:    map[int]string{1: "Main", 2: "Iku", 3: "Nama", 4: "Gebbo"},
	},
	// Stage One, Vitriolic Stasis, Stage One, Vitriolic Stasis, Stage One.
	3445: { // Entombed Sentinels
		Numbered: map[int]bool{1: true, 2: true},
	},
}

// Markers this short are artefacts, e.g. Sszorak's 0s "main phase" logged
// when the boss dies during a Maelstrom.
const minPhaseMs = 500

// pullPhase is one stretch of a pull in a single phase.
type pullPhase struct {
	ID           int    // Warcraft Logs phase id, 0 for a single-phase boss
	Occurrence   int    // 1-based count of this id within the pull
	Label        string // short: "P2", "Int", "Main (2)"
	Name         string // full: "Stage Two: Children of the Doomscale"
	Intermission bool
	StartMs      int64 // from the pull's start
	EndMs        int64
}

// Key identifies the same stretch across pulls of one boss.
func (p pullPhase) Key() string { return fmt.Sprintf("%d.%d", p.ID, p.Occurrence) }

// resolvePullPhases splits a pull into its phases. Pulls stored before
// markers were synced get a single stretch for the phase they ended in.
func resolvePullPhases(f models.WCLFight) []pullPhase {
	durMs := f.EndAt.Sub(f.StartAt).Milliseconds()
	desc := bossPhaseDescs[f.EncounterID]
	if desc.SinglePhase {
		return []pullPhase{{Occurrence: 1, StartMs: 0, EndMs: durMs}}
	}

	var markers []models.WCLPhaseMarker
	if len(f.Phases) > 0 {
		_ = json.Unmarshal(f.Phases, &markers)
	}
	if len(markers) == 0 {
		if f.LastPhase == 0 {
			return []pullPhase{{Occurrence: 1, StartMs: 0, EndMs: durMs}}
		}
		// Occurrence unknown; left unnumbered.
		p := pullPhase{
			ID: f.LastPhase, Name: f.LastPhaseName, Intermission: f.LastPhaseIsIntermission,
			StartMs: 0, EndMs: durMs,
		}
		p.Label = shortPhaseLabel(desc, p.ID, p.Name, p.Intermission)
		return []pullPhase{p}
	}

	out := []pullPhase{}
	seen := map[int]int{}
	for i, m := range markers {
		end := durMs
		if i+1 < len(markers) {
			end = min(markers[i+1].StartMs, durMs)
		}
		if end-m.StartMs < minPhaseMs {
			if n := len(out); n > 0 {
				out[n-1].EndMs = end
			}
			continue
		}
		// Consecutive markers for the same phase are one stretch.
		if n := len(out); n > 0 && out[n-1].ID == m.ID {
			out[n-1].EndMs = end
			continue
		}
		seen[m.ID]++
		p := pullPhase{
			ID: m.ID, Occurrence: seen[m.ID], Name: m.Name, Intermission: m.Intermission,
			StartMs: m.StartMs, EndMs: end,
		}
		p.Label = shortPhaseLabel(desc, m.ID, m.Name, m.Intermission)
		if desc.Numbered[m.ID] {
			p.Label = fmt.Sprintf("%s (%d)", p.Label, p.Occurrence)
			if p.Name != "" {
				p.Name = fmt.Sprintf("%s (%d)", p.Name, p.Occurrence)
			}
		}
		out = append(out, p)
	}
	if len(out) == 0 {
		return []pullPhase{{Occurrence: 1, StartMs: 0, EndMs: durMs}}
	}
	out[0].StartMs = 0
	return out
}

// lastPullPhase is the phase a pull ended in.
func lastPullPhase(f models.WCLFight) pullPhase {
	ps := resolvePullPhases(f)
	return ps[len(ps)-1]
}

var stageNumbers = map[string]int{"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6}

// shortPhaseLabel prefers the boss's own short label, then the stage number
// in the name ("Stage Three: …" → "P3"; Warcraft Logs' ids count
// intermissions too), then the id.
func shortPhaseLabel(desc bossPhaseDesc, id int, name string, intermission bool) string {
	if s, ok := desc.Short[id]; ok {
		return s
	}
	if intermission {
		return "Int"
	}
	words := strings.Fields(strings.ToLower(strings.SplitN(name, ":", 2)[0]))
	if len(words) == 2 && (words[0] == "stage" || words[0] == "phase") {
		if n, ok := stageNumbers[words[1]]; ok {
			return fmt.Sprintf("P%d", n)
		}
	}
	if id > 0 {
		return fmt.Sprintf("P%d", id)
	}
	return ""
}
