# P007 — Changelog

## 2026-12-23 — A swiped row follows the finger that started it

```text
Design package: docs/clubhouse/pages/P007-messages
PR/commit:      agent/every-page-c (#3190)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A second finger lifting or being taken by the system no longer ends the swipe
  of
  a row that another finger holds (ALL-C4).

### Verification

- Unit tests beside the files, `tsc` and `clubhouse:check`. No pictures were
  taken.
