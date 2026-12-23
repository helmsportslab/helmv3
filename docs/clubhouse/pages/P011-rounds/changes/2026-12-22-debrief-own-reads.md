# P011 — Changelog

## 2026-12-22 — The debrief shows a player their own open reads

```text
Design package: none (root cause CH-C50)
PR/commit:      claude/project-thread-6wdsiq
Contract IDs:   none
Actions:        none
Data impact:    none (the player's reads now come through the server)
Held items:     none
```

### Changed

- A player's round debrief takes its CoachHelm read, and the drill under it,
  from the server, and only from that player's own open reads.


### Verification

- `src/lib/coachhelm/delivery/__tests__/own-reads-wiring.test.ts`.
