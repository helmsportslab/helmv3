# P003 — Roster: page contract

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

RosterPeek uses zero-duration transitions when motion is disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 14 mapped actions.
Existing Bridge IDs, catalog rows and generated contract tables remain
authoritative. Check profile push/pop, note blur save, approve/decline
feedback and roster refresh without losing scroll.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p003-roster) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour Roster promises, by the 25 V2 categories (D-69). A contract's
number is its Bridge ID (D-68: namespace 3, category, item); `Code` is the
catalog code on the element and in the test
(`docs/clubhouse/catalog/roster.md`).
Rows without a code are behaviours with no single element, recorded in
`config/clubhouse/bridge-contracts.json` by hand. The shell's contracts (P001,
namespace 1) apply here too and are named where they carry a category.
`clubhouse:check` holds this file to the registry.

## 01 — Default / core UI

Status: DEFINED

Roster opens on the active players as a table, best scoring average first, with
the join requests and Needs a look above them, all from the server's first
render (30101). On the phone it is the list screen. A ?player= link opens that
profile on the phone only, and does nothing on desktop (30102). The bell's
join-request notice (?tab=requests) opens the phone's requests sheet once when
a request is waiting; on desktop it takes focus to the requests card under the
header (with none waiting nothing moves), and a
?invite=1 link (Home's first-run Invite players) opens the invite sheet once on
desktop and the phone; each param is dropped, closing the sheet spends it, and
only the coach's roster reads them (a player's roster and the no-team page
ignore them) (30102). On desktop a
click on a player's name goes to that player's profile
(`/golf/dashboard/stats?player=<id>`, owner 2026-10-08); where that page isn't
rebuilt it opens the peek instead. The peek opens from a Needs a look chip. The
phone is unchanged: a row pushes its own profile.

Availability (2026-10-21, spec C) is whether a player can play: Available,
Injured or Away (`golf_team_members.availability`, and when it changed). It is
the word only: there is no note, because golf_team_members_select_v5 lets every
teammate read every column of their team's rows, so `availability_note` is never
read or written until a coach-only store exists (a held migration; see
docs/clubhouse/held/data/roster-availability.md). It is display only, on the
coach's roster: it never changes team access, which is the status (Active or
Inactive, Mark inactive). The two never share a phrase, and the control's
caption says so: "Shows on your roster only. It never changes their team access;
Mark inactive does." The row menu (kebab and right-click, one
list) offers the two states the player is not in after the links, then Mark
inactive or active and Remove; no confirm. The list's line under the name and the
phone row read "Injured" in plain ink; the desktop
panel and phone profile add the word to the identity line and an Availability
section (Segmented) above the coach's note. The head counts "· 1 injured · 1
away" among the active players. Needs a look leaves out a player who is out;
rankings, the strip and the team average are unchanged. The export adds
Availability after Status. Players see none of it in v1: their roster reads
`player_id` only, since teammates may read every column of a team's rows.
`?state=availability` in the preview shows Ava injured and Luca away.

Redshirt (2026-12-23, roster-20) is a fourth word beside those three, kept in its
own column (`golf_team_members.redshirt`, held migration 20261223210000) so the
check on `availability` stays as it is. It counts as out, is counted by its own
word, and ends only when a coach picks another word. It is offered only once the
column is there. The phone's swipe keeps its two choices; Redshirt is in the
menus and the Availability control.

Invites (2026-12-23, roster-23): Invite players lists the addresses emailed an
invite that have not joined (`golf_player_invites`, same held migration), read
and written by that team's coaches only. Resend sends to one address again from
the next day; Remove takes it off the list and emails nobody.

