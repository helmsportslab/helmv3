# P002 — Changelog

## 2026-12-22 — Home writes the month first

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The day above the greeting reads "Tuesday, December 22". A trip reads "Fri,
  Nov 13 – Sun 15", and a round's spoken day "Monday, October 12".

### Verification

- `src/clubhouse/__tests__/home.test.tsx`.
- `home-week-trips.test.ts`.
