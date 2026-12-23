# 2026-12-22 — calendar

## 2026-12-22 — The calendar link and the day say whose event it is

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156, claude/project-thread-2mfenh
Contract IDs:   none changed
Actions:        none
Data impact:    reads only: the personal link reads events, classes and busy time for its owner’s teams today
Held items:     none
```

### Changed

- **My schedule link** (a personal calendar link) carries a player's events and
  own classes, or a coach's own events and busy time. It was always empty.
- **A failed read** of that link is an error, never a shorter calendar.
- **Not on your list** marks an event whose invite list leaves the player out.
  It is no longer their next event or part of their day's count.
- **A quick second tap** elsewhere on the page works while a page is opening;
  only a repeat of the same tap is dropped.

### Why

The personal link was saved with no team and every read asked for one. An event
a player was not invited to looked like theirs. A guard against double taps
dropped every tap on the page for up to a second.

### Verification

- The feed tests in `src/app/api/calendar/feeds`,
  `__tests__/calendar-parity.test.tsx`, `shell/__tests__/nav-once.test.tsx`.
  Each new test failed before its fix.
- Not tried with a real calendar app.
