# P006 — Changelog

## 2026-12-22 — A practice with drill scores stays on the calendar

```text
Design package: none (root cause PRAC-C11)
PR/commit:      claude/project-thread-vqsp6i
Contract IDs:   none
Actions:        event delete, series delete
Data impact:    one migration, held
Held items:     20261223070100
```

### Changed

- Deleting an event whose practice has drill scores is refused, on its own or
  through its series, and the coach is told why. The scores stay.

### Verification

- `calendar-events-course.test.ts`, `recurring-events.test.ts`,
  `practice-event.test.ts`.
- `supabase/tests/rls/golf_events_keep_scored_practice.sql`.
