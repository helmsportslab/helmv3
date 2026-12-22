# P001 — Changelog

## 2026-12-22 — The menu writes the month first

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The menu's Up next line reads "Today · Wed, Oct 14" and its Stats tile "Last
  round Oct 5".

### Verification

- `src/clubhouse/shell/__tests__/menu-data.test.ts`.
