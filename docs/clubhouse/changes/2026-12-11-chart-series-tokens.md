# Clubhouse — Changelog

## 2026-12-11 — Chart series colours

```text
Design package: CoachHelm Ask chart grammar (owner, 2026-12-11: "They need
  more color and contrast")
PR/commit: agent/ask-chart-grammar
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `tokens.css` gains `--ch-chart-s1` to `--ch-chart-s4` (green, gold, blue,
  red, in that order, never cycled), light and night values each. Used by
  CoachHelm Ask's designed charts (`studio/Chart.tsx`); no other piece reads
  them yet. A focus tint behind the asked-about row was dropped before merge:
  the studio's rule is no fill behind a part
  (`coachhelm-visual-artifact-css.test.ts`).

### Why

- The designed charts drew every series in greys, and faded the rows the
  answer was not about; the owner asked for more colour and contrast.

### Verification

- Validated with the dataviz palette check on the light card `#faf7ef`
  (all pass) and the night card `#212722` (all pass but green to gold under
  protanopia, 6.9, legal because every series also has its own shape and a
  direct label). Seen in Playwright WebKit at iPhone 17 Pro width, light and
  dark.
