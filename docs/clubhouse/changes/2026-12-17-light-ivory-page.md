# Shared pieces — 2026-12-17 — flat light ivory page, cream cards, no grain

- `styles/tokens.css`: the page (`--ch-workspace`, `--ch-bg-page`, top bar
  paper) is a flat light ivory #fbf9f4 in place of bare linen #e8e3d5; night is
  #101411. The light canvas wash and the paper tint are flat (transparent), so
  the page has no gradient banding. Cards (`--ch-bg-surface`) are a slightly
  whiter cream #fefdf9 and raised panels #fffefb; neither is pure white.
- `lib/handoff.ts`: the fallback paint follows the page, #fbf9f4.
- Native launch copies (`config/native-canvas.json`, iOS colorset, Capacitor,
  Android splash and styles) and `public/offline.html` follow the page colours.
- Why: Nick, 17 Dec 2026, asked for the light ivory of the Ask design on every
  big panel, cards "a slightly whiter card like this cream", and "make it so
  it's not grainy".
- Verification: `page-colour`, `elevation-tokens` and `canvas-color-sync`
  tests; `npm run clubhouse:css`; WebKit screen gallery at 390 and 1440 from
  the clubhouse-quality workflow.
