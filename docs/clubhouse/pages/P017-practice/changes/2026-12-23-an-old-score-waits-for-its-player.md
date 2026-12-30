# P017 — Changelog

## 2026-12-23 — A score or a mark that waited more than a week is no longer dropped

```text
Design package: none (second looks at #3183)
PR/commit:      agent/practice-majors
Contract IDs:   PRAC-5, PRAC-C6, CH-17006, CH-17010, CH-17112, CTL-P017-264, CTL-P017-265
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
- A mark that fails for a moment is tried again later instead of being dropped.
- A mark older than a week no longer sends by itself. It joins the old scores on
  the same card, by name, with Send, Delete and Undo.
- A late "not done" no longer takes off a "done" saved after it. The server
  compares the times and says it stays done.
- Every mark the server refuses is named in the message, even when the player has
  moved to another page. A failed tap no longer loses the older mark it replaced.
- A score or mark sent straight away also says who it is for, so the server
  refuses it when someone else has signed in on the same phone.
- When the server can't check for a newer score, it answers "Try again" and the
  score stays on the phone. Before, it saved over whatever was there.
- "Saved" and "Done" show only for something that was saved. A score kept past a
  week used to read "Saved" on an open page.
- A kept score is refused when the coach has changed how the drill is scored
  since. It used to be saved under the new scoring.

### Known limit

- A line taken off leaves no time behind. A "done" kept on a phone from before
  that, up to a week old, can put it back. That needs a database change.

### Verification

- Unit tests beside each change.
- Not run: browser, pictures, database.
