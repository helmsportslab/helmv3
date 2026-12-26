# P002 — Changelog

## 2026-12-23 — A full schedule keeps its last coming event

```text
Design package: none (follow-up to #3269, found by its automated review)
PR/commit:      agent/hub-events-full-schedule
Contract IDs:   none
Actions:        none
Data impact:    none (a second read of the same function, on full lists only)
Held items:     none
```

### Changed

- "From your coach" counts replies from the same read Team Hub uses: 20 team
  events at most, starting two days back since #3269. On a full schedule, an
  event that was over took the place of the last coming one, and its reply was
  not counted. The coming events are now read again when that happens.

### Verification

- `player-hub-events.test.ts`.
