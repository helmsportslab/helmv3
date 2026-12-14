# CoachHelm — Changelog

## 2026-12-11 — No college, division or level comparison on CoachHelm

```text
Design package: Nick, 11 Dec 2026, owner rule: "No division comparison ever"
PR/commit:      agent/no-division
Contract IDs:   none
Actions:        none
Data impact:    none (stops writing standing.level_* into new reads' evidence; no column dropped)
Held items:     none
```

### Changed

- Ask's "What CoachHelm can see" list: "Benchmarks and golf knowledge" names the
  Tour's figures, no longer "the Tour, college and high-school averages".
- A coach's "Why do you think so?" lines and the support range: a read whose
  stored support test was run against the college cohort no longer says
  "Compared with: Players at the same level" or its "Somewhere between … than
  the comparison" range (`data/coachhelm-engine-shape.ts`).
- The engine (`lib/coachhelm/v3/support/candidate.ts`) no longer tests a read
  against the college cohort, and new reads' evidence
  (`engine/generator-base.ts`) no longer carries the cohort's average, count or
  percentile.

### Why

- Owner rule, 11 Dec 2026: never compare a player or team against a college
  division, high-school or level average. Team and Tour comparisons stay.

### Verification

- `coachhelm-engine`, `knows-tone` and support `evaluate` tests,
  `npm run check:changed`, `npm run clubhouse:check`, and a Playwright WebKit
  pass at iPhone width.
