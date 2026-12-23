# P013 — Changelog

## 2026-12-23 — CoachHelm takes the all-day replies Calendar takes

```text
Design package: none (follow-up to #3248, root cause HUB-C18)
PR/commit:      agent/all-day-replies-everywhere
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- A player can ask CoachHelm to reply to an all-day event until midnight in the
  team's time zone after its last day, as in Calendar. It refused 24 hours after
  the stored start, 7 PM Eastern on the first day.

### Verification

- `player-actions.test.ts`.
