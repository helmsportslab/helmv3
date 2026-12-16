# P005 — Changelog

## 2026-12-16 — player figures count, scoring trend draws

```text
Design package: none (owner decision, DESIGN_RULES.md, the eighth)
PR/commit: agent/premium-stats
Contract IDs: CH-1606 (changed)
Actions: none
Data impact: none
Held items: device feel unverified
```

### Changed

- The player's scoring average and SG total count once per session on the first
  view; the SG total keeps its DigitRoll for later changes.
- The scoring trend (ScoringFeatureChart), the score ribbon, the SG trend and
  the desk trends (RoundTrend) draw in once per session.
- Summary cards scale to 0.98 when pressed (CH-1606 changed).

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
