# P011 — Rounds: page contract

<!-- clubhouse:release-audit:start -->

## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 7 mapped actions. Existing
Bridge IDs, catalog rows and generated contract tables remain authoritative.
Check narrow shot controls, nested sheets, keyboard entry, offline
checkpoints, save/continue and lost-response recovery.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p011-rounds) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour Rounds promises, by the 25 V2 categories (D-69). A contract's
number is its Bridge ID (D-68: namespace 11, category, item); `Code` is the
catalog code on the element and in the test
(`docs/clubhouse/catalog/rounds.md`). Rows without a code are behaviours with no
single element, recorded in `config/clubhouse/bridge-contracts.json` by hand.
The shell's contracts (P001, namespace 1) apply here too and are named where
they carry a category. `clubhouse:check` holds this file to the registry.

The page has four surfaces (PAGE.md, "What is live"). All four are routed: the
library and the review, and round entry (setup, then the shot screen) at
`/rounds/new` and `/rounds/continue/[id]`, over the round engine. A hand
contract is `implemented` once every test file it lists carries its Bridge ID in
a title, and `reserved` until then. Each category's note says which hand
contracts a test covers (the test is named in the contract's `tests`) and which
have no covering test at all; VERIFY.md repeats the split.

## 01 — Default / core UI

Status: DEFINED

The library opens for a player and the review for a player or a coach of the
player's team; the server has read both before first paint, so nothing is
fetched in the browser to draw them. Round entry reads its courses, tees and
qualifiers in the browser after the shell draws (a skeleton, CH-11407, until the
day and the qualifiers are known), and the continue page hands over the round it
loaded on the server (110114). Setup and the shot screen draw the same way in
the preview, from fixtures and fake ports. Picking a hole in the review changes
state only, so a reload opens on the first hole over par again. A test covers
110101 to 110115.

### Team rounds (RD-004): event boards and a player filter

The coach's Team rounds (`screens/rounds/TeamRounds.tsx`), top to bottom:
header, the four season figures, tools (search, a player Select, Events |
Practice | All, Export), the picked player's form card, the latest event, the
other events and Practice (on desktop the latest event and Practice sit side by
side in one top row, then the other events two across; there is no Players
rail). Codes: CH-11809, CH-11925 to CH-11934 in the catalog.

- **Tabs.** Events (default) shows one leaderboard per tournament or qualifier
  this season, newest first, then the counted rounds that belong to no event
  ("Other counted rounds"). Practice shows practice rounds by day (one row per
  date: "N players · course", first names, a "Best" plate). All is the old
  ledger, unchanged. The tab, the search and the player come back with the page
  (session state).
- **Boards and ranking.** `buildTeamEvents` (`data/team-events.ts`, run on the
  server by `loadTeamRounds`) ranks each event by the qualifier page's rule;
  ties print "T2", a withdrawal sorts last with "WD after N" and does not rank.
  A row is one link to the player's latest round in the event. The latest event
  is the green feature board (top 3 on the phone, top 5 on desktop, foot "Team
  low" at the left and "All N players ›" at the right: a link to the event, else
  it expands in place); the phone feature prints short names ("Theo M."); the
  leader's position is champagne; the rest are plain boards, two across when the
  main column is 720px or wider. An event with five or more rounds folds each
  row (name, then the plates).
- **Player filter.** The player Select in the tools row ("All players" first;
  phone and desktop alike) picks one player, mirrored in `?player=<id>`
  (replaced, never pushed; an id off the roster is ignored). The figures become
  that player's four; the boards keep only their events, with the player's row
  tinted and shown after a "…" gap when below the shown rows; a form card shows
  the last 6 (desktop 12) counted rounds and one trend line ("N a round better
  since August"; the line under the name is the class, Sr, Jr, So or Fr). The
  pick is announced in a polite live region (CH-11414); focus stays where it
  was.
- **Live card.** While a tournament or qualifier round has a player on the
  course, `LiveEventCard` takes the feature slot (CH-11932 to CH-11934): "Live ·
  Round 1 of 2", the type pill, the event name, "course · team +1 counting
  four", a row per player (first name on the phone, five tiles with full names
  on desktop; "thru 14", to par; the dot is champagne), then "Updates as each
  hole is posted". The event has no board of its own meanwhile, and the newest
  finished event becomes the first ordinary board. It reads the page's
  `LiveSnapshot` and is current through `useLiveRounds`; the match is made on
  the client. Hidden when a player is picked who is not on the course. A failed
  live read is never an empty slot: CH-2222 with Try again when nothing is on
  the card, CH-16604 or CH-16605 on its foot when lanes are kept. When only
  practice rounds are out, the old "Live now" band (CH-16630) still shows above
  the book.
- **States.** Loading, empty, no match, one event, long names, WD rows, the
  events read failing (CH-11221, the other tabs still work), stale data and the
  roster failing each have a preview state
  (`/clubhouse-preview/team-rounds?state=`).
- **Motion, a named exception.** On this page alone the first view in a session
  rises in with a staggered entrance and the four figures count up
  (DESIGN_RULES, the ninth exception; `team-motion.ts`; pinned in
  `motion-gate.test.ts`). Under Reduce Motion both are one 180 ms opacity fade
  (`CH_FADE_MS`); never again on a revisit, tab change, player pick or search.
  The live dot pulses three times and rests (`.ch-pulse`).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110101 | — | `LIBRARY_READY` | Rounds opens for a player on "Your rounds", read on the server before first paint: the round in progress (or the idle card, "No round in progress") beside the season card, then the search and grouping tools and every posted round by month or by course. The header reads "Since August 1 · N counted rounds". Only the player's own rounds are read (110803). |
| 110102 | — | `REVIEW_READY` | A round's review at /golf/dashboard/rounds/[id] opens for the player who played it and for a coach of their team: the hero (day, date and type, the course, tee swatch, yards, rating and slope, then the score and its to par), the figures (Front 9, Back 9 on an 18-hole round, Putts, Fairways, Greens), the scorecard as two captioned nines, the hole card with the shots of the picked hole, the scoring distribution, and the round recap and the player's notes when there are any. It opens on the first hole over par, else the first hole. Back goes to Rounds for a player and, for a coach, to that player's rounds on Stats with the player's name (D-53); a coach's kicker names the player and the notes are labelled with the player's first name ("Jonah's notes" in the preview). |
| 110103 | — | `SETUP_READY` | A new round's setup (at /golf/dashboard/rounds/new, over the new-round engine; also the dev preview) opens on the green band with its steps (Course, Scorecard, Track), the course card ("Choose a course", Browse courses), an open qualifier when there is one, Round details (type, date, holes), the scorecard's place held ("Your scorecard appears here once you pick a course and tees.") and the dock, whose Start round is off and names why ("Choose a course to start"). Picking tees reads that tee's holes and fills the scorecard; a hole changed for this round is counted and marked ("1 hole edited for this round"), edits never leave this round, and the dock then reads "Course · Tee · N holes · Par P". |
| 110104 | — | `TRACKING_READY` | The shot screen (inside the round screen at /rounds/new and /rounds/continue/[id]) opens on the hole it is given: the top bar with Exit and Scorecard, the hole strip, the hole hero (hole number, par, yards, "Shot N" and the distance to the pin), the hole map and the shot log, and the shot entry, whose Next shot is off with the one thing missing named above it. Every rule and write is useShotTracking, the hook the Fairway screen runs; the round screen around it owns Exit, the scorecard, Round complete and Submit. |
| 110105 | — | `UNBUILT_TARGETS_ARE_NOT_DRAWN` | A control whose screen is not rebuilt is not drawn, never a dead button (nav.rebuiltHref). New round, Continue and Submit lead to /rounds/new and /rounds/continue/[id], which are rebuilt for a player (round entry, over the round engine), so they are drawn; a coach's are not, since a coach does not log rounds. /rounds/recover is rebuilt for a player (swap audit F-02) and is reached from a failed submit, so nothing in the Library links there. Every posted round in the book opens its review. A round whose review cannot be opened is still listed, as one named group. /rounds/[id]/review (CoachHelm's) is not rebuilt for either role, and neither is the coach's Rounds library. |
| 110106 | — | `UNFINISHED_ROUNDS_ARE_LISTED` | The newest unfinished round fills the card; every other one is listed under "N more unfinished rounds" with Discard, Continue or Post. A round whose every hole has a score reads "Ready to post" (the card says "Post round"), unless a completed round already holds that course and day, and never when the hole read failed. The card's strip marks each scored hole against par and rings the next one. |
| 110107 | — | `NOT_COUNTED_ROUNDS_STILL_LIST` | A posted round that does not count (isScoreCountable: every hole scored, or an 18-hole total posted without its holes, Q-123) is still listed, with a "Not counted" pill, and sets no season figure. A round posted as a total only counts toward the season average, to par and best score, and has no greens or putts to add. A 9-hole round shows its hole count in place of Out and In and sets no season figure either (full 18-hole rounds only, as on Home and Stats). |
| 110108 | — | `SEARCH_AND_GROUP_THE_BOOK` | The book is searched by course (client side, any part of the name, ignoring case) and grouped by month, newest first, or by course, in the order of each course's newest round; each group shows its round count, its average over its 18-hole rounds and its low. A search with no match says so (CH-11303) and keeps the tools where they are. |
| 110109 | — | `A_ROUND_STILL_BEING_PLAYED_GOES_TO_BE_CONTINUED` | Opening a round that is still in progress at /rounds/[id] redirects to /rounds/continue/[id], as the legacy page does. A Clubhouse player lands on the rebuilt Continue screen, which draws the round the page loaded over the continue engine. |
| 110110 | — | `START_HANDS_THE_WHOLE_FORM_TO_THE_ROUND_SCREEN` | Start round hands the round screen's port one form: the course and tee ids (or the course typed by hand), the round type, the date, 9 or 18 holes and which nine, every hole's par and yardage as edited, the qualifier and the round it counts as, and whether to save a typed course. It goes through useAction; the round opens (onStarted) only when the port answers with the new round's id, and that follow-up is inside the action, so a Retry opens it too (111401). The port is the round screen's: the new-round engine's start(form) (setup-reads#toStartForm), which checks the form, the hole rules and, for a qualifier round, the server's answer before it starts, and then runs the round under that form. Each refusal has its own state: the conflict dialog (CH-11514), a qualifier round in progress that opens (CH-11907), a toast with no Retry (CH-11014), with Retry (CH-11007, CH-11015) or with Start anyway (CH-11016). |
| 110111 | — | `A_NINE_HOLE_ROUND_PLAYS_ONE_NINE` | A 9-hole tee set plays 9 and turns 18 off. On an 18-hole card, choosing 9 holes offers Front 9 or Back 9, and the dock and the scorecard total the chosen nine ("9 holes · Par 36"). |
| 110112 | — | `TRACKING_FOLLOWS_THE_DISTANCE_UNIT` | The shot screen follows the player's distance unit: the hero, the section labels ("Distance remaining (m)") and the quick picks read in meters when the preference is meters. What the engine stores stays yards and feet. |
| 110113 | — | `THE_OPEN_QUALIFIER_SETS_THE_ROUND` | When the player has an open qualifier, it is offered above Round details. Play sets the type to Qualifier, the course and the tees, and the note says which round it counts as ("This counts as round 3 of 3 in Fall qualifier 2"). Choosing the Qualifier type lists the player's qualifiers; one with no round open is listed but cannot be chosen (110805). |
| 110114 | — | `ROUND_ENTRY_FOLLOWS_THE_FLAG` | /golf/dashboard/rounds/new and /golf/dashboard/rounds/continue/[id] draw Clubhouse's screens for a player (the dashboard layout's role): Continue's page loads the round once (its owner, that it is still in progress, its holes, shots and yardages, the qualifier round numbers left to choose) and hands it to Clubhouse, and each route's loading is Clubhouse's skeleton inside the shell (CH-11407). A coach on /rounds/new keeps the legacy message. Fairway's round entry was retired (2026-11-14). |
| 110115 | — | `A_SHOTGUN_START_CHANGES_ONLY_THE_ORDER` | Once the scorecard is in, Round details offers "Starting hole": the holes the round plays, by the card's numbers, the first played by default; the dock adds "· Starts on hole N" when it is not the first. Start hands the engine the start as a position in the holes played (setup-reads#toStartForm `setup.startHole`); every autosave keeps it in draft_data, so Continue resumes in the same order. Holes keep their numbers and places everywhere (strip, scorecard, Out/In, Front · Back, the review); only the walk changes: from 6 the round plays 6 to 18, then 1 to 5, and finishes after the 18th hole played. A 9-hole round wraps inside its nine. The strip lets the player go back to holes played earlier in that order, never ahead past the next one; Round complete's Back names the hole the round ended on; the unfinished card's next hole follows the order (lib/golf/round-session/play-order.ts). |
| 110116 | — | `YOUR_SAVED_COURSES_ARE_OFFERED` | Round setup's course picker lists the player's own saved courses (golf_player_courses, getPlayerSavedCourses, the source Fairway's setup reads) as "Your courses", after Recently played. A saved course is left out when the library already lists its course (its course_id, or a library course of the same name, spaces and case aside), so a course is offered once. It has one tee set, the one it was saved with (White when none was named, as on Fairway), and its card is the holes it was saved with (a blank card of its length when it has none). Starting from it sends what Fairway's saved-course start sends: the course's name, city, state, rating, slope and tees, its library link if it has one, and no tee; a course with no library course behind it is offered to the library with Fairway's input and the round is linked to the course and tee that offer finds or creates (the engine's opt-in libraryOffer), so later checkpoints and the submit carry them, as Fairway's do; the course is touched once the round starts (Fairway touches it when picked), best-effort. A saved course's card needs a yardage on at least one hole; the rest start at 0. A failed saved-courses read leaves the library as it is. |

## 02 — Initial loading / skeleton

Status: DEFINED

The library's route skeleton (CH-11401) is the Clubhouse one inside the shell
and Fairway's outside it (`rounds/loading.tsx` through `ClubhouseSwitch`);
nothing shows for the first 150ms, then a fade (the shell's 11609). The review
loads under its Clubhouse skeleton (CH-11406) inside the shell, at `rounds/[id]`
and at the old `rounds/[id]/review` address, and under Fairway's outside it
(110206). Since Fairway's retirement on 2026-11-14 there is no outside and no
`ClubhouseSwitch`: `rounds/loading.tsx` draws the library's skeleton for a
player and Team rounds' for a coach, and the `rounds/[id]/review` address was
deleted. Setup and the shot screen load in place: the course library (CH-11403),
a course's tees (CH-11404), the scorecard (CH-11405), and a hole saving
(CH-11402).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110201 | CH-11401 | `THE_PAGE_IS_ON_ITS_WAY` | The page is on its way |
| 110202 | CH-11402 | `A_HOLED_OUT_HOLE_IS_SAVING` | A holed-out hole is saving |
| 110203 | CH-11403 | `THE_COURSE_LIBRARY_IS_LOADING` | The course library is loading |
| 110204 | CH-11404 | `A_COURSES_TEES_ARE_LOADING` | A course's tees are loading |
| 110205 | CH-11405 | `THE_PICKED_TEES_SCORECARD_IS_LOADING` | The picked tees' scorecard is loading |
| 110206 | — | `REVIEW_LOADS_UNDER_A_CLUBHOUSE_SKELETON` | A round's review loads under the Clubhouse review skeleton (CH-11406) at /rounds/[id]; the old /rounds/[id]/review address is a next.config redirect there, so it has no loading of its own. |
| 110207 | CH-11406 | `A_ROUNDS_REVIEW_IS_LOADING` | A round's review is loading |
| 110208 | CH-11407 | `ROUND_ENTRY_IS_ON_ITS_WAY_THE` | Round entry is on its way: the address's own loading, and, on /rounds/new, the beat before the device's day and the player's qualifiers are read |
| 110209 | CH-11408 | `ROUND_RECOVERY_ROUTE_LOADING` | Round recovery route loading |
| 110210 | CH-11409 | `READING_THE_DEVICE_FOR_SAVED_ROUNDS` | Reading the device for saved rounds |
| 110211 | CH-11410 | `THE_ROUNDS_LIBRARY_IS_REFRESHING_WITH_THE` | The Rounds library is refreshing (a Try again is running) with the page on screen |
| 110212 | CH-11411 | `A_ROUND_TYPE_CHANGE_IS_IN_FLIGHT` | A round-type change is in flight |
| 110213 | CH-11412 | `TEAM_ROUNDS_IS_REFRESHING_WITH_THE_PAGE` | Team rounds is refreshing (a Try again is running) with the page on screen |
| 110214 | CH-11413 | `TEAM_ROUNDS_IS_LOADING` | Team rounds is loading |
| 110215 | CH-11421 | `THE_COURSE_PAGE_DIDNT_LOAD` | The course page didn't load (P-7) |
| 110216 | CH-11414 | `TEAM_ROUNDS_A_PLAYER_IS_PICKED_OR` | Team rounds: a player is picked or cleared |
| 110217 | CH-11415 | `CORRECT_THIS_HOLE_IS_LOADING_THE_HOLES` | Correct this hole is loading the hole's shots (RND-C18) |
| 110280 | CH-11480 | `EXPORT_IS_READING_THE_HOLES_OF_THE` | Export is reading the holes, event and strokes gained of the rounds it holds (F-02) |

## 03 — Background loading / refresh

Status: N/A — the library and the review have no realtime, polling or pull to

refresh: the server reads the page once per visit, and a Try again reads it
again (category 14). The shot screen's background save is a network state, not a
refresh of the page (category 07).

## 04 — Empty

Status: DEFINED

First run is the whole-page empty state (CH-11301, with New round once entry
is rebuilt); a season with no countable 18-hole round has its own card
(CH-11302) and the rounds still list; a search that matches nothing says so
(CH-11303); nothing in progress is the idle card (CH-11304). The review has a
round posted as a total (CH-11305) and a hole scored without shots (CH-11306),
and a round that is missing or not the viewer's is the not-here page (CH-11307);
the shot screen has a hole with no shots yet (CH-11308). Setup has no course
chosen yet (CH-11309), a search with no match (CH-11310), a course with no
playable tees (CH-11311) and no open qualifier (CH-11312). A failed read is
never shown as empty: the first-run page shows only when every read answered and
was empty (110413). A test covers 110413.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110401 | CH-11301 | `NO_ROUND_POSTED_AND_NONE_IN_PROGRESS` | No round posted and none in progress |
| 110402 | CH-11302 | `ROUNDS_POSTED_BUT_NO_COUNTABLE_18_HOLE` | Rounds posted, but no countable 18-hole round since August 1 |
| 110403 | CH-11303 | `A_COURSE_SEARCH_MATCHES_NOTHING` | A course search matches nothing |
| 110404 | CH-11304 | `NO_ROUND_IN_PROGRESS` | No round in progress |
| 110405 | CH-11305 | `A_ROUND_POSTED_AS_A_TOTAL_WITH` | A round posted as a total, with no holes |
| 110406 | CH-11306 | `A_HOLE_WITH_A_SCORE_BUT_NO` | A hole with a score but no shots tracked |
| 110407 | CH-11307 | `A_ROUND_THAT_DOESNT_EXIST_OR_ONE` | A round that doesn't exist, or one this viewer may not see |
| 110408 | CH-11308 | `A_HOLE_WITH_NO_SHOTS_YET` | A hole with no shots yet |
| 110409 | CH-11309 | `NO_COURSE_CHOSEN_YET` | No course chosen yet |
| 110410 | CH-11310 | `THE_COURSE_SEARCH_MATCHES_NOTHING` | The course search matches nothing (or the library is empty) |
| 110411 | CH-11311 | `A_COURSE_HAS_NO_TEES_READY_TO` | A course has no tees ready to play |
| 110412 | CH-11312 | `QUALIFIER_CHOSEN_BUT_NONE_IS_OPEN` | Qualifier chosen, but none is open |
| 110413 | — | `FIRST_RUN_ONLY_WHEN_EVERY_READ_ANSWERED` | The first-run page ("No rounds yet", CH-11301) shows only when the posted-rounds read and the in-progress read both answered and both were empty: a failed list read shows its own notice (CH-11201) and a failed in-progress check its own (CH-11202), never the first-run page. |
| 110414 | CH-11313 | `A_ROUND_WITH_NO_STROKES_GAINED` | A round with no strokes gained (posted without shots) |
| 110415 | CH-11314 | `NOTHING_ON_THIS_DEVICE_TO_RECOVER` | Nothing on this device to recover (every store that holds rounds was read in full) |
| 110416 | CH-11315 | `COMPLETED_ROUNDS_WITH_NO_SCORE_AT_ALL` | Completed rounds with no score at all (no total and no nines) |
| 110417 | CH-11316 | `CHANGE_ROUND_TYPE_THE_PLAYER_IS_IN` | Change round type: there is no qualifier to choose |
| 110418 | CH-11317 | `TEAM_ROUNDS_NO_PLAYERS_ON_THE_TEAM` | Team rounds: no players on the team yet |
| 110419 | CH-11318 | `TEAM_ROUNDS_A_COACH_WITH_NO_TEAM` | Team rounds: a coach with no team |
| 110420 | CH-11319 | `TEAM_ROUNDS_THE_SEASON_FIGURES` | Team rounds: the season figures |
| 110421 | CH-11320 | `TEAM_ROUNDS_NO_ROUND_POSTED_BY_ANYONE` | Team rounds: no round posted by anyone |
| 110422 | CH-11321 | `TEAM_ROUNDS_THE_SEARCH_OR_PLAYER_FILTER` | Team rounds: the search or player filter matches nothing |
| 110423 | CH-11322 | `TEAM_ROUNDS_COMPLETED_ROUNDS_WITH_NO_SCORE` | Team rounds: completed rounds with no score at all |
| 110424 | CH-11330 | `A_COURSE_PAGE_THIS_VIEWER_HAS_NO` | A course page this viewer has no rounds at: a valid key with no rounds, or another player's course |
| 110425 | CH-11331 | `A_COACHS_COURSE_PAGE_FOR_A_PLAYER` | A coach's course page for a player who isn't on their team |
| 110426 | CH-11333 | `THE_COURSE_PAGES_HOLE_BY_HOLE_WITH` | The course page's Hole by hole with no round here entered hole by hole (or the holes didn't load) |
| 110427 | CH-11323 | `TEAM_ROUNDS_EVENTS_TAB_A_PICKED_PLAYER` | Team rounds, Events tab: a picked player has played no event this season |
| 110428 | CH-11324 | `TEAM_ROUNDS_THE_SEARCH_MATCHES_NO_EVENT` | Team rounds: the search matches no event, round, player or course |
| 110429 | CH-11325 | `TEAM_ROUNDS_PRACTICE_TAB_NO_PRACTICE_ROUNDS` | Team rounds, Practice tab: no practice rounds |
| 110430 | CH-11326 | `TEAM_ROUNDS_EVENTS_TAB_THE_SEASON_HAS` | Team rounds, Events tab: the season has no tournament or qualifier round yet |
| 110490 | CH-11390 | `A_COACH_ON_A_PLAYERS_ROUND_FLOW` | A coach on a player's round flow: /rounds/new, /rounds/recover or /rounds/continue/[id] (GAP-R-12) |
| 110491 | CH-11391 | `A_COACH_ON_A_COURSE_PAGE_WITH` | A coach on a course page with no player named, or a player id that isn't one (GAP-S-20) |

## 05 — Validation

Status: DEFINED

Nothing is sent with a mistake in it: the controls that send are off, with the
one thing wrong named beside them. Start round names it in the dock (110510): a
yardage that is missing or over 999 (CH-11107), a date after today (CH-11109),
and when adding a course the step's own message (CH-11108). Pars are buttons for
3 to 6, and the yardage box takes digits only. On the shot screen the one thing
missing is named above the disabled Next shot (CH-11101), by the rules the
Fairway entry runs (`shot-entry-rules`, so the hint cannot disagree with the
button); an unusual shot asks once (CH-11102), an impossible one is blocked
(CH-11103), a distance that is not a plain number says so and keeps Next shot
off (CH-11104; a comma is read as the decimal point), a changed shot that breaks
a rule, or whose distance is not a number, says so in its sheet (CH-11105), and
shot 12 warns of the 15-stroke limit (CH-11106). A test covers 110510.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110501 | CH-11101 | `NEXT_SHOT_CANT_BE_RECORDED_YET` | Next shot can't be recorded yet |
| 110502 | CH-11102 | `A_SHOT_IS_POSSIBLE_BUT_UNUSUAL` | A shot is possible but unusual (a 420-yard drive onto the green; a shot that ends farther away) |
| 110503 | CH-11103 | `A_SHOT_THAT_CANT_HAPPEN` | A shot that can't happen (a 540-yard drive onto the green) |
| 110504 | CH-11104 | `THE_DISTANCE_ISNT_A_NUMBER` | The distance isn't a number |
| 110505 | CH-11105 | `A_CHANGED_SHOT_BREAKS_A_SHOT_RULE` | A changed shot breaks a shot rule |
| 110506 | CH-11106 | `A_HOLE_REACHES_SHOT_12` | A hole reaches shot 12 |
| 110507 | CH-11107 | `A_HOLES_YARDAGE_IS_MISSING_OR_TOO` | A hole's yardage is missing or too long (1 to 999, the legacy editor's bounds) |
| 110508 | CH-11108 | `ADDING_A_COURSE_A_STEP_ISNT_COMPLETE` | Adding a course: a step isn't complete |
| 110509 | CH-11109 | `THE_ROUNDS_DATE_IS_AFTER_TODAY` | The round's date is after today |
| 110510 | — | `START_NAMES_THE_ONE_THING_STOPPING_IT` | Start round is off until the setup is complete, and the dock names the one thing stopping it, in the order a player fixes it: no course ("Choose a course to start"), no date, a date after today (CH-11109), the qualifier round when the type is Qualifier, a 9-hole card played as 9, then the first hole with no yardage or a yardage over 999 (CH-11107). While the scorecard loads or fails to load, the dock says so instead. |
| 110511 | CH-11110 | `CHANGE_ROUND_TYPE_EVERY_ROUND_OF_THE` | Change round type: every round of the chosen qualifier already holds one of the player's other rounds |
| 110512 | CH-11111 | `QUALIFIER_ROUND_IS_SET_FOR_ANOTHER_COURSE` | New round, Qualifier chosen: the round it will count as is set for another course or other tees than the ones picked |

## 06 — Server / system error

Status: DEFINED

Discard and Start have their own toast naming what failed and what to do, with
Retry (CH-11001, CH-11007). On the shot screen a failure is said where it
happened: the undo (CH-11002), a hole that does not save (CH-11003, Try again),
changing or deleting a shot (CH-11004), the submit (CH-11005, Try again) and
Exit's discard (CH-11006). Every read that fails has its own notice with Try
again (CH-11201, CH-11202, CH-11204 to CH-11206, CH-11208 to CH-11211), a hole
that does not exist on the shot screen says so (CH-11207), and a crash stays in
its section (CH-11203, `SectionBoundary`). A partial read still renders the rest
(110619). On Recover, a store on the device that couldn't be read is said: with
nothing found, "One place on this device couldn’t be read" (CH-11223), never
"Nothing to recover" (CH-11314); with rounds found, they are listed under a note
that the list may be short (CH-11224). Both read the device again on Try
again. A player whose team membership read fails gets the route's error view,
never "no team" (shared with every page, `routes/team.ts`; not tested here).
Neither route has a Clubhouse error view: `rounds/error.tsx` and
`rounds/[id]/error.tsx` are the shared boundary (`src/components/errors/`), once
Fairway's too.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110601 | CH-11001 | `DISCARDING_AN_UNFINISHED_ROUND_FAILS` | Discarding an unfinished round fails |
| 110602 | CH-11201 | `THE_POSTED_ROUNDS_DONT_LOAD` | The posted rounds don't load |
| 110603 | CH-11202 | `THE_ROUND_IN_PROGRESS_CHECK_FAILS` | The round-in-progress check fails |
| 110604 | CH-11203 | `A_SECTION_CRASHES_WHILE_DRAWING` | A section crashes while drawing |
| 110605 | CH-11204 | `A_REVIEWS_HOLE_BY_HOLE_CARD_DOESNT` | A review's hole-by-hole card doesn't load |
| 110606 | CH-11205 | `A_REVIEWS_SHOTS_DONT_LOAD` | A review's shots don't load |
| 110607 | CH-11206 | `THE_ROUND_ITSELF_DOESNT_LOAD` | The round itself doesn't load |
| 110608 | CH-11002 | `UNDO_FAILS` | Undo fails (tracking) |
| 110609 | CH-11003 | `A_HOLED_OUT_HOLE_DOESNT_SAVE` | A holed-out hole doesn't save |
| 110610 | CH-11004 | `CHANGING_OR_DELETING_A_SHOT_FAILS` | Changing or deleting a shot fails |
| 110611 | CH-11005 | `SUBMITTING_THE_ROUND_FAILS` | Submitting the round fails |
| 110612 | CH-11006 | `DISCARDING_FROM_EXIT_FAILS` | Discarding from Exit fails |
| 110613 | CH-11207 | `THE_SHOT_SCREEN_GETS_A_HOLE_THAT` | The shot screen gets a hole that doesn't exist |
| 110614 | CH-11007 | `STARTING_THE_ROUND_FAILS` | Starting the round fails |
| 110615 | CH-11208 | `A_COURSES_TEES_DONT_LOAD` | A course's tees don't load |
| 110616 | CH-11209 | `THE_COURSE_LIBRARY_DOESNT_LOAD` | The course library doesn't load |
| 110617 | CH-11210 | `THE_PICKED_TEES_SCORECARD_DOESNT_LOAD` | The picked tees' scorecard doesn't load |
| 110618 | CH-11211 | `THE_PLAYERS_QUALIFIERS_DONT_LOAD` | The player's qualifiers don't load (Qualifier chosen) |
| 110619 | — | `A_PARTIAL_READ_STILL_RENDERS_THE_REST` | A read that fails is logged, flagged on its own part and never thrown, so the rest of the page renders. In the library the posted rounds (CH-11201) and the in-progress check (CH-11202) fail apart, and a failed hole read leaves the in-progress card without its strip and never says it is ready to submit. In the review the holes and the shots fail apart (CH-11204, CH-11205) with the hero and the figures still drawn. The round itself failing is CH-11206. |
| 110620 | CH-11008 | `RESTORING_THE_ROUND_SAVED_ON_THIS_DEVICE` | Restoring the round saved on this device fails |
| 110621 | CH-11009 | `DISCARDING_THE_ROUND_ALREADY_IN_PROGRESS_FAILS` | Discarding the round already in progress fails |
| 110622 | CH-11010 | `SAVE_FOR_LATER_FAILS` | Save for later fails (the server answered, or the phone has no room for its own copy; with no signal see CH-11948) |
| 110623 | CH-11011 | `DISCARDING_FAILS_WHERE_NO_DISCARD_QUESTION_HOLDS` | Discarding fails where no discard question holds the message |
| 110624 | CH-11012 | `CHANGING_A_ROUND_TO_PRACTICE_FAILS` | Changing a round to practice fails (qualifier closed) |
| 110625 | CH-11013 | `THE_ROUND_REPORTS_AN_ERROR_WHILE_TRACKING` | The round reports an error while tracking (a failed checkpoint or auto-save, a restore or discard that didn't work) |
| 110626 | CH-11014 | `STARTING_A_QUALIFIER_ROUND_THAT_IS_NO` | Starting a qualifier round that is no longer open to the player (played already, or past the qualifier's rounds) |
| 110627 | CH-11015 | `THE_QUALIFIERS_NEXT_ROUND_COULDNT_BE_CHECKED` | The qualifier's next round couldn't be checked before starting (offline, signed out, not entered) |
| 110628 | CH-11016 | `STARTING_A_ROUND_ON_A_COURSE_AND` | Starting a round on a course and day that already has a completed round |
| 110629 | CH-11017 | `RESTORING_A_SAVED_ROUND_FAILS` | Restoring a saved round fails (Recover) |
| 110630 | CH-11018 | `RETRY_SYNC_FAILS` | Retry sync fails (Recover) |
| 110631 | CH-11019 | `DISCARDING_A_SAVED_ROUND_FAILS` | Discarding a saved round fails (Recover) |
| 110632 | CH-11212 | `THIS_DEVICES_SAVED_ROUNDS_CANT_BE_READ` | This device's saved rounds can't be read (every store failed and nothing was found) |
| 110633 | CH-11214 | `THE_IN_PROGRESS_CARDS_HOLES_DONT_LOAD` | The in-progress card's holes don't load (the read of the round's scored holes failed) |
| 110634 | CH-11215 | `A_FINISHED_IN_PROGRESS_ROUND_WHILE_THE` | A finished in-progress round (every hole scored) while the posted rounds didn't load, so "already posted" can't be ruled out |
| 110635 | CH-11216 | `A_REVIEWS_SUPPORTING_READS_FAIL_THE_TEE` | A review's supporting reads fail: the tee (its yardage) or, for a coach, the player's name |
| 110636 | CH-11217 | `A_REVIEWS_TEAM_READ_FAILS_SO_WHICH` | A review's team read fails, so which Tour the strokes gained is measured against is unknown |
| 110637 | CH-11213 | `A_REFRESH_OF_THE_ROUNDS_LIBRARY_FAILS` | A refresh of the Rounds library fails while the page already shows rounds (Try again, or any server render of the page, whose read of the posted rounds or of the round in progress failed) |
| 110638 | CH-11020 | `CHANGING_A_LIVE_ROUNDS_TYPE_FAILS` | Changing a round's type fails (Continue round, or a submitted round's review, CH-11522) |
| 110639 | CH-11218 | `CHANGE_ROUND_TYPE_THE_PLAYERS_QUALIFIER_ENTRIES` | Change round type: the player's qualifier entries (or the slots their rounds hold, or, for a coach on a review, the team's qualifiers) didn't load |
| 110640 | CH-11023 | `SAVING_THE_COACHS_NOTE_ON_A_ROUND` | Saving the coach's note on a round fails (the review's Coach note card) |
| 110641 | CH-11219 | `A_REFRESH_OF_TEAM_ROUNDS_FAILS_WHILE` | A refresh of Team rounds fails while the page already shows rounds |
| 110642 | CH-11220 | `TEAM_ROUNDS_THE_ROSTER_DOESNT_LOAD` | Team rounds: the roster doesn't load |
| 110643 | CH-11221 | `TEAM_ROUNDS_THE_POSTED_ROUNDS_DONT_LOAD` | Team rounds: the posted rounds don't load |
| 110644 | CH-11222 | `A_ROUNDS_COACH_NOTE_CANT_BE_CHECKED` | A round's coach note can't be checked (the read of `golf_round_reviews.coach_notes` failed) |
| 110645 | CH-11223 | `RECOVER_NOTHING_WAS_FOUND_BUT_THE_RECOVERY` | Recover: nothing was found, but the recovery journal or the failed-submit queue couldn't be read, while some store did read (when none did, it is CH-11212) |
| 110646 | CH-11224 | `RECOVER_ROUNDS_WERE_FOUND_BUT_THE_RECOVERY` | Recover: rounds were found, but the recovery journal or the failed-submit queue couldn't be read |
| 110647 | CH-11021 | `A_COACHS_SAME_COURSE_OR_DIFFERENT_COURSE` | A coach's Same course or Different course didn't save (RND-C23) |
| 110648 | CH-11022 | `A_COACHS_SEPARATE_OR_THE_UNDO_OF` | A coach's Separate, or the Undo of a join, didn't save (RND-C23) |
| 110649 | CH-11024 | `SAVING_A_CORRECTION_TO_A_POSTED_HOLE` | Saving a correction to a posted hole fails (RND-C18) |
| 110650 | CH-11025 | `A_COACHS_ANSWER_TO_A_CORRECTION_OR` | A coach's answer to a correction, or the player's Take back, doesn't save (RND-C18) |
| 110651 | CH-11225 | `CORRECT_THIS_HOLE_THE_HOLES_SHOTS_DONT` | Correct this hole: the hole's shots don't load (RND-C18) |
| 110652 | CH-11226 | `TEAM_ROUNDS_THE_CORRECTIONS_WAITING_FOR_THE` | Team rounds: the corrections waiting for the coach don't load (RND-C18) |
| 110680 | CH-11080 | `EXPORT_ON_ROUNDS_OR_TEAM_ROUNDS_FAILS` | Export on Rounds or Team rounds fails: the holes or the rounds’ event and strokes gained didn’t load, or the browser refused the file (launch readiness F-02) |
| 110690 | CH-11290 | `A_ROUND_REVIEWS_HISTORY_READ_FAILS_ON` | A round review's history read fails, on the server or as a stream cut off in the browser (GAP-S-27) |
| 110691 | CH-11291 | `A_SECTION_OF_ROUND_TRACKING_OR_OF` | A section of round tracking or of the course page throws while drawing (GAP-S-10) |

## 07 — Network / offline

Status: DEFINED

Discard and Start refuse while offline before anything is sent, with the shell's
toast naming what did not happen, and Try again on a hole that did not save only
warns while offline (110702, tested in `rounds-contracts.test.tsx`; Exit's
Discard offline in `round-entry-wiring.test`, and a discard whose request never
lands keeps the device copy in `rounds.test` and
`use-new-round-session.preservation.test`). The shot screen's background save
says "Saving round", "Round saved" or "Not synced yet, retrying" in a quiet line
beside the distance readout (CH-11901); the engine retries on its own. Setup's
course, tee and scorecard reads that fail, offline or not, say they did not
load, with Try again (CH-11208 to CH-11210).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110701 | CH-11901 | `THE_ROUND_SAVES_IN_THE_BACKGROUND` | The round saves in the background |
| 110702 | — | `WRITES_REFUSE_OFFLINE` | Discard (the library) and Start (setup) go through useAction: while the browser is offline nothing is sent, the error haptic fires and the shell's toast names what did not happen, with Retry (10703). On the shot screen, Try again on a hole that did not save, while offline, gives the warning haptic and sends nothing (the card already says "Reconnect, then try again."). Round entry's Start and Save for later are forced offline in round-entry-wiring.test (CH-1903: nothing is sent, and a browser that says offline but reaches the server goes ahead); the library's Discard, setup's Start and the hole's Try again are driven offline (the browser's own flag) in rounds-contracts.test.tsx. Exit's Discard is forced offline in round-entry-wiring.test (nothing is sent and a hole that exists only on the device keeps its device copy). A discard whose request never lands keeps the device copy and the queued entry (rounds.test for the library's write, use-new-round-session.preservation.test for the engine's). The shell's tests cover useAction's refusal. |
| 110703 | CH-11902 | `THE_ROUND_CHANGED_ON_ANOTHER_DEVICE_AND` | The round changed on another device and this one stopped saving |
| 110704 | CH-11903 | `THE_ENGINE_REPORTS_THAT_AUTO_SAVE_IS` | The engine reports that auto-save is having trouble ("Auto-save is having trouble. …", both engines) |
| 110705 | CH-11904 | `THE_DEVICE_COULDNT_KEEP_ITS_QUICK_LOCAL` | The device couldn't keep its quick local backup |
| 110706 | CH-11905 | `A_SUBMIT_COULDNT_REACH_THE_SERVER_AND` | A submit couldn't reach the server, and the round is saved on the device |
| 110707 | CH-11906 | `A_CLOSED_QUALIFIER_ROUND_IS_CHANGED_TO` | A closed-qualifier round is changed to practice |
| 110708 | CH-11907 | `STARTING_A_QUALIFIER_ROUND_FINDS_THE_PLAYERS` | Starting a qualifier round finds the player's own round in progress for that qualifier |
| 110709 | CH-11908 | `ANY_OTHER_NOTE_AN_ENGINE_RAISES` | Any other note an engine raises (an error outside an action, or a wording this screen doesn't know) |
| 110710 | CH-11909 | `THE_SUBMIT_HAS_TAKEN_OVER_15_SECONDS` | The submit has taken over 15 seconds |
| 110711 | CH-11910 | `EVERY_HOLE_IS_IN_BUT_THE_FINISH` | Every hole is in but the finish sheet was closed |
| 110712 | CH-11911 | `OPENED_FROM_A_SUBMIT_THAT_COULDNT_REACH` | Opened from a submit that couldn't reach the server (`?from=submit`) |
| 110713 | CH-11912 | `BACK_FROM_A_ROUND_TO_THE_LIBRARY` | Back from a round to the library |
| 110714 | CH-11913 | `THE_BALL_IS_ON_THE_GREEN_AND` | The ball is on the green and the putt result is not picked yet |
| 110715 | CH-11920 | `A_POSTED_ROUND_WITH_ITS_HOLES_HAS` | A posted round with its holes has a scorecard to keep, under the hero |
| 110716 | CH-11921 | `SHARE_CARD_IS_PRESSED` | Share card is pressed |
| 110717 | CH-11922 | `SAVE_IMAGE_DOWNLOADED_THE_PICTURE` | Save image downloaded the picture |
| 110718 | CH-11923 | `SHARING_THE_CARD_FAILS` | Sharing the card fails (not closing the share sheet, not a refused share) |
| 110719 | CH-11924 | `THE_REVIEW_IS_OPENED_STRAIGHT_FROM_POST` | The review is opened straight from Post round (`?just=submitted`) |
| 110720 | CH-11926 | `TEAM_ROUNDS_A_WITHDRAWAL_OR_DISQUALIFICATION_ON` | Team rounds: a withdrawal or disqualification on an event board |
| 110721 | CH-11927 | `TEAM_ROUNDS_THE_WORDS_AROUND_AN_EVENT` | Team rounds: the words around an event board |
| 110722 | CH-11925 | `TEAM_ROUNDS_EVENTS_TAB_THE_SEASON_HAS_2` | Team rounds, Events tab: the season has one event |
| 110723 | CH-11928 | `TEAM_ROUNDS_EVENTS_TAB_COUNTED_ROUNDS_THAT` | Team rounds, Events tab: counted rounds that belong to no event |
| 110724 | CH-11929 | `TEAM_ROUNDS_PRACTICE_TAB_THE_WEEKS` | Team rounds, Practice: the days |
| 110725 | CH-11930 | `TEAM_ROUNDS_A_PLAYER_IS_PICKED` | Team rounds: a player is picked (Select on the phone, or `?player=<id>`) |
| 110726 | CH-11931 | `TEAM_ROUNDS_DESKTOP_THE_PLAYERS_RAIL_BESIDE` | Team rounds, desktop: the top row |
| 110727 | CH-11932 | `TEAM_ROUNDS_EVENTS_TAB_A_TOURNAMENT_OR` | Team rounds, Events tab: a tournament or qualifier round is on the course (any lane in a non-practice round is `on_course`) and the picked player, if any, is on the course |
| 110728 | CH-11933 | `THE_LIVE_CARDS_SECOND_LINE_AND_ROWS` | The live card's second line and rows |
| 110729 | CH-11934 | `THE_LIVE_CARDS_FOOT` | The live card's foot |
| 110730 | CH-11935 | `TEAM_ROUNDS_A_PLAYER_STARTED_A_QUALIFIER` | Team rounds: a player started a qualifier or tournament round and has not posted it |
| 110731 | CH-11936 | `THE_READ_OF_ROUNDS_NOT_SENT_IN` | The read of rounds not sent in failed |
| 110732 | CH-11937 | `TEAM_ROUNDS_EVENTS_TAB_THREE_OR_MORE` | Team rounds, Events tab: three or more players on the roster posted tournament rounds at one course on the same or back to back days this season, none linked to a tournament and no tournament on those days |
| 110733 | CH-11938 | `MAKE_THE_EVENT_FAILED` | Make the event failed |
| 110734 | CH-11939 | `MAKE_THE_EVENT_WORKED` | Make the event worked |
| 110735 | CH-11940 | `A_SAVE_IS_REFUSED_BECAUSE_THE_PLAYER` | A save is refused because the player is signed out mid-round |
| 110736 | CH-11941 | `A_COACH_ANSWERED_ABOUT_A_COURSES_OTHER` | A coach answered about a course's other name, or took a joined one apart (RND-C23) |
| 110737 | CH-11942 | `A_COACHS_COURSE_PAGE_WHERE_THE_PLAYER` | A coach's course page where the player has rounds under another name that is likely this course, not yet answered (RND-C23) |
| 110738 | CH-11943 | `CORRECT_THIS_HOLE_THE_LAST_SHOT_IS` | Correct this hole: the last shot is not in the hole (RND-C18) |
| 110739 | CH-11944 | `ADD_A_MISSED_PENALTY_NO_SHOT_ON` | Add a missed penalty: no shot on the hole can have the kind picked (RND-C18) |
| 110740 | CH-11945 | `A_POSTED_ROUND_WITH_A_CORRECTED_HOLE` | A posted round with a corrected hole (RND-C18) |
| 110741 | CH-11946 | `TEAM_ROUNDS_A_PLAYER_ASKED_TO_CORRECT` | Team rounds: a player asked to correct a hole of a posted qualifier or tournament round (RND-C18) |
| 110742 | CH-11947 | `CORRECT_THIS_HOLE_THE_HOLE_WAS_POSTED` | Correct this hole: the hole was posted with more strokes than the shots on the list (RND-C18) |
| 110743 | CH-11949 | `CORRECT_THIS_HOLE_THE_HOLE_WAS_CHANGED` | Correct this hole: the hole was changed on another device after this sheet opened (RND-C18) |
| 110744 | CH-11948 | `SAVE_FOR_LATER_WITH_NO_SIGNAL` | Save for later with no signal |
| 110745 | CH-11950 | `TEAM_ROUNDS_EVENTS_TAB_A_ROUND_ON` | Team rounds, Events tab: a round on an event board was nine holes |
| 110760 | CH-11960 | `COACHHELMS_PUTT_MISS_ASK_THE_HOLES_FIRST` | CoachHelm's putt-miss ask (chs-22, Slice 8a): the hole's first putt missed from a distance band one of the player's open reads is waiting on, and it has no miss tag |
| 110761 | CH-11961 | `THE_RECOVERY_TAP_THE_LAST_SHOT_RECORDED` | The recovery tap (chs-23, Slice 8b): the last shot recorded is a tee shot into the rough or an 'other' lie, not yet answered |
| 110762 | CH-11962 | `THE_COURSE_NUDGE_THE_ROUND_HAS_NO` | The course nudge (chs-23, Slice 8b): the round has no library course (a course typed by hand) |

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10709 CH-1915, 10710 CH-1914, 10711 CH-1916, 10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

Who may open the page: a player, or a coach for a review, with
`golf_clubhouse_ui` on for that role (the shell's gate); anyone else gets the
Fairway page (until 2026-11-14; since then the page follows the dashboard role
alone, and there is no Fairway page). The library is for players: the library
route renders nothing for a coach, whose Rounds page is Team rounds
(`ClubhouseTeamRoundsRoute`, chosen by the page; the shell lists
`/golf/dashboard/rounds` as rebuilt for a coach) (110801). A round's review
opens for the player who played it and a coach of their team, and everyone else
gets the same not-here page, so it never confirms that someone else's round
exists; a failed check is an error, never "not found" (110802). The library
reads only the player's own rounds (110803, tested in
`rounds-contracts.test.tsx`). Discard is checked again by its server action
(110804, run in `rounds-actions-contracts.test.ts`; another player's round the
caller can see is refused, and one it cannot see reads as already gone; nothing
is deleted either way), which is the legacy library's action, unchanged. A
qualifier with no round open cannot be chosen (110805). `/rounds/new` and
`/rounds/continue/[id]` are rebuilt for a player (the page branches on the flag
for the player's role, 110114); a coach on `/rounds/new` keeps the legacy
message. `/rounds/recover` is not rebuilt, so nothing links to it.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110801 | — | `LIBRARY_IS_FOR_PLAYERS` | /golf/dashboard/rounds is Clubhouse only for a player: a coach session renders nothing from the Clubhouse route and the Fairway page keeps the coach (v2 has no coach Rounds library), and the shell does not list the library as rebuilt for a coach. A player's rounds are theirs with or without a team (the team only sets the time zone that decides today). |
| 110802 | — | `REVIEW_IS_FOR_THE_PLAYER_AND_THEIR_COACHES` | A round's review opens for the player who played it and for a coach of a team the player is an active member of. Anyone else, a missing round and a test round get the same "This round isn't here" page, so it never confirms that someone else's round exists (CH-11307). A failed access check is not a permission answer: a round or a coach's membership read that fails gives "This round didn't load" with Try again (CH-11206), never "not found". |
| 110803 | — | `LIBRARY_HOLDS_ONLY_THE_PLAYERS_OWN_ROUNDS` | The library loader reads golf_rounds for the signed-in player only (their player id, no test rounds): completed rounds for the book and in-progress rounds for the card, through the RLS-scoped client, so no teammate's round is drawn. Tested in rounds-contracts.test.tsx: both reads carry the session player's id and leave test rounds out, whoever the player is, and a coach session reads nothing. |
| 110804 | — | `DISCARD_IS_CHECKED_AGAIN_BY_ITS_SERVER_ACTION` | Discard is checked again by deleteInProgressRound, whatever the screen shows: it refuses an invalid id, a caller who is not signed in, a caller with no player profile, and a round that is not the caller's or is no longer in progress (it deletes by round, player and in-progress status, and tells a delete that matched nothing from a real one). Run in rounds-actions-contracts.test.ts: an invalid id, a caller who is not signed in, a caller with no player profile, a round that is no longer in progress and another player's round the caller can see are refused and nothing is deleted. In production a player reads every round on their team (golf_rounds_select), so a teammate's round is refused; a round on another team is hidden by RLS, cannot be told from a gone one, and is answered with success (a discard is idempotent). Nothing is deleted either way. |
| 110805 | — | `A_CLOSED_QUALIFIER_CANT_BE_CHOSEN` | A qualifier with no round the player can still enter is listed but cannot be chosen, and its row says why; only one with a round open is offered above Round details (closed means closed, D-31). Choosing the Qualifier type with none open says "No qualifier is open for you right now" (CH-11312), and a qualifiers read that failed says so (CH-11211). |

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: DEFINED

A discard that lands says "Round discarded" in a toast with the success haptic
(110901). Start lands without a toast, because the round opening is the
confirmation. A submitted round says "Round posted" over the screen and links
its review (110902); using a course you typed in closes its sheet with the
success haptic.

A posted round opens its review with `?just=submitted` (the submit path's own
navigation and its link). The review's round card (CH-11920 to CH-11924,
`screens/rounds/card/`) is whole in its first frame (MOTION-AND-VISUAL 3.12) and
says one quiet line about the round, using only figures the page shows; the
success haptic was fired by the submit path and the card fires none. The
parameter is taken out of the address after it is read, so a reload does not
replay it. Share draws the card as a 1200px picture on the device (Canvas 2D)
and hands it to the share sheet, or downloads it; nothing goes to a server.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 110901 | — | `DISCARD_LANDED` | A discard that lands says so in a toast ("Round discarded") with the success haptic, and the card leaves and the idle card ("No round in progress") takes its place, whether the discard came from the question or from the toast's Retry. |
| 110902 | — | `ROUND_POSTED_SAYS_SO` | A submitted round says "Round posted" with the course, names the coach ("Coach Reyes can see it now.", else "Your coach can see it now.") and links View round review (the round screen ticks the success haptic once and opens it after two and a half seconds). While it submits it names the real shot count, not timed steps, and a failed submit says so with Try again (CH-11005). |
| 110980 | — | `EXPORT_ROUNDS_LANDED` | An export of rounds that lands says so in a toast ("Rounds exported · 12 rounds") with the success haptic: a download on a computer, the share sheet on a phone. Closing the share sheet is not a failure and says nothing. |

From the shell (P001): 10901 CHANGE_LANDED.

## 10 — Warning

Status: DEFINED

Rounds' non-blocking warnings are minted in category 05 by the catalog's kind
map, which files a warning under Validation: the unusual-shot warning that asks
once (CH-11102, 110502) and the countdown to the 15-stroke limit (CH-11106,
110506). Neither is a category-10 contract of its own; Discard, Undo and Delete
ask first instead (category 11).

## 11 — Destructive

Status: DEFINED

Discarding an unfinished round asks first, with the warning haptic before the
question, and says what goes with it: every shot, and that it can't be undone
(CH-11501, CH-11701). On the shot screen, Undo asks first (CH-11502), Delete
shot asks inside the change sheet (CH-11505, which also adds a forgotten shot
before the one opened; a recorded shot opens it from the
open shot log before the hole is holed, as Fairway's shot pills do, and from the
hole review after), leaving a hole with a result picked but not recorded asks
(CH-11504), and Exit's Discard round asks again (CH-11507). Nothing is
optimistic: the card leaves only once the server has deleted the round (111301).
There is no Undo after a discard. The catalog's kind map files every
confirm-kind row here, so this category also holds sheets that are not
destructive (Penalty, Exit, Scorecard, Round complete, Browse courses, Add a
course).

Change round type (111121, owner 2026-08-31, Q-92b; the dropped Fairway editor
rebuilt) opens from a continued
round's Exit sheet: Practice, Tournament or Qualifier, then for Qualifier only
the qualifiers the player is entered in
(entry creation is coach-only under RLS) and only the rounds their other rounds
don't hold (110511). Nothing is
saved until Save, which waits for a change; shots and scores never move. While
it saves it reads "Saving…" (110212).
A failure is a toast inside the sheet (110638); a permission refusal is said as
"be entered in it and an active member
of the team", the likely reasons for a player. The options didn't load (110639)
is never "none" (110417). Offline it
is refused before anything is sent (CH-1903). Auto-save is held while the sheet
is open and until the refreshed round
arrives, so the old type is not written back. The Fairway continue page is
unchanged when the flag is off.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111101 | CH-11501 | `DISCARD_ON_AN_UNFINISHED_ROUND` | Discard on an unfinished round |
| 111102 | CH-11502 | `UNDO` | Undo |
| 111103 | CH-11503 | `PENALTY` | Penalty |
| 111104 | CH-11504 | `LEAVING_A_HOLE_WITH_A_RESULT_PICKED` | Leaving a hole with a result picked but not recorded |
| 111105 | CH-11505 | `A_RECORDED_SHOT_IS_TAPPED` | A recorded shot is tapped |
| 111106 | CH-11506 | `EXIT` | Exit |
| 111107 | CH-11507 | `DISCARD_ROUND_FROM_EXIT` | Discard round from Exit |
| 111108 | CH-11508 | `THE_LAST_HOLE_IS_SAVED` | The last hole is saved |
| 111109 | CH-11509 | `SCORECARD_FROM_THE_TOP_BAR` | Scorecard, from the top bar |
| 111110 | CH-11510 | `BROWSE_COURSES` | Browse courses (or Change course) |
| 111111 | CH-11511 | `ADD_A_COURSE` | Add a course |
| 111112 | CH-11512 | `A_ROUND_SAVED_ON_THIS_DEVICE_IS` | A round saved on this device is found on opening (an interrupted round) |
| 111113 | CH-11513 | `DISCARD_ON_THAT_DIALOG` | Discard saved shots on that dialog |
| 111114 | CH-11514 | `STARTING_A_ROUND_FINDS_ONE_ALREADY_IN` | Starting a round finds one already in progress for this course and date, with real progress |
| 111115 | CH-11515 | `DISCARD_ON_THAT_DIALOG_2` | Discard on that dialog |
| 111116 | CH-11516 | `A_SUBMIT_IS_REFUSED_BECAUSE_THE_COACH` | A submit is refused because the coach closed the round's qualifier (the refusal contains "qualifier" and "already been completed") |
| 111117 | CH-11517 | `DISCARD_ROUND_ON_THAT_SHEET` | Discard round on that sheet |
| 111118 | CH-11518 | `A_SAVED_QUALIFIER_ROUND_WITH_NO_ROUND` | A saved qualifier round with no round number (it predates the durable number) is finished and submitted |
| 111119 | CH-11519 | `THE_SAME_AND_NO_ROUND_IS_LEFT` | The same, and no round is left to choose |
| 111120 | CH-11520 | `DISCARD_ON_A_SAVED_ROUND` | Discard on a saved round (Recover) |
| 111121 | CH-11521 | `CHANGE_ROUND_TYPE` | Change round type (Continue round: the Exit sheet's "Change round type" row, "Practice now. Changes what it counts toward."; a submitted round: its review's Change round type, CH-11522) |
| 111122 | CH-11522 | `CHANGE_ROUND_TYPE_ON_A_SUBMITTED_ROUNDS` | Change round type on a submitted round's review (the player who played it, or a coach of the player's team; the Fairway round page's `RoundTypeEditor`) |
| 111123 | CH-11523 | `THE_COACH_NOTE_CARD_ON_A_ROUNDS` | The Coach note card on a round's review |
| 111124 | CH-11530 | `COMPARE_TWO_ROUNDS_AT_A_COURSE` | Compare two rounds at a course (P-7) |
| 111125 | CH-11524 | `FINISH_AS_NINE_HOLES_FROM_EXIT` | Finish as nine holes, from Exit |
| 111126 | CH-11525 | `CORRECT_THIS_HOLE_ON_THE_PLAYERS_OWN` | Correct this hole, on the player's own posted round (RND-C18) |
| 111127 | CH-11526 | `ADD_A_MISSED_PENALTY_FROM_CORRECT_THIS` | Add a missed penalty, from Correct this hole (RND-C18) |

## 12 — State preservation

Status: DEFINED

The library keeps its search and grouping while the page is open, and the review
keeps the picked hole; neither is in the address, so a reload starts again from
By month with no search, and on the first hole over par. A Start that fails
leaves the setup as it was (111201). A finished hole this phone holds lets the
player go on, and it is sent when signal returns; only a hole held nowhere keeps
its shots on the review with Try again (111202). Both are tested in
`rounds-contracts.test.tsx`, and on the engine both renderers share
(`use-new-round-session.preservation.test`: a start that never lands adopts
nothing, and a hole that never saves keeps its device copy until Try again
lands).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111201 | — | `SETUP_KEPT_WHEN_START_FAILS` | A Start that fails leaves the setup as it was: the course and tees, the type, the date, the holes as edited and the qualifier all stay, and Start can be pressed again or retried from the toast (CH-11007); nothing is cleared until the round opens. Tested in rounds-contracts.test.tsx: after a failed Start the course and tees, the nine, the date, the edited holes and a qualifier all stay, and pressing Start again or Retry sends the same setup. use-new-round-session.preservation.test makes the engine's create throw and checks nothing is adopted and the next start goes ahead with the same payload. |
| 111202 | — | `SHOTS_STAY_WHEN_A_HOLE_DOESNT_SAVE` | When a holed-out hole does not save, the shot review stays with every shot listed and Try again (CH-11003); the round does not move on until the save lands, and the card says the shots are kept on this device (the engine's own copy). Tested in rounds-contracts.test.tsx: after a failed save every shot is still listed, the card says they are kept on this device, the round stays on the hole, and Try again sends the same hole. use-new-round-session.preservation.test drops the connection on the hole's checkpoint and checks the device copy holds the hole's score and shots, that Try again sends that hole, and that the copy is cleared only once the save lands. |

## 13 — Optimistic UI

Status: DEFINED

Nothing on the library is optimistic: Discard waits for the server, and the card
leaves only on success (111301). The shot screen adds a shot to the hole at
once, and the round screen's engine saves it in the background and retries on
its own (the save line, CH-11901): that is the engine's contract, not an
optimistic write of this page.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111301 | — | `DISCARD_WAITS_FOR_THE_SERVER` | Nothing on the library is optimistic: Discard keeps the card until the server has deleted the round, and the card leaves only on success, from the question or from Retry. The device's emergency copy is cleared only when the delete worked. |

## 14 — Retry / recovery

Status: DEFINED

The error toast's Retry runs the same write with the same arguments, and when it
lands everything the button would have done follows (111401). Try again on a
failed-read notice asks again (111402); on the shot screen it runs the hole's
save or the submit again (111403).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111401 | — | `RETRY_FINISHES_THE_JOB` | The error toast's Retry runs the same write again with the same arguments, and when it lands everything the button would have done follows, because the follow-up lives inside the action: a Discard's Retry removes the card and closes the question, and a Start's Retry opens the round. |
| 111402 | — | `TRY_AGAIN_READS_AGAIN` | Try again on a failed-read notice asks again. The library's and the review's ask the server to read the page again (router.refresh); setup's read the course library, a course's tees or a tee's scorecard again through the port, and Start stays off while the scorecard is missing. The tees' Try again is drawn but no test presses it. |
| 111403 | — | `HOLE_SAVE_AND_SUBMIT_TRY_AGAIN_RUN_AGAIN` | On the shot screen, Try again on a hole that did not save runs the hole's checkpoint again (the round moves on only when it lands), and Try again on a failed submit runs the submit again (the round screen runs the engine's hole checkpoint and submit). Offline, the first only warns (110702). |
| 111404 | — | `A_RETRY_RUNS_THE_ROUND_AS_IT_IS_NOW` | A toast's Retry (Save for later CH-11010, a closed-qualifier Discard CH-11011, Start CH-11007) runs the action again against the round as it is now, not as it was when the toast was made: the setup's Start and every action of the round call the latest engine through a ref, so a Retry saves with the current round id and a second Start after the duplicate warning is the confirming one. An action that is already running is never started twice, by a Retry that meets a tap or by two quick taps (Save for later, Discard, Change to practice, Restore). Each holds its own in-flight ref, because the toast's closure carries the state of the render it was made in. useAction's own gate is a ref for the same reason: a Retry or a quick second call reaches a `run` from an earlier render, whose `pending` is stale. |

From the shell (P001): 11401 ROUTE_TRY_AGAIN, 11402 TOAST_RETRY.

## 15 — Data freshness / sync

Status: DEFINED

Nothing refreshes in the background: the page is as fresh as its last read. A
discard takes its card out in place and does not read the page again (an
unfinished round never counts toward the season). The total and the season are
the one rule Home and Stats use (111501), the review draws only what was
recorded (111502), and a stale tee read is ignored (111503). A round's date is a
date-only value drawn at noon UTC so no time zone moves it a day; "today" is
resolved on the server in the team's zone (America/New_York for a player with no
team).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111501 | — | `TOTALS_AND_SEASON_MATCH_HOME_AND_STATS` | A round's total is the canonical one (round-scope `roundTotals`, F-0003: its holes when every one is in hand and scored, else front plus back, else the stored total; withCanonicalRoundTotal), in the library, the review and the course glance in round setup. The season figures and the ribbon come from countable 18-hole rounds since August 1, the rule Home and Stats use, so the numbers agree across screens; the window and the sample are stated in the words ("Since August 1", "18-hole", "Not counted"). |
| 111502 | — | `REVIEW_SHOWS_ONLY_WHAT_WAS_RECORDED` | The review never invents a figure: a nine with a hole not scored has no total ("—") rather than a short one, a par 3 never counts a fairway whatever was stored, a hole scored without shots says so (CH-11306), a round posted as a total says so (CH-11305), and the recap and the notes are drawn only when they were written. |
| 111503 | — | `A_STALE_TEE_READ_IS_IGNORED` | A slow read for a course the player has left never replaces the next course's tees: the picker keeps only the latest answer of each read. |
| 111504 | — | `A_COMPLETED_ROUND_WITHOUT_A_RECAP_GETS_ONE` | A completed round whose review opens with no stored recap asks generateRoundRecap once (useRoundRecap; the loader marks it recapPending), as the Fairway round page does, and draws the recap it gets back through the figure check (111502, D13). A stored recap, a round that is not completed, and a fixture ask for nothing; a failure is quiet and the next visit asks again. |

