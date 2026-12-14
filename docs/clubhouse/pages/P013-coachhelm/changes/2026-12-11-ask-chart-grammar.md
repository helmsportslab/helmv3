# P013 — Changelog

## 2026-12-11 — CoachHelm Ask: charts designed for the question

```text
Design package: owner choice "Model designs charts" (2026-12-11), after
  "they just put the same ui visuals stuff in there every time"
PR/commit: agent/ask-chart-grammar
Contract IDs: none
Actions: none added or removed (rows reuse the existing ask key)
Data impact: none; a new composition block type is stored in chat messages
Held items: none
```

### Changed

- `show_visual` takes a `chart` block: the model picks the mark (bar, diverging,
  dot, line), what runs along the axis (players, measures, rounds, distance
  bands), small panels, the order, a reference line the reads carried, up to
  three highlights and up to three short notes pinned to one thing. The compiler
  copies every figure from the turn's reads, refuses a design it cannot draw
  honestly and tells the model why.
- New studio component `chart` (`studio/Chart.tsx`, laid out by
  `studio/chart-layout.ts`): ink on paper, the highlighted rows or lines in the
  primary ink, the rest quiet; notes printed under their row, or as numbered
  marks on a line. Small multiples go two-up on a phone.
- A turn with a designed chart answers with the chart alone: every read is a row
  in Sources, which opens it. A hidden read's partial-data note moves to the
  chart's foot.
- The prompt asks for a chart designed for the question instead of saying each
  read already shows as a card.

### Why

- Every answer showed the same stock card per read, so answers looked alike
  whatever was asked.

### Verification

- `src/lib/coachhelm/v3/chat/visuals/__tests__/compile-chart.test.ts`,
  `src/clubhouse/__tests__/coachhelm-ask-charts.test.ts`.
- Preview `/clubhouse-preview/coachhelm-ask-charts?chart=…`, seven questions,
  seen in Playwright WebKit at iPhone 17 Pro width. Not yet run against the
  model (the eval needs the owner's approval of the spend).

### Follow-up (same day)

- Colour and contrast: series colours from `--ch-chart-s1..s4`, what the
  answer is about in gold with its name in bold, thicker marks, dark zero and
  reference rules (the reference painted, since WebKit drew a thin dashed
  border as a speck).
- Every mark (bar, dot, shape, rule, numbered note) is drawn in SVG and
  coloured by its own fill and stroke, so the studio's design rules hold: no
  element is filled, shadowed or framed, and no row sits on a tint
  (`coachhelm-visual-artifact-css.test.ts`). Radii, type sizes and spacing are
  tokens; the plot holds its own marks with no `overflow: visible`. Strokes
  gained tone comes from `changeTone`, and counts from `plural`.
- A player row, and a panel that is one player's, carries the open arrow
  (`OpenKey`) to that player's Stats: one tap into the app with no new answer.
  The row itself still asks about the figure.
- The chart grammar has no `level` reference any more: Ask never compares a
  player against a division or level average (owner, 11 Dec 2026). Zero, team
  and Tour remain.
- `show_visual` is sent three worked designs (`input_examples`): a ranking
  against the team with the asked-about player lit, strokes gained by area
  against zero, and a trend with a note pinned to a round.
