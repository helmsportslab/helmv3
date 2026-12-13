# P002 — Home: page contract

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

LatestRound passes the reduced preference through chSwap, eliminating the
retained fade when motion is disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 13 mapped actions.
Existing Bridge IDs, catalog rows and generated contract tables remain
authoritative. Check loading-to-content geometry, long names, team-timezone
day labels and latest-round expansion under reduced motion.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p002-home) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour Home promises, by the 25 V2 categories (D-69). A contract's
number is its Bridge ID (D-68: namespace 2, category, item); `Code` is the
catalog code on the element and in the test (`docs/clubhouse/catalog/home.md`).
Rows without a code are behaviours with no single element, recorded in
`config/clubhouse/bridge-contracts.json` by hand. The shell's contracts (P001,
namespace 1) apply here too and are named where they carry a category.
`clubhouse:check` holds this file to the registry.

Home is two pages under one address, `/golf/dashboard`: Coach Home and Player
Home. Where a contract belongs to one of them the note says which. Home reads,
apart from three writes, all on existing server actions: a player's Accept on
Up next (NA-7) and on an event in "From your coach" (HOME-6; the existing
`accepted` status through `respondToEvent`), a player's Got it on a post (HOME-6,
`acknowledgeAnnouncement`), and the coach's class line (P-10, always on
since the `class_awareness_v1` flag was removed 2026-12-10): the Term sheet and
the no-class days sheet it opens
save a term and a team break and delete a break, which is why validation,
destructive actions and the class day's freshness are defined below. Everything
else on Home is read only.

Safari review, 2026-10-01: the player's countdown applies to timed events only.
All-day events show their date and All day without treating midnight as a tee
time. All-day dates retain Calendar's literal dates and inclusive multi-day
span; an event active today remains in Today and Up next. The timed countdown
reserves its space before the client clock is available. No schema or event
write changes.

Trips, 2026-11-13 (audit F-0001): a team trip with no calendar event of its own
(Team Hub's Plan trip makes the event optional) is on Home as Team Hub has it.
Its days carry the week strip's gold travel mark and say "on the road (name)"
in words; from leaving to coming home it is an all-day row in Today and Up
next, saying when it leaves (counting down to a saved departure time) and "On
the road · back Sun" while the team is away, and it opens on Team Hub's Travel.
A trip whose event is on the calendar is drawn once, as that event; its days
keep the mark. While away, Up next gives way to an event still ahead today. A
test trip is never shown, and a failed trips read is logged and leaves the week
as its events say. With nothing left this week, Up next names the next event
or trip after it (20417); a player is never told of a meeting past the loaded
week, since their own replies reach only that window.

## 01 — Default / core UI

Status: DEFINED

Home is `/golf/dashboard`, and it is two pages. A coach with the Clubhouse flag
on gets Coach Home (20101): the date, the greeting and a one-sentence brief;
Message team and New event; the week beside the latest round in one sheet; and
the season leaderboard. A player gets Player Home (20102): the date and the
greeting, with no brief line under it (owner, 2026-10-06); Message coach; the
week beside Up next with its countdown and Your latest round; then Scoring and
the four parts of the game. Both are read on the server, so the first paint has
its data. A team with nobody on it yet gets the first-run page (20408 for a
coach, events or not, the week above it once there are some), and a player with
no round gets it with nothing on the calendar and nothing the coach is waiting
on (20412, D-71); with the team's events, or a reply, post or task the coach is
waiting on, that player's loaded page keeps the week and "From your coach" and
shows the welcome in place of the rounds. Owner picks of 3 Dec 2026: the coach's brief names its players
as links that open their peek (HOME-7; two players who share a first name are
told apart, "Sam M.", HOME-12); the coach's Up next, while the event still takes
an answer and someone hasn't given one, says "3 not accepted" (or "Eli hasn't
accepted") with a Nudge (HOME-2, phone). By the owner's word the same day
("just put accept or acknowledge"), Home never says "reply" or "RSVP" for an
event: an event is accepted or not; the coach's Latest rounds pages by
the players' faces and ends with "N more rounds this week · Team stats"
(HOME-8); a player's "From your coach" lists up to three asks, each answered in
place (HOME-6). The coach first run's Invite players opens Roster with its invite
sheet (`/golf/dashboard/roster?invite=1`, P003 30102). Every link Home hands out
is 20103. Home reads one query parameter: `?range=`, Team scoring's window (Last
10, Season or All time, 2026-11-15; `data/span.ts`). There is no deep link into
an item on Home.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20101 | — | `COACH_HOME_READY` | Coach Home opens with the date, the greeting and the brief, Up next beside the hero, Today and the team's scoring form, the team's four parts and the latest round, all read on the server for the first paint; a team with nothing yet gets the first-run page. The leaderboard and the week are not on Home (Roster, Stats and Calendar). |
| 20102 | — | `PLAYER_HOME_READY` | Player Home opens with the date and the greeting (no brief line: owner, 2026-10-06), Message coach, the week beside Up next and Your latest round in one sheet, then Scoring and the four parts of the game, all read on the server for the first paint; a new player gets the first-run page (CH-2312), and on a phone the same data is drawn as the phone Home (21901). |
| 20103 | — | `LINKS_OPEN_WHAT_THEY_NAME` | Every link out of Home opens the thing it names: Message team the team chat (?conversation=) or Messages when the chat did not load, Up next and a Today row that event in Calendar (?date=&event=), or a trip with no event of its own that trip on Team Hub's Travel (/golf/dashboard/team-hub?tab=travel&trip=), and Up next's "Nothing else this week" card the next event or trip it names, a week day Calendar's day view (?view=day&date=), New event, Plan, Add event and the quick event types the editor (?new=1, with &type=), a leaderboard row and a latest round's stats link that player's stats (?player=), My stats the player's own stats, Message coach the coach's thread (?user=), the first run's Invite players Roster with its invite sheet open (/golf/dashboard/roster?invite=1), each part of the coach's "Waiting on you" the screen that holds it (join requests Roster, events not accepted that event in Calendar when one event holds them and Calendar when more do, the capsule naming that event or how many (HOME-10), overdue tasks Team Hub's Tasks ?tab=tasks, posts awaiting acknowledgement its Announcements ?tab=ann), a name in the team's four parts that player's Game tab on Stats on the same Last 10 (?player=&tab=game) and Team stats Stats, the coach's Next row Nudge and the phone's Up next Nudge (HOME-2) Messages prefilled for who hasn't accepted (never sent), a name in the coach's brief that player's peek (HOME-7) with Message, Player stats and CoachHelm, the coach's Latest rounds "Team stats" (HOME-8) Stats, a player's ask on Home (HOME-6) that task on Team Hub's Tasks (?tab=tasks&task=) and "See all in Team Hub" Team Hub, and CoachHelm in the player peek and the phone's round sheet that player's deep dive (/golf/dashboard/coachhelm?view=deep-dive&player=); a link to a screen not yet rebuilt for the viewer's role is not drawn. |
| 20104 | — | `COACH_QUEUE_COUNTS_AS_ITS_SCREEN` | Coach Home's "Waiting on you" (under the head on desktop, in the phone's hero, and on the first run) counts each part with the read and rule of the screen that holds it, so the two show one number: pending join requests as the sidebar's Roster badge counts them, players who haven't accepted this week's events that still take an answer as Team Hub counts them (rsvpQueue; the words say "not accepted", HOME-10), overdue tasks as Team Hub's Tasks (taskStatus, overdueTaskCount) and posts awaiting an acknowledgement as its Announcements (unackedPostCount). Only parts above zero are drawn, in that order; with nothing waiting the row is not drawn. Each part reads on its own: one that fails is null, logged and left out, never 0 (CH-2220). |
| 20105 | — | `TEAM_PARTS_ON_THE_FORMS_LAST_10` | Coach Home's four parts (The team's game; under the team's form on desktop, after Team scoring on the phone) read the form's own Last 10 rounds of the active roster, hole-level only (Q-123): strokes gained per round in each part is Team Stats' own team figure (teamStrokesGained): the rounds of the players who have 3 rounds with strokes gained in that window, so a player's first round or two moves it neither here nor on Stats (no player at that floor: none), its change against the same players' previous ten (Q-112) coloured only when it clears its standard error, the part's plain stat (Fairways, Greens, Up and down, Putts) with the Tour's mark from the team's tour, and who gains and loses most from Team Stats' ranking (ties share a place and are named together; one ranked player, or everyone in one place, loses nothing). No other player's round reaches the figures. |

