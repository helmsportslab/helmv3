# Team rounds: event boards and a player filter (RD-004)

- Each tournament or qualifier the team played this season gets its own leaderboard on Team rounds, newest first, ranked by the
  qualifier page's rule (`data/team-events.ts`). The latest event is the green feature board (top 3 on the phone, top 5 on
  desktop, "All N players" opens the rest); the others are plain boards. A row is one link to the player's latest round in the
  event. A withdrawal sorts last with "WD after N".
- The Events, Practice and All tabs replace By month and By player. All is the old ledger, unchanged.
- Steps 4 and 5 of the build order are in this change: `EventBoard.tsx`, the tabs and the page in `TeamRounds.tsx`, the `.ch-trb-`
  styles in `rounds.css`. The form card, the Players rail, `?player=`, the new states and the motion follow in later steps of the
  same branch.

Code: `screens/rounds/EventBoard.tsx`, `screens/rounds/TeamRounds.tsx`, `styles/rounds.css` (`.ch-trb-`).
Verification: `screens/rounds/__tests__/event-board.test.tsx`, `team-rounds-*.test.tsx`.
