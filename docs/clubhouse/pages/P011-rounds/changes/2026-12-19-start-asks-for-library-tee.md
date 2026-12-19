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
  hand whose name (and state) is a course the picker lists, with a tee that is
  not a draft, no longer starts a round with no tee. Start says the course is
  in the list with its tees and asks the player to choose it there. Saved
  courses, library picks, courses the picker does not list and courses with
  only draft tees start as before; a list that cannot be read never stops a
  round (reported as `rounds.courses`, and `rounds.start.teeCheck` for the
  tee read).
