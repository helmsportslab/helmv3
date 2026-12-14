# P005 — Changelog

## 2026-12-11 — Set a goal: target aims at the team average, never a college one

```text
Design package: Nick, 11 Dec 2026, owner rule: "No division comparison ever"
PR/commit:      agent/no-division
Contract IDs:   none
Actions:        suggestGoalTarget (src/app/golf/actions/v3/goals.ts): response field cohort_value is now team_value, anchor 'cohort' is now 'team'
Data impact:    none (reads golf_player_standing.team_avg/team_n instead of level_avg/level_n; no column dropped)
Held items:     none
```

### Changed

- `GoalSheet.tsx`: the target note says "halfway to the team average (x)" where
  it said "halfway to the college average (x)". A player at or past the team
  average is still aimed halfway to the Tour.
- `suggestGoalTarget` anchors to the team's average (team of 5 or more), then
  the Tour. It never reads the college/division cohort.
- CoachHelm's suggested goals (`lib/coachhelm/v3/goals/suggestion-writer.ts`,
  shown in the player's suggested goals) rank by the player's team percentile
  and aim halfway to the team average, where they used the college cohort.

### Why

- Owner rule, 11 Dec 2026: never compare a player or team against a college
  division, high-school or level average. Team and Tour comparisons stay.

### Verification

- `stats-goals`, `goals-suggest-target` and `suggestion-writer` tests,
  `npm run check:changed`, `npm run clubhouse:check`, and a Playwright WebKit
  pass at iPhone width.
