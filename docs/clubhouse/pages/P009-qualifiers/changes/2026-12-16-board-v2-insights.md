# P009 — Changelog

## 2026-12-16 — Qualifier board v2: widgets and the Insights card (PR 5 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, owner pick 2026-12-16)
PR/commit:      agent/qualifier-board-v2-5-insights
Contract IDs:   none new
Actions:        Insights header toggles the folded sentences
Data impact:    none (derived from the board and the live lanes already loaded)
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- Three highlight tiles under the header once two players have a completed
  round. Live: On course, Low round, Biggest climb. Closed: Won by, Low round,
  Improved.
- An Insights card: a count badge, the first sentence always shown, and the
  rest folded under "N more" (or "Show less"). A lone sentence has no toggle.
  Sentences: who won and by how much, how many are on the course, the biggest
  climb and drop in places, the first round in, and everyone has posted.
- The card's open state is kept for the qualifier while the page lives (not
  across a reload, not for another qualifier).

### Changed

- The board v2 section order is now header, highlights, insights, zones.

### Not yet

- The "Pace to the line" plot, empty, loading, error and offline (PR 6),
  motion (PR 7), and the "New" tag (PR 8).

### Why

- Build plan step 5 (`BUILD.md`), SPEC sections 3 and 5.
