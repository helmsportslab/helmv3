# 2026-12-22 — calendar

## 2026-12-22 — Changing an event keeps what was already there

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156, claude/project-thread-2mfenh
Contract IDs:   61203 (a mark saves as it is tapped); CH-6026 (new); CH-6506 (names the trip)
Actions:        ACT-P006-SAVE-ATTENDANCE (now on each tap); CTL-P006-183 (new)
Data impact:    none new; a series change or cancel no longer rewrites or deletes started dates
Held items:     the plan on a deleted practice (PRAC-C11) waits for #3154
```

### Changed

- **Moving on the phone** asks which dates, or about the round, as the desk does,
  and saves the answer.
- **A series** changed or cancelled with "All upcoming" leaves every date that has
  started alone, with its attendance.
- **Attendance** saves with each tap. A mark that can't be saved is kept while the
  app is open and offered again. Mark all present has Undo.
- **Saving an older open form** over a newer change is refused. The form keeps what
  the coach typed, follows the newer event elsewhere, and says what changed
  (CH-6026).
- **Delete permanently** names the trip that stays behind.

### Why

The phone drew the move with no question and saved nothing. "All" rewrote dates
already played. Marks lived in the panel, so Back lost them. An old form replaced
newer changes without saying so.

### Verification

- `__tests__/calendar-phone-asks.test.tsx`, `__tests__/calendar-audit.test.tsx`,
  `__tests__/calendar.test.tsx`, and the recurring-events tests. Each new test failed
  before its fix.
- No pictures taken; those are the batch branch's.
