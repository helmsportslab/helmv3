# P002 — Changelog

## 2026-12-23 — The loading Home stands where the loaded one will

```text
Design package: none (ALL-C29)
PR/commit:      agent/home-spacing
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- With nobody live, the Live card's empty place no longer leaves a gap above
  Up next (24px on a phone, 16px on a wide screen).
- Each grey bar and block on the loading screen is as tall as the line or part
  it stands for, for a coach and for a player, on a phone and a wide screen.
- The player's loading head on a wide screen is the same card as the loaded
  one.
- On a coach's phone, Team scoring's outline leaves room for its choice of rounds,
  and a coach's older rounds have room for the day and kind under the name.

### Verified

- `src/clubhouse/screens/home/__tests__/skeleton-room.test.tsx`.
- Measured in a local run of the app, coach and player, at 390 and 1440. Every
  card is as tall loading as loaded (Up next on a player's wide screen is 8px
  taller, stretched to the plan beside it), and so is the head.
- What a loading screen can't know still moves the board: the class line, a
  round being played now, and a round waiting to be posted.
