# P009 — Changelog

## 2026-12-16 — Qualifier board v2: pure derivations and the flag (PR 1 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, owner pick 2026-12-16)
PR/commit:      agent/qualifier-board-v2-1-derivations
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- `board-v2/derive.ts`: zones, cut lines, the gap under a card, round dots,
  the fold's rows and stats, the three widgets, insights and the race plot, as
  pure functions of the board `buildBoard` makes. Nothing draws them yet.
- Flag `clubhouse_qualifier_board_v2` in `config/feature-flags.yml`, off in
  every environment.

### Why

- Build plan step 1 (`BUILD.md`): the numbers and sentences are tested before
  any screen uses them. With the flag off nothing on the page changes.