Owner picks of 2026-12-03 (option A of each, tab-p003-roster): who can play
leads the phone roster, with injured and away together under Out and the team
card counting each (30190); a coach's phone row swipes to Message or
availability, with a visible way for VoiceOver and a keyboard (30191); a join
request says who is asking, and one request is decided on the page (30192); an
injury marked 21 days ago or more asks whether it still holds (30193); the desk
says availability in its own column, with an Out filter (30194). These replace
the phone's Injured card and the desk's Status column described above.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30101 | — | `ROSTER_READY` | Roster opens with the team line, the join requests, Needs a look and the active players as a table by scoring average, all from the server's first render; on the phone, the list screen with the same players as rows. |
| 30102 | — | `DEEP_LINK_OPENS_PROFILE` | On the phone, a link with ?player=<golf_players.id> opens that player's profile once and the address is cleaned; an id that is not on this roster opens the list and nothing else. Desktop ignores ?player=. The bell's join-request link (?tab=requests) opens the phone's requests sheet once when a request is waiting, and ?invite=1 (Home's first-run Invite players) opens the invite sheet once on desktop and the phone; each param is dropped, closing the sheet spends it, and only the coach's roster reads them. |
| 30180 | — | `ROSTER_LIMIT_COUNTED_UNDER_THE_HEAD` | The coach's Roster states the team's roster limit under the head (launch readiness F-05; NCAA Division I Bylaw 17.2: 9 in golf, a conference or the coach may set fewer): '7 of 9 count toward the roster limit.', counting active players only and leaving out a player marked as not counting (a designated student-athlete or a medical exemption), who says 'Not counted' in their row. A Division I team starts on at 9 and every other team off (Set a roster limit); a saved limit (held migration 20261115250000) wins. Over the limit it says how many (CH-3981). The lineup builder states the same count (CH-16981). |
| 30181 | — | `MARK_A_PLAYER_WHO_DOESNT_COUNT` | A player's actions (the row menu on a computer, Player actions on the phone) offer 'Doesn’t count toward the limit…' for an active player while the limit is on and can be changed: a sheet asks why (Designated student-athlete, or Medical, can’t compete again) and says what the mark does; a marked player offers 'Count toward the roster limit'. Nothing is offered before the held migration or when who counts didn't load. |
| 30190 | — | `CAN_PLAY_LEADS_THE_PHONE_ROSTER` | ROS-1 (owner pick, 2026-12-03): the phone roster's first list is Can play (active players who are available), then Out (active players injured or away, together, each with its word and since when), then Inactive. Injured and away players stay active: the leaders, the top five and the team average count them. The team card counts who can play first and then each reason: '5 can play · 1 injured · 1 away · 2 waiting' (it used to count injured and never away, and an away player sat in Active). |
| 30191 | — | `A_ROW_SWIPES_TO_MESSAGE_OR_AVAILABILITY` | ROS-2: on the coach's phone roster a row swiped right shows Message (a conversation with the player) and swiped left the two availability states the player is not in (Injured amber, Away plain, Available green; an inactive player has Message only). A side opens to its actions and stops; letting go never runs one, so a pick is always a tap, and the write is Roster's availability action (CH-3009 on failure, CH-3405 in flight), whose server checks the coach. The swipe yields to the edge swipe Back (a touch from the left 24 px), to vertical scroll (claimed at 10 px, sideways only) and to a pull to refresh already under way, and cancels a peek's hold under the finger. Each row has a focusable 'Actions for {name}' button (VoiceOver, a keyboard) that opens the same actions as a sheet, Player actions in the profile has them too, and the list says once 'Swipe a player for Message or availability. Hold for a peek.' Remove and Mark inactive are never on a swipe. |
| 30192 | — | `A_JOIN_REQUEST_SAYS_WHO_IS_ASKING` | ROS-5: a join request says who is asking: class and handicap ('Freshman · Handicap 4.2', either left out when unknown) and when they asked ('Asked 2 days ago'), in the requests sheet and on the page. With exactly one request waiting it is decided on the page's requests row (Decline and Approve, named for the player), the same approval and feedback as the sheet; two or more keep the summary row that opens the sheet. |
| 30193 | — | `AN_OLD_INJURY_ASKS_WHETHER_IT_STILL_HOLDS` | ROS-6: an injury marked STALE_INJURY_DAYS (21) calendar days ago or more, on the team's clock, asks in the phone profile's Availability section and at the top of the desk's player panel 'Is {first} still injured?' with 'Marked injured N days ago.', and two keys: Still injured (writes Injured again, which moves its date) and '{first}’s available'. Its since date on the Out row and in the desk's column turns amber. Away is never asked about. |
| 30194 | — | `THE_DESK_SAYS_AVAILABILITY_IN_ITS_OWN_COLUMN` | ROS-8 (D-58): the desk table's second column is Availability, not Status: a quiet dash for an available player, Injured (amber) or Away (plain) with since when, and Inactive for an inactive player; the line under the name no longer repeats the word. The filter is Active · N, Out · N (the active players injured or away), Inactive · N and All. The column goes when it would say one thing on every row (everyone in view available, or Inactive). |

From the shell (P001): 10101 CH-1904, 10102 SHELL_READY,
10103 TEAM_SWITCH_READS_EVERY_SCREEN_AGAIN.

## 02 — Initial loading / skeleton

Status: DEFINED

