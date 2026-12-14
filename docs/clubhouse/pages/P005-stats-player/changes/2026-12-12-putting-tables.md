# P005 — Changelog

## 2026-12-12 — Putting tables: one figure per cell, scroll not clip (#2951)

```text
Design package: Nick, 12 Dec 2026, on #2951:
  "I'd like more contrast or organization.
  Right now it doesn't look great"
PR/commit:      agent/clubhouse-putting-tables
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `stats-redesign.css`: detail tables size from their figures
  (`width: max-content; min-width: 100%`, automatic layout) instead of being
  held to the card, so a wide table scrolls in its `ScrollRegion` rather than
  clipping on a phone. The fixed 33 % row-head column is gone. Detail cells are
  body size at 600 in full ink, not hero figure size.
- `detail.tsx`: a `DataTable` cell can carry a second line (`sub`), drawn in
  footnote ink under the figure.
- `GameMore.tsx`: "Make rate by break and distance" shows the make rate, with
  its putts on the line beneath ("90%" over "20 putts") instead of "90% · 20". A
  rate from fewer than 8 putts is greyed. "All distances" moves to the bottom as
  the total row, under the firmer rule.

### Why

- On a 402 pt phone 25 of 55 cells ran into the next column and the Tour table
  lost 73 px of its last column. On desk the table read as a wall of same-weight
  pairs with nothing to separate the rate from its sample.

### Verification

- `stats-parity` tests (updated for the two-line cell),
  `npm run clubhouse:check`, `npm run clubhouse:css`. No browser pass in this
  workspace; pictures to follow on the PR.
