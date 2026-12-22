# Roster and Home — 2026-12-22 — a quiet team is said once

```text
Design package: none
PR/commit:      agent/roster-notes-and-photos
Contract IDs:   none
Actions:        none
Data impact:    none (reads only; no new columns)
Held items:     none
```

### Changed

- When four or more players who can play, and two thirds of them, have gone
  seven days without a scoring round, coach Roster says so once above the list
  in Home's own sentence, and the rows stop repeating it. With fewer quiet
  players each keeps their own note.
- A player whose scoring is worse says that first; a quiet spell no longer
  hides it. The Needs a look card names only a player whose scoring is worse,
  never one who is only quiet.
- The quiet count is of scoring rounds and says "scoring round". A practice
  round played since is named beside it ("Practiced Dec 21") and marked in
  Recent rounds and the peek. What counts as a scoring round is unchanged.
- Home's brief says a quiet team once, then who is slipping.

### Verification

- `src/clubhouse/data/__tests__/roster-team-quiet.test.tsx`, and the Roster and
  Home tests that held the old words.
