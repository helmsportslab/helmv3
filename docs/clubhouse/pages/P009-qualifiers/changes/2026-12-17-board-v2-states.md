<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: empty, first round, loading, error, offline (PR 6 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, STATES.md)
PR/commit:      agent/qualifier-board-v2-6-states
Contract IDs:   none new (CH-09304, CH-09203, CH-09204 reused)
Actions:        none new (Try again is the existing refresh)
Data impact:    none (the loader's own answers and the browser's online state)
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- Empty: "Awaiting first round" with "{n} players entered. Standings appear
  once a player submits a round.", then every entrant as a chip under
  Entered.
- First round: the one player's card opens on that visit; no widgets or pace
  plot; everyone else under Yet to post; the insight names the first round.
- Loading: with the flag on, the route skeleton draws the Zones + Race shape
  on a coach's phone (band, four tiles, three widgets, the pace card and five
  cards). A player's phone keeps today's skeleton. Static fill, no spinner.
- Offline (Open decision 5, defaulted to the browser's online state beside
  the feed's): the pill says Offline, the head says "Offline · from {t}", a
  banner says the board is from {t}, the board freezes, and a live line says
  "On course at {t}". Back online, the page re-reads and the feed reopens.

### Changed

- Error keeps today's cards and copy ("Scores didn’t load", "The field
  didn’t load", Try again) inside the v2 panel, with no feed in the head.

### Not yet

- Motion (PR 7) and the "New" tag and banner (PR 8).

### Why

- `BUILD.md` step 6, `STATES.md`.
