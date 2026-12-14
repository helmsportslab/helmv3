# P011 — Changelog

## 2026-12-12 — Rounds: flat marks, plain heads (#2917 #2923 #2925 #2930)

```text
Design package: none (DESIGN_LANGUAGE laws 3-6, §3, §4, §10; issues #2917, #2923, #2925, #2930)
PR/commit:      agent/ch-round-review
Contract IDs:   none
Actions:        none
Data impact:    none (presentation and copy only)
Held items:     #2924 (green stage and plate, option F inside zones): the stage, the plate and the
                approved green card title bars are unchanged
```

- **Scorecard (#2917).** The two nines under the Scorecard's green title bar are
  ivory paper:
  `--ch-bg-subtle` cells in the primary ink, Tot on the inset fill, the selected
  hole ringed. No
  green gradient board. The phone hero stays the one green card, flat (no sky
  light, no lit rim).
- **Rounds and Team rounds desk rows (#2917).** Out, In and Tot are plain
  figures in the row, the
  total heavier; no green board and no ivory plates.
- **Marks (#2923).** The "premium pass" block is gone: fairway and green hits
  are flat gain-fill
  discs (a miss a flat ring), putt columns read the gain, par and amber loss
  fills in both themes,
  strokes-gained bars, the scoring distribution and the costliest-hole numbers
  lose the raised
  elevation, and the approach figures are solid ink. The big zone figure is
  solid ink too.
- **Zone heads (#2925).** No numbered coin, no gold dash under the title, no
  gold stripe on the
  edge; every zone is one paper, separated by a hairline.
- **Copy (#2930).** The zones read title, figure, chart: no definition
  paragraphs except "Against the
  Tour baseline" on strokes gained, no "Pick a hole" hints, and the legend prose
  became legend rows
  (Hit, Missed, Doesn't apply; the putt split carries its swatches). "greens in
  regulation" opens
  its definition as a term.
- Tests: `styles/__tests__/round-review-flat.test.ts`,
  `screens/rounds/__tests__/review-copy.test.tsx`.
