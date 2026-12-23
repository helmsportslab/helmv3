# P003 — Changelog

## 2026-12-22 — No team says why, and the team card counts active players

```text
Design package: none
PR/commit:      claude/project-thread-0u7ayp
Contract IDs:   30408 (CH-3308)
Actions:        none
Data impact:    one more read for a player with no team: their own memberships and
                requests
Held items:     none
```

### Changed

- A player with no team read "once your coach approves your request to join",
  whatever the reason. The page now says which it is: waiting on a request,
  marked inactive, taken off the team, or never on one, with the one next step.
  If the reason doesn't load, it says only what is true for all four.
- The coach's team card counted inactive players in its total and class split,
  so a team of 8 with 4 inactive read 12 to the coach and 8 to the players. It
  counts active players for both; the coach's line adds "4 inactive".


### Verification

- `src/clubhouse/__tests__/roster-player.test.tsx` (CH-3308).
- `src/clubhouse/screens/roster/__tests__/team-card-active.test.tsx`.
