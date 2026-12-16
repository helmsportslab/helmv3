# P011 — Changelog

## 2026-12-16 — season figures count on the first view

```text
Design package: none (owner decision, DESIGN_RULES.md, the eighth)
PR/commit: agent/premium-stats
Contract IDs: none
Actions: none
Data impact: none
Held items: device feel unverified
```

### Changed

- The season average, its score to par and the counted rounds count once per
  session on the first view (DigitRoll countIn). A change since the last view
  still rolls when the count does not play.

### Why

- Nick, 2026-12-16, after listing "Animated statistics 9/10", "Physics-based
  motion" and "Materials and lighting": "Alright let's get all the premium shit
  in there". Recorded as the eighth named exception in
  docs/clubhouse/DESIGN_RULES.md.

### Verification

- Unit: ui/__tests__/HeroCount.test.tsx, motion-durations-pinned,
  stats-summary-cards. Evidence: Playwright WebKit 402x874 @3x,
  ~/helm-audit-runs/2026-12-16-premium-stats/. Feel on a real iPhone is
  unverified.
