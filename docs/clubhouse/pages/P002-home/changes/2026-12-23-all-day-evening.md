# P002 — Changelog

## 2026-12-23 — Home counts an all-day reply through its own evening

```text
Design package: none (follow-up to #3248, root cause HUB-C18)
PR/commit:      agent/all-day-replies-everywhere
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     events that run for days still drop off (see P010)
```

### Changed

- "From your coach" counts a one-day all-day event that still needs a reply
  until midnight in the team's time zone. It left at 7 PM Eastern that day.

### Verification

- `player-asks.test.ts`.
