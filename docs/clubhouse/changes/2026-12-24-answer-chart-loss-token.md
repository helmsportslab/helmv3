# Clubhouse cross-page changes

## 2026-12-24 — Answer chart loss color uses the chart token (RD-011)

```text
Design package: RD-011
PR/commit:      follow-up to #3299
Contract IDs:   CONS-20
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/answer-look.css`: the losing end point of a trend line paints with
  `--ch-chart-loss`.

### Why

- A loss tone may only paint with the chart pair. The check failed on main.

### Verification

- `clubhouse:check` and `clubhouse:css`.
