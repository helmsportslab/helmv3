# P005 — Changelog

## 2026-12-16 — The pushed detail reads the overlay elevation (#2920)

```text
Design package: issue #2920 (DESIGN_LANGUAGE §4: four named elevations)
PR/commit:      agent/ch-dec12-lanes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/stats-redesign.css`: the pushed detail (`.ch-shs-screen`) reads
  `--ch-elevation-overlay` in place of the page-local
  `--ch-stats-redesign-shadow-3` (`-10px 0 28px`), which is gone, and keeps a
  1 px edge under forced colours, where shadows drop out (dsx-07).

### Verification

- `elevation-roles.test` (forced-colours edge) and `npm run clubhouse:css`.
