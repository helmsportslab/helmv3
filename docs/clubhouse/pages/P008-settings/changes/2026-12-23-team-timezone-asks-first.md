# P008 — Changelog

## 2026-12-23 — A new team timezone asks first when events are coming

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   CH-8513
Actions:        CTL-P008-108, 109
Data impact:    reads a count of coming events; writes nothing new
Held items:     a choice to keep the clock times (needs a database change)
```

### Changed

- Saving a new team timezone while the team has coming events says how many
  will show at a different time and how the next one moves, then offers to keep
  the old timezone or change it. It is the same on the phone.
- Keeping the old timezone leaves the other edits in the section alone.

### Why

- Every saved event keeps its moment, so a new timezone moves the time every
  coming event reads at. Nothing said so.

### Verification

- `src/clubhouse/__tests__/settings.test.tsx` (CH-8513, desktop and phone);
  `src/lib/golf/__tests__/team-zone-options.test.ts`.
