# P013 — Changelog

## 2026-12-22 — Thin reads say so, and a no to AI is kept

```text
Design package: none (root causes CH-C1, CH-C2, CH-C3, CH-C4, CH-C12, CH-C50)
PR/commit:      claude/project-thread-6wdsiq
Contract IDs:   none
Actions:        coachhelm-corrections, insight-delivery, unified-notifications
Data impact:    none (a player's reads now come through the server)
Held items:     the database half of the player's reads; clearing old results
```

### Changed

- A read without enough rounds behind it says "Not enough yet", never leads the
  page, and sits in a closed "Not enough yet (N)" list. It used to say "Solid
  read".
- A read is only checked again on rounds played after it was made.
- A player who said no to AI is left out of what a coach's CoachHelm reads:
  messages, rounds, stats and focus reads.
- The permission sheet names everything CoachHelm sends, and everyone is asked
  again. A no from before stays a no.
- Back closes an open Ask draft on a phone instead of leaving the page.
- A player's CoachHelm, Stats, round debrief and Ask show that player's own open
  reads only. When the server can't tell who is asking, the page says it failed.

### Verification

- `src/lib/coachhelm/delivery/__tests__/`, `src/lib/coachhelm/v3/chat/__tests__/`,
  `src/clubhouse/shell/__tests__/coachhelm-consent-covers.test.ts`,
  `src/clubhouse/data/__tests__/coachhelm-still-learning.test.ts`.
