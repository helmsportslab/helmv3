# P004 — Changelog

## 2026-12-11 — Set a goal: target aims at the team average, never a college one

```text
Design package: Nick, 11 Dec 2026, owner rule: "No division comparison ever"
PR/commit:      agent/no-division
Contract IDs:   none
Actions:        suggestGoalTarget (anchor 'team' | 'tour'; team_value replaces cohort_value)
Data impact:    none
Held items:     none
```

### Changed

- `GoalSheet.tsx` (shared with P005): the target note says "halfway to the team
  average (x)" where it said "halfway to the college average (x)". The full
  entry is in P005's fragment of the same date.

### Why

- Owner rule, 11 Dec 2026: never compare a player or team against a college
  division, high-school or level average.

### Verification

- `stats-goals` and `goals-suggest-target` tests, `npm run check:changed`,
  `npm run clubhouse:check`.
