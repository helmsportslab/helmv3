# P008 — Changelog

## 2026-12-23 — A new team timezone can keep every event at its clock time

```text
Design package: none
PR/commit:      agent/settings-zone-clock-times
Contract IDs:   CH-8513, CH-8014
Actions:        CTL-P008-108, 109, 132
Data impact:    calls golf_team_change_timezone (new, held)
Held items:     20261223200000_golf_team_timezone_keeps_clock_times.sql
```

### Changed

- The question before a new team timezone now offers to keep the coming events
  at their clock times, which is the first choice. A 3:00 PM practice stays at
  3:00 PM. The coach can still let the times change, or cancel.
- Keeping them saves the timezone and moves the events in one step, so either
  both happen or neither does.
- The count leaves out classes, which are saved in each player's own timezone.
- On the phone neither choice is drawn in red, since neither takes anything
  away. The shared action sheet takes a `plain` choice for that.

### Why

- A coach correcting the timezone had to fix every coming event by hand.

### Not covered

- Task reminders already scheduled keep their moment.

### Verification

- `src/clubhouse/__tests__/settings.test.tsx` (CH-8513, desktop and phone);
  `src/clubhouse/__tests__/settings-server.test.tsx` (SET-C28);
  `supabase/tests/rls/golf_team_timezone_keeps_clock_times.sql`.