Route skeleton (30201): for a coach, the head with its two actions, the team
card and leaders, the toolbar and the table beside the player, in their final
slots; for a player (the shell's role, since 2026-12-03) the team Roster's own
shape instead, the head with no actions, the coaches' list, the bar and six
teammate rows, with no coach-only part; and below 820px the phone's list rows,
switched in CSS because the skeleton renders on the server. v2 timing: nothing
for 150ms, then a fade (the shell's 11609). The page and its data arrive
together, so no section loads on its own; the reads that can fail have notices
(category 06).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30201 | CH-3401 | `ROSTER_IS_LOADING` | Roster is loading |
| 30202 | CH-3404 | `A_STATUS_CHANGE_IS_IN_FLIGHT` | A status change is in flight |
| 30203 | CH-3405 | `AN_AVAILABILITY_CHANGE_IS_IN_FLIGHT` | An availability change is in flight |

From the shell (P001): 10201 CH-1401, 10202 CH-1402.

## 03 — Background loading / refresh

Status: DEFINED

There is no realtime and no polling. On the phone, pull to refresh reads the
page again (30390, ROS-7: the design D-43 waited for), in the iOS app and the
home-screen app through the shell's own (CH-1909); Mobile Safari keeps its own
pull. The pull is held off while one of Roster's writes is in flight. What is in
flight is a write: Remove (30301) and Approve all (30302) show their progress
and cannot be pressed twice. A refresh, from a pull, from Try again or from the
page a write revalidated, replaces what the screen holds (30303).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30301 | CH-3402 | `A_REMOVE_IS_IN_FLIGHT` | A remove is in flight |
| 30302 | CH-3403 | `APPROVE_ALL_IS_IN_FLIGHT` | Approve all is in flight (phone join requests sheet, D-55) |
| 30303 | — | `ROSTER_FOLLOWS_A_REFRESH` | When the server sends the page again (Try again, or the page a write revalidated), the players and join requests on screen become the new ones: an approved player appears, and a read that failed and now succeeds shows the players, never No players yet. |
| 30390 | — | `THE_PHONE_ROSTER_PULLS_TO_REFRESH` | ROS-7 (the design D-43 waited for): the coach's and the player's phone rosters refresh with the shell's pull to refresh (CH-1909, in the iOS app and the home-screen app; Mobile Safari keeps its own), which reads the page again (30303). While one of Roster's writes is in flight (availability, a request, a remove, a status change) the page holds the pull off (data-ch-pull-hold), so a read never lands under an optimistic change; a pushed profile and an open sheet hold it off as well. |

## 04 — Empty

Status: DEFINED

First-run (30401), filtered (30402, 30403) and per-player (30405) are distinct,
and a failed read is never shown as empty (32101). A team without a join code is
its own state (30404), and a failed team read is a different one (CH-3207,
category 06). A coach with no active team gets Roster's own page state, no
longer Home's (CH-3306, fixed 2026-09-30). Whole-page empties are the v2 page
empty state (D-71).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30401 | CH-3301 | `NO_PLAYERS_YET` | No players yet |
| 30402 | CH-3302 | `A_SEARCH_MATCHES_NOBODY` | A search matches nobody |
| 30403 | CH-3303 | `A_STATUS_FILTER_HAS_NOBODY` | A status filter has nobody |
| 30404 | CH-3304 | `THE_TEAM_HAS_NO_JOIN_CODE` | The team has no team code |
| 30405 | CH-3305 | `A_PLAYER_HAS_NO_18_HOLE_ROUNDS` | A player has no 18-hole rounds |
| 30406 | CH-3306 | `A_COACH_SIGNED_IN_WITH_NO_ACTIVE` | A coach signed in with no active team |
| 30407 | CH-3307 | `A_PLAYERS_TEAM_HAS_NOBODY_ON_IT` | A player's team has nobody on it |
| 30408 | CH-3308 | `A_PLAYER_SIGNED_IN_WITH_NO_ACTIVE` | A player signed in with no active team |
| 30409 | CH-3309 | `A_PLAYER_ALONE_ON_THEIR_TEAMS_ROSTER` | A player alone on their team's roster (they are always on it once joined, so this is a new team's first run) |

## 05 — Validation

Status: DEFINED

One input has a limit: the coach's note (30501, 2,000 characters; the counter
appears in the last 200 and typing stops at the limit). There is no
availability note on the team row (30503 is retired with CH-3102;
`setPlayerAvailability`
refuses a note); the coach-only Why field (280 characters, 30623) exists only
once its table
does (`availabilityCoachNotes`; held migration 20261022090000). The search box
takes any text. Nothing else is typed into a form:
players join by code, and the server checks who may decide a request (30803).
What players and coaches typed comes out safely: the export writes a name that
could be read as a formula as text (30502).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30501 | CH-3101 | `A_COACHS_NOTE_IS_WITHIN_200_CHARACTERS` | A coach's note is within 200 characters of its 2,000 limit |
| 30502 | — | `EXPORT_CELLS_ARE_TEXT` | The CSV export writes a player's name that starts with =, +, - or @ (or a tab or a return) as text, with a leading apostrophe, so a spreadsheet never reads it as a formula; numbers are left as numbers. Availability (the word) follows Status; there is no note column. |
| 30580 | CH-3180 | `AN_ADDRESS_TYPED_OR_PASTED_IN_EMAIL` | An address typed or pasted in Email them can’t be read as an email address |

## 06 — Server / system error

Status: DEFINED

