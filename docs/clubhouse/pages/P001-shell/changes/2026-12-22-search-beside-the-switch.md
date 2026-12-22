# P001 — Changelog

## 2026-12-22 — The search field stands beside CoachHelm's switch

```text
Design package: docs/clubhouse/pages/P001-shell
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- On CoachHelm's desk pages the search field no longer lies on top of the tabs
  (Team and Ask for a coach; Board, Standing, Deep dive, Ask and Development
  for a player). It takes the row after them, as wide as elsewhere while there
  is room, and gives up width first, then its key hint, then its words.
- A coach's page keeps the field centred from a canvas of 1224px, where it
  clears the tabs. Every page without the switch is unchanged, but for the
  practice builder, which has had this since 17 December.
- At 1100px and under a player's page drops the page name from the bar, and at
  920px and under Development is its arrow.

### Why

The field was centred over the bar and CoachHelm's views have stood in the bar
since 13 December, so at common laptop widths it covered part of them.

### Verification

- WebKit at seven widths, as the coach and as a player.
