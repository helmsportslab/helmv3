<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: the flag is removed, the coach's phone board is the page

```text
Design package: docs/clubhouse/qualifier-leaderboard (owner rule, 17 Dec 2026: no feature flags on redesigns)
PR/commit:      agent/qualifier-board-v2-unflag
Contract IDs:   none new
Actions:        none
Data impact:    none (the device-local last-seen mark and its cookie hint are unchanged)
Held items:     golf_qualifier_view_marks migration (held, not applied)
```

### Changed

- A coach on a phone now gets the Zones + Race board on every qualifier. `clubhouse_qualifier_board_v2` is gone from `config/feature-flags.yml` and the generated registry, and the route and the loading skeleton no longer read it.
- Pairings, Course per round, Scoring rules, Players on the course and the Selections block are no longer on a coach's phone (the design replaces them; "Manage selections" stays). They are unchanged on desktop and on a player's page.

### Not changed

- A player's page and the desktop `StandingsSpread` page. The design is the coach's phone board, so those are today's pages.
