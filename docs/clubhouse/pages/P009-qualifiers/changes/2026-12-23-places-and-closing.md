# P009 — Changelog

## 2026-12-23 — Every player finds their own place, and closing says what it does

```text
Design package: docs/clubhouse/qualifier-leaderboard/SPEC.md
PR/commit:      branch agent/qualifiers-majors
Contract IDs:   CH-09901, CH-09908
Actions:        none
Data impact:    none (the coach's board also reads saved places before the squad is confirmed)
Held items:     none
```

### Changed

- **A player with no round in, or out of the field.** Their own card, list entry
  and rounds now show, with "No rounds in yet", "Withdrawn" and so on. Before,
  they were missing from their own page.
- **A place for a player with no round.** An exempt player or a coach's pick now
  reads as made the team once the squad is confirmed.
- **Saved picks.** While a closed qualifier waits for the coach, saved places are
  marked "Picked, not confirmed" on the coach's board. Players don't see them.
- **After the last day.** A player reads "Past last day · awaiting coach's final",
  not "Closed", and the page still offers the round until the coach closes it.
- **Closing.** The closed note, the confirm and the round sheet say that a round
  already started can still be sent in. Standings are called final only once the
  squad is confirmed.
- **Ranking words.** No line lists "more rounds played" as a tie break any more,
  and the line under the title follows play.
- **Withdrawn players on desktop.** Average, total strokes and to par each sit in
  their own column.

### Verification

- `src/clubhouse/screens/qualifiers/__tests__/places-and-closing.test.tsx`,
  `board-v2/__tests__/derive.test.ts`, `closed-for-players.test.tsx`,
  `export.test.ts`, `src/clubhouse/__tests__/qualifiers.test.tsx`.
- No picture from the running app yet.
