# Shared pieces — 2026-12-23 — a player marked inactive

A player marked inactive is still on their team, so a join is refused. Every
page outside Settings told them they weren't on a team (SET-C6).

- `ui/NoTeam.tsx` now names that team and says who can change it, with no button
  to a join that would be refused. Coaches, and players on no team, see what they
  always did.
- The team comes from `ChShellData.inactiveTeam`, through `useInactiveTeam()`
  (`shell/context.tsx`). The read that fills it belongs to the settings group;
  until it lands nothing changes on screen.

Held by `ui/__tests__/no-team.test.tsx`.