From the shell (P001): 10101 CH-1904, 10102 SHELL_READY,
10103 TEAM_SWITCH_READS_EVERY_SCREEN_AGAIN.

## 02 — Initial loading / skeleton

Status: DEFINED

One route skeleton (20201), `HomeSkeleton`, for both roles. On a desktop width
it is the dashboard both Homes draw (since 2026-12-03): the head in the reader's
shape (the coach's brief, or the player's plain head and two keys), then the
`.ch-h-dash` grid, the week's card with its seven days on the left, the feature
card and the latest round on the right, and the two wide cards across both
columns. The retired leaderboard and form bars are gone. On a phone it is the
phone Home's shape in the reader's role (since
2026-10-08, `SkeletonPhoneHero` reads the shell's role): the coach's brief lines
above Up next, or the player's two keys under it. Nothing on either Home loads
by itself after first paint, so there is no skeleton per section. v2 timing
(nothing for 150ms, then a fade) is the shell's 11609.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20201 | CH-2401 | `HOME_IS_LOADING` | Home is loading |
| 20202 | CH-2470 | `THE_SHEET_OPENS_BEFORE_THE_CLASS_DAY` | The sheet opens before the class day has arrived |

## 03 — Background loading / refresh

Status: DEFINED

Home does not poll and has no realtime: the page is `force-dynamic`, so a new
visit reads afresh (going back or forward may show Next's client cache; not
tested). In the iPhone app (and added to the home screen) the shell's pull to
refresh reads it again, as on every phone page (P001 10705 and 11622, CH-1909,
owner-approved 2026-10-08); Mobile Safari keeps its own pull. Home adds no pull
of its own. What moves on its own is the clock (20301):
the phone's Up next line (In 50 min, In 2 h, Happening now) is recomputed every
minute,
and the player's countdown every second, from the device's clock. The phone's
Today marks (Now, past, and for a player Next) follow the same clock; the
player's are tested (`player-home-phone.test`), the coach's are read from the
code. The desktop agenda's Next badge is set on the server when the page loads
and does not move. "Today", "Tomorrow" and the weekday compare the event's
team-local date with the team-local date now, both on the team's clock
(`whenLabel`). A page left open past midnight in the team's timezone reads
itself again (`router.refresh`) when the team-local date turns: at the team's
next midnight, and when the page comes back into view (visibilitychange, focus,
pageshow), at most three times for one new day if the server still answers with
the old one (`useHomeDayRollover`, home-day-rollover.test). A page back in view
after ten minutes or more out of it (`HOME_STALE_AFTER_MS`, one constant) reads
itself again once, in place and with no spinner; a quick app switch never does,
nor a return offline, nor a frozen preview clock, and an open sheet stays open
(HOME-4, home-stale-return.test). When the event in Up next ends on a page left
open, the card moves on to the next timed event today from the page's own list
(`liveNext`; all-day events and trips keep their own rules), through the settle
swap; with no timed event left today the page reads itself again once
(`useHomeNextEnded`, HOME-3, up-next-moves-on.test). An event with no
end saved is Happening now for an hour from its start, as Calendar draws it; one
that has ended while the page stayed open reads as when it was ("Today · 3:30
PM"), never a countdown; a countdown on the hour reads "In 2 h", never "2 h 0
min" (`whenLabel`, when-label-ends.test); the phone's Today marks (Now, past)
use the same end (`eventEnd`). A re-read that brings fewer latest rounds keeps
the round pager in range.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20301 | — | `CLOCK_KEEPS_TIME` | The phone's Up next line (In 50 min, Happening now) is recomputed from the device clock every minute, so it needs no reload; when the event in Up next ends, the card moves on to the next timed event today from the page's own list, and with none left the page reads itself again once (HOME-3). |

## 04 — Empty

Status: DEFINED

First-run states and section empties. Home has no filter or search, so there is
no filtered empty. A failed read is never drawn as empty: it is a notice with
Try again (category 06), and the first-run page is refused while any section
failed. Both roles: nothing on the calendar today (20401), no rounds this season
(20402), and the newest round posted as a total (20403; when only some of its
18 holes were scored hole by hole, the line says how many and, up to four,
which are missing: "16 of 18 holes recorded; holes 17 and 18 are missing. Open
recap to see them.", HOME-11). Coach Home: no players
(20404), players but no 18-hole rounds (20405), a player with fewer than three
rounds reads Early read (20406), nothing ahead on the phone, with quick adds
(20409), nothing left this week but an event or trip after it, named in Up next
on the phone and in the desk's hero (20417), a coach with no team (20407) and a
team with nothing yet (20408).
Player Home: nothing ahead in the player's wording, with no quick adds (20409),
nothing left this week but something after it (20417, never a meeting past the
loaded week),
fewer than two rounds for the Scoring line (20410), nothing to break down
(20411), a new player (20412; no round at all in the rounds read, nines
included), a player whose rounds are all nines, told on the loaded page and
never welcomed as new (20418), and a player on no team (20413). The no-team and
first-run states are the v2 page empty state (D-71). Which viewer meets which is
the route's decision (20802).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20401 | CH-2301 | `NOTHING_IS_ON_THE_CALENDAR_TODAY` | Nothing is on the calendar today |
| 20402 | CH-2302 | `NO_ROUNDS_THIS_SEASON` | No rounds this season |
| 20403 | CH-2303 | `THE_NEWEST_ROUND_WAS_POSTED_AS_A` | The newest round was posted as a total |
| 20404 | CH-2304 | `NO_PLAYERS_ON_THE_ROSTER` | No players on the roster |
| 20405 | CH-2305 | `PLAYERS_BUT_NO_18_HOLE_ROUNDS` | Players, but no 18-hole rounds |
| 20406 | CH-2306 | `A_PLAYER_HAS_FEWER_THAN_THREE_ROUNDS` | A player has fewer than three rounds |
| 20407 | CH-2307 | `A_COACH_WITH_NO_ACTIVE_TEAM` | A coach with no active team (a team read that fails is the route's error view with Try again instead, 20802) |
| 20408 | CH-2308 | `A_TEAM_WITH_NOTHING_YET_NO_PLAYERS` | A team with nobody on it yet: no players, no rounds, and every read answered (events or not: it rests on the people, not the calendar) |
| 20409 | CH-2309 | `NOTHING_ON_THE_CALENDAR_AHEAD` | Nothing on the calendar ahead, this week or after it: no event and no trip, and every read behind that answered (the trips and the events after the week too; else CH-2223) (phone). A player: "Your coach’s practices and events will show here with a countdown.", no quick adds |
| 20410 | CH-2310 | `FEWER_THAN_TWO_18_HOLE_ROUNDS` | Fewer than two 18-hole rounds (player Home Scoring) |
| 20411 | CH-2311 | `NO_FAIRWAYS_GREENS_SCRAMBLING_OR_PUTTS_LOGGED` | No fairways, greens, scrambling or putts logged (player Home) |
| 20412 | CH-2312 | `A_NEW_PLAYER_NO_ROUNDS_NOTHING_ON` | A new player: no rounds, every read answered (v2 first-run, D-71). "No rounds" is the rounds read itself, nines included: a player with only nines has posted (CH-2317) |
| 20413 | CH-2313 | `A_PLAYER_ON_NO_ACTIVE_TEAM` | A player on no active team |
| 20414 | CH-2314 | `NO_ROUND_IN_THE_TEAMS_LAST_10` | No round in the team's last 10 has hole scores (coach Home, the team's four parts) |
| 20415 | CH-2315 | `ROUNDS_WITH_HOLE_SCORES_BUT_NO_PLAYER` | Rounds with hole scores, but no player with 3 of them (coach Home, the team's four parts) |
| 20416 | CH-2370 | `NOBODY_ON_THE_TEAM_HAS_A_CLASS` | Nobody on the team has a class today (the sheet is open) |
| 20417 | CH-2316 | `NOTHING_LEFT_THIS_WEEK_BUT_AN_EVENT` | Nothing left this week, but an event or a trip after it (F-0006; a player is not told of a meeting past the loaded week) |
| 20418 | CH-2317 | `THE_PLAYER_HAS_POSTED_ROUNDS_NONE_OF` | The player has posted rounds, none of them 18 holes (nines; player Home) |

## 05 — Validation

Status: DEFINED

Home takes input in one place: the coach's Term sheet (a name, three dates and a
time zone) and the no-class days sheet (two dates and a name), both opened from
the class line (P-10). They say what is wrong in a sentence before anything is
sent, and the database refuses the same limits. Everything else on Home takes no
input: its controls are links, the latest-round pager, the Scoring window (a
choice of three), the N shortcut, and a player's Accept and Got it (NA-7,
HOME-6), none of which can be invalid.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20501 | CH-2170 | `THE_LAST_DAY_OF_CLASSES_IS_NOT` | The last day of classes is not after the first |
| 20502 | CH-2171 | `A_TERM_SHORTER_THAN_4_WEEKS_OR` | A term shorter than 4 weeks or longer than about 6 months |
| 20503 | CH-2172 | `EXAMS_END_MORE_THAN_3_WEEKS_AFTER` | Exams end more than 3 weeks after the last class |
| 20504 | CH-2173 | `EXAMS_END_BEFORE_THE_LAST_DAY_OF` | Exams end before the last day of classes |
| 20505 | CH-2174 | `THE_TERM_OVERLAPS_ANOTHER_OF_THE_TEAMS` | The term overlaps another of the team's terms |
| 20506 | CH-2175 | `THE_TERM_HAS_NO_NAME` | The term has no name |
| 20507 | CH-2176 | `A_NO_CLASS_RANGE_ENDS_BEFORE_IT` | A no-class range ends before it starts |
| 20508 | CH-2177 | `A_NO_CLASS_RANGE_IS_LONGER_THAN` | A no-class range is longer than 21 days |

## 06 — Server / system error

Status: DEFINED

Home only reads, so it has no error toasts. Every section that fails to load
shows its own notice with Try again and never an empty state (20601 to 20604 for
the week, the rounds, the hole-by-hole scores and the leaderboard; 20611 for the
phone's team form; 20615 and 20616 for the player's rounds and scrambling). A
crash stays in its section (SectionBoundary): 20605 to 20607 on the desktop,
20612 to 20614 on the phone, 20617 for the player's scoring and parts of the
game, 20622 for the coach's four parts (desktop and phone). The coach's four
parts say what did not load above them and keep the rest: the up-and-down
figures (20619; strokes gained stays) and the Tour's marks (20620; each stat
stands without its mark). A part of "Waiting on you" that fails is left out,
never counted as 0, and the row says some items didn't load (20621). Three reads
change a link or a line instead of showing a notice: the team chat (20608,
Message team opens Messages), the event replies (20609, an agenda row drops who
is invited and the "going" count, never "0 players") and the timezone (20610,
Eastern). A stored timezone that is not a real zone is read the same way
(20618), where before it failed the whole page. The route's own errors are the
shell's (10603 to 10607); a player's membership read that fails is one of them,
and so is a coach's team read that fails (20802). Five reads that once drew
nothing now say they failed, because nothing there reads as an answer: the live
rounds (20627, "Live rounds didn’t load" with Try again in place of no card;
lanes already on screen stay, with "Can’t refresh right now"), and the player's
round in progress when this device still holds it (20631, Resume round stays);
what comes after the week on the phone when the trips or the later events fail
(20628, never "No events scheduled"); the schedule changes in "Since you last
looked" (20629, and this device's last look is kept, so nothing old shows as new
next time); and what the coach is waiting on (20630, never no row). A figure
with no source is left out rather than invented: a part of the
game without a D1 benchmark draws no D1 mark, and a team without a known coach
opens Messages plain (20805).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20601 | CH-2201 | `THE_WEEKS_EVENTS_DONT_LOAD` | The week's events don't load |
| 20602 | CH-2202 | `SEASON_ROUNDS_DONT_LOAD` | Season rounds (or the roster behind them) don't load |
| 20603 | CH-2203 | `A_ROUND_LOADS_BUT_ITS_HOLE_BY` | A round loads but its hole-by-hole scores don't |
| 20604 | CH-2204 | `SEASON_ROUNDS_DONT_LOAD_2` | Season rounds don't load (the leaderboard's source) |
| 20605 | CH-2205 | `THE_WEEK_SECTION_CRASHES_WHILE_DRAWING` | The week section crashes while drawing |
| 20606 | CH-2206 | `THE_LATEST_ROUND_CRASHES_WHILE_DRAWING` | The latest round crashes while drawing |
| 20609 | CH-2209 | `EVENT_REPLIES_DONT_LOAD` | Event replies don't load |
| 20610 | CH-2210 | `THE_TEAMS_TIMEZONE_DOESNT_LOAD` | The team's timezone doesn't load |
| 20611 | CH-2211 | `THE_TEAMS_FORM_DOESNT_LOAD` | The team's form doesn't load (phone) |
| 20612 | CH-2212 | `THE_TEAMS_FORM_CRASHES_WHILE_DRAWING` | The team's form crashes while drawing (phone) |
| 20613 | CH-2213 | `UP_NEXT_CRASHES_WHILE_DRAWING` | Up next crashes while drawing (phone) |
| 20614 | CH-2214 | `TODAY_CRASHES_WHILE_DRAWING` | Today crashes while drawing (phone) |
| 20615 | CH-2215 | `A_PLAYERS_OWN_ROUNDS_DONT_LOAD` | A player's own rounds don't load (player Home) |
| 20616 | CH-2216 | `SCRAMBLING_AND_THREE_PUTTS_DONT_LOAD` | Scrambling and three-putts don't load (player Home) |
| 20617 | CH-2217 | `THE_PLAYERS_SCORING_OR_PARTS_OF_THE` | The player's scoring or parts of the game crash while drawing |
| 20618 | — | `UNKNOWN_TIMEZONE_READS_AS_EASTERN` | A stored team timezone that is not a real zone reads like a missing one: the date, greeting and week are read in Eastern time, the bad value is logged as clubhouse.home.timezone, and Home still opens instead of failing the page. |
| 20619 | CH-2218 | `UP_AND_DOWN_FIGURES_DONT_LOAD` | Up-and-down figures don't load (coach Home, the team's four parts) |
| 20620 | CH-2219 | `THE_TOURS_MARKS_DONT_LOAD` | The Tour's marks don't load (coach Home, the team's four parts) |
| 20621 | CH-2220 | `A_PART_OF_WAITING_ON_YOU_DOESNT` | A part of "Waiting on you" doesn't load (join requests, replies, tasks or posts) |
| 20622 | CH-2221 | `THE_TEAMS_FOUR_PARTS_CRASH_WHILE_DRAWING` | The team's four parts crash while drawing (coach Home, desktop and phone) |
| 20623 | CH-2070 | `SAVING_THE_TERM_DATES_FAILS` | Saving the term dates fails (class status, P-10) |
| 20624 | CH-2071 | `SAVING_A_TEAM_NO_CLASS_RANGE_FAILS` | Saving a team no-class range fails |
| 20625 | CH-2072 | `REMOVING_A_TEAM_NO_CLASS_RANGE_FAILS` | Removing a team no-class range fails |
| 20626 | CH-2270 | `THE_CLASS_DAY_DIDNT_LOAD_WHEN_THE` | The class day didn't load when the In class now sheet is open (the Home line is hidden while the read is in error) |
| 20627 | CH-2222 | `A_LIVE_READ_FAILS_WITH_NOTHING_ON` | A live read fails with nothing on screen to keep (coach Home's Live now, the player's own round and teammates; the same card is Team rounds' Live now band and a qualifier's On the course) |
| 20628 | CH-2223 | `NOTHING_LEFT_THIS_WEEK_AND_THE_TEAMS` | Nothing left this week, and the team's trips or the events after the week don't load (phone, both roles) |
| 20629 | CH-2224 | `THE_SCHEDULE_CHANGES_DONT_LOAD` | The schedule changes don't load ("Since you last looked", phone, both roles) |
| 20630 | CH-2225 | `WHAT_THE_COACH_IS_WAITING_ON_DOESNT` | What the coach is waiting on doesn't load (player Home, "From your coach") |
| 20631 | CH-2226 | `THE_PLAYERS_LIVE_READ_FAILS_AND_THIS` | The player's live read fails and this device holds their round in progress (round entry's own copy of unsent shots, saved in the last 12 hours, not one waiting to be submitted) |

