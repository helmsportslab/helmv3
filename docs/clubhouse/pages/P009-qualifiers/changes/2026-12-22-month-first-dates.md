# P009 — Changelog

## 2026-12-22 — A date in another year keeps its year on a phone

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Start date and End date sit side by side on a phone, and a date in another
  year was too long for its box ("Wed 13 Jan 202…"). There the weekday now goes
  and the date stays whole: "Jan 13, 2027". A screen reader still hears the
  weekday. This year's dates are short enough to keep it.

### Verification

- `src/clubhouse/__tests__/date-time-fields.test.tsx`; WebKit at 375, 402 and
  430 px with a date picked in April 2027: nothing cut.
