#!/usr/bin/env python3
"""Diffs a new pair of tier-sim spreadsheet pastes against the tier_sim_entries
rows currently in the DB, so you can see exactly what changed before pushing
an update. See README.md in this directory for the full workflow.

Usage:

    python3 diff.py --set1 /path/to/set1.txt --set2 /path/to/set2.txt \
        --current /path/to/tier_sim_entries.json

--set1/--set2 are tab-separated text files, one line per spec/build row,
pasted directly from the two source spreadsheets (see README.md for the
expected column layout). --current is a JSON export of the tier_sim_entries
table (array of row objects) for the season being compared.

Prints every row whose set1-derived (score4pc_prev_tier, score2pc_mixed,
score4pc_new_tier) or set2-derived (score0pc, score2pc, score4pc) values
differ from --current, with old/new/delta for each.
"""
import argparse
import json
import os

DEFAULT_SPEC_MAP_PATH = os.path.join(os.path.dirname(__file__), "spec_id_map.json")


def load_spec_map(path):
    with open(path) as f:
        raw = json.load(f)
    return {int(k): v for k, v in raw.items() if not k.startswith("_")}


def parse_sheet(path):
    """Returns {row_name: (a1, b1, b2)} where a1/b1 are the sheet's first
    comparison group's two columns and b2 is the second group's second
    column — i.e. for a Set 1 (transition) row this is
    (4pc-prev-tier, 2pc-mixed, 4pc-new-tier), and for a Set 2 (current-tier)
    row this is (0pc, 2pc, 4pc). The sheet's 3rd/4th column of each group
    (raw diff / % gain) are derived figures and intentionally ignored."""
    out = {}
    with open(path) as f:
        for line in f:
            line = line.rstrip("\n")
            if not line.strip():
                continue
            parts = line.split("\t")
            name = parts[0].strip()
            nums = [p.strip().replace(",", "").replace("%", "") for p in parts[1:] if p.strip() != ""]
            vals = [float(x) for x in nums]
            # Column layout per row: a1 b1 raw1 pct1 a2 b2 raw2 pct2 a3 b3 raw3 pct3
            # (3 comparison groups of 4 columns each — see README.md).
            out[name] = (vals[0], vals[1], vals[5])
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--set1", required=True, help="tab-separated paste of the transition spreadsheet")
    ap.add_argument("--set2", required=True, help="tab-separated paste of the current-tier spreadsheet")
    ap.add_argument("--current", required=True, help="JSON export of tier_sim_entries for the season being compared")
    ap.add_argument("--spec-map", default=DEFAULT_SPEC_MAP_PATH, help="path to spec_id_map.json (default: this directory's copy)")
    args = ap.parse_args()

    label_prefix = load_spec_map(args.spec_map)
    set1 = parse_sheet(args.set1)
    set2 = parse_sheet(args.set2)

    with open(args.current) as f:
        entries = json.load(f)

    changes, missing = [], []
    for e in entries:
        spec_id = e["specialization_id"]
        build = e["build_label"]
        prefix = label_prefix.get(spec_id)
        if prefix is None:
            missing.append(f"spec_id={spec_id} build={build!r}: no entry in spec_id_map.json")
            continue
        key = f"{prefix} {build}"

        old_set1 = (e["score4pc_prev_tier"], e["score2pc_mixed"], e["score4pc_new_tier"])
        old_set2 = (e["score0pc"], e["score2pc"], e["score4pc"])

        new1, new2 = set1.get(key), set2.get(key)
        if new1 is None:
            missing.append(f"{key!r}: not found in --set1 (all-zero/unsimmed rows like Brewmaster Monk are expected to be missing from the DB entirely, not just this file)")
            continue
        if new2 is None:
            missing.append(f"{key!r}: not found in --set2")
            continue

        row_changes = {}
        if None not in old_set1 and tuple(old_set1) != new1:
            row_changes["set1 (4pc-prev / 2pc-mixed / 4pc-new)"] = (old_set1, new1)
        if tuple(old_set2) != new2:
            row_changes["set2 (0pc / 2pc / 4pc)"] = (old_set2, new2)
        if row_changes:
            changes.append((key, spec_id, row_changes))

    print(f"Rows checked: {len(entries)}  |  Unmapped/unmatched: {len(missing)}  |  Changed: {len(changes)}\n")
    for m in missing:
        print(f"  SKIPPED: {m}")
    if missing:
        print()

    for key, spec_id, row_changes in changes:
        print(f"=== {key} (spec_id={spec_id}) ===")
        for label, (old, new) in row_changes.items():
            delta = tuple(round(n - o, 2) for o, n in zip(old, new))
            print(f"  {label}")
            print(f"    old: {old}")
            print(f"    new: {new}")
            print(f"    Δ:   {delta}")
        print()


if __name__ == "__main__":
    main()
