# P016 — Changelog

## 2026-12-22 — A tournament writes the month first

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The receipt, the lineup lock and the invitation read "Thu, Nov 5 to Sat 7".
  A round's spoken name reads "Thursday, November 5".

### Verification

- `src/clubhouse/screens/tournaments/fields/__tests__/rounds-model.test.ts`.
