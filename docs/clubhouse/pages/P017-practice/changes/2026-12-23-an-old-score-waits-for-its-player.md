# P017 — Changelog

## 2026-12-23 — A score that waited more than a week is no longer dropped

```text
Design package: none (second look at #3183)
PR/commit:      agent/practice-majors
Contract IDs:   PRAC-5, PRAC-C6, CH-17010, CTL-P017-264, CTL-P017-265
Actions:        recordDrillScore, setOwnWorkDone, completePracticeMakeup
Data impact:    none; no migration
Held items:     none
```

### Changed

- A drill score kept on a phone with no signal used to disappear after a week
  without being sent or mentioned. It now stays. Practice home, for a player and
  for a coach, and the player's plan page say it was never sent, with Send and
  Delete for each one. Delete has Undo.
- Such a score is never sent by itself. Entering it again replaces it.
- A coach's kept scores now also send from Practice home, not only from Run.
- Own work and make-ups marked with no signal are sent with who marked them. The
  server saves them only while that person is signed in. Otherwise they wait.
- A mark that fails for a moment is tried again later instead of being dropped,
  and a mark older than a week is still sent.

### Verification

- Unit tests beside each change.
- Not run: browser, pictures, database.
