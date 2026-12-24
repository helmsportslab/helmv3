# Shared pieces — 2026-12-17 — the qualifier board v2 motion

- `lib/motion.ts`: `CH_QUALIFIER_BOARD`, the board's named timings
  (MOTION.md), marked pending Open decision 4, and `CH_EASE_OUT_CSS`, the
  ease-out curve as a CSS string for Web Animations. Nothing else reads them.
- `styles/qualifier-board-v2.css`: the lift shadow and new-round tint
  layers (opacity 0 at rest), the quiet rank chip and the card press. Tokens
  only, no keyframes, no loops.
