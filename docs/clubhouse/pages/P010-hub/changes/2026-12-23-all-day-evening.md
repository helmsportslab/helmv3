# P010 — Changelog

## 2026-12-23 — An all-day event stays listed through its own evening

```text
Design package: none (follow-up to #3248, root cause HUB-C18)
PR/commit:      agent/all-day-replies-everywhere
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     events that run for days still drop off (below)
```

### Changed

- A player's Team Hub lists a one-day all-day event, and takes a reply to it,
  until midnight in the team's time zone. It left at 7 PM Eastern that day.
- When marking Announcements or Travel as seen fails, the next time the player
  opens the tab tries again. It waited for a new visit.
- Not changed: an all-day event that runs for several days still leaves the
  list about two days after it starts. That needs a database change.

### Verification

- `player-hub-meetings.test.ts`, `player-hub-events.test.ts`,
  `wiring-p010-hub.test.tsx`.
