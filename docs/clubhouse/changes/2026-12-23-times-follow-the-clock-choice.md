# Shared parts — Changelog

## 2026-12-23 — Times follow the 12 or 24 hour choice

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   none
Actions:        none new
Data impact:    none
Held items:     the files in WAITING (below)
```

### Changed

- A coach or player who picks 24 hours in Settings reads 15:30, not 3:30 PM, on
  Practice's On now card and Running late, in CoachHelm chat (history, cards,
  tables, events, the time sheet) and in the question about a new team timezone.
- `formatClock` and `formatWallClock` (`src/clubhouse/lib/dates.ts`) take the
  choice. The default stays 12 hours, for text the server writes.

### Still 12 hours

- `src/clubhouse/__tests__/time-of-day-follows-the-clock.test.ts` names the
  files still to move (Practice, Tournaments, Rounds, Qualifiers, Home and the
  shared parts). A new file can't join them, and a moved file must leave.

### Verification

- That test; `src/clubhouse/lib/__tests__/dates.test.ts`;
  `src/clubhouse/__tests__/practice-running-late.test.tsx`; the 24-hour cases in
  the CoachHelm chat tests.
