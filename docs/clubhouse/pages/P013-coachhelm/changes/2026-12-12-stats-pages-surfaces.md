# CoachHelm — Changelog

## 2026-12-12 — Plan format's sheet is paper; stats pages on cards

```text
Design package: Clubhouse fixes, lane ch-stats-pages (#2897 to #2902)
PR/commit: agent/ch-stats-pages
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- Practice › Plan format (#2897): the practice sheet drawn while CoachHelm
  reads an upload, and the file thumbnail in the upload sheet, are paper: a 4px
  sheet corner and 2px parts in place of the pill radius, nothing crossing the
  sheet's edge, the table framed by a 1px ring, and the paper, ink, rules and
  fills from the new `--ch-sample-*` tokens, so the sheet is not white at night.
- Standing, Deep dive, How you play, Keep reading (#2898): every section is the
  standard card (radius 16, `--ch-card-bg`, the card elevation) on desk and
  phone; the engraved double rule, the flush Ledger strips and the Ledger-ink
  heads are gone from all four sheets. Only the hero stays on the Ledger at
  desk.
- How you play (#2899): the section is one card; each measure is a row (name,
  verdict word right, figure line, the scale) and its whole row opens "How it is
  measured"; no stance pill, no tinted well, no gradient. Two columns at desk.
- Bars (#2900): Standing's Tour rows, How you play's scales, Where strokes go
  and the Team board level bars draw one bar: a square `--ch-chart-track` with
  a square fill in the chart gain, loss or flat tone; no gradient or radius.
- Deep dive (#2901): the reads and the open read are two cards of one weight;
  the green rim, the mint selected row and the green section heads are gone.
  The selected read is the shared accent ring with its title semibold, and an
  outline under forced colours.
- Copy (#2902): each page's line is its scope in one phone line (Standing
  "Against the Tour and your team", Deep dive "Reads from your posted
  rounds", Track record "Each read against the rounds that followed", Monday
  brief "This
  week, before practice"); Keep reading drops its restating sentence; Standing's
  note on how ranks are made moves behind "About these numbers" at the foot of
  the first stats card; How you play's line is "Measures the stats above do not
  cover." and its early note ends "The rest fill in as you post more."