## 16 — Micro animation

Status: DEFINED

Rounds adds a little motion of its own, all on the v2 tokens (D-64): a round in
the book takes the Ledger row tint on hover on desktop and a deeper one on
press, with no lift (CH-11601, preview only; owner Ledger, 2026-10-07), the shot
log's chevron turns (CH-11602) and the submit spinner turns and holds still with
reduced motion (CH-11603); a hole's shots slide in the direction of travel when
stepping holes (CH-11604). Key presses, sheets and skeleton fades are the
shell's. Nothing counts up.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111601 | CH-11601 | `HOVERING_A_ROUND_THAT_OPENS_ITS_REVIEW` | Hovering a round that opens its review |
| 111602 | CH-11602 | `THE_SHOT_LOG_OPENS` | The shot log opens |
| 111603 | CH-11603 | `SUBMITTING_THE_ROUND` | Submitting the round |
| 111604 | CH-11604 | `STEPPING_THROUGH_A_ROUNDS_HOLES` | Stepping through a round's holes |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

Rounds' own haptics are on the v2 grammar (D-70): a warning before Discard
(CH-11701), a selection tick for opening a round, a hole picked in the review
and going to another hole (CH-11702, CH-11704, CH-11706), light for Continue,
Submit and New round (CH-11703), a medium tap once per recorded shot
(CH-11705), and a warning for Undo, Delete shot, Discard round and Leave without
it (CH-11707); success and error come from the shell for every write. Tap in
(CH-11913) is a medium tap and then success once the hole it holed is saved
(CH-11710).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111701 | CH-11701 | `DISCARD_IS_TAPPED` | Discard is tapped |
| 111702 | CH-11702 | `A_ROUND_IS_OPENED` | A round is opened |
| 111703 | CH-11703 | `CONTINUE_SUBMIT_OR_START_A_ROUND_IS` | Continue, Submit or New round is tapped |
| 111704 | CH-11704 | `A_HOLE_IS_PICKED_ON_THE_REVIEWS` | A hole is picked on the review's card, or stepped with the arrows |
| 111705 | CH-11705 | `A_SHOT_IS_RECORDED` | A shot is recorded (Next shot or Hole out) |
| 111706 | CH-11706 | `GOING_TO_ANOTHER_HOLE` | Going to another hole |
| 111707 | CH-11707 | `UNDO_DELETE_SHOT_DISCARD_ROUND_LEAVE_WITHOUT` | Undo, Delete shot, Discard round, Leave without it |
| 111708 | CH-11708 | `THE_SECOND_TAP_OF_A_DISCARD_IN` | The second tap of a discard in round entry: the saved shots, the round already in progress, or the closed-qualifier round |
| 111709 | CH-11709 | `A_FAILURE_APPEARS_IN_ROUND_ENTRY_AN` | A failure appears in round entry: an inline line, a toast or a banner (CH-11008 to CH-11013, CH-11902) |
| 111710 | CH-11710 | `TAP_IN_IS_TAPPED` | Tap in is tapped (CH-11913) |
| 111760 | CH-11760 | `A_CHIP_IN_A_DATA_PROMPT_IS` | A chip in a data prompt is tapped: a putt miss side (CH-11960), Clear shot or Blocked or punch out (CH-11961) |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

