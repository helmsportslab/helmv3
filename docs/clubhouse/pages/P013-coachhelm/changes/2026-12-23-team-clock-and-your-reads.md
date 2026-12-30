# P013 — Changelog

## 2026-12-23 — One team clock, and "Your reads"

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   none
Actions:        none new
Data impact:    none
Held items:     none
```

### Changed

- A player's CoachHelm chat reads the team's timezone the same way as every
  other screen. When it can't be read, the chat says so and doesn't guess.
- The player's own CoachHelm page is titled "Your reads". It was "Your week",
  though what it lists isn't limited to a week.

### Verification

- `src/lib/golf/__tests__/one-team-zone.test.ts`;
  `src/lib/coachhelm/v3/chat/__tests__/context-given-user.test.ts`;
  `src/clubhouse/screens/coachhelm/file/__tests__/player-file.test.tsx`.