Every change has its own toast (30601 to 30607, 30619 and 30620) naming what
failed and what to do, and every read that fails to load has its own notice with
Try again (30608 to 30610, 30614 to 30616). A crash stays in its section (30611
to 30613, SectionBoundary). Try again refreshes the whole page (31402). A
refused change shows the server's own sentence when it is short and readable
(30803).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30601 | CH-3001 | `REMOVING_A_PLAYER_FAILS` | Removing a player fails |
| 30602 | CH-3002 | `APPROVING_A_JOIN_REQUEST_FAILS` | Approving a join request fails |
| 30603 | CH-3003 | `DECLINING_A_JOIN_REQUEST_FAILS` | Declining a join request fails |
| 30604 | CH-3004 | `THE_COACHS_NOTE_DOESNT_SAVE` | The coach's note doesn't save (on leaving the field) |
| 30605 | CH-3005 | `THE_BROWSER_BLOCKS_THE_CSV_DOWNLOAD` | The browser blocks the CSV download |
| 30606 | CH-3006 | `COPYING_THE_JOIN_CODE_OR_LINK_FAILS` | Copying the team code or invite link fails |
| 30607 | CH-3007 | `APPROVE_ALL_LEAVES_SOME_REQUESTS_UNAPPROVED` | Approve all (phone requests sheet, D-55) leaves some requests unapproved |
| 30608 | CH-3201 | `THE_ROSTER_DOESNT_LOAD` | The roster doesn't load |
| 30609 | CH-3202 | `SEASON_ROUNDS_DONT_LOAD` | Season rounds don't load |
| 30610 | CH-3203 | `JOIN_REQUESTS_DONT_LOAD` | Join requests don't load |
| 30611 | CH-3204 | `THE_JOIN_REQUESTS_SECTION_CRASHES` | The join requests section crashes |
| 30612 | CH-3205 | `THE_ROSTER_LIST_CRASHES` | The roster list crashes |
| 30613 | CH-3206 | `THE_PLAYER_PANEL_CRASHES` | The player panel crashes |
| 30614 | CH-3207 | `THE_TEAM_ROW_DOESNT_LOAD` | The team row doesn't load |
| 30616 | CH-3209 | `THIS_COACHS_NOTES_DONT_LOAD` | This coach's notes don't load |
| 30617 | CH-3210 | `THE_PLAYERS_ROSTER_DOESNT_LOAD` | The player's roster doesn't load (a player's own team's members) |
| 30618 | CH-3211 | `THE_PLAYERS_ROSTER_LIST_CRASHES` | The player's roster list crashes |
| 30619 | CH-3008 | `CHANGING_A_PLAYERS_STATUS_FAILS` | Changing a player's status (Active or Inactive) fails |
| 30620 | CH-3009 | `MARKING_A_PLAYER_AVAILABLE_INJURED_OR_AWAY` | Marking a player available, injured, away or a redshirt fails (row menu, the panel's or phone profile's Availability control) |
| 30622 | CH-3212 | `COACHHELMS_COUNTS_DONT_LOAD_FOR_THE_ROSTER` | CoachHelm's counts don't load for the roster (the coach's gate, the visible reads or the newest rounds) |
| 30623 | CH-3011 | `THE_COACH_ONLY_REASON_FOR_AN_INJURED` | The coach-only reason for an injured or away player doesn’t save (Why field, on leaving it) |
| 30624 | CH-3012 | `ADDING_A_NEW_PLAYER_TO_THE_COMING` | Adding a new player to the coming events fails (Add all) |
| 30625 | CH-3013 | `REMOVING_A_WAITING_INVITE_FAILS` | Removing a waiting invite fails (Invite players › Waiting to join › Remove) |
| 30680 | CH-3080 | `EMAILING_THE_INVITE_TO_PLAYERS_FAILS_THE` | Emailing the invite to players fails (Invite players › Email them): the request fails, the coach has sent a lot of invites this hour, email is paused, or the team has no code |
| 30681 | CH-3081 | `SAVING_THE_ROSTER_LIMIT_FAILS` | Saving the roster limit fails (launch readiness F-05; the limit's sheet, from the header's Roster limit) |
| 30682 | CH-3082 | `MARKING_A_PLAYER_AS_NOT_COUNTING_TOWARD` | Marking a player as not counting toward the roster limit, or counting them again, fails (row menu: Doesn’t count toward the limit…, Count toward the roster limit) |
| 30683 | CH-3283 | `WHO_DOESNT_COUNT_TOWARD_THE_ROSTER_LIMIT` | Who doesn’t count toward the roster limit doesn’t load (F-05) |

From the shell (P001): 10601 CH-1001, 10602 CH-1201, 10603 CH-1202,
10604 CH-1203, 10605 CH-1204, 10606 CH-1205, 10607 CH-1206, 10609 CH-1208,
10610 CH-1002, 10611 CH-1003, 10612 CH-1209, 10613 CH-1210, 10614 CH-1211,
10615 CH-1270, 10616 CH-1271, 10617 CH-1004, 10618 CH-1005, 10619 CH-1006,
10620 CH-1955, 10621 CH-1212, 10690 CH-1290.

## 07 — Network / offline

Status: DEFINED

Roster's writes all go through useAction, so offline every one is refused before
anything is sent and the toast names it (30701, the shell's 10703). A save over
5 seconds says so (10702), the banner (10701), and Try again while offline says
so instead of retrying (10704). Export, Copy and the filters are local. Roster
has no lost-confirmation state: a write answers or throws, and a throw is
reported (32301).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30701 | — | `WRITES_REFUSED_OFFLINE` | Offline, every Roster write (a removal, an approval, a decline, Approve all, a note) is refused before anything is sent, the toast names what did not happen, and nothing on screen changes; Export, Copy and the filters are local and keep working. |
| 30780 | CH-3980 | `CUSTOMER_EMAIL_IS_SWITCHED_OFF_FOR_EVERYONE` | Customer email is switched off for everyone (`HELM_CUSTOMER_EMAIL_ENABLED` is not `true`, `src/lib/email/outbound-gate.ts`) or no mail transport is configured, so Invite players cannot email anyone |
| 30781 | CH-3981 | `THE_ROSTER_IS_OVER_ITS_LIMIT` | The roster is over its limit (F-05; NCAA Division I Bylaw 17.2: 9 in golf, or the coach's own number) |
| 30782 | CH-3982 | `THE_ROSTER_LIMIT_CANT_BE_CHANGED_YET` | The roster limit can't be changed yet (its store, held migration 20261115250000, isn't applied) |

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10709 CH-1915, 10710 CH-1914, 10711 CH-1916, 10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

The coach's roster is a coach's page. The page always takes the Clubhouse route
(the shell's 10801; no flag since 2026-11-14), and the route checks the session
again before any read (30801). The screen follows the team the dashboard role
resolves to (`resolveClubhouseTeam`, golf-dashboard-role.ts), never "has a coach
row": a user whose player profile is the onboarded one beside an unfinished
coach profile gets the player's roster, and the no-team page speaks to that
role. A player on this address is handed their own read-only roster instead
(owner, 2026-10-01): the same layout with name, class year and handicap of the
active members and nothing to open or do but Message on a coach's row (30804,
ROS-9: the owner's pick of 2026-12-03 reverses the row's "messages anyone" in
part; a teammate is still never messaged from here), over a loader that never
asks for the coach's reads, the join code, a note, an email, a phone or a round,
and reads a coach's account id only so Message can open the conversation
(30805); an old /roster/[id] link goes to that list (30806). The player never
gets the coach's list, the notes or the join requests. A coach with no active
team gets the page empty state (CH-3306, category 04); a player with none gets
CH-3308. The loader reads only the coach's active team, and only the notes this
coach wrote (30802). The server decides every change and Roster shows its answer
(30803). removePlayerFromTeam refuses a caller who is not a coach, has no team,
or whose team the player is not on, and it refuses while the player has a saved
round in progress. acceptJoinRequest and rejectJoinRequest refuse a request that
is not for the coach's own team or is already processed, and approval refuses a
player who is already on a team. setIntent refuses a player the coach does not
coach. RLS is the second gate. A ?player= link for someone who is not on this
roster opens nothing (30102).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30801 | — | `COACH_ONLY_ROSTER` | The coach's roster (the list with its figures, the coach's notes, the join requests, Invite, Export and the player panel) is a coach's: the page hands it over for a coach with the flag on, the route checks the session again before any read, and a player is handed their own read-only roster (30804), never this one, its loader, the notes or the join requests. |
| 30802 | — | `NOTES_PRIVATE_TO_THE_COACH` | The loader reads the members of the coach's active team (active and inactive only) and only the notes this coach wrote (coach_id), so another coach's note about the same player is never loaded. |
| 30803 | — | `REFUSED_CHANGE_SHOWN_AND_UNDONE` | When the server refuses a removal, an approval, a decline or a note (not on your team, already processed, a saved round in progress, not authorized), its sentence is shown in the error toast and the screen goes back: the player stays and the dialog stays open, the request returns to its place, and the text stays in the field. |
| 30804 | — | `PLAYER_ROSTER_IS_READ_ONLY` | A player on this address gets their own team's roster: name, class year and handicap of the active members, as plain text. No teammate's row is a link or a button (none takes focus), and nothing on the screen leads to a teammate's profile, stats or notes, or invites, exports, approves or removes anyone. A coach's row has Message (ROS-9, owner pick 2026-12-03), a conversation with that coach; it is the one control, and a teammate is never messaged from here. |
| 30805 | — | `PLAYER_ROSTER_READS_NO_COACH_DATA` | The player's loader reads the team's name and season, the active members' name, graduation year and handicap, and the team's coaches' name, title and account id (ROS-9: for Message), scoped by the player's own team (RLS). It never reads the join code, the join requests, a coach's notes, anyone's email or phone, a teammate's rounds, scores, focus areas or goals, and it sends the browser nothing outside that projection. |
| 30806 | — | `PLAYER_ON_A_ROSTER_ADDRESS_GOES_TO_THE_LIST` | With Clubhouse on, a player who opens /roster/[id] (an old link) goes to the roster, since a teammate has no page; a coach goes to that player's Stats. |

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: DEFINED

A change that lands names itself in a toast and taps the success pattern once
(30901; the shell's 10901). A removal also closes the dialog and the panel.
Opening a player, filtering and sorting are not changes and give no toast. An
export and a copy name themselves too (31702, 31703).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 30901 | — | `CHANGE_LANDED` | A change that lands names itself in a toast (added, declined, note saved, removed) with one success haptic; a removal also closes the dialog and the player's panel or profile. |
| 30980 | — | `ROSTER_LIMIT_SAVED` | The roster limit's sheet saves the limit on or off and its number (1 to 40): 'Roster limit set to 8' with the success haptic, and the head's count follows at once. The server writes one row a team through RLS (a coach of the team) and answers 'unavailable' before the migration is applied. |
| 30981 | — | `ROSTER_EXEMPTION_SAVED` | Marking a player as not counting (or counting again) shows at once in the count and the row, and lands with 'Ava Chen doesn’t count toward the roster limit'. The server writes one row a player with the reason through RLS (a coach of the team, the player on the team), deletes it to count them again, and answers 'unavailable' before the migration is applied. |

From the shell (P001): 10901 CHANGE_LANDED.

## 10 — Warning

Status: N/A — no Roster state is minted as a warning; the roster over its

limit (F-05) is CH-3981, minted under 07 by its kind (30781); Approve all that
only partly

lands is an error with a Retry (category 06), and the duplicate-player notice
Fairway shows has not been rebuilt (open).

Fairway's roster warned when one student appears on the roster twice (#1477).
Clubhouse dropped that notice, and the handoff does not draw one, so it is an
open gap in VERIFY.md rather than a contract. When it is rebuilt it belongs in
this category.

## 11 — Destructive

Status: DEFINED

Remove from team asks first (31101): the dialog says who, that they can rejoin
with the team code, and that their account and stats are not deleted. Pressing
Remove player fires the warning haptic (31704), and the button reads Removing
while it runs. Decline is not destructive: the player can ask again. On the
phone the same confirm follows ⋯, then Remove from team, in red (D-42).

Mark inactive / Mark active (31102, coach only; the dropped Fairway "Change
status", rebuilt) asks first too, from the row menu or the phone ⋯ sheet, but is
not destructive: the confirm is the primary, with no red and no warning haptic.
It says what Inactive does (the player stays on the team with their stats,
leaves rankings and averages, and sees no team until marked active again). While
it saves the button reads Saving (30202); a failure keeps the status and the
dialog (30619); offline nothing is sent (30701). `updatePlayerStatus` writes to
the coach's active team through the same resolver and cookie as the route.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31101 | CH-3501 | `REMOVE_FROM_TEAM` | Remove from team (row menu; on the phone, the profile's ⋯ sheet) |
| 31102 | CH-3502 | `MARK_INACTIVE_MARK_ACTIVE` | Mark inactive / Mark active (coach only: row menu; on the phone, the profile's ⋯ sheet) |
| 31103 | CH-3503 | `A_PLAYER_JOINED_AFTER_COMING_EVENTS_WERE` | A player joined after coming events were made: the coach opens the New Player Joined notice, or has just approved them |

## 12 — State preservation

Status: DEFINED

A note that fails to save stays in the field (31201). A saved note reads back
when the player is opened again (31203). Desk Roster has one layout, the list,
so there is no layout to keep (31202 retired with Team view, #2955). Search, the
status pills, the sort and the open player are per visit and are not kept. A
failed removal keeps its dialog open.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31201 | — | `NOTE_KEPT_ON_FAILURE` | A note that fails to save stays in the field, and the toast says so; leaving the field again or the toast's Retry saves it. |
| 31203 | — | `SAVED_NOTE_READS_BACK` | A saved note is written into the roster the screen holds, so closing a player and opening them again, on desktop or the phone, shows the new text; an emptied note reads back empty. |

## 13 — Optimistic UI

Status: DEFINED

Approve and Decline are optimistic: the request leaves the list at once and
comes back in its place if the server refuses or throws (31301). Removing a
player is not optimistic: it waits, and the dialog stays open on a failure. A
note is not optimistic. Approve all takes each request off as it lands.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31301 | — | `REQUEST_DECISIONS_OPTIMISTIC` | Approve and Decline take the request off the list at once and put it back in its place if the server refuses or throws, and while one decision is in flight every other Approve and Decline waits; Remove is not optimistic, it waits with the dialog open and the button reading Removing. |

## 14 — Retry / recovery

Status: DEFINED

The toast's Retry re-runs the same change and finishes it on screen too (31403;
the shell's 11402). Approve all's Retry re-runs only the requests that failed
(31401). Try again on a notice refreshes the whole page, not one section (31402;
the shell's 11401 for a crashed route).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31401 | — | `APPROVE_ALL_RETRIES_ONLY_FAILURES` | Approve all goes one request at a time; those that landed leave the list, and the toast's Retry re-runs only the ones that failed, never approving anyone twice. |
| 31402 | — | `TRY_AGAIN_REFRESHES_THE_PAGE` | Try again on the roster, season stats, join requests or join code notice asks the server for the whole page again (router.refresh), not one section alone. |
| 31403 | — | `TOAST_RETRY_FINISHES_THE_JOB` | The Retry on a failed-change toast completes the change on screen as well as on the server: a retried removal removes the player and closes the dialog, a retried approval or decline keeps the request off the list, and a retried note save marks the note saved. |

From the shell (P001): 11401 ROUTE_TRY_AGAIN, 11402 TOAST_RETRY.

## 15 — Data freshness / sync

Status: DEFINED

Roster is a snapshot of the moment the server rendered it, with no realtime,
polling or sync. The phone says when that was, "Updated 4:52 PM" under the
team's name (31590, ROS-7), and a pull to refresh reads it again (30390).

What a coach changes here revalidates the page and comes back (category 03). A
change made elsewhere, such as a player asking to join, shows on the next visit,
on a pull to refresh or on Try again.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31590 | — | `THE_PHONE_ROSTER_SAYS_WHEN_IT_WAS_READ` | ROS-7: under the team's name the phone roster (coach and player) says when the server read it, 'Updated 4:52 PM', on the team's clock and the device's 12- or 24-hour setting; a pull to refresh or Try again moves it. |

## 16 — Micro animation

Status: DEFINED

Roster's own motion: the panel slides in and players cross-fade (CH-3601); on
desktop a list row takes the Ledger tint on hover and a deeper one on press,
never a scale, and on the phone a player row tints and the join requests card
(the screen's one feature card) darkens under a shade for the press beat
(CH-3602). Both are checked in the preview. Desk Roster has one layout, the
list, so there is no layout swap to animate (CH-3603 retired with Team
view, #2955). The shell's: the page crossfade, the press on keys, sheets and pushes
(D-64); there is no first-paint rise. On the phone a player's profile is the
shell's pushed screen, and the figure the row shows (the average, or strokes
gained when sorted by SG) rides its push into the same figure in This season
(CH-3601, MO-11, owner pick 2026-12-03); nothing travels under Reduce Motion or
Animations off.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31601 | CH-3601 | `OPENING_OR_SWITCHING_A_PLAYER` | Opening or switching a player (desktop: from a Needs a look chip) |
| 31602 | CH-3602 | `HOVERING_OR_PRESSING_A_FACE_CARD_OR` | Hovering or pressing a row |
| 31604 | CH-3604 | `PHONE_CHOOSING_AVG_SG_OR_NAME` | Phone: choosing Avg, SG or Name |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

Roster's own haptics (31701 to 31703), the warning as Remove player is
pressed (31704) and a row swipe's light press at its threshold (31790), on the
v2 grammar (D-70), with the shell's (11701 to 11706).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31701 | CH-3701 | `OPENING_A_PLAYER_CHANGING_A_FILTER_LAYOUT` | Opening a player; changing a filter or sort |
| 31702 | CH-3702 | `AN_EXPORT_LANDS` | An export lands |
| 31703 | CH-3703 | `THE_CODE_OR_LINK_IS_COPIED` | The code or link is copied |
| 31704 | — | `REMOVE_PLAYER_WARNS` | Pressing Remove player in the confirm fires the warning haptic (D-70), then the success pattern when the removal lands or the error pattern when it fails; Cancel is silent. |
| 31790 | — | `A_ROW_SWIPE_MARKS_ITS_THRESHOLD` | ROS-2: a roster row's swipe marks the drag passing its actions' width once with the light press (a threshold crossing in the haptic map), and nothing else on the drag; the write's own success or error follows a pick. |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

Roster's own (31801 to 31806): the table roles, a status as a word, Esc, the
polite note counter, axe at 1280 and 390, and the phone row as one button. The
join requests card is a labelled region, the desktop panel a named complementary
landmark, and a pushed phone profile is named by the player. The shell's skip
link, landmarks and dialog behaviour (11801 to 11811).

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31801 | CH-3801 | `THE_DESKTOP_LIST_VIEW_IS_A_TABLE` | The desktop list is a table (phone rows: CH-3806): every value, including the player's open button, sits in a cell under a column header |
| 31803 | CH-3803 | `ESC_CLOSES_THE_PLAYER_PANEL_EXCEPT_WHILE` | Esc closes the player panel, except while typing a note (desktop; on the phone, Back and the edge swipe pop the profile, CH-1906) |
| 31804 | CH-3804 | `THE_NOTE_COUNTER_IS_ANNOUNCED_POLITELY_A` | The note counter is announced politely; a locked note says why it's locked |
| 31805 | CH-3805 | `NO_AXE_VIOLATIONS_IN_ANY_PREVIEW_STATE` | No axe violations in any preview state, both layouts, 1280px and 390px |
| 31806 | CH-3806 | `PHONE_A_PLAYER_ROW_IS_ONE_BUTTON` | Phone: a player row is one button that reads name, class, note, average and handicap; the form spark is decoration |
| 31807 | CH-3807 | `THE_PLAYERS_ROSTER_A_TEAMMATE_IS_TEXT` | The player's roster is read-only: a teammate is text, not a control. The desktop table rows and the phone rows are not links or buttons, so none takes focus or a press, and nothing on the screen opens a profile, stats or notes or does anything to a teammate. Search and sort only change what is listed. A coach's row has Message (CH-3808, ROS-9); a teammate's never does |
| 31808 | CH-3808 | `THE_PLAYERS_ROSTER_NAMES_THE_COACHES` | The player's roster names the coaches (wave 7, decision D): a "Coaches" group above the players: name and role ("Head coach" first, else their title, else "Coach"). Each coach whose account id came back has Message (ROS-9, owner pick 2026-12-03), a link named "Message {coach}" to a conversation with them (`/golf/dashboard/messages?user=<id>`, as Home's Message your coach); without the id the row is text. Desktop: a Coach and Role table with Message in a third cell; phone: a list under its heading, after "Players". Left out when the staff read failed (logged `playerCoaches`) or none is on record |
| 31809 | CH-3809 | `AVAILABILITY_IS_SAID_IN_WORDS_NEVER_A` | Availability is said in words, never a colour alone: "Injured" (amber chip) or "Away" (plain chip), the word only, no note. The phone lists them under Out with since when ("since today", "since Mon", "since Nov 12"; the date amber once an injury is 21 days old, ROS-6); the desk's Availability column says the word and since when, a quiet dash for available and "Inactive" for an inactive player (ROS-8, D-58: never status beside availability). A phone row's name append "injured" or "away" and since when; the Availability control is a radio group named for the player; the team card counts "5 can play · 1 injured · 1 away" (ROS-1) |
| 31880 | CH-3880 | `EMAIL_THEM_IS_ONE_LABELLED_FIELD_EACH` | Email them is one labelled field ("Or email them"). Each address is a chip with its own `Remove eli@school.edu` button, an unreadable one adds ", can’t be read as an email address" and one that did not send ", didn’t send"; Backspace in the empty field removes the last chip; the count and the result are read politely, and an unreadable address is announced as an alert |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

At 820px and below Roster is the phone screen, never the desktop shrunk (31901).
On a wider canvas the panel follows the table once the container is under
1080px, and the padding tightens under 640px. The phone spec is
docs/clubhouse/phone/roster.md (approved).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 31901 | — | `PHONE_LIST_AND_PROFILE` | At 820px and below Roster is the phone screen: a top bar with the back link to More and Invite players, the join requests banner, the sorted list, and each player as a pushed profile that is a history entry, so the edge swipe and Back return to the list. |

From the shell (P001): 11901 PHONE_CHROME.

## 20 — Keyboard / input

Status: DEFINED

The coach's note saves when the field loses focus, only if it changed (32001).
Esc closes the panel, except while typing a note or while a dialog is open,
where it closes only the dialog (31803). A row's name and the pills are
buttons, so Enter and Space press them (a name opens the player's profile).
Roster has no keyboard shortcuts of its own. The shell's edge swipe and browser
back pop the pushed profile (12001).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 32001 | — | `NOTE_SAVES_ON_LEAVING_THE_FIELD` | The coach's note saves when the field loses focus, only if its trimmed text changed, and an emptied note saves as no note. |

From the shell (P001): 12001 CH-1906, 12002 CH-1907, 12003 CH-1908.

## 21 — Performance

Status: DEFINED

One server pass, in two parallel rounds because the second needs the first's
player ids, and nothing is fetched after first paint (32101). Web vitals are the
shell's (12101). Not measured: the loader's time and layout shift (VERIFY.md).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 32101 | — | `LOADER_NEVER_THROWS` | loadRoster reads the team, the members and the join requests in one parallel round, then rounds, focus areas, goals and this coach's notes in a second (it needs the member ids); every failed read is logged through chLogServer and flagged, never thrown, and a failed read is never shown as empty. |

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page (12201 to 12203).
Roster adds no events of its own.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

A failed change is reported through chReport with surface roster and its action
name, a crash with its section surface, and a failed server read through
chLogServer('roster', ...); each intent leaves a chTrail breadcrumb (32301; the
shell's 12301).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 32301 | — | `FAILURES_REPORTED` | A failed change is reported through chReport with surface roster and its action name (roster.removePlayer, roster.approveRequest, roster.declineRequest, roster.approveAll, roster.coachNote), a crash with its section surface (roster.requests, roster.list, roster.peek), and a failed server read through chLogServer('roster', ...); each intent leaves a chTrail breadcrumb. |

From the shell (P001): 12301 FAILURES_REPORTED.

## 24 — CI / automated test

Status: DEFINED

Every catalog code of kinds 0 to 5 that is not marked preview is forced by a
named test, and so is each hand contract (32401). clubhouse:check fails a
catalog row that no test names.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 32401 | — | `TESTS_NAME_CONTRACTS` | src/clubhouse/__tests__/roster.test.tsx names, in a test title, every Roster catalog code of kinds 0 to 5 that is not marked preview, and each hand contract above. |

From the shell (P001): 12401 TESTS_NAME_CONTRACTS.

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 32501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P003 Roster as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 32502 | — | `SIGNAL_THE_BRIDGE_READS` | P003 Roster's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 32503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P003 Roster's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
