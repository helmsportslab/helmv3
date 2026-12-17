# P009 — Changelog

## 2026-12-16 — Qualifier board v2: the fold under a card (PR 4 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, owner pick 2026-12-16)
PR/commit:      agent/qualifier-board-v2-4-fold
Contract IDs:   none new
Actions:        card tap folds the round-by-round panel; Scorecards opens the rounds sheet
Data impact:    none (reads the rounds already on the board)
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- A board v2 card is now a toggle (`aria-expanded`, a chevron that turns).
  Opened, it shows "Round by round": a row for every round of the
  qualifier with the day, course and strokes to par, or "Not played yet" for
  an open round, or "On course at 2:10 PM · thru 12" for a live one.
- A "Corrected, was 79" note on a round the coach changed.
- Total, Average and Pace tiles under the rounds (Pace is to par a round).
- A Scorecards button inside the fold that opens the player's rounds sheet,
  so the scorecards stay one tap away.

### Changed

- A card tap used to open the rounds sheet. It now folds the card, and the
  sheet opens from Scorecards. Flag off, a row still opens the sheet.
- The fold is closed with `inert`, so a closed card never traps focus. The
  height snaps (the repo does not animate layout) and the panel fades and
  slides in; reduced motion turns the fade and the chevron turn off.

### Not yet

- The insights card (PR 5), empty, loading, error and offline (PR 6),
  motion (PR 7), and the "New" tag (PR 8).

### Why

- Build plan step 4 (`BUILD.md`), SPEC section 8.
