<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: appears all at once, existing corner steps

```text
Design package: docs/clubhouse/qualifier-leaderboard (MOTION.md, SPEC.md updated)
PR/commit:      agent/qualifier-board-v2-polish
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     golf_qualifier_view_marks migration (held, not applied)
```

### Changed (flag `clubhouse_qualifier_board_v2` on, coach, phone)

- The first-paint entrance is gone: no ring draw, widget or card rise, race-dot slide or round-dot pop on open. The board is on screen whole on its first frame (owner, 17 Dec 2026; `src/clubhouse/AGENTS.md`). A change the coach is watching (a new round while the board is open, or one since the last look) still moves.
- The corner sizes the board added are folded into Clubhouse's steps: fact tiles and the lock row 16 (was 14), the cup tile and fold panel 12 (was 13), the sheet 20 (was 22).

### Not changed

- Flag off: screen unchanged. Desktop unchanged. No data written, no migration.
