# Tier sim data update workflow

`tier_sim_entries` (see `backend/models/tier.go`) is populated by hand each
season/tuning-pass — there's no in-app importer. This directory documents
the process used to update it and check what changed before pushing, so it
doesn't need to be reverse-engineered again next time.

## What the two source spreadsheets are

Each update, you receive **two spreadsheets** per armor type (Cloth/Leather/
Mail/Plate), each with the same row set (one row per spec+build):

- **Set 1 — the transition sheet**: 3 comparison groups, columns
  `4p (MID1) | 2p+2p (MID1+MID2) | Raw | %  ‖  2p+2p (MID1+MID2) | 4p (MID2) | Raw | %  ‖  4p (MID1) | 4p (MID2) | Raw | %`.
  Only present for seasons that follow another season in the same expansion
  (nil/not-applicable for an expansion's first season). Maps to:
  - `4p (MID1)` → `score4pc_prev_tier`
  - `2p+2p (MID1+MID2)` → `score2pc_mixed`
  - `4p (MID2)` → `score4pc_new_tier` — **note this is its own sim, run
    under different settings than Set 2's `4p ST` below. It will NOT
    numerically match `score4pc` for the same row** — don't "reconcile"
    them, just store both as given.
- **Set 2 — the current-tier sheet**: same 3-group shape, columns
  `0p ST | 2p ST | Raw | %  ‖  0p ST | 4p ST | Raw | %  ‖  2p ST | 4p ST | Raw | %`.
  Maps to `score0pc` / `score2pc` / `score4pc` respectively.

In both sheets, only the **first column of each group** is new information —
group 2's first column repeats group 1's second column, and group 3 repeats
both. `diff.py` only reads columns 1, 2, and 6 of each row (see its
docstring) and ignores the raw-diff/%-gain columns entirely, since those are
derived and recomputed by the frontend (`TierSimTable.tsx`) at read time.

Rows that are all-zero in both sheets (e.g. Brewmaster Monk historically)
mean that build hasn't been sim'd yet — skip them entirely rather than
writing zeros over real data.

## Comparing a new pull against what's live

1. Save each spreadsheet paste as a plain tab-separated `.txt` file, one
   line per row, in the exact copy-paste form (`Name<TAB><TAB>col1<TAB>col2...`
   — a blank second column between the name and the numbers is fine, the
   parser skips empty cells). See `diff.py`'s docstring for the exact column
   layout it expects.
2. Export the current `tier_sim_entries` rows for the season being compared
   as JSON (array of row objects with `specialization_id`, `build_label`,
   `score0pc`, `score2pc`, `score4pc`, `score4pc_prev_tier`,
   `score2pc_mixed`, `score4pc_new_tier`). A TablePlus "copy as JSON" export
   works; so does:
   ```
   psql "$PROD_CONNECTION_STRING" -c "\copy (SELECT * FROM tier_sim_entries WHERE season_id = <id>) TO STDOUT WITH (FORMAT csv, HEADER)"
   ```
   (adjust to taste — JSON export is just what's checked into this repo's
   `.json` examples aren't, since prod data isn't committed here).
3. Run:
   ```
   python3 diff.py --set1 set1.txt --set2 set2.txt --current tier_sim_entries.json
   ```
   It prints every row that actually changed (old/new/delta), and separately
   flags any row it couldn't match up (new spec/build not yet in
   `spec_id_map.json`, or a row present in the DB but missing from one of
   the sheets).

## `spec_id_map.json`

The sheets name rows like `Aff Wlock Soul Harvester` (abbreviated
spec+class, then build label) while the DB only has `specialization_id` +
`build_label`. This file maps `specialization_id → "<abbrev spec> <abbrev
class>"` so the two can be matched up. **It's keyed to production's spec
IDs specifically** — dev/local DBs seeded from a smaller spec list number
things differently (confirmed the hard way while seeding this same data:
e.g. Devourer DH is spec_id 40 in a freshly-seeded local DB but spec_id 6 in
prod). Don't reuse this file against a non-prod DB without regenerating the
`id` side of it first — see the query in the file's own `_comment`.

## Applying an update once you've reviewed the diff

Same pattern as the original import: `UPDATE`/`UPSERT` into
`tier_sim_entries` by `(season_id, specialization_id, build_label)` for just
the changed rows, then refresh the local markdown snapshot (see
`/Users/krank/Documents/tier_sim_entries/` — outside this repo, kept as a
personal dated-snapshot record, not checked in) to match what's now live.
