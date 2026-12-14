# Shared pieces — 2026-12-13 — Top bar part C, glass search

- `tokens.css`: `--ch-gl-*`, the glass overlay tokens (fill, rim, ink,
  scrim, page blur, motion), with Reduce Transparency values.
- `styles/glass.css`: the C0 blur layer (`.ch-app.ch-gl-blurred`) and the search
  panel. Part D's Bell will reuse both.
- `shell/command/GlassSearch.tsx` and its `useGlassBlur`.
- `config/feature-flags.yml`: `clubhouse_glass_search` (off). Preview:
  `?topbar=search` (or `all`).
