# Feature: Roster And Team

## Status

- active

## Current State

Roster and Team cover team membership, invite codes, player roster management, pending join requests, player profiles, and role-specific team information.

Coaches use roster/team views to manage membership and inspect players. Players use team views to understand their coach, roster, recent announcements, and pending tasks.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/dashboard/roster/page.tsx`
- `src/app/golf/(dashboard)/dashboard/roster/[id]/page.tsx`
- `src/app/golf/(dashboard)/dashboard/team/page.tsx`

### Components

- `src/components/golf/roster/**`
- src/components/fairway/pages/team/FairwayTeamSettings.tsx (was removed with Fairway, 2026-11-14)
- src/components/fairway/pages/team/FairwayTeamInfo.tsx (was removed with Fairway, 2026-11-14)
- team-pulse-card was removed; no successor component

### Actions

- `src/app/golf/actions/roster.ts`
- `src/app/golf/actions/teams.ts`
- `src/app/golf/actions/team-management.ts` (`updatePlayerStatus`, `setPlayerAvailability`)
- `src/app/golf/actions/player-profile-stats.ts`

## Core Data

- `golf_players`
- `golf_coaches`
- `golf_teams`
- `golf_team_members`
- `golf_team_join_requests`
- `golf_team_coach_staff`
- `users`
- Team view also reads announcements, tasks, assignments, and recent player stats.

## Data Flow

```txt
Roster list
  -> read team members, players, join requests, recent round summaries
  -> render roster cards, status, online state, pending requests

Player profile
  -> read player profile and recent rounds
  -> suspense-load stats sections

Team page
  -> coach sees editable team settings
  -> player sees read-only team info, roster snapshot, announcements, and tasks
```

## Business Rules

- Coach membership and team management must route through `golf_team_coach_staff`.
- Player status transitions are operational state: active, inactive, redshirt, medical, transfer.
- Pending join requests should not become active membership without the intended approval path.
- Availability (`golf_team_members.availability`: available, injured, away, and `availability_updated_at`) is
  display only on the coach's roster. It never changes team access, which is `status`. Only a coach of the team writes
  it (`golf_team_members_update_coach`, through `setPlayerAvailability`); players have no UPDATE policy, so there is no
  self-report. There is no note: teammates can read every column of their team's rows (select_v5), so
  `availability_note` is not read or written anywhere (the action refuses a note) until a coach-only store exists,
  which needs a held migration (docs/clubhouse/held/data/roster-availability.md).
- Redshirt (`golf_team_members.redshirt`, held migration 20261223210000) is a fourth word beside those, in its own
  column, set through the same `setPlayerAvailability`. It counts as out and never ends by itself. Until the column is
  there it is not offered (`src/clubhouse/data/redshirts.ts`).
- Emailed invites still waiting (a new table in the same held migration, not live yet) hold the address, the coach who sent it
  and when, for that team's coaches only. `emailPlayerInvites` records them and clears those who joined;
  `removePlayerInvite` deletes one. Read by `src/clubhouse/data/invites.ts`.
- Owner picks, 2026-12-03 (P003 ROS-1 to ROS-10, option A; ROS-3 contact details deferred for a security review):
  the coach's phone roster lists Can play, then Out (injured and away together, each with since when), then Inactive;
  a row swipes right to Message and left to the two availability states the player is not in, through the same
  `setPlayerAvailability` (coach of the player's team only), with an "Actions for {name}" button as the visible way;
  an injury marked `STALE_INJURY_DAYS` (21) or more days ago asks whether it still holds; the desk shows availability
  in its own column with an Out filter; one waiting join request is approved or declined on the page (the same
  `acceptJoinRequest` / `rejectJoinRequest`); the phone pulls to refresh (the shell's, held off while a roster write is
  in flight) and says "Updated h:mm". A player can message a coach from the Coaches card (`?user=<coach user id>`):
  the player's loader reads `golf_coaches.user_id` for it, and a teammate is still never messaged from the roster.
- Roster/player profile data must be team-scoped.
- Held, not applied (2026-11-10, `supabase/migrations/HELD.md` rows `20261110090200` to `20261110090700`): once
  applied, a roster or staff write also keeps Messages in step. A player who becomes `active` or a coach who is
  staffed is put in the team's channel (created if the team has none); a person whose last role on the team ends is
  taken out of the team's channel and team chats. The triggers never fail the roster write: an error is a WARNING.
  See "Held, not applied: one channel per team" in `memory/features/team-communications.md`.
- Player profile stats are derived from rounds and cache/source data, not hand-entered roster fields.
- Roster card avg score, rounds count, trend and SG: Total use countable
  rounds only (see "Countable rounds" in `memory/features/stats-analytics.md`);
  SG: Total is the mean of per-round `golf_round_stats_cache` values, not the
  lifetime player cache.

## UI Contract

- Roster needs clear search/filter/status affordances and pending-request visibility.
- Player profile needs identity, role/status badges, recent rounds, and stats sections without blocking the whole page.
- Team page must visibly distinguish coach-editable settings from player read-only info.
- Team Info staff rows name the role once, in the pill. A stored
  `golf_coaches.title` shows only when it says something else, like "Director
  of Golf" (src/components/fairway/pages/team/staff-title.ts (was removed with Fairway, 2026-11-14), 2026-09-27).
- Empty states should distinguish no players, no pending requests, and no recent player activity.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

## Known Risk Areas

- Joining, approval, and active membership can drift if `golf_team_join_requests` and `golf_team_members` are not updated intentionally.
- Coach/team access bugs can expose roster details across teams.
- Online status based on `users.last_seen` should remain a lightweight signal, not a permission source.

## Tests To Prefer

- `e2e/roster.spec.ts` no longer exists — golf roster flows are covered by `e2e/golf-dashboard.spec.ts`
- the team-pulse-card test was removed with its component
- RLS tests for team membership and join-request changes.

## Related Docs

- `memory/context/golfhelm-features.md`
- `docs/architecture/USER_ROLE_DATA_OWNERSHIP.md`
- `memory/features/auth-onboarding-join.md`

The player roster owns the standard 16px phone gutter when used as a page. Phone teammates use
compact rows with one 44px message action; embedded rosters retain their host gutters, and desktop
cards keep their existing layout. The route skeleton follows the compact player anatomy.

## Clubhouse view (the Clubhouse UI flag in `config/feature-flags.yml`, 2026-09-29)

Behind the flag, coaches get the Clubhouse Roster (`src/clubhouse/screens/roster/`) at `/golf/dashboard/roster`, on
the existing roster and join-request actions. The status pill is read-only pending owner question Q-1 (inactive
membership revokes RLS access). Checklist: `docs/clubhouse/screens/roster.md`.

Phone (below 820px; owner design; spec `docs/clubhouse/phone/roster.md`; D-50 to D-59). `RosterPhone` replaces the
cards: a sorted list (Avg, SG, Name by last name), then Inactive (`status = inactive`), with a pushed player profile.
The profile shows real fields only; no captain, major, birthday, home course or bio columns are added (D-51).
- **Approve all** (D-55) calls the existing `acceptJoinRequest` one request at a time, through
  `useAction('roster.approveAll')`. There is no bulk server action, so each approval keeps its own checks.
  - Every failure is named, and the toast says how many were added (CH-3007).
  - The toast's Retry only re-runs the failures.
  - The list and actions live in `useJoinRequests`, shared with the desktop card.
- `ChJoinRequest` also carries `classYear`, `gradYear` and `requested` ("yesterday"), from the same
  `getTeamJoinRequests` read.
- **Plan 1:1** links to `calendar?new=1&with=<playerId>` (D-52), and "All N" rounds to
  `stats?player=<id>&window=season&tab=rounds` (D-53).

## Classes, Roster and coach Home refresh (flag off)

`clubhouse_classes_roster_home_v1` is off in every environment. It sets
`data-ch-crh="on"` on the Clubhouse root and the screen roots, and leaves practice
rounds out of the lane's averages. With it off, today's screens render unchanged.
It has no migration. Screens: `src/clubhouse/screens/roster/RosterPhoneCrh.tsx`,
`src/clubhouse/screens/classes/ClassesCrh.tsx`. Home had a third, `HomeDeskCrh`,
until the RD-002 Tile board replaced it; the board has no flag variant.
