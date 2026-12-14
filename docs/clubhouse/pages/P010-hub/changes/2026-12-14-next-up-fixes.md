# Team Hub "Next up" fixes

- The opening tab draws in place. Steps only rise in on a tab the coach or
  player moves to, so the first paint is no longer blank while every step
  fades in (`HubRiseContext` in `next/cards.tsx`, set from `TeamHub.tsx`,
  which keeps the state because `Swap` remounts the tab body).
- A link to a recent past trip opens that trip, not "That trip isn't here":
  the chosen trip is looked up in every loaded trip.
- Home's Itinerary opens Travel on the trip Home showed, not the next one.
- Waiting on no longer says "Everyone is square" when replies,
  acknowledgements or task progress failed to load; it says which didn't
  load instead.
- Restores the owed-posts read (`data/owed-acks.ts`) that the haptics merge
  undid, so Waiting on and Your queue count unacknowledged posts again.

Verification: `hub-next.test.tsx` (four new cases), the hub and owed-acks
suites, `npm run check:changed`.
