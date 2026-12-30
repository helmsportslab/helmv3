# P003 — Changelog

## 2026-12-23 — A new player's coming events are one question

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   CH-3012, CH-3503
Actions:        CTL-P003-065, 066
Data impact:    on Add all, one insert of invite rows for that player
Held items:     none
```

### Changed

- When a player joins with the team code, the coach's notice also says how many
  coming events they aren't on, and opens "Add Sam to 14 coming events?".
- Add all puts the player on those events. Not now changes nothing, and the
  player isn't asked about again on that visit.
- Counted: practices, meetings and other team events that haven't started and
  that already invite more than half of the team. One-to-ones, small groups,
  tournaments, trips and events open to the whole team are left out.

### Why

- An event's invite list is written when the coach makes it, so a player who
  joined later was on none of them and nobody was told.

### Verification

- `src/app/golf/actions/__tests__/new-player-events.test.ts`;
  `src/clubhouse/screens/roster/__tests__/new-player-events.test.tsx`;
  `src/app/golf/actions/__tests__/join-tells-that-teams-coaches.test.ts`.
