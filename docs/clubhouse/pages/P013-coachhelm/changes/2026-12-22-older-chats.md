# P013 — Changelog

## 2026-12-22 — Older Ask chats and saved notes leave out a player who said no

```text
Design package: none (privacy fix)
PR/commit:      #3152
Contract IDs:   none
Actions:        none
Data impact:    no schema change; a stored answer may hold one more server-only part (data-turn-left-out)
Held items:     none
```

### Changed

- When a player says no to CoachHelm's AI, earlier questions and answers in the
  coach's chats are no longer sent to the AI unless they already left that
  player out. The coach still sees the whole chat. CoachHelm says it can't see
  the earlier message and reads again or asks.
- A coach's saved note that names that player isn't sent either. The coach
  still has it and can still ask for it to be removed.
- A card made before the no can still be confirmed. It is written and says so,
  with no closing sentence from the AI.
- On a player's file, a coach with only reads that are still learning no longer
  sees an empty box above them.

### Limit

- A player who said no and left the team before the chat was next used can't be
  recognized in an older chat, because the choices of former players aren't read.

### Verification

- `src/app/api/coachhelm/v3/chat/stream/__tests__/route.turns.test.ts`.
- `src/lib/coachhelm/v3/chat/engine/__tests__/left-out-turns.test.ts`.
- `src/lib/coachhelm/v3/chat/context/__tests__/notes.test.ts`.
- `src/clubhouse/screens/coachhelm/file/__tests__/player-file.test.tsx`.
