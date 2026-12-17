<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: first paint, new-round replay, reduced motion (PR 7 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, MOTION.md)
PR/commit:      agent/qualifier-board-v2-7-motion
Contract IDs:   none new
Actions:        none
Data impact:    none (motion over the board already drawn)
Held items:     Open decision 4 (motion sign-off); golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- First paint, once per qualifier per session and never over a page the
  server drew: the Rounds-in ring draws, the widgets rise, the race dots
  slide in from the axis's left end, the insights rise, zone heads and
  cards rise in a cascade (at most 12 steps), and the filled round dots pop.
- A re-read that moved the board: the cards slide from where they were
  drawn (FLIP), climbers with a lift (scale and a lift shadow), the others
  without; a newly scored card enters from below; the race dots and the
  ring glide to their new values; each new round's dot pops and its card's
  tint flashes once. The rank chip keeps its 1.5 s moment, then stays as a
  quiet chip for the visit.
- Card press: scale 0.98 over the press beat.

### Changed

- The v2 cards no longer sit in a view-transition boundary (RankSlot): they
  move by the FLIP above, on useRankSlide's same gate (not while scrolling,
  under a sheet, or with reduced motion), and rankMovers still decides who
  moves.

### Reduced motion

- Reduce Motion and Animations off: nothing moves; values and order are
  final. Rank chips and quiet chips still show who moved.

### Not built (Open decision 4 defaults)

- No fact-tile count-up (a count is a named figure, `ui/HeroCount.tsx`).
- No springy overshoot: the motion gate allows no overshooting curve, so
  those beats ride the iOS curve.
- No looping pulse or empty-state bob; the skeleton stays the repo's static
  fill.

### Why

- `BUILD.md` step 7, `MOTION.md`.
