# P003 — Changelog

## 2026-12-16 — Desk Roster has one layout, the list (Team view retired)

```text
Design package: issue #2955 (design lead decision, 12 Dec; DESIGN_LANGUAGE §7 people are rows)
PR/commit:      agent/ch-dec12-lanes
Contract IDs:   CH-3603, CH-3802 and 31202 (LAYOUT_REMEMBERED) retired; CH-3602, CH-3809,
                CH-3701, CH-3801, CH-3807, 30101 and 30804 reworded for rows
Actions:        ACT-P003-CHANGE-LAYOUT removed; ACT-P003-PLAYER-VIEW is search and sort
Data impact:    none
Held items:     none
```

### Removed

- Team view on desk, for both roles: the coach's face cards (`Roster.tsx`: the
  76 px coin, form line, figure strip, strokes-gained bar and the haloed status
  dot under All) and the player's face cards (`TeamRoster.tsx`), both layout
  toggles (the coach's `Segmented`, the player's private `.ch-rs-vt`), the
  `ch-roster-view` device key, and the `.ch-rs-faces`, `.ch-rs-face*`,
  `.ch-rs-vt`, `.ch-rs-fig*` rules in `roster.css`. Controls CTL-P003-013 and
  CTL-P003-050 are tombstoned.
- `format.ts`: `rosterStandings` (and `RosterStanding`), `sgBarScale` and
  `sgBarWidth`, whose last callers were the face cards' place line and
  strokes-gained bar, with the tests that covered only them (`sg-bar.test`,
  and the standings cases of `roster-premium.test`; its `earlyNeed` check stays,
  as the phone row still calls it).

### Changed

- A player's desk Roster is the teammates' list (`.ch-rs-list--team`: Player,
  Class, Handicap); a coach's desk is the table it already defaulted to. A
  device that had kept the cards opens on the list.
- `RosterSkeleton.tsx` waits in the shape of the list, not the cards.
- `RosterPeek.tsx`: the peek's coin is on the 64 px step, not 76.

### Verification

- `row-picks.test` (replaces `card-picks-player.test`), `roster.test` › 31202,
  `roster-player.test` › #2955, `roster-skeleton-role.test`, `craft-pass.test`
  and `sg-window-label.test`.
- `/golf/dashboard/roster` signed in on staging, WebKit 390 wide and Chromium
  1440 wide.
