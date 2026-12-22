# P007 — Changelog

## 2026-12-22 — An announcement writes the month first

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- An announcement's letterhead reads "Wednesday, October 14", with the year only
  when it is not this one.

### Verification

- `src/clubhouse/screens/calendar/__tests__/zone-formatters.test.ts`.