Each round in the book is one named link (or one named group), each month or
course a labelled region, the ribbon one labelled image, and the in-progress
card's strip is hidden from screen readers while the card says the same in words
(CH-11801 to CH-11803). The review's card is two captioned tables with a pressed
button per hole (CH-11804). On the shot screen the strip, the choices, the
distance box and the hole map are named in words (CH-11805 to CH-11808). The
figures are description lists (111811), the shot screen's scorecard scrolls in a
focusable region (111810, tested in `rounds-contracts.test.tsx`), and axe over
12 preview pages at 1280 and 390 was clean on 2026-09-30 (111809, reserved: a
script, not a test). Not built: arrow keys inside the radio groups.

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111801 | CH-11801 | `A_SCREEN_READER_MOVES_THROUGH_THE_BOOK` | A screen reader moves through the book |
| 111802 | CH-11802 | `THE_IN_PROGRESS_CARDS_HOLE_STRIP` | The in-progress card's hole strip |
| 111803 | CH-11803 | `THE_SEASON_RIBBON` | The season ribbon |
| 111804 | CH-11804 | `THE_REVIEWS_CARD` | The review's card |
| 111805 | CH-11805 | `THE_HOLE_STRIP` | The hole strip |
| 111806 | CH-11806 | `CHOICES_IN_THE_ENTRY_AND_THE_SHEETS` | Choices in the entry and the sheets |
| 111807 | CH-11807 | `THE_DISTANCE_BOX` | The distance box |
| 111808 | CH-11808 | `THE_HOLE_MAP` | The hole map |
| 111809 | — | `NO_AXE_VIOLATIONS_IN_THE_SCANNED_PREVIEW_PAGES` | No axe violations on the 12 Rounds preview pages in clubhouse:a11y (the library: default, empty, failed; the review: default, coach, no shots; setup: default and failed courses; tracking: default, putt, holed and card) at 1280px and 390px, 24 scans, clean on 2026-09-30 after the fixes. It is a script (scripts/clubhouse/a11y.mjs), not a vitest test, so this stays reserved; the other preview states, the open sheets and the untouched tracking states are not scanned. |
| 111810 | — | `THE_SCORECARD_SCROLLS_IN_A_FOCUSABLE_REGION` | The scorecard on the shot screen's sheets (Scorecard and Round complete) scrolls sideways inside a labelled, focusable region (role region, tabIndex 0, "Scorecard"), so the keyboard can scroll it (axe scrollable-region-focusable). Found and fixed on 2026-09-30 by clubhouse:a11y; rounds-contracts.test.tsx asserts the region on both sheets. |
| 111811 | — | `FIGURES_ARE_DEFINITION_LISTS` | The season and review figures are description lists in which a term is followed by its value and then its sub-line as a second description (label, figure, then "avg · +1.9 to par" or "+1"), never a bare span inside the list (axe definition-list). |
| 111812 | CH-11809 | `TEAM_ROUNDS_A_SCREEN_READER_REACHES_AN` | Team rounds: a screen reader reaches an event board |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

