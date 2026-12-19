# P011 — Changelog

## 2026-12-19 — Rounds: Start asks for the library tee

```text
Design package: none (follow-up to the 2026-12-18 tee list drop)
PR/commit:      agent/round-start-tee-guard
Contract IDs:   none new; the refusal is CH-11007's toast, without Retry
Actions:        none
Data impact:    none (a read of the course library; no write)
Held items:     none
```

### Changed

- `screens/rounds/entry/setup-reads.ts`, `NewRound.tsx`: a course typed in by
  hand whose name (and state) is a library course with tees no longer starts a
  round with no tee. Start says the course is in the list with its tees and
  asks the player to choose it there. Saved courses, library picks and courses
  the library does not have start as before; a library that cannot be read
  never stops a round (reported as `rounds.start.teeCheck`).
