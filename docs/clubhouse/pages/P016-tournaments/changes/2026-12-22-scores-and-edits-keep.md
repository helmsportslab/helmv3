# P016 — Changelog

## 2026-12-22 — Scores, rounds and lineups survive an edit, a link and a cancelled round

```text
Design package: none (root cause fixes, Dec 22 2026)
PR/commit:      branch claude/project-thread-67g9x8
Contract IDs:   CH-16383 (new)
Actions:        enterTournamentScore, linkTournamentRound, importTournamentHoles, submitGolfRoundComprehensive (refusals only)
Data impact:    held migration 20261223090000_golf_tournament_edit_keeps_results.sql
Held items:     docs/clubhouse/held/data/tournaments-edit-keeps-results.md
```

### Changed

- **Next up.** An event stays "next" through its last day, and a round's day is read in the event's time zone.
- **Holes for every linked round.** Holes load in pages, so a big event no longer loses the later cards.
- **Cancelled rounds.** A cancelled round's scores leave every total: the board, the export, the lineup's numbers, a player's own rounds. It reads "Cancelled, doesn’t count".
- **Nine holes.** A nine hole total on a course with an 18 hole rating is no longer compared with that rating. The gap stays blank.
- **Score sheet.** Changing a total keeps the note, status and link. Linking a round no longer wipes a typed total without asking.
- **Statuses ask first.** Publish and start, final and cancel each say what will change before they do it.
- **Player's submit.** When the coach has already closed the round, the player reads why and keeps the card.
- **Edit event.** Each round keeps its tees, and its scores, through an edit. With the held file applied, an official event asks for "Reopen results" before its days, course or format change.
- **Lineup clash.** When the event changed while the coach was picking, the picks stay on screen with "Save my picks" and "Open the newer lineup".

### Not in this change

- An imported card still can't be marked completed. The database lets only the player's own submit do that, so it needs a decision first.

### Verification

- See the PR body for each test and what was not run.