At 820px and below the library and the review are the phone build (`useChPhone`;
the spec is `docs/clubhouse/phone/rounds.md`, approved), not shrunken desktops
(111901, tested in `rounds-contracts.test.tsx`: the top bars through the shell's
slot, the stacking against the stylesheet's container rules); inside each
surface the layout follows its own container, with the phone rules at 640px and
below. The ribbon draws the last ten rounds on the phone (111902); setup and the
shot screen are full screen and hide the tab bar (111903, tested in
`rounds-contracts.test.tsx`). That the sheets are bottom sheets on the phone is
CSS and is not tested.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 111901 | — | `LIBRARY_AND_REVIEW_PHONE_LAYOUT` | At phone width the library and the review are the phone build (useChPhone), not a shrunken desktop. The library's top bar is the tab root's "Rounds" with no back link and it keeps its own header; below 860px the round card and the season card stack, and at 640px and below the book drops Out · In · Tot and the meters to a date tile, the course and tee, and the to-par box (a group's header drops its average and low). The review's top bar is "Round" with "‹ Rounds" (or "‹ Stats" for a coach), its hero stacks and its card scrolls sideways inside its own frame. Tested in rounds-contracts.test.tsx with the shell's top-bar slot (the top bars) and against the stylesheet's container rules (the stacking and the dropped columns); seen headless at 390 on 2026-09-30, not on an iPhone. |
| 111902 | — | `PHONE_RIBBON_DRAWS_THE_LAST_TEN` | On the phone the season ribbon draws the last ten rounds on a narrower canvas, so its labels stay readable; the desktop draws the last twenty. |
| 111903 | — | `SETUP_AND_TRACKING_ARE_FULL_SCREEN_ON_THE_PHONE` | A new round and the shot screen are full-screen flows on the phone: the tab bar hides while either is open (usePhoneTabsHidden). Setup keeps Start round in a dock above the home indicator and Back in its band; the shot screen keeps Exit and Scorecard in its own top bar. Tested in rounds-contracts.test.tsx (the tab bar hides while either is open and returns when it closes; Start round is in the dock, Exit and Scorecard in the shot screen's top bar); setup and tracking were also driven in real Chromium at 390 on 2026-09-30 (a shot recorded; the dock read "Finley GC · Blue · 18 holes · Par 72"), not on an iPhone. |

From the shell (P001): 11901 PHONE_CHROME.

## 20 — Keyboard / input

Status: DEFINED

Every control on the page is a native button, link or input in the tab order,
and every sheet closes on Esc with focus back on its opener (112001, tested in
`rounds-contracts.test.tsx`). In the app every keyboard in round entry has a
Done key: the round holds the native accessory bar up from setup to submit
(`useRoundDoneKey`, blocker 19; Mobile Safari draws the bar itself). Not built:
arrow keys inside the radio groups (each choice is a Tab stop). No shortcuts of
its own.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 112001 | — | `SHEETS_CLOSE_ON_ESC_AND_FOCUS_RETURNS` | Every sheet and question on the page (Discard, the course picker, Add a course, Penalty, Change a shot, Leave this shot, Exit, Scorecard, Round complete) is the shell's Modal on the native dialog: Esc closes it and focus goes back to the button that opened it. Tested in rounds-contracts.test.tsx: Esc (the dialog's cancel event) closes each of the nine and focus returns to the opener, except Add a course, which returns to the course picker it was opened from. In the app the keyboard keeps its Done key for the whole round, setup and sheets included: round entry holds the native accessory bar up (`useRoundDoneKey`; Mobile Safari draws it itself). Not built: arrow keys inside the radio groups (each choice is its own Tab stop). |

From the shell (P001): 12001 CH-1906, 12002 CH-1907, 12003 CH-1908.

## 21 — Performance

Status: DEFINED

The loaders read in rounds and never one request per round (112101, tested in
`rounds-contracts.test.tsx`). Web vitals are the shell's. The shot screen's own
cost is not measured.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 112101 | — | `LOADERS_READ_IN_ROUNDS` | The library loader reads on the server before first paint, never one request per round: the team's time zone (when there is a team), then the posted rounds (paged), then the in-progress rounds, then their holes together (paged, at most 20 rounds at once). The review reads the round, then a coach's membership check, then the holes, the shots (paged), the tee's yards and the player's name together. A read that fails is flagged on its own part and logged, never thrown (110619). Tested in rounds-contracts.test.tsx. The library's reads run as the loader does now: the team's time zone, the posted rounds and the in-progress rounds start together, then the holes of every in-progress round are one read (the order above predates that); the review's order is as written. |

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page. Rounds adds no
events of its own.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

Failed reads are logged by name, failed writes are reported under the `rounds`
surface with their action, and a crash reports under its own section (112301).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 112301 | — | `FAILURES_ARE_LOGGED_BY_NAME` | A read that fails in a loader is logged through chLogServer under its surface and read (rounds with list, unfinished or unfinished-holes; rounds.review with round, membership, holes, shots, tee or player) and named on the page. A write that fails goes through useAction, which reports it under its action (rounds.discard, rounds.start), at low severity when the server refused it. A section that crashes is contained and reported under its own surface (rounds.unfinished, rounds.season, rounds.book, rounds.review.card, rounds.review.hole). Setup's course and tee reads run in the browser and report nothing themselves: the round screen's ports must. |

From the shell (P001): 12301 FAILURES_REPORTED.

## 24 — CI / automated test

Status: DEFINED

The page's tests are `rounds.test.tsx` (the library), `round-review.test.tsx`,
`round-setup.test.tsx` and `round-tracking.test.tsx`, with
`src/lib/golf/__tests__/shot-entry-rules.test.ts` for the shared rules.
`clubhouse:check` fails a catalog row of kinds 0 to 5 that no test names; the
hand contracts are named by Bridge ID only once the titles carry them (112401).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 112401 | — | `TESTS_NAME_CONTRACTS` | The page's test files (rounds.test, round-review.test, round-setup.test, round-tracking.test and round-entry.test, and, through the real engines, round-entry-wiring.test, round-entry-continue.test and round-entry-routes.test) name in a test title every P011 catalog code of kinds 0 to 5 that is not marked preview (clubhouse:check enforces it), and every hand contract they prove by its Bridge ID. |
| 112402 | — | `ROUND_LIFECYCLE_MATCHES_PRODUCTION` | Driven through the real new-round engine to the same round (course, tees, nine, start hole, type, date), Clubhouse's setup (its read ports and toStartForm) and Fairway's (the library tee pick and the setup form's submit) make the same start, the same checkpoint for every hole and the same submit, field for field; the one kept difference is the back nine's start hole configs (card numbers on Fairway, 1 to 9 on Clubhouse). The course's city and state are saved as the library has them, and a round from one of the player's saved courses (110116) sends what Fairway's saved-course start sends. Yardages follow Fairway's rule for the course (yardageRule): a library tee starts on its pars with a blank yardage at 0, a saved course needs one yardage, a course typed in by hand needs every one. |

From the shell (P001): 12401 TESTS_NAME_CONTRACTS.

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 112501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P011 Rounds as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 112502 | — | `SIGNAL_THE_BRIDGE_READS` | P011 Rounds's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 112503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P011 Rounds's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
