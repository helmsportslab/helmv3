# P017 — Changelog

## 2026-12-23 — The printed plan is whole, and no player is left without a stop

```text
Design package: none (Practice major issues)
PR/commit:      agent/practice-majors
Contract IDs:   PRAC-C18, PRAC-C20, PRAC-C21, PRAC-C23, PRAC-C24, CH-17118
Actions:        none
Data impact:    none; no migration
Held items:     none
```

### Changed

- A practice with no end time is not over the minute it begins. It ends when its
  plan does, or at the end of the day when it has no plan.
- A player in no pairing of a course block still sees the holes on their plan
  and in a make-up, with "No pairing yet". The coach gets a warning before
  publishing, CH-17118, and can still publish. Being added to a pairing, or
  taken out of one, is told to the player.
- The printed plan shows each station's coach and drill, and each player's own
  work as it was published. Page 2 says which block and station a drill belongs
  to.
- The station board prints the real turn and moving time. A plan whose rotation
  the coach set by hand no longer gets the fixed sentence about the move.
- "On the course" in the builder's list says "Holes and format", since that is
  what its sheet holds.
- The unused count of minutes per kind of drill, which added a block once for
  every station, is gone. No page showed it.

### Verification

- Unit tests beside each change.
- Not run: browser, pictures, database.
