# P009 — Changelog

## 2026-12-16 — Qualifier board v2: "Pace to the line" plot (PR 5b of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, owner pick 2026-12-16)
PR/commit:      agent/qualifier-board-v2-5b-race
Contract IDs:   none new
Actions:        none (a read-only plot)
Data impact:    none (derived from the board and the live lanes already loaded)
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- A "Pace to the line" card: each scored player as an initials dot on an
  average-to-par-a-round axis (E at 0, from -2 to +8). Inside the line is
  forest, the bubble is brass, outside is outlined. A dashed brass line marks
  the score line and the area past the travel cut is shaded.
- A player on the course now wears a mint dot. Dots that would overlap stack
  into lanes so every set of initials stays readable.
- A hidden list carries the same figures for a screen reader.
- Hidden until two players have posted.

### Changed

- The board v2 section order is now header, highlights, pace plot, insights,
  zones.

### Not yet

- Empty, loading, error and offline (PR 6), motion (PR 7), and the "New" tag
  (PR 8).

### Why

- SPEC section 4. `BUILD.md` lists the derivation (`raceOf`) in step 1 but
  does not place the drawing in a step, so it is its own PR.
