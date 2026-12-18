# P010 — Changelog

## 2026-12-17 — Team Hub reads its recent rounds (RD-003, PR 1 of 4)

The Team Hub redesign (option C, Score slips) draws a Recent rounds tile and
workspace from real rounds. This change adds only the read and its sample data;
nothing on the page changes yet (the tile board lands in PR 2).

```text
Design package: RD-003 Build: Team hub (option C, Score slips)
PR/commit: claude/rd-003-team-hub
Contract IDs: none new
Actions: none
Data impact: loadTeamHub gains `rounds` (three reads, no RPC, no migration)
Held items: none
```

### Changed

- `data/hub-rounds.ts` `loadHubRounds`: the newest 20 completed, non-test
  `golf_rounds` (a coach reads the active roster, chunked; a player reads their
  own); one `player_id` column since the season start (its length is the head
  line's total, grouped it is each slip's Posted); `golf_holes`
  `(round_id, hole_number, gir)` for those rounds, which draw the greens strip.
  The strip is placed by hole number (a hole with no row keeps its own
  place). A stored total that has drifted from the nines is corrected with
  `withCanonicalRoundTotal`, as on the Rounds page. A round with no hole rows
  is posted as a total (strip null). Any failed read is `rounds.error`, never
  an empty list.
- `data/hub-rounds-shape.ts`: `ChHubRounds`, `ChHubRound` and the pure steps.
- `data/hub.ts`: `ChTeamHub.rounds`, started beside the pulse read.
- Preview: `?state=one | roundsfail | long` on `hub` and `hub-player`, and
  `?state=partial` for the player; rounds in every fixture.

### Verification

- Unit: `data/__tests__/hub-rounds.test.ts`.
- RLS: `golf_holes_select` reads through `golf_readable_round_ids()`, which
  includes every round of a team the coach staffs, so a coach reads teammates'
  holes under the same rule as `golf_rounds`. Checked on staging by reading the
  policy and the function; no migration.
