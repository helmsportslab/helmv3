# Shared pieces — 2026-12-16 — the premium pass: counts, draw-ins, glass

- `lib/motion.ts`: `CH_HERO_COUNT` (from 120 ms over 520 ms, a 90% floor for a
  decimal figure of 20 or more) and `CH_LINE_DRAW` (120 / 520, points over 180
  ms), the eighth named exception in DESIGN_RULES.md.
- `lib/hero-count.ts` and `ui/HeroCount.tsx`: a hero figure counts once per
  screen per session on a view the client renders; a hidden copy of the final
  text holds the width; the final figure is the accessible text.
  `ui/DigitRoll.tsx` takes `countIn`.
- `lib/motion-glide.ts`: `useFirstViewDraw`, and `ui/charts/Line.tsx`
  `firstView`: a line draws along a unit pathLength, its wash and points fade
  in, stroke-dashoffset and opacity only.
- `styles/tokens.css`: `--ch-glass-specular`, an inset 1px highlight (0.55
  light, 0.07 dark, none under Reduce Transparency), read by
  `--ch-elevation-sheet`, `--ch-crh-sheet-shadow` (the phone's drawn sheet)
  and the desk's frosted new-round dock (`rounds-setup.css`).
- `lib/motion-glide.ts`: a draw-in fade ends on the mark's own opacity (a
  wash at 0.14 stays 0.14), never on 1.
- `styles/motion.css`: `.ch-count` keeps a counting figure at its final width.
- `scripts/clubhouse/check.mjs` allows the count in `lib/hero-count.ts`.
- Why: Nick, 2026-12-16: "Alright let's get all the premium shit in there".
- Review fixes: the Ribbon wipes in by clip-path (a dash could not follow
  its non-scaling stroke); the first view is spent even when the server drew
  the page, so a count never plays on a revisit; a DigitRoll given a new
  value mid-count shows it at once instead of rolling.