## 07 — Network / offline

Status: DEFINED

Home has no saves, so a slow save (10702) and a save refused offline (10703)
never fire here. What applies is the shell's: the offline banner (10701), and
Try again on a notice while offline, which says so and asks nothing (10704;
proved on Home's own notices by the 21402 test). Following a link while offline
is the browser's, not tested here.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20701 | CH-2970 | `THE_SHEET_IS_OPEN_WHILE_OFFLINE` | The sheet is open while offline |

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

Which Home a viewer gets (20801). `/golf/dashboard` is one address for both
roles. A signed-in coach gets Coach Home and a signed-in player gets Player Home
(the shell's gate, 10801; the per-role navigation is 10802). Since 2026-11-14
there is no flag and no Fairway dashboard to fall back to. A session holding
both a coach and a player profile follows the dashboard layout's role
(`getGolfDashboardRole`): it is a coach unless that role is player (an
unfinished coach profile beside an onboarded player one). No session is sent to
sign in, and a session with neither profile to sign up.

Which team (20802). Neither Home takes a team from the address. The coach's team
is the active team the request resolves (`resolveCoachActiveTeamIdForRequest`;
by that module's own comment the active-team cookie is validated against the
coach's staff rows, else their staffed team, else the organisation's; read, not
tested). The player's is their own active membership
(`getActivePlayerTeamMembership`). Both loaders read through the signed-in
user's own client (`createClient` from `@/lib/supabase/server`), never the
service role, so row level security is the second gate; what those policies
return was read from the code and not checked against the database. Home calls
no server action, so nothing on it can write.

No team. A coach with no organisation or no active team gets "You aren't on a
team yet" (20407), and a player with no active membership gets the same title
with their own advice (20413); in both, nothing is read (20802). A player whose
membership read fails does not get that page: the read throws to the route error
view with its Try again (20802; the shell's 10603 to 10607), so an outage is
never told to a player as "you have no team". A coach's team read that fails is
the same: it throws to the route error view (logged `clubhouse.route.coachTeam`),
never the no-team page (20802).

What a player sees of others. Player Home reads the player's own rounds only
(20803): rounds filtered to their player id, their own player row and the D1
benchmarks. It reads no roster, no teammate's rounds and no leaderboard, and the
strokes gained and the parts of the game are set against D1, never against
teammates. The team's week comes through the loader Coach Home uses, but a
player's copy is given no names (20804): an agenda row reads at most a count
("Green 2 · 2 players", "First tee 8:42 · 1 of 2 accepted"), and no teammate's name
or id is in what the page receives. Whether the policies on
`golf_event_attendance` would hand a player the other players' replies was not
checked; the screen never has a name to draw.

Controls (20806). Each role's Home draws its own role's controls only. A player
has no Message team, New event or N shortcut, no Plan, Add event or quick event
types, no leaderboard and no link to another player's stats or thread; a coach
has no Message coach, New round or countdown. New round and Add classes
are not drawn for a player until round entry and Classes are rebuilt (Q-69), so
a control never leads to a screen the player's Clubhouse does not have.

Message coach (20805). It opens Messages on `?user=<the coach's user id>`: the
coach who created the team (`golf_teams.created_by` is a `golf_coaches.id`, not
a user id, which the first version got wrong), else a coach of the organisation
who has an account (the query sets no order, so which one is not fixed), else
Messages plain. Messages then opens the thread only for someone in the team
directory, which is the program's coaches and the team's players: anyone else
gets "Couldn't open that conversation" (CH-7001, 70801, that page's contract).
Home and the directory read the organisation's coaches from the same table with
the same limit of 50, so the coach Home names is in the directory unless a
program has more than 50 coaches; that edge was not tested end to end.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 20801 | — | `ROLE_PICKS_THE_HOME` | /golf/dashboard hands a coach with the Clubhouse flag on Coach Home and a player with it on Player Home, and everyone else the existing GolfHelm dashboard; a session holding both profiles is treated as a coach, no session is sent to sign in, and a session with neither profile to sign up. |
| 20802 | — | `TEAM_COMES_FROM_THE_SESSION` | The team Home reads is the coach's active team or the player's own active membership, taken from the session and never from the address; with no team nothing is read and the no-team page shows (CH-2307, CH-2313), and a player membership read that fails is the error page with Try again, never the no-team page. |
| 20803 | — | `PLAYER_READS_ONLY_OWN_ROUNDS` | Player Home asks only for the signed-in player's own rounds (golf_rounds filtered to their player id) and their own player row, reads no roster or teammate's figures, and sets the player against D1 benchmarks, never against teammates; the asks in "From your coach" are the player's own, read through Team Hub's player functions for the signed-in player (HOME-6); the posts to acknowledge are every post addressed to them that still waits on their acknowledgement, however old (src/clubhouse/data/owed-acks.ts, on the player's own client: RLS shows only their posts and their own acknowledgements), the same posts Team Hub's queue and Messages' acknowledgement card ask for. |
| 20804 | — | `PLAYER_WEEK_NAMES_NO_ONE` | A player's week never names another player: loadHomeWeek is given no names, so an event reads at most a count (Green 2 · 2 players, First tee 8:42 · 1 of 2 accepted), and no teammate's name or id is in what the page receives. |
| 20805 | — | `MESSAGE_COACH_FINDS_THE_TEAMS_COACH` | Message coach opens Messages on ?user=<the coach's user id>: the coach who created the team (golf_teams.created_by is a golf_coaches.id) if they have an account, else a coach of the organisation who has one (the query sets no order, so which one is not fixed), else plain Messages; Messages itself opens the thread only for someone in the team directory (CH-7001, 70801). |
| 20806 | — | `CONTROLS_STAY_WITH_THEIR_ROLE` | Home draws its own role's controls only: Player Home has no Message team, New event or N shortcut, no Plan, Add event or quick event types, no leaderboard and no link to another player's stats or thread, and Coach Home has no Message coach, New round or countdown; the "not accepted" line and Nudge on Up next are the coach's (HOME-2). |

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: N/A — a save from the class sheets closes the sheet with the success

haptic and no toast (`useAction` with an empty `done`). A player's Accept (Up
next, NA-7, and "From your coach", HOME-6) and Got it take the success haptic
with no toast: the key reading Accepted, or the row leaving, is the
confirmation. All three go through
`useAction`, so they are the shell's 10901 and carry no Home ID of their own.

The shell's 10901 (a change made through `useAction`) is triggered from Home
only by those two sheets, and only their failures draw a toast (category 06).

## 10 — Warning

Status: N/A — Home makes no change that could land in part.

A section that loads in part is a failed read, told in category 06 (for example
20616, scrambling missing above the four parts of the game).

## 11 — Destructive

Status: DEFINED

Removing a team no-class range from the no-class days sheet asks first. Nothing
else on Home deletes, removes or discards anything: Accept records the existing
`accepted` status (it can be changed on Team Hub) and Got it records an
acknowledgement (HOME-6), so neither asks first.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 21101 | CH-2570 | `THE_COACH_REMOVES_A_TEAM_NO_CLASS` | The coach removes a team no-class range |

## 12 — State preservation

Status: N/A — Home holds nothing the person typed, apart from the open class

sheets' own fields, which start again each time a sheet opens.

The latest round's pager position and the Scoring window are view choices, kept
in the page's memory only: they are not stored, and they start again on each
visit.

## 13 — Optimistic UI

Status: N/A — Home holds no Bridge ID of its own for it; the player's writes

use the shell's pattern. Accept reads Accepted at once and goes back to Accept
if refused (NA-7, CH-10001); in "From your coach" an accepted event's row leaves
through ListPresence once the page reads the answer back, and a Got it's row
leaves at once and comes back if the write is refused or fails, with the Hub's
toast (HOME-6, CH-10002). Offline the write is refused before it starts
(`useAction`, 10703). Tested in `up-next-accept.test` and `coach-asks-list.test`.

## 14 — Retry / recovery

Status: DEFINED

Try again on a section that did not load asks the server for the whole page
again (`router.refresh`), not one section (21402). While the page re-renders the
notice reads Trying again and the button steps aside (21401, CH-2402; seen only
in the preview). Offline, Try again says so and asks nothing (10704, proved on
Home's notices). A section that crashed only draws itself again
(SectionBoundary) and does not ask the server (21402). A page that crashes shows
the route error view with its own Try again (11401).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 21401 | CH-2402 | `TRY_AGAIN_WAS_PRESSED_ON_A_SECTION` | Try again was pressed on a section |
| 21402 | — | `TRY_AGAIN_ASKS_THE_SERVER_AGAIN` | Try again on a section that did not load asks the server for the whole page again (router.refresh) and, offline, says so and asks nothing; a section that crashed only draws itself again and does not ask the server. |

From the shell (P001): 11401 ROUTE_TRY_AGAIN, 11402 TOAST_RETRY.

## 15 — Data freshness / sync

Status: N/A — apart from the coach's class line, Home has no cache, polling or

realtime to keep in step. The class line reads the team's class day through one
shared cache (`useTeamClassDay`): it refreshes on focus, every five minutes
while visible, at the class zone's midnight and when a no-class row changes, and
a payload older than 15 minutes is not claimed (tested in
`use-class-day.test.tsx`).

The page is `force-dynamic` and a new visit reads afresh (going back or forward
may show Next's client cache; not tested); Try again (21402) reads it again, and
the device clock keeps its own times moving (20301). A page left open past the
team's midnight reads itself again when the date turns (20301), and a page back
in view after ten minutes or more away reads itself again once (HOME-4,
`HOME_STALE_AFTER_MS`; never on a quick switch, never offline). There is still
no polling.

## 16 — Micro animation

Status: DEFINED

Home's own motion: paging the latest round slides the round 12px out and the
next in from the side tapped, inside the card's frame, and the sections under it
glide to their new places; a 180 ms crossfade when motion is reduced, at once
with Animations off (21601, MO-15, owner pick 2026-12-03). "Open recap" carries
the card's score into the review's hero over the push and leaves the round's
course, day and score for the review's skeleton (CH-2603, MO-13); a player's
name or "stats" link opens their stats as a push (MO-7). Both are motion only:
Player Home's design is unchanged. On desktop a leaderboard row takes the
Ledger tint on hover as its chevron slides in, and a deeper tint on press, never
a lift or a scale (21602). The player's countdown ticks in place (20301). The
shell's: the page crossfade, the press on keys, sheets and skeletons (11601 to
11613, D-64); there is no first-paint rise.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 21601 | CH-2601 | `PAGING_THE_LATEST_ROUND` | Paging the latest round |
| 21602 | CH-2602 | `HOVERING_OR_PRESSING_A_LEADERBOARD_ROW` | Hovering or pressing a leaderboard row |
| 21603 | CH-2670 | `THE_HOME_CLASS_LINE_CHANGES` | The Home class line changes (a minute tick, a refetch) |
| 21604 | CH-2603 | `OPENING_THE_LATEST_ROUNDS_RECAP` | Opening the latest round's recap (phone) |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

Home's catalogued haptics: a selection tick when paging the latest round (21701)
and the light tap for New event, by button or by N (21702). The rest of Home's
taps (21703): a selection tick for opening a round's card, choosing a quick
event type and choosing the Scoring window; the light tap for Add event and, on
the phone, Message coach; nothing for Message team or the other links (only
primary buttons tap). Home makes no change, so none of its own controls fires
success or error; the one warning is the shell's, when Try again is pressed
offline (10704). The shell's grammar is 11701 to 11706.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 21701 | CH-2701 | `PAGING_THE_LATEST_ROUND_2` | Paging the latest round |
| 21702 | CH-2702 | `NEW_EVENT` | New event (button or the N key) |
| 21703 | — | `TAPS_FOLLOW_THE_GRAMMAR` | Home's taps follow the haptic grammar: a selection tick for paging the latest round, opening a round's card, choosing a quick event type and choosing the Scoring window, the light tap for New event (button or N), Add event and, on the phone, Message coach, and nothing for Message team; Home makes no change, so none of its own controls fires a success or error haptic. |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

Home's own (21801 to 21806): N opens a new event but never while typing or in a
dialog, each day of the week is read as words, the leaderboard and both nines
are tables, the round pager announces whose round it is and its position in one
polite live region (HOME-9: "Sofia Alvarez, 70, 2 under par, Oakmont CC,
Tuesday 1 December. Round 1 of 3."; the name on a coach's card only), the coach's
pager faces are 44pt buttons named for the player, score and day (HOME-8), the
brief's names are buttons that open a dialog (HOME-7), the "not accepted"
capsule's link says how many events or which one (HOME-10), the phone's scorecard
scrolls as a named, focusable region, and axe finds nothing in any preview state
at 1280 and 390 (`clubhouse:a11y`, not run for this pass). The player's
countdown is a timer named "Starts in 1 day, 18 hours and 2 minutes" whose
digits are hidden from a screen reader, so it is heard once and not every second
(21807). Known, not changed: a leaderboard row is a link with the role row, so
the table reads correctly (21803), which hides that it is a link from a screen
reader; not tried with one. The shell's skip link, landmarks and dialog
behaviour are 11801 to 11811.

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 21801 | CH-2801 | `N_OPENS_A_NEW_EVENT_FROM_ANYWHERE` | N opens a new event from anywhere on Home, but never while typing or inside a dialog |
| 21802 | CH-2802 | `EACH_DAY_IN_THE_WEEK_STRIP_IS` | Each day in the week strip is read as words ("Tuesday 14, 4 events", "competition, 1 event", "on the road (Fall Invitational)"); today is marked |
| 21803 | CH-2803 | `THE_LEADERBOARD_AND_BOTH_NINES_OF_THE` | The leaderboard and both nines of the scorecard are tables: every value sits in a cell under a column header |
| 21804 | CH-2804 | `THE_ROUND_PAGER_ANNOUNCES_2_OF_3` | The round pager announces whose round it is and "Round 2 of 3"; each form line has a text equivalent ("last 7 rounds: 72, 71…") |
| 21805 | CH-2805 | `NO_AXE_VIOLATIONS_IN_ANY_PREVIEW_STATE` | No axe violations in any preview state, 1280px and 390px |
| 21806 | CH-2806 | `ON_A_PHONE_THE_SCORECARD_SCROLLS_SIDEWAYS` | On a phone the scorecard scrolls sideways; it is a named region that takes focus, so the arrow keys scroll it |
| 21808 | CH-2870 | `THE_HOME_CLASS_LINE` | The Home class line |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

At 820px and below both roles get the phone Home (21901, `useChPhone`); wider
canvases get the desktop Home. The phone is its own screen from the owner's v2
boards (`docs/clubhouse/phone/home.md` for the coach, `home-player.md` for the
player), never the desktop shrunk. The server renders the desktop markup and
`home.css` hides it at 820px and below until hydration swaps the phone Home in
(read from the code, not measured). On a narrow desktop canvas (a container
under 860px) the two panes stack. The shell's phone chrome is 11901.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 21901 | — | `PHONE_HOME` | At 820px and below both roles get the phone Home, never the desktop page shrunk: a hero with Up next, then for a coach Today, the team's scoring form, This week and Latest rounds, and for a player This week, Today, Your latest round, Scoring and the parts of the game; wider canvases get the desktop Home. |

From the shell (P001): 11901 PHONE_CHROME.

## 20 — Keyboard / input

Status: DEFINED

N opens a new event from anywhere on Coach Home's desktop page, but never while
typing, inside a dialog or with a modifier (21801, CH-2801). Player Home, the
phone and the first-run page have no shortcut (20806). Everything else is a link
or a button reached by Tab; the phone's scorecard is a focusable region so the
arrow keys scroll it (21806).

## 21 — Performance

Status: DEFINED

Each Home is read on the server in one request before its first paint, and no
Home component fetches (read from the code: there is no client fetch under
`screens/home`). Coach Home reads the team's timezone, the roster, the team (its
tour), the team chat, the week and what is waiting on the coach (join requests,
this week's events that take replies, tasks) together; then the season's rounds,
the Tour's marks and the replies; then the hole-by-hole cards and the four
parts' round cache (three round trips, `home-reads.test.ts`). Player Home reads
the timezone, then the week, the player's rounds, their player row and their
team together, then the holes, the round cache, the D1 benchmarks and the coach
together. A failed read is logged and flagged on its own section and never
throws (22101, proved for both loaders). Layout shift, LCP and first-load JS
were not measured (the shell's web vitals are 12101). A re-read (the day's turn,
an ended Up next with nothing left today, or a return after ten minutes away,
HOME-3 and HOME-4) is the same server read again, three round trips, at most
once per five seconds however many of them fire together.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 22101 | — | `LOADERS_NEVER_THROW` | Each Home is read on the server before its first paint, and a failed read is logged through chLogServer('home', {read}) and flagged on its own section instead of throwing, so one failed read never takes the page down. |

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page (12201 to 12203).
Home adds no events of its own.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

A section that crashes is reported through `chReport` with surface
`home.<section>` (week, latestRound, leaderboard, upNext, today, form, game,
legs) at high severity; a failed server read is logged through
`chLogServer('home', <read>)` (reads: timezone, team chat, roster, events,
attendance, rounds, holes, roundCache, tourBenchmarks, player, team, coaches,
and the coach's queue parts `queue joinRequests`, `queue replies`, `queue
tasks`, `queue posts`); and the N shortcut, opening Up next on the phone and
opening a round on the phone leave `chTrail` breadcrumbs (22301). Not
instrumented: the pagers, the Scoring window, and Up next in the player's
desktop week.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 22301 | — | `FAILURES_REPORTED` | A section that crashes while drawing is reported through chReport with surface home.<section> (week, latestRound, leaderboard, upNext, today, form, game, legs) at high severity, a failed server read is logged through chLogServer('home', {read}), and the N shortcut and opening Up next or a round leave chTrail breadcrumbs (home new event (keyboard), home open next event, home open round). |

## 24 — CI / automated test

Status: DEFINED

`src/clubhouse/__tests__/home.test.tsx` and `player-home.test.tsx` name every
catalog code of kinds 0 to 5 that is not marked preview, and each hand contract
above (22401). The route is tested in `home.test.tsx` against the real dashboard
page, with only the session, the flag and the request-scoped team resolvers
faked.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 22401 | — | `TESTS_NAME_CONTRACTS` | src/clubhouse/__tests__/home.test.tsx and player-home.test.tsx name in a test title every Home catalog code of kinds 0 to 5 that is not marked preview, and each hand contract on this page. |

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 22501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P002 Home as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 22502 | — | `SIGNAL_THE_BRIDGE_READS` | P002 Home's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 22503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P002 Home's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
