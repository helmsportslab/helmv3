# P006 — Changelog

## 2026-12-22 — The calendar writes the month first

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The day title, the agenda, an event's own date, moving an event, copying a
  week, practice hours and the "what changed" note all read "Tue, Dec 8".
- A week head keeps "Wed 14", and its spoken name still begins with that.

### Verification

- `src/clubhouse/__tests__/calendar.test.tsx`.
- `label-in-name.test.tsx`.
