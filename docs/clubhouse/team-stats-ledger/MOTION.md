# Motion

The owner chose this motion for the ledger's first view (2026-12-13): a cascade
of cards, figures that count up,
the trend line drawing, the ring filling, and bars growing from the Tour line.
The repo's motion rules do not allow
count-ups and draws today, so the ledger needs a named exception (below).

All on the iOS curve (`--ch-ease-ios`). Times are delay / duration in ms. It
plays once, on the first view of a
window; switching the window or returning to the page does not replay it.

| What | Delay | Duration |
| --- | --- | --- |
| Cards rise (card `i`) | 60 + i × 40 | 460 |
| Count-up of figures | 120 | 520 |
| Trend line draw | 180 | 520 |
| Ring fill | 300 | 360 |
| Ledger bars grow from the Tour line (bar `j`) | 200 + j × 40 | 360 |
| Heat table rows fade (row `r`) | 380 + r × 40 | 180 |

Event pins fade in after the line has drawn.

## Reduce Motion and Animations off

- **Reduce Motion** (OS setting): one 180 ms fade of the whole body; no rise,
  count, draw, fill or grow.
- **Animations off** (Clubhouse setting): the final frame at once.

## The exception

- `CH_STATS_LEDGER` in `src/clubhouse/lib/motion.ts` holds the timings above.
- `DESIGN_RULES` gets an entry for it: "owner's choice, 2026-12-13". It waits
  for the owner's sign-off
  (OPEN-DECISIONS #4).
- The motion check (`check.mjs`) allows count-ups only in `LedgerHero` and
  `PillarWidget`.
- The motion-gate and motion-durations-pinned tests are updated to name the
  exception, not loosened for anything else.
