# P015 — Changelog

## 2026-12-17 — Auth: the ivory paper loses its grain

```text
Design package: none (Nick's 17 Dec ask: light ivory page, no grain)
PR/commit:      agent/clubhouse-light-ivory-page (PR 3077)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/auth.css`: `.ch-au-panel` drops its fibre noise tile; the paper is
  its gradient alone. The sign-in scene's grain layer on the green is unchanged.
- `styles/onboard.css`: the ivory paper fills drop `--ch-ox-grain`; the green
  felt keeps its grain.

### Why

- Nick, 17 Dec 2026: "make it so it's not grainy".

### Verification

- `npm run clubhouse:check` and `npm run clubhouse:css`.
