# A player marked inactive sees which team they are still on

**Pages:** Settings (P008), join a team (P015), Roster requests (P003)

## What a player or coach notices

- A player marked inactive sees "You’re still on Pinecrest, marked inactive" and
  what to do next, instead of a join form that refuses every code.
- The same words show when they enter a code or ask to join, on the same team or
  another one.
- A coach accepting a request from a player who is on another team keeps the
  request. It used to be turned down for good.
- A coach accepting a request from a player already on this team as inactive is
  told to make them active.

## Why

- Settings looked only at active places on a team, so an inactive player looked
  like someone with no team.
- Accepting treated any second place on a team as a final no, even one that had
  been removed.

**Code:** `src/lib/golf/inactive-team-words.ts`,
`src/lib/golf/own-inactive-team.ts`, `src/app/golf/actions/teams.ts`,
`src/clubhouse/data/settings.ts`

**Tests:** `accept-join-request-other-team`, `join-team-rls-blocked-read`,
`auth-join`, `settings`, `settings-server`

**Not in this change:** a removed player who enters a code is still refused
inside the database's own join step. That needs a database change.
