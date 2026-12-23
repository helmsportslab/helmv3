# P005 — Changelog

## 2026-12-23 — Two strips no longer re-lay the row out as they change

```text
Design package: docs/clubhouse/pages/P005-stats-player
PR/commit:      agent/every-page-c (#3190)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The shot mix and the fairway strip take their new shares at once when the window
  or the filter changes. They grew by laying the row out again on every frame
  (ALL-C21).

### Verification

- Unit tests beside the files, `tsc` and `clubhouse:check`. No pictures were taken.
