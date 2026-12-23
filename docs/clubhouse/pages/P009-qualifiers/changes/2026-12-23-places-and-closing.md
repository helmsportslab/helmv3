# P009 — Changelog

## 2026-12-23 — Every player finds their own place, and closing says what it does

```text
Design package: docs/clubhouse/qualifier-leaderboard/SPEC.md
PR/commit:      branch agent/qualifiers-majors
Contract IDs:   CH-09901, CH-09908, CH-09912, CH-09015, CH-09507, CH-09501, CH-09503
Actions:        advanceSelectionState says how many exempt players got no pick;
                chooseQualifierTiePlace takes an optional reason
Data impact:    no schema change. A reason for a place at the cut is kept with that
                selection. The coach's board also reads saved places before the squad
                is confirmed
Held items:     none
```

### Changed

- **A player with no round in, or out of the field.** Their own card, list entry
  and rounds now show, with "No rounds in yet", "Withdrawn" and so on. Before,
  they were missing from their own page.
- **A place for a player with no round.** An exempt player or a coach's pick now
  reads as made the team once the squad is confirmed.
- **Saved picks.** While a closed qualifier waits for the coach, saved places
  are marked "Picked, not confirmed" on the coach's board. Players don't see
  them. In a reopened squad, the places the scores gave are not marked as picks.
- **After the last day.** A player reads "Past last day · awaiting coach's
  final", not "Closed", and the page still offers the round until the coach
  closes it.
- **Closing.** The closed note, the confirm and the round sheet say that a round
  already started can still be sent in. Standings are called final only once the
  squad is confirmed.
- **Ranking words.** No line lists "more rounds played" as a tie break any more,
  and the line under the title follows play.
- **Withdrawn players on desktop.** Average, total strokes and to par each sit
  in their own column.
- **Before the standings close.** The question a coach confirms names who gains,
  loses or ties for a place on score, and which exempt players take a pick.
- **Exempt players when selecting starts.** With fewer picks than exempt
  players, the coach is told how many have no place. A player who withdrew or
  left the team no longer takes a pick. An exempt player with no round in can be
  picked.
- **A tie at the cut.** The coach can add why a level player got the place, up
  to 280 characters. Only coaches see it. If the place was taken back meanwhile,
  the reason isn't saved and the place stays taken back.
- **Choosing a pick.** Each player shows their last three totals, season average
  and average at this qualifier's courses. Practice and 9-hole rounds are left
  out, as on the roster.
- **The score a player needs.** When the player at the line has finished every
  round, the card says it: "Shoot −4 or better in your last round to pass Eli,
  who is finished at +4." With "best rounds count" it speaks only with one round
  left.
- **A card from another course.** The coach reads which round number has a card
  from a course it wasn't set for, and who played it. The standings still count
  the cards as posted.
- **The Helm admin page.** The stored place, which the app no longer fills, is
  gone from a player's admin page.
- **The coach's phone page.** Pairings, courses, scoring rules and the confirmed
  squad are back, under the leaderboard.

### Verification

- `src/clubhouse/screens/qualifiers/__tests__/places-and-closing.test.tsx`,
  `board-honesty.test.tsx`, `board-v2/__tests__/derive.test.ts`,
  `closed-for-players.test.tsx`,
  `export.test.ts`, `src/clubhouse/__tests__/qualifiers.test.tsx`,
  `selection-order.test.tsx`, `selection-adjust.test.tsx`,
  `src/clubhouse/data/__tests__/qualifier-form.test.ts`,
  `src/lib/coachhelm/v3/qualifying/__tests__/places-at-close.test.ts`.
- No picture from the running app yet.
