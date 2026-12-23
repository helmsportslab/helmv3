# P002 — Changelog

## 2026-12-23 — An all-day event stays in what a player owes until its day ends

```text
Design package: none (root cause HUB-C18)
PR/commit:      agent/people-batch
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     supabase/migrations/20261223150000 runs before this is released
```

### Changed

- "From your coach" and the week keep an all-day event open for a reply until
  midnight in the team's time zone after its last day.


### Verification

- `player-asks.test.ts`.
