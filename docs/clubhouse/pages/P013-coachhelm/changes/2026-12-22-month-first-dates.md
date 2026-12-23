# P013 — Changelog

## 2026-12-22 — CoachHelm's reads write the month first

```text
Design package: docs/clubhouse/changes/2026-12-22-month-first-dates.md
PR/commit:      agent/month-first-dates
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A read says "Through Oct 13, 12 rounds" and "Focus set Nov 3", as Ask does.

### Verification

- `src/lib/coachhelm/v3/analyst/reads/__tests__/words.test.ts`.
- `replay.test.ts`.
