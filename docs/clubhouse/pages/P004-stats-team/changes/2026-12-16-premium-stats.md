# P004 — Changelog

## 2026-12-16 — team figure counts, trends draw in

```text
Design package: none (owner decision, DESIGN_RULES.md, the eighth)
PR/commit: agent/premium-stats
Contract IDs: CH-1606 (changed)
Actions: none
Data impact: none
Held items: device feel unverified
```

### Changed

- The team scoring average (the Overview card, the desk tape) counts once per
  session on the first view; its DigitRoll still rolls later changes.
- The team trends draw in once per session: the round-day ribbon on the scoring
  detail, the SG small multiples, the trend line (CH_LINE_DRAW). The par bars
  grow from par on the first view (useFirstViewGrow).
- Summary cards scale to 0.98 when pressed (CH-1606 changed); a press on the
  scoring chart scrubs and never presses the card.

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
