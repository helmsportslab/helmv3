# P012 — Changelog

## 2026-12-16 — The term card reads named depth, no lit rim (#2920)

```text
Design package: issue #2920 (DESIGN_LANGUAGE §4: four named elevations, no lit inset rim)
PR/commit:      agent/ch-dec12-lanes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/classes.css`: the term card's week box (`.ch-cl-term__wk`) reads
  `--ch-elevation-flat` in place of the page-local `--ch-classes-x2` (an
  inset shadow and a white lit rim), and the today marker on the term bar
  (`.ch-cl-term__now`) reads `--ch-drop-green-1` in place of
  `--ch-classes-shadow-1` (a green glow ring and a drop). Both local
  variables are gone.

### Verification

- `lit-rims.test` (classes.css now 0) and `npm run clubhouse:css`.
