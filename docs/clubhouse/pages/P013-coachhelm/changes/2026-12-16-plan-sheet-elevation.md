# P013 — Changelog

## 2026-12-16 — The plan sheet reads the card elevation (#2920)

```text
Design package: issue #2920 (DESIGN_LANGUAGE §4: four named elevations)
PR/commit:      agent/ch-dec12-lanes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/coachhelm-plan.css`: `.ch-cp-sheet` reads `--ch-elevation-card` in
  place of the page-local three-layer `--ch-plan-shadow-1`, which is gone, and
  keeps a 1 px edge under forced colours, where shadows drop out (dsx-07).

### Verification

- `elevation-roles.test` (forced-colours edge) and `npm run clubhouse:css`.
