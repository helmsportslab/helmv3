# P003 — Roster: wiring map

<!-- clubhouse:release-audit:start -->
## Current ownership audit — 2026-10-06

Root: `src/clubhouse/screens/roster`. The AST inventory found 13 source files,
8 overlay/control sites and 3 motion nodes. Roster cards/list, player peek,
invite, requests and read-only player view.

Exact call sites, direct package imports, responsive styles and mapped tests
are in the [all-page audit](../../ALL_PAGE_AUDIT.md#p003-roster). Shared
Modal/Menu/PhoneScreen owners and shell behavior are audited once there;
counts include wrappers rather than unique popups.
<!-- clubhouse:release-audit:end -->

## Entry point

```text
Route:                   /golf/dashboard/roster
Page:                    src/app/golf/(dashboard)/dashboard/roster/page.tsx (any signed-in session -> ClubhouseRosterRoute;
                         the flag and the Fairway branch were removed on 2026-11-14)
Old link:                roster/[id]/layout.tsx: redirectToClubhouse sends a coach
                         to stats?player=<id>, a player to roster (30806)
Clubhouse route adapter: src/clubhouse/routes/roster.tsx (session, then the active team through resolveClubhouseTeam;
                         the resolved role decides, not the coach row: coach -> the coach's screen, 30801; player ->
                         TeamRoster over loadPlayerRoster, 30804; no team -> RosterNoTeam for the dashboard role,
                         CH-3306 for a coach, CH-3308 for a player)
Server loader:           src/clubhouse/data/roster.ts loadRoster (team, members and join requests in one parallel round, then rounds,
                         focus areas, goals and this coach's notes in a second; each failed read logs through chLogServer('roster', …)
                         and never throws)
Player loader:           src/clubhouse/data/roster-player.ts loadPlayerRoster (the team row and the team's active members in one
                         parallel round; no coach read, join code, request, note or round, 30805; a failed read logs through
                         chLogServer('roster', …) and is a failed roster, CH-3210, never an empty one)
Screen:                  src/clubhouse/screens/roster/Roster.tsx (live container) -> RosterTeamCard, RosterLeaders,
                         RosterLimitLine, RosterList + RosterPeek (desktop; one layout, the list, #2955)
                         | RosterPhoneCrh (useChPhone, 820px; the classes-roster-home phone, approved 31 Oct)
Player screen:           src/clubhouse/screens/roster/TeamRoster.tsx (desktop, and the phone switch) | TeamRosterPhoneCrh.tsx;
                         read-only, 30804, CH-3807
Skeleton:                src/clubhouse/screens/roster/RosterSkeleton.tsx (CH-3401), from roster/loading.tsx
Route error view:        roster/error.tsx (RouteErrorBoundary)
```

## Added detail (1 January 2027)

Nothing new is read: every figure comes from `loadRoster` or
`loadPlayerRoster` as they stood. Ids are in
`config/clubhouse/controls/P003.json`.

| What | Who | Source | Opens |
| --- | --- | --- | --- |
| Best in each part of the game (`TeamParts`, CTL-P003-072) | Coach | `sgLegs` of active players with 3 counting rounds (`parts.ts` `teamParts`) | The leader's panel, or profile on iPhone |
| Where the strokes go (`PlayerParts`, CTL-P003-071) | Coach | `sgLegs`, rounded to add up to `sgPerRound` (`partRows`) | `stats?player=…&window=last10&tab=game#gm-<part>` |
| Scoring trend with average and low (`RosterTrend`) | Coach | `trend`, `trendDates` | |
| Recent rounds on the desktop panel (`PeekRounds`, CTL-P003-074) | Coach | `recent` | `rounds/<id>` |
| Working on (`PlayerWork`, CTL-P003-073) | Coach | `focusAreas`, `goals`, CoachHelm's counts | `stats?player=…&tab=dev`, or the deep dive |
| A leader's line of context (`leaderContext`) | Coach | `teamAvg`, the player's `avg` | |
| Their average against the team's, on the panel and profile (`againstTeam`) | Coach | `teamAvg`, the player's `avg` | |
| In your class (`RosterTeamCard`) | Player | `gradYear` of `ChTeammate` (`classmatesOf`) | |

A count that didn't load says "Didn't load" or a dash, never 0. Players still
get no teammate's score, average, strokes gained or form.

## End-to-end graph

```text
UI (RosterTeamCard, RosterLeaders, RosterList, RosterPeek, RosterRequests, InviteModal | RosterPhoneCrh, RosterProfileCrh, RequestsSheetCrh, PlayerActionsCrh)
↓
Action (useAction 'roster.<name>' in Roster.tsx, useJoinRequests.ts and RosterPeek.tsx; exportCsv and useCopyText are local)
↓
Client controller: useAction (offline refusal CH-1903, slow notice CH-1902, chReport + error toast + haptic, Retry).
                   What a change does on screen happens inside the action, so the toast's Retry finishes the job (31403).
↓
Server actions: src/app/golf/actions/roster.ts, teams.ts, v3/intent.ts
↓
Data: golf_team_members, golf_team_join_requests, golf_coach_player_intent (and a notification for the player)
↓
Revalidation: each write calls revalidatePath('/golf/dashboard/roster'); the page that comes back replaces the screen's copy (30303)
↓
Contract outcomes: CONTRACT.md (Bridge IDs 3ccii, catalog CH-3xxx)
↓
Bridge: recorded, not wired (D-68)
↓
Tests: src/clubhouse/__tests__/roster.test.tsx (63 cases), roster-player.test.tsx (19: the player's view and its loader)
```

The player's path is shorter: `loadPlayerRoster` → `TeamRoster` or
`TeamRosterPhoneCrh`, with no action that writes, no revalidation and no server
action: search and sort change only what the screen lists, and Try again
re-reads the page.

## Actions

Each action's record is in `config/clubhouse/pages/P003-roster.json`
(`actions`), and the whole list is readable in
`docs/clubhouse/generated/CLUBHOUSE_ACTION_MAP.md`. Offline, every write is
refused before anything is sent (30701, the shell's 10703, CH-1903).

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P003-REMOVE-PLAYER | Row menu › Remove from team; phone ⋯ › Remove from team; then Remove player | `remove.run` (Roster) | `removePlayerFromTeam` | golf_team_members | confirm 31101 · warning 31704 · in flight 30301 · lands 30901 · fails 30601 · refused 30803 · Retry 31403 |
| ACT-P003-CHANGE-STATUS | Row menu › Mark inactive / Mark active; phone ⋯ › the same; then the confirm | `changeStatus.run` (Roster), confirm in `StatusConfirm` (`screens/roster/RosterStatus.tsx`) | `updatePlayerStatus` (resolves the coach's active team through `resolveCoachActiveTeam` with the active-team cookie, as the route's `resolveClubhouseTeam` does) | golf_team_members (status) | confirm 31102 · in flight 30202 · lands 30901 · fails 30619 · refused 30803 · Retry 31403 |
| ACT-P003-ADD-NEW-PLAYER-EVENTS | The New Player Joined notice (`?newPlayer=`), or right after Approve; then Add all | `useAction('roster.addNewPlayerEvents')` in `NewPlayerEvents` (`screens/roster/NewPlayerEvents.tsx`, mounted by `routes/roster.tsx`) | `newPlayerEvents` (count, reads only), then `addPlayerToComingEvents` (`actions/new-player-events.ts`; the coach's active team, the list worked out again on the server) | golf_event_attendance (one insert; rows already there are left alone) | confirm 31103 · fails 30624 · Retry 31403 |
| ACT-P003-APPROVE-REQUEST | Approve (desktop card; phone sheet) | `jr.decide(request, true)` | `acceptJoinRequest` | golf_team_join_requests, golf_team_members, notifications | optimistic 31301 · lands 30901 · fails 30602 · refused 30803 · Retry 31403 |
| ACT-P003-DECLINE-REQUEST | Decline (desktop card; phone sheet) | `jr.decide(request, false)` | `rejectJoinRequest` | golf_team_join_requests, notifications | optimistic 31301 · lands 30901 · fails 30603 · refused 30803 · Retry 31403 |
| ACT-P003-APPROVE-ALL | Phone sheet › Approve all | `jr.approveAll` | `acceptJoinRequest`, one at a time (D-55) | golf_team_join_requests, golf_team_members, notifications | in flight 30302 · lands 30901 · some fail 30607 · Retry re-runs the failures 31401 |
| ACT-P003-SAVE-NOTE | The note field, on leaving it | `save.run` (CoachNote) | `setIntent` | golf_coach_player_intent | limit 30501 · locked 30616 · kept on failure 31201 · trimmed 32001 · lands 30901 · fails 30604 · refused 30803 · reads back 31203 · Retry 31403 |
| ACT-P003-EXPORT-CSV | Export (desktop) | `exportCsv` | — (a download from the rows on screen) | — | names written as text 30502 · lands 31702 · blocked 30605 |
| ACT-P003-COPY-JOIN-CODE | Copy (Invite sheet, empty state, phone requests sheet) | `copy` (`useCopyText`) | clipboard | — | lands 31703 · fails 30606 · no code 30404 · code didn't load 30614 |
| ACT-P003-SHARE-INVITE | Share (Invite sheet) | `share` (InviteModal) | `navigator.share`, then copy | — | fails 30606 |
| ACT-P003-EMAIL-INVITES | Send invite / Send n invites (Invite sheet › Or email them) | `submit` (`InviteByEmail`, through `useAction`) | `emailPlayerInvites` (`src/app/golf/actions/team-management.ts`; `gateUserAction`, then `sendGolfPlayerInviteEmails` behind `gateCustomerEmail`) | golf_coaches, golf_teams (read); Resend (send) | fails 30680 · unreadable address 30580 · labelled chips 31880 · email off 30780 |
| ACT-P003-OPEN-INVITE | Invite players (header, empty state, phone top bar), or arriving with `?invite=1` (Home's first run) | `setInvite(true)`; the arrival through the `linkedInvite` effect in `Roster` | — | — | opens once, param dropped 30102 |
| ACT-P003-OPEN-PLAYER | A table row, a Needs a look chip; phone row | `select`, `openPlayer` | — (already loaded) | — | ready 30101 · link 30102 · no rounds 30405 · counts didn't load 30615 · tick 31701 |
| ACT-P003-FILTER-PLAYERS | Search, the status pills, the sort | `setQ`, `setShow`, `setSort` | — | — | nobody matches 30402 · nobody in the filter 30403 · tick 31701 |
| ACT-P003-TRY-AGAIN | Try again on the roster, stats, requests or join code notice | `router.refresh` | — (the page is read again) | — | follows the refresh 30303 · whole page 31402 · roster 30608 · stats 30609 · requests 30610 |

The player's view (`TeamRoster`, `TeamRosterPhoneCrh`) has no write and no link
out (30804, CH-3807):

| Action | Control | Handler | Service | Data | Contracts |
| --- | --- | --- | --- | --- | --- |
| ACT-P003-PLAYER-VIEW | Search and the sort | `setQ`, `setSort` | — (the roster is already loaded) | — | nobody matches 30402 · tick 31701 · read-only 30804 · text, not controls 31807 |
| ACT-P003-PLAYER-TRY-AGAIN | Try again on "The roster didn't load." | `router.refresh` | — (the page is read again) | — | roster 30617 · crash 30618 |

Links out are plain links through `rebuiltHref`, so a destination that is not
rebuilt for the role is not offered:

| Link | From | To |
| --- | --- | --- |
| View insights | row menu (desktop List view), first item | `coachhelm?player=<id>` (CoachHelm opens on the player) |
| View stats | row menu, phone ⋯ sheet | `stats?player=<id>` |
| Open full profile | desktop panel | `stats?player=<id>` |
| All N | phone profile | `stats?player=<id>&window=season&tab=rounds` (D-53) |
| Message | desktop panel and row menu; phone profile | `messages` (desktop); `messages?player=<id>` (phone) |
| Plan 1:1 (phone), Schedule 1:1 (desktop panel) | phone profile; desktop panel | `calendar?new=1&with=<id>` (D-52) |
| Open team settings | Invite sheet, when the team has no join code | `settings?section=team` |

## Components

| Path | Purpose | States |
| --- | --- | --- |
| `routes/roster.tsx` | The route adapter: the session, the active team, then the coach's or the player's loader and screen | 30801, 30804, CH-3306, CH-3308 |
| `screens/roster/Roster.tsx` | The container: `players`, Remove, Export, filters, Invite, the phone switch, the section boundaries; also `RosterList` (the table) and `InviteModal` | 30101, 30303, 30401 to 30404, 30502, 30601, 30605, 30606, 30608, 30609, 30611 to 30614, 31101, 31704 |
| `screens/roster/RosterStatus.tsx` | The Mark inactive / Mark active confirm (`StatusConfirm`) and its toast copy (`statusCopy`) | 30202, 30619, 31102 |
| `screens/roster/RosterPeek.tsx` | The desktop panel and `CoachNote` (shared with the phone profile) | 30405, 30501, 30604, 30615, 30616, 31201, 31203, 32001 |
| `screens/roster/RosterRequests.tsx` | The desktop join requests card | 30610, 31301 |
| `screens/roster/RosterTeamCard.tsx` | The team card (coach and player, one card; a player's holds no injured, waiting or top five) | 30804 |
| `screens/roster/RosterLeaders.tsx` | The leader cards, each naming its figure's window (season average over three or more rounds, last three, strokes gained a round; prod audit 2026-11-15) | 30615 |
| `screens/roster/RosterLimit.tsx` | The roster limit (F-05, NCAA D-I 17.2: 9 count): the header's count, the over-limit warning (CH-3981), the limit sheet and a row's "doesn't count" (CH-3082); the division default until its held migration is applied | CH-3981, CH-3082 |
| `screens/roster/InviteByEmail.tsx` | Invite sheet › Or email them: address chips and one send | 30680, 30580, 31880, 30780 |
| `screens/roster/useJoinRequests.ts` | The requests, optimistic; Approve and Decline; Approve all | 30302, 30602, 30603, 30607, 31301, 31401, 31403 |
| `screens/roster/RosterPlace.tsx` | The place on a coin in the coach’s list (`PlacedCoin`), from `rosterPlaces` in `sort.ts`; never drawn for a player | — |
| `screens/roster/RosterPhoneCrh.tsx` | The phone list (`RosterPhoneCrh`; was `RosterPhone.tsx`, renamed when the classes-roster-home flag was removed, 2026-11-11), the requests row and sheet (`RequestsRow`, `RequestsSheetCrh`; opened once by the bell's `?tab=requests`; on desktop `Roster.tsx` focuses the `RosterRequests` card for it instead) and ⋯ sheet | 30102, 30302, 30401, 30608 to 30610, 31901 |
| `screens/roster/RosterProfileCrh.tsx` | The phone's pushed profile (was `RosterProfile.tsx`): This season, Scoring trend, Recent rounds, About, Availability, Coach's note, CoachHelm | 30405, 30609, 31203 |
| `screens/roster/RosterSkeleton.tsx` | Route skeleton | 30201 |
| `screens/roster/RosterNoTeam.tsx` | No team (`viewer`: a coach's or a player's words) | CH-3306, CH-3308 |
| `screens/roster/TeamRoster.tsx` | The player's roster: header, search, sort, the table (plain text), the phone switch | 30804, 30402, 30617, 30618, 30407, 31807 |
| `screens/roster/TeamRosterPhoneCrh.tsx` | The player's phone list (was `TeamRosterPhone.tsx`): the team card with active and class mix, a sticky sort, then Coaches and Players as plain rows | 30804, 30617, 30407, 31807 |
| `screens/roster/team.ts` | The player's sort (name, class, handicap) and the "You · Senior" line | 30804 |
| `screens/roster/useCopyText.ts`, `screens/roster/format.ts` | Copy with a toast; handicap and row-note formatting | 30606, 31703 |

## Hooks

| Path | Type | Used by |
| --- | --- | --- |
| `src/clubhouse/lib/use-action.ts` (`useAction`) | Clubhouse | Roster.tsx, useJoinRequests.ts, RosterPeek.tsx |
| `src/clubhouse/screens/roster/useJoinRequests.ts` | Clubhouse | Roster.tsx, RosterRequests.tsx, RosterPhoneCrh.tsx |
| `src/clubhouse/screens/roster/useCopyText.ts` | Clubhouse | Roster.tsx, RosterPhoneCrh.tsx |
| `src/clubhouse/lib/use-phone.ts` (`useChPhone`) | Clubhouse | Roster.tsx, TeamRoster.tsx |
| `src/clubhouse/shell/phone-chrome.tsx` (`PhoneTop`, `useBackFromMore`, `usePhoneStackHistory`) | Clubhouse | RosterPhoneCrh.tsx, TeamRosterPhoneCrh.tsx (`PhoneTop`, `useBackFromMore`) |
| `src/clubhouse/lib/haptics.ts`, `lib/track.ts`, `lib/motion.ts`, `lib/reduced-motion.ts`, `screens/roster/format.ts` | Clubhouse | throughout |

## Services / server actions

| Name | Path | Existing/New/Held | Purpose |
| --- | --- | --- | --- |
| removePlayerFromTeam | actions/roster.ts | Existing | end a membership (the account and stats stay) |
| updatePlayerStatus | actions/team-management.ts | Existing | set a membership Active or Inactive (coach only; the coach's active team) |
| getTeamJoinRequests, acceptJoinRequest, rejectJoinRequest | actions/teams.ts | Existing | the pending requests and the two decisions |
| setIntent | actions/v3/intent.ts | Existing | the coach's note (`notes` on golf_coach_player_intent) |
| loadRoster | src/clubhouse/data/roster.ts | New (Clubhouse only) | one server read for the whole page |
| loadPlayerRoster | src/clubhouse/data/roster-player.ts | New (Clubhouse only) | a player's team: its name and season and its active members' name, class year and handicap |
| loadSeasonRounds | src/clubhouse/data/season.ts | Shared by Clubhouse pages | the season's countable rounds, 1 August to 31 July |

## Data resources

### DATA-ROSTER

```text
Tables:   golf_teams (name, join_code, season), golf_team_members (status, jersey_number, joined_at) with golf_players
          (name, class year, hometown, high school, handicap), golf_rounds (the season's countable rounds),
          golf_player_focus_areas (active or in_progress, as Fairway counts them), golf_goals (active)
RPCs:     none
Storage:  none
Realtime: none
Cache:    none of its own; the page is read per request, and each write revalidates /golf/dashboard/roster
RLS:      the reads use the RLS-scoped server client; the actions check the coach and the coach's team first
Read path:  loadRoster (server), one pass in two parallel rounds
Write path: removePlayerFromTeam
```

### DATA-PLAYER-ROSTER

```text
Tables:   golf_teams (name, season), golf_team_members (status = active, team_id) with golf_players (id, first_name,
          last_name, graduation_year, handicap, handicap_index)
RPCs:     none
Storage:  none
Realtime: none
Cache:    none; read per request
RLS:      the RLS-scoped server client: a player reads their own team's row and members, and the teammates' player rows
          through the teammate policy (active members of one team). Nothing else is asked for (30805): no join code,
          requests, notes, email, phone, avatar, hometown, rounds, focus areas or goals
Read path:  loadPlayerRoster (server), one parallel round
Write path: none
```

### DATA-JOIN-REQUESTS

```text
Tables:   golf_team_join_requests, golf_team_members, notifications
Read path:  getTeamJoinRequests (pending requests of the coach's team)
Write path: acceptJoinRequest (adds the player as active, marks the request approved), rejectJoinRequest (marks it rejected).
            Both write the player's notification with the admin client, server side, because a coach cannot write another user's row.
```

### DATA-NOTES

```text
Tables:   golf_coach_player_intent (coach_id, player_id, notes)
Read path:  loadNotes in loadRoster, filtered by coach_id (30802)
Write path: setIntent (an upsert on coach_id and player_id, after verifyPlayerAccess)
```

### DATA-ROSTER-HELM

```text
Loader:   src/clubhouse/data/roster.ts loadRoster -> loadHelm (spec D build B,
          2026-10-21), beside the rounds, focus areas, goals and notes; never
          throws
Gate:     loadCoachHelmGate(coachId): off -> { status: 'off' } and nothing else
          is read; a failed lookup -> 'failed'
Ids:      the coach's own team membership rows (golf_team_members, active and
          inactive), the session's client (RLS as for the Board)
Tables:   golf_coach_insights (loadVisible, the Board's visible-rows read, no
          exposure recorded), golf_teams + golf_pga_standards (coachTour),
          golf_rounds (newestRounds from earliestStaleFloor)
Count:    countReads (data/coachhelm-classify.ts) per player: current findings
          costing, current strengths working; notes and out-of-date reads not
          counted. A player with none is absent ("No reads yet")
Answer:   ChRoster.helm = { status: 'on', byPlayer } | { status: 'off' } |
          { status: 'failed' } (CH-3212)
Legs:     ChRosterPlayer.sgLegs from summarizePlayer (data/season.ts, already
          loaded); the caption is legsCaption (screens/roster/format.ts)
Screen:   RosterPeek HelmBlock and LegsCaption; RosterProfileCrh HelmPanel and
          LegsCaption
```

## Held dependencies

- `docs/clubhouse/held/data/roster-availability.md` (the migration is written
  and held; nothing reads or writes the columns)

## Impact notes

- `removePlayerFromTeam`, the join request actions and `setIntent` live outside
  `src/clubhouse` (they served Fairway too until 2026-11-14). Roster shows the
  server's `error` when it is one short sentence, and its own hint otherwise.
- `useAction` re-runs only the action function on Retry. Anything the screen
  must do after a success therefore lives inside the action (31403).
- `data.players` and `data.requests` are the server's. The screen holds only
  what it changed since the page arrived, and a new page replaces it (30303).
- The sidebar's join requests count is the shell's own read (10609 when it
  fails). Roster does not update it. Not verified: whether it refreshes after an
  approval.
- `/golf/dashboard/roster/[id]` was Fairway's player page and is not rebuilt:
  its layout sends a coach to `stats?player=<id>` and a player to the roster
  (30806).
- The player's view reads through a separate loader on purpose. Adding a field
  to `ChTeammate` is a privacy decision (30805): the test that lists the
  selected columns and the tables asked for fails until it is made on purpose.
  Scores are not a teammate's to read here (the Home contract, 20803).
