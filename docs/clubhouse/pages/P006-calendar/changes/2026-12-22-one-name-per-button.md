# 2026-12-22 — calendar

## 2026-12-22 — A new event is added, and the calendar link is subscribed to

```text
Design package: none (leftover wording from the earlier audits)
PR/commit:      #3156, claude/project-thread-2mfenh
Contract IDs:   60301, 60601, 61201 (words only)
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- **New event** ends with Add event. Its busy word, its message, the kept draft
  and the empty calendar say "add" too. Copy a week still publishes.
- **Subscribe in your calendar app** names both the menu item and the sheet it
  opens. It read like adding one event.
- **(optional)** is written the same way as in every other field.

### Why

One sheet used two verbs for one act, and two different acts shared one name.

### Verification

- `__tests__/calendar.test.tsx`,
  `screens/calendar/__tests__/new-event-draft.test.tsx`,
  `__tests__/calendar-round-mode.test.tsx`: changed to the new words and seen to
  fail first.
- `e2e/clubhouse-journeys.spec.ts` was changed to the new words and not run.
