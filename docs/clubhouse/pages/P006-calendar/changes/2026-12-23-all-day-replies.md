# P006 — Changelog

## 2026-12-23 — An all-day event takes replies until its day ends

```text
Design package: none (root cause HUB-C18)
PR/commit:      agent/people-batch
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     supabase/migrations/20261223150000 runs before this is released
```

### Changed

- A player can answer an all-day event until midnight in the team's time zone
  after its last day. It closed 24 hours after midnight UTC.


### Verification

- `calendar-parity.test.tsx`, `src/lib/calendar/__tests__/reply-lock.test.ts`.
