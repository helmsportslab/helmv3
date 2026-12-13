# Shared pieces — 2026-12-13 — Top bar part A

- `ui/HelmGlyph.tsx`: the brass Glyph, drawn in currentColor, its dimples holes
  in one path (no mask ids).
- `styles/top-bar.css`: the top bar package's rules, each scoped to markup only
  its flag draws.
- `tokens.css`: `--ch-brass-glyph` and `--ch-teamswitch-*`.
- `config/feature-flags.yml`: `clubhouse_topbar_team_switcher` (off).
- Preview: `/clubhouse-preview/<screen>?topbar=team` turns part A on locally.
