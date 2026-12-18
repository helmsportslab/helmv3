<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: matched to the picked design (one PR)

```text
Design package: docs/clubhouse/qualifier-leaderboard (prototype/index.html, ?o=5; SPEC.md corrected against it)
PR/commit:      agent/qualifier-board-v2 (replaces the stack #3045 to #3062 except #3047 and #3049)
Contract IDs:   none new
Actions:        none
Data impact:    none beyond the stack (device-local last-seen mark)
Held items:     golf_qualifier_view_marks migration (held, not applied)
```

### Changed (flag `clubhouse_qualifier_board_v2` on, coach, phone)

- The header is an edge-to-edge forest band (`#0b3a25` to `#0d4229`, the same in dark) that continues the top bar. The ivory sheet overlaps it by 12 pt with a 22 pt radius. No rounded card, no lip.
- Pill 28 pt solid mint (brass when final), title 31, dates 14.5, fact tiles icons users, calendar, star. "Made the team" count is of entrants.
- Page order: band, Manage selections, Leaderboard, widgets, race plot, Insights, zones. The sheet is the ivory gradient (dark `#1b201c` to `#151a16`).
- Bubble is amber, not brass. Player card 72 pt with a 34 pt badge, name 17/600. Widgets 96 pt minimum, value 26/700. Race plot 122 pt, dots on the bottom lane.

### Hidden behind the flag

- Selections block, "Players on the course", Pairings, "Course per round" and Scoring rules. The board caption (count-best and tie rules) stays.

### Not changed

- Flag off: screen unchanged. Desktop: `StandingsSpread`, `<main>` identical with the flag on and off.
