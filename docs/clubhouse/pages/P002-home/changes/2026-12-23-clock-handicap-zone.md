# P002 — Changelog

## 2026-12-23 — Home follows three of Settings' own rules

```text
Design package: none (root causes SET-C27, SET-C36, SET-C37, Home's parts)
PR/commit:      see the PR that carries it
Contract IDs:   none
Actions:        none
Data impact:    What's new reads the zone from golf_team_settings, not
                golf_teams; no new query on Home, no write
Held items:     none
```

### Changed

- Today's plan follows the 12 or 24 hour choice: the big time, the strip's two
  ends and its middle. It said 3:30 PM to a person who chose 15:30.
- A player's handicap of 0 with no index behind it reads as not set, by the same
  rule as the roster, Stats and Settings (`displayHandicap`). An index of 0 stays.
- What's new writes its times in the zone Settings saves. It read an older copy
  that nothing writes, so every team was on Eastern time. A failed read still
  falls back to the viewer's own zone.

### Verified

- `rd002-parts.test.tsx`, `player-home.test.tsx`,
  `whats-new-team-lookup.test.ts`, `time-of-day-follows-the-clock.test.ts` and
  `one-team-zone.test.ts`, whose waiting lists no longer hold Home's files.
