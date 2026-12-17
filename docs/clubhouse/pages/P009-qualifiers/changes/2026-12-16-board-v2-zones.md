# P009 — Changelog

## 2026-12-16 — Qualifier board v2: zones, cut lines, player cards (PR 3 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race, owner pick 2026-12-16)
PR/commit:      agent/qualifier-board-v2-3-cards
Contract IDs:   none new
Actions:        none (a card opens the player's rounds sheet, as a row does)
Data impact:    none
Held items:     golf_qualifier_view_marks migration (Open decision 1)
```

### Added

- `board-v2/BoardV2Zones.tsx`: with `clubhouse_qualifier_board_v2` on, the
  coach's phone draws the field in zones (Inside the line, Bubble, Outside,
  Yet to post; Made the team and Missed once closed), a dashed cut line
  between the zones that count, a card for each scored player and small
  chips for players who have not posted or are out of the field.
- A card shows the position badge by zone (leader brass, "T" for a tie), the
  name, round dots and "2 of 3 · Junior", or "R2 -1 thru 12" while the player
  is on the course, the to par and the gap to the line.
- Rank slide, the rank chip and the cross wash, and the coach's hold-to-peek
  all carry over to the new cards.

### Changed

- `QualifierDetailPhone`'s board takes `v2` and the live lanes; flag off it
  draws today's rows unchanged.

### Not yet

- The fold under a card (PR 4), the insights card (PR 5), empty, loading,
  error and offline (PR 6), motion (PR 7), and the "New" tag (PR 8).

### Why

- Build plan step 3 (`BUILD.md`), SPEC sections 6, 7 and 9.
