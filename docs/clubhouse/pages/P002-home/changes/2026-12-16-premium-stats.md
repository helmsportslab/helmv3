# P002 — Changelog

## 2026-12-16 — hero figures count, Up next presses

```text
Design package: none (owner decision, DESIGN_RULES.md, the eighth)
PR/commit: agent/premium-stats
Contract IDs: CH-1606 (changed)
Actions: none
Data impact: none
Held items: device feel unverified
```

### Changed

- Home's figures (TeamScoring: average, greens, putts, rounds; PlayerGame:
  scoring average, strokes gained, handicap) count to their value once per
  session on the first view a client renders (CH_HERO_COUNT). The average keeps
  its DigitRoll for later changes.
- Up next (UpNext.tsx) scales to 0.98 under the finger with its green press
  (data-ch-press-scale), changing CH-1606 for this card.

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
