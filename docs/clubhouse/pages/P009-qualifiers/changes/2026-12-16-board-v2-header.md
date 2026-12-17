# P009 — Changelog

## 2026-12-16 — Qualifier board v2: header band, fact tiles, closed block (PR 2 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, owner pick 2026-12-16)
PR/commit:      agent/qualifier-board-v2-2-header
Contract IDs:   CH-09910, CH-09911 (new); CH-09901 reused for the lock row
Actions:        Reopen (existing qualifiers.reopen write, now behind a confirm sheet)
Data impact:    none
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- `board-v2/BoardV2Head.tsx` and `styles/qualifier-board-v2.css`: the forest
  band (status pill, dates and course, name), four fact tiles (Entrants,
  Rounds each, Spots, Rounds in with its progress ring), and once the
  qualifier is closed the winner, who made the team and the lock row.
- Reopen on the lock row opens a confirm sheet, then runs the page's own
  reopen write. Cancel leaves the qualifier closed.
- The route reads `clubhouse_qualifier_board_v2` (server side) and hands the
  coach's phone `boardV2`; a player never gets it.

### Changed

- With the flag on, the band replaces the head, the closed note and the
  facts on the coach's phone. With it off the page is exactly as before.

### Fixed after WebKit review (2026-12-17)

- At night the band was pale: it used `--ch-forest-800/900`, which are ink
  tokens that turn mint in the dark theme. It now uses `--ch-green-800/900`
  (deep in both themes), as do the ink on its brass and mint fills. Reopen
  and the "Made the team" avatars take `--ch-on-fill-*` / `--ch-green-*` so
  they keep their light-on-dark pairing at night; the Rounds tile's sky icon
  uses `--ch-info-600` in the dark theme.

### Not yet

- Count-up and the pulse's replay belong to PR 7 (motion). The offline pill
  waits for PR 6 (states): the head already takes `offline`.

### Why

- Build plan step 2 (`BUILD.md`), SPEC section 1.
