# P002 Home — 2026-12-22 — a quiet team is said once

```text
Design package: none
PR/commit:      agent/roster-notes-and-photos
Contract IDs:   none
Actions:        none
Data impact:    none (reads only)
Held items:     none
```

### Changed

- The brief's line for a quiet team now comes from one shared test, which Roster
  uses too: four or more quiet players, and two thirds of those who can play.
- After that line the brief names who is slipping. The quiet count says "scoring
  round", which is what it always counted.

### Verification

- `src/clubhouse/screens/home/__tests__/quiet-unposted.test.ts`,
  `src/clubhouse/screens/home/__tests__/subline-ties.test.ts`,
  `src/clubhouse/data/__tests__/roster-team-quiet.test.tsx`.
