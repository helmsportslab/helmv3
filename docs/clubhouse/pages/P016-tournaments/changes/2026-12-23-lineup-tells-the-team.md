# Tournaments — 2026-12-23 — Publishing a lineup tells the team

- **Publishing a lineup (TRN-C38)** sends its bell and push to every active
  player on the event's own team, whichever team the coach has open. Before,
  only the players in the lineup heard, so a player left out learned it from a
  teammate.
- **Publishing it again** tells only the players whose place changed: added,
  taken off, or moved to another role or spot. When no place changed, nobody is
  told.
- The page says which of these happened, and so does CoachHelm's publish card,
  which counts the same people (`src/lib/golf/lineup-audience.ts`).
