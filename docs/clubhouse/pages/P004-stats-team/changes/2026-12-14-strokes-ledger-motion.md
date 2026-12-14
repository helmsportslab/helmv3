# P004 — Changelog

## 2026-12-14 — Strokes ledger, part 5: the first view's motion (flag on only)

The owner signed off the ledger's motion on 2026-12-14 (OPEN-DECISIONS 4). With
`clubhouse_team_stats_ledger` on, the ledger plays once per session on its first
view; off (every environment), nothing changes.

```text
Design package: docs/clubhouse/team-stats-ledger (MOTION)
PR/commit: agent/team-stats-ledger-2-ui
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `lib/motion.ts` `CH_STATS_LEDGER`: cards rise 60 + i x 40 over 460 ms; figures
  count 120 / 520; the trend line draws 180 / 520 and its pins fade in at 700;
  the ring fills 300 / 360; the legs' bars grow from the Tour line 200 + j x 40
  / 360; heat rows fade 380 + r x 40 / 180; the iOS curve.
- `screens/stats/ledger/ledger-motion.ts`: the root decides once, before the
  first paint, and runs Web Animations on the marked parts (transform, opacity,
  stroke-dashoffset; fill backwards, so the drawn frame is the final one).
  Reduce Motion: one 180 ms fade of the body. Animations off: the final frame.
- `LedgerFigure` (LedgerHero.tsx) counts in the figure's own format and ends on
  the exact figure; its label is the final figure.
- `scripts/clubhouse/check.mjs` allows the count in `LedgerHero.tsx` and
  `PillarWidget.tsx` alone; `DESIGN_RULES` names the exception (owner's choice,
  2026-12-13, signed off 2026-12-14); motion-gate and motion-durations-pinned
  pin it.
