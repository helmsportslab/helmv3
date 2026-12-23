# P008 — Changelog

## 2026-12-22 — Privacy says what a player's no does

```text
Design package: none (root cause SET-C44)
PR/commit:      claude/project-thread-6wdsiq
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- When a player says no to AI, Settings, Account, Privacy now says the coach's
  CoachHelm leaves out their rounds, stats and direct messages. It used to say
  the coach's CoachHelm could still read their rounds.

### Verification

- `src/lib/coachhelm/v3/chat/__tests__/ai-left-out.test.ts`,
  `src/clubhouse/shell/__tests__/coachhelm-consent.test.tsx`.
