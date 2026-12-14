# P006 — Changelog

## 2026-12-12 — Calendar: nothing coming up; the next event named

```text
Design package: none (GitHub issues, batch 1)
PR/commit: agent/clubhouse-issues-1 (#2964)
Contract IDs: CH-6301, CH-6302
Actions: none
Data impact: none
Held items: none
```

### Changed

- `views.tsx`, `Calendar.tsx`, `CalendarPhone.tsx`: with every day in the range
  past, a "Nothing coming up" card (CH-6301, New event for a coach) with the
  earlier days open below it in date order (#2854).
- `inspector.tsx`: the next event is looked for across the loaded range: "Nothing
  today" with tomorrow's event, "Done for today", "Nothing scheduled" with New
  event (#2855).

### Why

- The list was one "Show N earlier days" button; the inspector said nothing about
  tomorrow.

### Verification

- `calendar`, `calendar-audit-screens`, `calendar-rounds` vitest suites. No
  fixture draws these states, so not seen in a browser.
