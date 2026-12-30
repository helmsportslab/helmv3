# Tournaments — 2026-12-23 — Publishing a lineup tells the team

- **Publishing a lineup (TRN-C38)** sends its bell and push to every active
  player on the event's own team, whichever team the coach has open. Before,
  only the players in the lineup heard, so a player left out learned it from a
  teammate.
- **Publishing it again** tells only the players whose place changed: added,
  taken off, or moved to another role or spot. When no place changed, nobody is
  told.
- **If the roster can't be read, the lineup is not published**, and the page says
  so. Publishing again then tells everyone it should. Before, it was published
  without the notice, and publishing again told nobody because no place had
  changed. A notice that fails later, while it is being sent, is logged and not
  sent again: nothing stored says so, and that would need a database change.
- The page says which of these happened, and so do CoachHelm's publish card
  and its receipt, which count the same people (`src/lib/golf/lineup-audience.ts`).
