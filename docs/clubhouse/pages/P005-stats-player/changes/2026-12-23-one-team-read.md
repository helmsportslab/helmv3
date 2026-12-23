# P005 — Changelog

## 2026-12-23 — The team is read once, and Qualifiers answers to the word shown

```text
Design package: docs/clubhouse/pages/P005-stats-player
PR/commit:      agent/every-page-b (#3177)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The player's Stats shares one read of the team and its staff with the rest of
  the page. The numbers are the same.
- The Qualifiers choice is named by the word it shows ("Quals" on a phone), so
  voice control answers to it.

### Verification

- Unit tests beside the files, `tsc` and `clubhouse:check`. No pictures were taken.
