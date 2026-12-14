# Shared pieces — 2026-12-13 — Top bar part D, glass Bell

- `shell/glass-blur.ts`: the C0 blur layer, shared by the glass search and the
  glass Bell. It counts its holders, so the Bell closing as the search opens
  never unblurs the search, and it can make the app inert for a panel that is
  no native dialog.
- `styles/glass.css`: the glass Bell (scrim, the Bell's glass copy, the 420px
  panel, its head, the view switch and the key legend).
- `shell/BellViewSwitch.tsx`: the One at a time / All switch.
- `BellSheet`, `BellFocus` and `BellBriefing` take `glass`.
- `config/feature-flags.yml`: `clubhouse_glass_bell` (off). Preview:
  `?topbar=bell` (or `all`).
