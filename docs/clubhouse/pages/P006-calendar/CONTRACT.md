# P006 — Calendar: page contract

Date-jump and people popovers remain beside their anchors, choose available
viewport space and scroll their long content. See the [popup
audit](../../POPUP_AUDIT.md).

<!-- clubhouse:release-audit:start -->
## Current contract audit — 2026-10-06

The manifest reports complete contract coverage and 21 mapped actions.
Existing Bridge IDs, catalog rows and generated contract tables remain
authoritative. Check event sizing and collision layout, keyboard edit flows
and Retry inside the native dialog top layer.

The [all-page audit](../../ALL_PAGE_AUDIT.md#p006-calendar) distinguishes
implemented/tested behavior from open runtime acceptance; this pass does not
reserve new IDs or mark manual contracts verified.
<!-- clubhouse:release-audit:end -->

Every behaviour Calendar promises, by the 25 V2 categories (D-69). A contract's
number is its Bridge ID (D-68: namespace 6, category, item); `Code` is the
catalog code on the element and in the test
(`docs/clubhouse/catalog/calendar.md`).
Rows without a code are behaviours with no single element, recorded in
`config/clubhouse/bridge-contracts.json` by hand. The shell's contracts (P001,
namespace 1) apply here too and are named where they carry a category.
`clubhouse:check` holds this file to the registry.

The page serves two roles from one address. A coach plans the team's schedule,
sees every rostered player's classes and takes attendance; a player sees the
team's events, replies to the ones they are invited to and sees only their own
classes (D-1). Category 08 says which role gets what, and how each gate is
proved.

## 01 — Default / core UI

Status: DEFINED

Calendar opens on the week that holds today, with the team's events on a grid
and the day's panel beside it (60101); with no view, day or event in the
address a player opens on the List from today, headed quietly by the events they
still have to accept (a small "To accept" label, each row with its time and place
and an Accept badge, no deadline line), and a coach on the week (CAL-2, owner pick
2026-12-03, amends D-22; accept, not RSVP, owner 2026-12-03). The address decides the view, the day and
the open event, and anything that is not real falls back (60102); the page
writes `?view` for any view other than the role's own, so a reload keeps it.

A coach's More menu has Copy a week (CAL-3, owner pick 2026-12-03): one sheet
names the week on show and the next and lists the week's team events, practices
ticked and meetings not, with rounds, trips and a series' days listed but not
tickable, and says a copy's clash in words where it lands ("Overlaps Priya ·
STAT 201 on Tue 8 Dec"). "Publish 3 events" sends them in one call; the page
then shows the new week and reads again. A part that fails names the events that
didn't publish and offers Try again, which publishes only what is missing
(60185, CH-6025). Other pages
open New event through `?new=1` and its seeds (60103). Every time is in the
team's zone (60104). When the device is in another zone (read in the browser
after mount, so the server render never differs), the phone's eyebrow and the
desk's masthead add how far the team's zone is from it, worked out for the day
on show ("Eastern time · 2 hours ahead of you", champagne ink), and a phone Day
row and the sheet's time fact add the start on the device's clock ("6:10 AM
your time", worked out at the event's own instant, so DST on either side is
right); nothing moves, and it is silent when the zones agree (CAL-11, owner
pick 2026-12-03). An end at midnight reads 12:00 AM (00:00 on the 24-hour
clock; 12 AM among the phone Day row's bare times), never noon, and a range
across it names both halves (10:00 PM – 12:00 AM). In a list row (the List and
the phone's Day) the start sits over the end, and the end always says its half
(6:30 over 7:30 AM on the phone's Day row); a timed run over several days names
its part: the first day's end is where the run ends (10:00 over → 2:00 AM), the
last day reads Until over 2:00 AM, and a middle day All day on one line
(Calendar tab scout, 2026-12-03; CAL-10, owner pick 2026-12-03). On the phone the same data is Day, Month and List (61901).
The page opens at the top (10101). v2 also draws a whole-page first-run state
for a team that has never scheduled anything (D-71): built, `CalendarFirstRun`
(corrected 2026-10-17); an empty range on a team that has scheduled before still
draws the grid, and the panel says there is nothing on the team calendar today
(60402).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60101 | — | `CALENDAR_READY` | Calendar opens on the week that holds today for a coach, and on the List from today for a player (CAL-2, owner 2026-12-03): the month, the count of team events this week and the team's zone, the week grid, and beside it the day's panel (today's events, what needs attention, where the data comes from); a coach also gets New event. On the phone the week opens as Day; a player's List opens with the events they still have to accept, under a quiet To accept label (owner, 2026-12-03: accept, not RSVP). |
| 60102 | — | `ADDRESS_HOLDS_VIEW_DAY_AND_EVENT` | The address decides what is shown: ?view=day\|week\|month\|agenda, ?date=YYYY-MM-DD and ?event=<id> are read on the server, so the right window and the open panel are there on first paint and a state can be linked. A value that is not real (an unknown view, an impossible date such as 2026-02-30) falls back to the week and to today, an event that is no longer in the loaded range says so (CH-6305), and changing the view or the day rewrites the address. |
| 60103 | — | `SEEDS_FROM_OTHER_PAGES` | ?new=1 opens New event once for a coach and drops itself from the address; &with=<player> makes it a meeting with only that player invited (a player the Calendar does not list invites nobody, never the team); &type= picks the new event's type from those a coach can create and ignores anything else. |
| 60104 | — | `TIMES_ARE_THE_TEAMS_ZONE` | The loader reads every event that overlaps its window (it starts before the window ends and ends on or after its start), not only those that start in it, so a trip that began before the window fills the window's first days. Every time is resolved on the server in the team's timezone (Eastern time until the team sets one, and the page says so): a timed event is filed under its local day and hour; one that runs past midnight is on every day it covers, as production's calendar places it (its start to midnight, whole days, midnight to its end; one that ends at midnight exactly holds nothing of the next day), each day naming its part (From 7:00 AM, All day, Until 4:30 PM) and the panel the run's start and end; editing, Duplicate and a series edit from any of its days send the run's first day, start, last day and end, and in the week it is one bar in the all-day lane that drags by whole days with its times kept (P-4 4.5); an all-day event keeps its stored dates, one entry for each day of a span. The team's trips are read beside the events (golf_travel_itineraries, by team, never a test trip): a trip planned in Team Hub with no calendar event is a read-only all-day Travel row on each day it covers, its detail giving its departure and return times, its place and View itinerary to Team Hub's Travel; a trip linked to an event shows once, as that event (prod audit 2026-11-15, N13P-24). |
| 60180 | — | `PRACTICE_HOURS_DRAFTS_EACH_PLAYERS_WEEK` | Practice hours (Calendar › More › Practice hours, /golf/dashboard/calendar/hours) drafts each player's week from the calendar and attendance (F-03): a day a column, the week against its limit ("20.5 of 20"), the days off. Practices and meetings count their length, a qualifier or tournament day counts 3 and the practice round the day before it counts as a practice day, travel and class count nothing, a player marked absent or a no-show counts nothing that day; the limits are the team's (association, season dates, week start) from Settings, Team or its own saved limits, read against cited NCAA bylaws. It is a draft for the coach's CARA form, and the page says so. |
| 60181 | — | `SAYS_WHO_HAS_A_WARNING_AND_WHY` | A day or week over its limit, or too few days off, is a warning on the player's row and the cell it is about, in words with the bylaw behind it (never colour alone); the week's verdict is one status line (CH-6881). |
| 60182 | — | `WHAT_COUNTED_LISTS_EVERY_EVENT_BY_DAY` | What counted lists every event of the week by day with its time, how many players it covers, whether it counted, how much and why ("Practice round the day before a qualifier counts 3"); a coach's change shows as "your change" with its note, and a player reads it as "your coach’s change". |
| 60183 | — | `STEPS_A_WEEK_AT_A_TIME_THROUGH_THE_ADDRESS` | Previous week, Next week and This week step through ?date=YYYY-MM-DD in the address (read on the server, so a week can be linked); the week starts on the team's week-start day. |
| 60184 | — | `A_PLAYER_SEES_THEIR_OWN_WEEK` | A player sees only their own week ("Your practice hours") and why each event counts, with no Limits and no Change; the loader reads only what RLS lets them read. |
| 60185 | — | `COPY_A_WEEK` | A coach's More › Copy a week (CAL-3, owner pick 2026-12-03) opens one sheet naming the week on show and the next, listing the week's team events with practices ticked and meetings not; rounds, trips and a series' days are listed but can't be ticked; a copy's clash with next week's classes, busy time or events is said in words where it lands. "Publish N events" sends them in one call (copyGolfEventsToNextWeek), which tells no one unless "Tell invited players" is on, then goes to the new week and reads again. |

From the shell (P001): 10101 CH-1904, 10102 SHELL_READY,
10103 TEAM_SWITCH_READS_EVERY_SCREEN_AGAIN.

## 02 — Initial loading / skeleton

Status: DEFINED

The route skeleton (60201) has the page's own shape: the header, the toolbar,
the view the address names and the panel (the week and the day as the time
grid they land as, the pinned head over the hours' rail and a column per day,
since 2026-12-03, not one tall block); on the phone the month's opening with the view
switch, the flush week, the day's heading and its rows, in the loaded page's
geometry so nothing moves when it lands (0px at 390, WebKit, 2026-10-08). Every
section that loads on its own has a skeleton: calendar-app links (60202), an
event's files (60203), the documents to attach (60204) and attendance (60205).
v2 timing: nothing for 150ms, then a fade (the shell's motion). Practice
hours' route skeleton (60280) is its page's shape too: the head, the week's
line, the week's table on a desktop or a block a player on a phone (switched in
CSS), then What counted with its days' events.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60201 | CH-6401 | `CALENDAR_IS_LOADING` | Calendar is loading |
| 60202 | CH-6402 | `CALENDAR_APP_LINKS_ARE_LOADING` | Calendar-app links are loading |
| 60203 | CH-6403 | `AN_EVENTS_FILES_ARE_LOADING` | An event's files are loading |
| 60204 | CH-6404 | `DOCUMENTS_ARE_LOADING` | Documents are loading (attach) |
| 60205 | CH-6405 | `ATTENDANCE_IS_LOADING` | Attendance is loading |
| 60280 | CH-6480 | `PRACTICE_HOURS_IS_LOADING` | Practice hours is loading |

From the shell (P001): 10201 CH-1401, 10202 CH-1402.

## 03 — Background loading / refresh

Status: DEFINED

The page follows the team's events as production's calendar does: one realtime
channel on `golf_events` for the team (`useCalendarLive`, live.ts); any change,
and a reconnect after the feed dropped, re-reads the page on the server
(`router.refresh`, a burst of changes is one re-read after 800 ms), and a
dropped feed is reported. The server also reads it when it opens, after a change
of your own lands and when Try again is pressed. Replies and attendance are not
on the feed (nor in production): a player's reply shows on the next read.
Stepping inside the loaded window is instant and rewrites the address without a
request (60302); going past the window loads the next one and marks the page
busy, and a save in flight reads Adding…, Saving…, Cancelling…, Removing… or
Attaching… on a button that cannot be pressed twice (60301). The screen follows
the server when it sends a different view or day (60303). Not built: pull to
refresh, and a periodic re-read while the page is open; "Checked" says how old
the data is (61501).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60301 | CH-6406 | `CHANGING_VIEW_OR_WEEK_OR_A_SAVE` | Changing view or week, or a save in flight |
| 60302 | — | `STEPS_INSIDE_THE_WINDOW_STAY_LOCAL` | Stepping or jumping to a day, week or month inside the loaded window changes the view in place and rewrites the address with no request; going past the window asks the server for the next one and marks the page busy while it loads (D-8). |
| 60303 | — | `SCREEN_FOLLOWS_THE_SERVER` | When the server renders a different view or day than the one it sent before (a step past the window), the screen follows it instead of holding what was there. |

## 04 — Empty

Status: DEFINED

First-run and filtered empties are distinct, and a failed read is never shown as
empty. An empty range still draws the grid and the panel says there is nothing
on the team calendar today (60402). The agenda says its range is empty, and for
the chosen players when the filter is on (60401). A coach with no overlaps and
nothing waiting to be accepted, and a player who is caught up, are told so (60406); on the
phone, where the Summary is not drawn, the week's Needs attention is one line
under the title ("1 overlap · 9 not accepted this week"; a player's "2
events to accept"), a tap opens the same list in a sheet, and with
nothing due there is no line at all, never a "caught up" line; a failed replies
read says "Replies didn't load" (CAL-1, owner pick 2026-12-03, amends D-22). An event
with no files (60403); a team with no documents to attach (60404); a day with
nothing on it on the phone (60408). An opened event that has left the loaded
range says so and offers Today (60405). Signed in with no team is the v2 page
empty state, with its own words for a coach and a player (60407). Both
whole-page empties (60407, 60409) open under the page's framed head on desktop,
with no action of their own in it, and show from first paint on the phone, where
the bar carries the title (states audit c1, c4, 2026-10-08).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60401 | CH-6301 | `NOTHING_IN_THE_AGENDAS_RANGE` | Nothing in the agenda's range |
| 60402 | CH-6302 | `NOTHING_ON_THE_TEAM_CALENDAR_TODAY` | Nothing on the team calendar today |
| 60403 | CH-6303 | `AN_EVENT_HAS_NO_FILES` | An event has no files |
| 60404 | CH-6304 | `THE_TEAM_HAS_NO_DOCUMENTS_TO_ATTACH` | The team has no documents to attach |
| 60405 | CH-6305 | `AN_OPENED_EVENT_LEFT_THE_LOADED_RANGE` | An opened event left the loaded range |
| 60406 | CH-6306 | `NOTHING_NEEDS_ATTENTION_THIS_WEEK` | Nothing needs attention this week |
| 60407 | CH-6307 | `SIGNED_IN_WITH_NO_TEAM` | Signed in with no team (coach or player) |
| 60408 | CH-6308 | `A_DAY_WITH_NOTHING_ON_IT` | A day with nothing on it (phone Day view) |
| 60409 | CH-6309 | `A_COACH_WHOSE_TEAM_HAS_NEVER_SCHEDULED` | A coach whose team has never scheduled anything (D-71) |
| 60410 | CH-6340 | `THE_COURSE_PICKER_FINDS_NO_COURSE_FOR` | The course picker (tournament section) finds no course for the search |
| 60411 | CH-6383 | `PRACTICE_HOURS_A_DIVISION_III_TEAM_IN` | Practice hours: a Division III team in season with no one day off for everyone (coach) |
| 60412 | CH-6384 | `PRACTICE_HOURS_A_DIVISION_I_OR_II` | Practice hours: a Division I or II team with no season dates (coach) |
| 60480 | CH-6380 | `PRACTICE_HOURS_NO_PLAYERS_ON_THE_TEAM` | Practice hours: no players on the team yet |
| 60481 | CH-6381 | `PRACTICE_HOURS_A_COUNTED_EVENT_HAS_NO` | Practice hours: a counted event has no times (all day) and no standard for untimed practices is set |
| 60482 | CH-6382 | `PRACTICE_HOURS_NOTHING_ON_THE_CALENDAR_THIS` | Practice hours: nothing on the calendar this week |

## 05 — Validation

Status: DEFINED

Checked before anything is sent, with the warning haptic. An event needs a title
(60501, the title field takes focus) and must end after it starts (60502;
all-day events skip the time check). Busy time needs a name (60503) and an end
after its start (60504). Nothing else is free text: type, date, repeat, scope
and invitees are choices, and the title, place and notes have length limits.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60501 | CH-6101 | `AN_EVENT_WITH_NO_TITLE` | An event with no title |
| 60502 | CH-6102 | `AN_EVENT_THAT_ENDS_BEFORE_IT_STARTS` | An event that ends before it starts |
| 60503 | CH-6103 | `BUSY_TIME_WITH_NO_NAME` | Busy time with no name |
| 60504 | CH-6104 | `BUSY_TIME_THAT_ENDS_BEFORE_IT_STARTS` | Busy time that ends before it starts |
| 60505 | CH-6140 | `TRACK_ON_NO_COURSE` | Track on, no course |
| 60506 | CH-6141 | `THE_LAST_DAY_IS_BEFORE_THE_FIRST` | The last day is before the first day |
| 60507 | CH-6142 | `MORE_THAN_6_ROUNDS` | More than 6 rounds (7 days with One round each day) |
| 60508 | CH-6143 | `A_ROUND_WOULD_START_BEFORE_THE_ONE` | A round would start before the one ahead of it (round mode, the RPC, the sync trigger) |
| 60509 | CH-6144 | `TRACK_TURNED_ON_FOR_AN_EVENT_THAT` | Track turned on for an event that was a round of a tournament that was removed |
| 60510 | CH-6145 | `CUSTOM_COUNTING_WITH_MORE_COUNTING_THAN_PLAYERS` | Custom counting with more counting than players |
| 60511 | CH-6146 | `A_RESULTS_LINK_THAT_ISNT_HTTPS` | A results link that isn't https |
| 60512 | CH-6147 | `NO_TOURNAMENT_NAME_OR_LONGER_THAN_120` | No tournament name, or longer than 120 |
| 60513 | CH-6148 | `EDITING_A_REPEATING_OCCURRENCE_OF_TYPE_TOURNAMENT` | Editing a repeating occurrence of type Tournament |
| 60514 | CH-6149 | `EDITING_A_CANCELLED_EVENT_OF_TYPE_TOURNAMENT` | Editing a cancelled event of type Tournament |
| 60580 | CH-6180 | `A_PRACTICE_HOUR_LIMIT_THAT_CANT_BE` | A practice hour limit that can't be saved: a season with no last day, a last day before the first, a season over 366 days, fall and spring overlapping, a Custom day over 24 or week over 168 hours, a week under a day, days off over 7, an untimed figure over 12 |
| 60581 | CH-6181 | `A_CHANGE_TO_HOW_AN_EVENT_COUNTS` | A change to how an event counts that can't be saved: hours that aren't a number from 0 to 24, or a note over 280 characters |

## 06 — Server / system error

Status: DEFINED

Every change has its own toast naming what failed and what to do (60601 to
60612), and every section that fails to load has its own notice with Try again
(60613 to 60621, 60624). When more than one of the page's reads fails, the page
says so once above the grid, naming each, with one Try again (the shell's
CH-1209): the grid's and the inspector's notices keep only their title in place,
and the timezone, roster, busy-time and class notices, which have no place but
that stack, fold into it (states audit b6, 2026-10-08). A crash stays in its
section: the calendar view (60622) and the detail panel (60623) each sit in a
SectionBoundary. A write that goes through the shell's save hook gets Retry,
which sends the same write again and finishes the job (61401). Three failures
have no Retry because there is nothing to send again: copying a link
(60604, 60612) and an Undo that fails (60609); removing a file has none either,
and its toast says to try again in a moment (60608). Making a new calendar-app
link has no Retry either (60626): the server deletes the old link before it
makes the new one, so a failure can leave either state, and the links are read
again so the row shows what exists. Removing a link has one (60627). A server
refusal written for a person is shown as the toast's reason (a reply's lock: the
deadline passed, the event started or was cancelled); one written for a
developer is replaced by the toast's own hint. A create whose answer is lost on
the way back is safe to retry: a new event, a repeating series and busy time
each send a request id that becomes the row's key, and a repeat returns the row
that landed (C-17; busy time 2026-10-17).
A failed trips read has its own notice too, "Trips didn’t load" (CH-6214),
which folds into CH-1209 like the others: never a week without its trips.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60601 | CH-6001 | `PUBLISHING_OR_SAVING_AN_EVENT_FAILS` | Publishing or saving an event fails |
| 60602 | CH-6002 | `CANCELLING_AN_EVENT_FAILS` | Cancelling an event fails |
| 60603 | CH-6003 | `CREATING_A_CALENDAR_APP_LINK_FAILS` | Creating a calendar-app link fails |
| 60604 | CH-6004 | `COPYING_A_CALENDAR_APP_LINK_FAILS` | Copying a calendar-app link fails |
| 60605 | CH-6005 | `REMOVING_BUSY_TIME_FAILS` | Removing busy time fails |
| 60606 | CH-6006 | `ADDING_BUSY_TIME_FAILS` | Adding busy time fails |
| 60607 | CH-6007 | `ATTACHING_A_FILE_FAILS` | Attaching a file fails |
| 60608 | CH-6008 | `REMOVING_A_FILE_FAILS` | Removing a file fails |
| 60609 | CH-6009 | `UNDO_ON_A_REMOVED_FILE_FAILS` | Undo on a removed file fails (refused, or the call throws) |
| 60610 | CH-6010 | `A_PLAYERS_REPLY_FAILS` | A player's accept fails (or is locked) |
| 60611 | CH-6011 | `SAVING_ATTENDANCE_FAILS` | Saving attendance fails |
| 60612 | CH-6012 | `COPYING_AN_EVENT_LINK_FAILS` | Copying an event link fails |
| 60613 | CH-6201 | `TEAM_EVENTS_DONT_LOAD` | Team events don't load |
| 60614 | CH-6202 | `THE_COACHS_BUSY_TIME_DOESNT_LOAD` | The coach's busy time doesn't load |
| 60615 | CH-6203 | `CLASS_SCHEDULES_DONT_LOAD` | Class schedules don't load |
| 60616 | CH-6204 | `REPLIES_DONT_LOAD` | Replies don't load (above the desktop page, and in the summary) |
| 60617 | CH-6205 | `REPLIES_DONT_LOAD_2` | Replies don't load (an event) |
| 60618 | CH-6206 | `CALENDAR_APP_LINKS_DONT_LOAD` | Calendar-app links don't load |
| 60619 | CH-6207 | `AN_EVENTS_FILES_DONT_LOAD` | An event's files don't load |
| 60620 | CH-6208 | `THE_TEAMS_DOCUMENTS_DONT_LOAD` | The team's documents don't load (attach) |
| 60621 | CH-6209 | `ATTENDANCE_DOESNT_LOAD` | Attendance doesn't load |
| 60622 | CH-6210 | `THE_CALENDAR_VIEW_CRASHES` | The calendar view crashes |
| 60623 | CH-6211 | `THE_DETAIL_PANEL_CRASHES` | The detail panel crashes |
| 60624 | CH-6212 | `THE_TEAMS_TIMEZONE_DOESNT_LOAD` | The team's timezone doesn't load |
| 60625 | CH-6213 | `THE_ROSTER_DOESNT_LOAD` | The roster doesn't load |
| 60626 | CH-6013 | `MAKING_A_NEW_CALENDAR_APP_LINK_FAILS` | Making a new calendar-app link fails |
| 60627 | CH-6014 | `REMOVING_A_CALENDAR_APP_LINK_FAILS` | Removing a calendar-app link fails |
| 60628 | CH-6015 | `MOVING_AN_EVENT_BY_DRAG_OR_ALT` | Moving an event by drag or Alt+arrow fails (P006-B3) |
| 60629 | CH-6016 | `RESTORING_A_CANCELLED_EVENT_FAILS` | Restoring a cancelled event fails |
| 60630 | CH-6017 | `DELETING_A_CANCELLED_EVENT_PERMANENTLY_FAILS` | Deleting a cancelled event permanently fails |
| 60631 | CH-6018 | `SOMEONE_ELSE_CHANGED_THE_EVENT_WHILE_IT` | Someone else changed the event while it was being moved (P-4 6.5) |
| 60632 | CH-6019 | `A_THIS_AND_FOLLOWING_SERIES_MOVE_FAILS` | A "This and following" series move fails |
| 60633 | CH-6020 | `CHANGING_AN_EVENTS_LENGTH_FAILS` | Changing an event's length (a grip or Alt+Shift+arrow) fails |
| 60634 | CH-6021 | `THE_SERVER_REFUSES_A_MOVE_BY_ROLE` | The server refuses a move by role |
| 60635 | CH-6023 | `A_CHANGE_MARK_CANT_BE_READ_THE` | A change mark can't be read (P-14): the stored mark is a shape this version doesn't know (an unknown version, a missing baseline) |
| 60636 | CH-6022 | `THE_EVENT_WAS_CANCELLED_OR_DELETED_WHILE` | The event was cancelled or deleted while it was being moved |
| 60637 | CH-6048 | `SETTING_UP_A_TOURNAMENT_FROM_AN_EVENT` | Setting up a tournament from an event that is already a round (someone else just did) |
| 60638 | CH-6049 | `THE_EVENT_BEING_SET_UP_WAS_DELETED` | The event being set up was deleted or moved to another team |
| 60639 | CH-6050 | `A_ROUND_THAT_IS_UNDER_WAY_SUSPENDED` | A round that is under way, suspended or final is changed or cancelled from the calendar |
| 60640 | CH-6051 | `CANCELLING_A_ROUND_OR_STOPPING_TRACKING_WHEN` | Cancelling a round, or stopping tracking, when scores are entered |
| 60641 | CH-6052 | `THE_QUALIFIER_TO_LINK_WAS_DELETED_MEANWHILE` | The qualifier to link was deleted meanwhile |
| 60642 | CH-6053 | `THE_TRIP_TO_LINK_IS_ALREADY_LINKED` | The trip to link is already linked to another event |
| 60643 | CH-6054 | `A_PLAIN_SAVE_TRIES_TO_CHANGE_A` | A plain save tries to change a round's type, team, series, name, place or course (the round guard) |
| 60644 | CH-6055 | `THE_COACH_ISNT_STAFFED_ON_THE_TEAM` | The coach isn't staffed on the team (a permission refusal) |
| 60645 | CH-6056 | `SETTING_UP_THE_TOURNAMENT_FAILS_FOR_ANY` | Setting up the tournament fails for any other reason (the transaction never committed) |
| 60646 | CH-6057 | `THE_QUALIFIER_TO_LINK_ALREADY_COUNTS_TOWARD` | The qualifier to link already counts toward another event (not stolen) |
| 60647 | CH-6058 | `RESTORING_A_ROUND_THAT_ANOTHER_ROUND_HAS` | Restoring a round that another round has moved in front of |
| 60648 | CH-6059 | `A_LINEUP_IS_SENT_BEFORE_4_33S` | A lineup is sent before 4.33's set_entries RPC is applied |
| 60649 | CH-6060 | `SAVING_A_ROUND_FROM_THE_CALENDAR_FAILS` | Saving a round from the calendar fails for any other reason |
| 60650 | CH-6061 | `CANCELLING_RESTORING_OR_STOPPING_TRACKING_FAILS_FOR` | Cancelling, restoring or stopping tracking fails for any other reason |
| 60651 | CH-6241 | `THE_TOURNAMENT_CHANGED_SINCE_IT_WAS_OPENED` | The tournament changed since it was opened (a version conflict) |
| 60652 | CH-6041 | `A_ROUNDS_DAY_OR_TIME_IS_SAVED` | A round's day or time is saved from round mode (P-5 4.3) |
| 60653 | CH-6240 | `ROUND_MODE_FOR_A_TOURNAMENT_EVENT_WHOSE` | Round mode for a tournament event whose round ref didn't load (the calendar's events did) |
| 60654 | CH-6042 | `A_ROUND_IS_CANCELLED_FROM_THE_CALENDAR` | A round is cancelled from the calendar (CH-6540 confirmed) |
| 60655 | CH-6043 | `THE_WHOLE_TOURNAMENT_IS_CANCELLED_FROM_THE` | The whole tournament is cancelled from the calendar (CH-6541 confirmed) |
| 60656 | CH-6044 | `A_ROUND_OR_THE_TOURNAMENT_IS_RESTORED` | A round or the tournament is restored |
| 60657 | CH-6040 | `A_TOURNAMENT_IS_SET_UP_FROM_THE` | A tournament is set up from the editor (P-5, `golf_tournaments_v1`) |
| 60658 | CH-6024 | `OPENING_A_FILE_ATTACHED_TO_AN_EVENT` | Opening a file attached to an event fails (the signed link can't be made, or the file has no stored copy) |
| 60659 | CH-6214 | `THE_TEAMS_TRIPS_DONT_LOAD` | The team's trips don't load (the events did) |
| 60660 | CH-6286 | `PRACTICE_HOURS_A_PLAYERS_OWN_ROW_DOESNT` | Practice hours: a player's own row doesn't load (the roster read their row comes from failed) |
| 60661 | CH-6026 | `AN_EDIT_IS_SAVED_AFTER_SOMEONE_ELSE` | An edit is saved after someone else changed the event: the save is refused and the form stays, with what the coach typed. Fields they left alone follow the newer event |
| 60662 | CH-6062 | `LINKING_A_TRIP_TO_THE_TOURNAMENT_ON` | Linking a trip to the tournament on its days fails (a trip with no event, opened on the calendar, coach) |
| 60663 | CH-6063 | `A_TOURNAMENTS_NAME_HOST_PLACE_OR_NOTES` | A tournament’s name, host, place or notes, a round’s notes, or a cancel’s reason holds language the word filter refuses |
| 60680 | CH-6080 | `SAVING_PRACTICE_HOUR_LIMITS_FAILS_PRACTICE_HOURS` | Saving practice hour limits fails (Practice hours › Limits, coach; F-03) |
| 60681 | CH-6081 | `CHANGING_HOW_ONE_EVENT_COUNTS_FAILS_PRACTICE` | Changing how one event counts fails (Practice hours › What counted › Change, coach; F-03) |
| 60682 | CH-6082 | `EXPORTING_THE_PRACTICE_HOURS_FAILS_THE_BROWSER` | Exporting the practice hours fails: the browser refused the file (F-03) |
| 60683 | CH-6280 | `PRACTICE_HOURS_THE_WEEKS_EVENTS_DONT_LOAD` | Practice hours: the week's events don't load |
| 60684 | CH-6281 | `PRACTICE_HOURS_ATTENDANCE_DOESNT_LOAD` | Practice hours: attendance doesn't load |
| 60685 | CH-6282 | `PRACTICE_HOURS_THE_ROSTER_DOESNT_LOAD_COACH` | Practice hours: the roster doesn't load (coach) |
| 60686 | CH-6283 | `PRACTICE_HOURS_THE_TEAMS_HOURS_TABLES_ARENT` | Practice hours: the team's hours tables aren't in the database yet (migration 20261115232000 held) |
| 60687 | CH-6284 | `PRACTICE_HOURS_THE_WEEKS_TABLE_OR_LIST` | Practice hours: the week's table or list crashes |
| 60688 | CH-6285 | `PRACTICE_HOURS_THE_TEAMS_SAVED_LIMITS_DONT` | Practice hours: the team's saved limits don't load (coach; the tables are there) |
| 60690 | CH-6290 | `A_PRACTICES_PLAN_READ_FAILS` | A practice's plan read fails (`readEventPlans` answers an error that is not "table missing"; GAP-S-28) |
| 60691 | CH-6025 | `COPYING_A_WEEK_FAILS_IN_PART_OR_WHOLE` | Copying a week fails, in part or whole |

From the shell (P001): 10601 CH-1001, 10602 CH-1201, 10603 CH-1202,
10604 CH-1203, 10605 CH-1204, 10606 CH-1205, 10607 CH-1206, 10609 CH-1208,
10610 CH-1002, 10611 CH-1003, 10612 CH-1209, 10613 CH-1210, 10614 CH-1211,
10615 CH-1270, 10616 CH-1271, 10617 CH-1004, 10618 CH-1005, 10619 CH-1006,
10620 CH-1955, 10621 CH-1212, 10690 CH-1290.

## 07 — Network / offline

Status: DEFINED

Offline and slow saves are the shell's: nothing is sent offline (10703), a save
over 5 seconds says so once (10702), the banner (10701), Try again while offline
(10704). Removing a file, and Undo on that, are not routed through the shell's
save hook, so they carry the same rule themselves: offline, nothing is sent, the
file stays, and the toast says nothing was changed (60701).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60701 | — | `FILE_REMOVAL_REFUSES_OFFLINE` | Removing a file from an event, and Undo on that, send nothing while the browser is offline: the file stays where it was, the error haptic fires, and the toast says nothing was changed (the shell's CH-1903 wording). |

From the shell (P001): 10701 CH-1901, 10702 CH-1902, 10703 CH-1903,
10704 CH-1905, 10705 CH-1909, 10706 CH-1910, 10707 CH-1912, 10708 CH-1913,
10709 CH-1915, 10710 CH-1914, 10711 CH-1916, 10790 CH-1990, 10791 CH-1991.

## 08 — Permission / authorization

Status: DEFINED

The route decides who reaches the page, the loader decides what a player's
browser is sent, and every write is checked again by its server action and by
row-level security. Hiding a control from a player is a courtesy and never the
gate (60806).

Copy a week (CAL-3). Its server action, `copyGolfEventsToNextWeek`, checks the
coach and team exactly as a single publish does, reads the source events only
on that team, and decides on the server which may be copied (plain practices,
meetings and others of the week named; never a round, trip, class, busy time,
cancelled event or a series' day), whatever the sheet sent. Each copy goes
through `createGolfEvent`'s own path under an id fixed by team, source and day,
so a repeat adds nothing. Invitees are the coach's own invitations still on the
active roster; replies, attendance and files are not copied. Players are told
only when the coach turns on "Tell invited players", and then only for events
that ask for replies (60809).

Who opens it. A signed-in coach or player who has a team. With no session the
page sends the visitor to login and the route renders nothing; a coach or player
with no team gets the no-team page and nothing is read; a player whose team
membership cannot be read gets the route error view with Try again and is never
told they have no team (60805). With the Clubhouse off for the caller the page
was the existing Fairway calendar (the shell's 10801); since Fairway's
retirement on 2026-11-14 every coach and player gets this page.

What a coach has. Everything: New event, the N key and `?new=1` with its seeds,
editing, moving and cancelling any event of the team (a series by scope),
attendance, the people filter, overlaps, attaching and removing files, busy
time, and both calendar-app links. On an event that asks players to accept, the
Responses list is grouped as the coach acts on it, kept light: Not accepted first,
with Nudge at its head (the peek's Messages link, prefilled; the coach presses
Send, so nothing is sent from the Calendar, and a player who has left is not
nudged), then Accepted, each with its count and alphabetical inside. There is no
going / maybe / can't breakdown: an older Maybe or Can't make it (written before
the change) is listed last under "Answered before", plainly, its word on the row,
and the tiles are Accepted, Not accepted and, only when there is one, Answered
before. An invite list that asks for nothing stays one alphabetical list (CAL-7,
owner pick 2026-12-03; accept, not RSVP, owner 2026-12-03).

What a player has. The team's events with their times, places, notes and files;
Accept on an event they are invited to (60807); their own classes and nothing
of a teammate's (60802); and the calendar-app sheet with their own schedule link
(60804). A player never has a planning tool (60801), never a teammate's reply,
because the browser is sent only the player's own place on each invite list and
own answer (60803), and never a coach's busy time (60808). Attendance marks are
a coach's: the screen does not ask for them for a player.

The server, read in this pass and not run (60806). `createGolfEvent`,
`updateGolfEvent` and `deleteGolfEvent` refuse anyone who is not a coach ("Only
coaches can create team events", and the same for update and delete) and an
event of another team ("Access denied"). The three series actions look up the
caller's coach row ("Coach not found"), and `editRecurringEvent` and
`deleteRecurringEvent` act only on events the caller created ("Not authorized"),
so a second coach on the team can edit or cancel one event but not a series by
scope, though the screen offers the scopes to every coach. `addCoachBlockedTime`
and `deleteCoachBlockedTime` work on the caller's own coach row only.
`markAttendance` needs a coach on the event's team's staff ("Only this team's
coaches can record attendance"). `createCalendarFeed` refuses a team link to a
player ("Only coaches can create team feeds"). `respondToEvent` needs an active
member of the event's team, refuses class meetings, and refuses a reply after
the deadline, after the start and on a cancelled event. `attachDocumentToEvent`
and `detachDocumentFromEvent` are for the event's team coaches through row-level
security ("Only this team's coaches can detach documents"). A class read relies
on row-level security to give a player only their own classes (not re-read in
this pass); the loader filters again (60802).

Open, not this page's to fix. The baseline migration's
`golf_event_attendance_select_team` policy lets any active player on the team
read every reply on the team's events (not re-read against the live database),
and `getAttendanceReport` returns a whole event's attendance to an active team
player. So 60803 is what this page guarantees (it never asks for a teammate's
reply and never sends one to a player's browser), not what the database
enforces.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60801 | — | `PLAYER_HAS_NO_PLANNING_TOOLS` | A player is never given a planning tool: no New event (button, N key or an editor from ?new=1), no Add busy time or Overlaps in More, no people filter, no responses, attendance, Edit event, Cancel event, Attach or Remove file, and no schedule-overlap marks. The same address for a coach has all of them. Hiding them is a courtesy; every write is checked again by its server action (60806). |
| 60802 | — | `PLAYER_READS_ONLY_THEIR_OWN_CLASSES` | The loader gives a player only their own classes (another player's class, and one whose owner cannot be resolved, are dropped before they reach the browser) and only themselves as a person; a coach gets every rostered player's classes, each with its owner. |
| 60803 | — | `PLAYER_GETS_ONLY_THEIR_OWN_REPLY` | A player's data carries, for each event, only their own place on the invite list and their own reply, never a teammate's id or answer, and the screen still finds what they owe from it. A coach's data carries every invitee and every reply. |
| 60804 | — | `PLAYER_IS_NOT_OFFERED_THE_TEAM_LINK` | In Add to calendar app a player is offered only My schedule; the team link is a coach's, because createCalendarFeed refuses it to anyone else. |
| 60805 | — | `ROUTE_STOPS_WITHOUT_A_SESSION_OR_TEAM` | With no session the route renders nothing (the page sends the visitor to login); a coach or player with no team gets the no-team page (CH-6307) and nothing is read; a coach is loaded as a coach with their own id and a player as that player with no coach id; a player whose team membership cannot be read throws to the route error view and is never told they have no team. |
| 60806 | — | `SERVER_ACTIONS_ARE_THE_GATE` | Every write is checked again by its server action and by row-level security, whatever the screen shows: creating, editing and cancelling an event and adding or removing busy time are for a coach, attendance for a coach on the event's team, a team calendar link for a coach, a reply for an active member of the event's team, and attaching or detaching a file for the event's team coaches. Read in this pass, not run: no test here forces a refusal. |
| 60807 | — | `REPLY_IS_FOR_INVITED_PLAYERS` | A player is offered one action, Accept (owner, 2026-12-03: "RSVP for an event isn't important, just put accept or acknowledge"; it writes the server's own 'accepted', and the status enum is unchanged), only on an event that requires an RSVP, whose invite list they are on or that invites no one (the team's: any player may reply, as production allows, golf_event_attendance_insert_self; told "Open to the whole team"; from the rows, an invite list is the rows the coach's invitation wrote, notified_at, so a teammate's own reply keeps it open; and once migration 20261017102000 is applied the count function's coach_invited says the same, so a teammate's reply still keeps it open), that has not started and is not cancelled, locked when the server locks it (`lib/calendar/rsvp.ts`, as Fairway's drawer reads it): a timed event at its stored start, an all-day event at midnight in the team's time zone after its last day, every day of a run with the run, and any event past its reply deadline (`rsvp_deadline`, which Fairway's editor can set). While it is owed when the event is opened, Accept is the panel's first section, above what changed and the facts, and once accepted it reads "Accepted" under the facts (decided as the panel opens, so a re-read never moves it under a finger); once locked and not accepted it reads "Not accepted". There is no Going, Maybe or Can't make it, and no line about when replies close (CAL-4, owner pick 2026-12-03, as amended by the owner's accept the same day). An older Maybe or Can't make it still lets the player Accept. An event without RSVP (requires_rsvp off or null, the default) shows no Accept, counts or badges, Needs attention row or Nudge; the coach panel lists it as Invited. The editor's Ask players to accept switch (requires_rsvp) is off for a new event and is sent on create, edit and series edit (series only when changed). |
| 60808 | — | `BUSY_TIME_IS_THE_COACHS_OWN` | Busy time is read only for a coach and only their own rows (coach_id is the signed-in coach), and is never read for a player. |
| 60809 | — | `COPY_A_WEEK_IS_THE_COACHS_OWN_TEAM` | Copy a week's server action (copyGolfEventsToNextWeek) checks the coach and team as a single publish does (a player is refused), reads the source events only on that team, copies only plain events (practice, meeting, other) of the week named that are not cancelled or part of a series, invites only the coach's own invitees still on the active roster, publishes each copy through createGolfEvent's path under a fixed id per team, source and day (a repeat adds nothing), and tells players only when the coach chose to and the event asks for replies. |

From the shell (P001): 10801 CLUBHOUSE_GATE, 10802 ROLE_SCOPED_NAV,
10803 TEAM_SWITCH_IS_A_HEAD_COACHS, 10804 CH-1911.

## 09 — Success

Status: DEFINED

A change that goes through the shell's save hook names itself in a toast and
fires the success haptic (60901; the mechanism is the shell's 10901): Published,
Moved or Saved, Cancelled, Team schedule link ready, Busy time added, Removed,
Attached, the player's reply, and the number of attendance marks saved. A copied
link also toasts with the success haptic. Removing a file toasts Removed with
Undo (61302).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 60901 | — | `CHANGE_LANDED` | A change that goes through the shell's useAction and lands names itself in a toast with the success haptic: Published, Moved or Saved, Cancelled, link ready, Busy time added, Removed, Attached, the player's accept, and the attendance marks saved. |
| 60980 | — | `LIMITS_SAVED` | Saving limits that pass the check says "Limits saved" with the success haptic, closes the sheet and reads the week again against them. |
| 60981 | — | `CHANGE_TO_HOW_AN_EVENT_COUNTS_SAVED` | Saving how one event counts says so ("Practice round counts 3 hours", "Travel briefing doesn’t count", "… counts as drafted") with the success haptic, closes the sheet and reads the week again; As drafted removes the change. |
| 60982 | — | `PRACTICE_HOURS_EXPORT_LANDED` | An export of the week that lands says so ("Practice hours exported · 5 players") with the success haptic: a download on a computer, the share sheet on a phone. |

From the shell (P001): 10901 CHANGE_LANDED.

## 10 — Warning

Status: DEFINED

Two warnings, and neither blocks anything. While a coach picks who to invite and
when, the editor names who is busy at that time and marks each name (61001). A
coach's event that collides with a class or another event is marked on the grid
and in the agenda and offers Review (61002). A player sees neither.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61001 | — | `EDITOR_WARNS_OF_CLASHES` | While a coach chooses who to invite and when, the editor names who is busy at that time ("Jonah is busy at this time.", and "Busy at this time" beside each name) against classes and other team events. It is a warning and never blocks Publish. |
| 61002 | — | `OVERLAPS_ARE_FLAGGED_FOR_THE_COACH` | For a coach, a timed team event whose invitee has a class or another team event at the same time is marked: its block and its row are named with "schedule overlap", and its panel offers Review. A player is shown none of it. |

## 11 — Destructive

Status: DEFINED

Cancelling an event asks first (61101) and says what happens. One event is a
soft cancel: everyone invited is told, replies and attendance are kept, and the
event stays on the calendar marked cancelled. A series asks which events, and
"This and following" and "All upcoming" go through `deleteRecurringEvent`,
which deletes the dates still to come (everyone invited is told, and their
replies go with them) and never a date that has started, so its attendance
stays (2026-12-22). The question says so. Removing busy time asks first (61102).
Both fire the warning haptic. Removing a file does not ask: it is undone with
Undo (61302). Closing the editor with unpublished changes asks before anything
is lost (61201).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61101 | CH-6501 | `CANCEL_EVENT` | Cancel event (event menu) |
| 61102 | CH-6502 | `REMOVE_BUSY_TIME` | Remove busy time |
| 61103 | CH-6504 | `NEW_LINK` | New link (a calendar-app link) |
| 61104 | CH-6505 | `REMOVE` | Remove (a calendar-app link) |
| 61105 | CH-6506 | `DELETE_PERMANENTLY` | Delete permanently (a cancelled event's menu, coach) |
| 61106 | CH-6540 | `CANCEL_ROUND_FROM_THE_INSPECTORS_MENU_OR` | Cancel round, from the inspector's menu or round mode |
| 61107 | CH-6541 | `CANCEL_THE_WHOLE_TOURNAMENT_INSTEAD_FROM_CH` | Cancel the whole tournament instead, from CH-6540 |

## 12 — State preservation

Status: DEFINED

A publish, save or busy-time add that fails keeps the editor or sheet open with
everything as typed (61202). Closing the editor with changes asks first (61201).
A New event keeps its draft on this device as it is typed (KB-4, owner
2026-12-03), one per coach and team, and says "Draft kept · not sent to anyone
until you add it"; the next New event offers it back (Use draft, Start fresh).
Publishing, Start fresh and Discard forget it, and sign-out removes it. Edits of
saved events, Duplicates, moved blocks and seeded plans keep no draft. The
tournament details are not kept.
An attendance mark saves as it is tapped. One that did not save stays Unsaved,
is kept while the app is open, Back included, and the button offers the rest
(61203). The view and the day live in the address (60102); the open event does
not, so a reload keeps the week and not the panel. The people filter and the
jump panel are local to the open page and are not kept. Open, not fixed: the
editor sets its fields again whenever the page re-reads while it is open (its
effect depends on the people list, which is a new array after a re-read), so a
Retry that lands from an earlier toast while a coach is typing would reset the
form. Read in the code, not reproduced.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61201 | CH-6503 | `CLOSING_THE_EVENT_EDITOR_WITH_CHANGES` | Closing the event editor with changes |
| 61202 | — | `FORM_KEPT_ON_FAILURE` | A publish, save or busy-time add that fails leaves the editor or sheet open with every field as typed; nothing is cleared until the write lands. |
| 61203 | — | `ATTENDANCE_MARKS_KEPT_ON_A_PARTIAL_SAVE` | Saving attendance saves each changed mark on its own: the marks that saved show as Saved, the ones that did not stay Unsaved, and the button offers to save what is left ("Save attendance · 1"). |

## 13 — Optimistic UI

Status: DEFINED

A player's reply shows the moment it is tapped and goes back to the last
confirmed answer if the server refuses (61301). Removing a file takes it off the
list at once and puts it back if the server refuses (61302). Nothing else is
optimistic: an event waits for its write and the editor stays open until it
lands. An attendance mark saves as it is tapped, and its row says Saving…, Saved
or Unsaved (2026-12-22).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61301 | — | `REPLY_SHOWS_AT_ONCE` | A player's Accept shows as Accepted the moment they tap it and goes back to Accept if the write is refused or never reaches the server (CH-6010); the page reads again when it lands. |
| 61302 | — | `FILE_REMOVAL_SHOWS_AT_ONCE_WITH_UNDO` | Removing a file from an event takes it off the list at once and offers Undo. A refusal brings the file back (CH-6008); Undo attaches it again and reads the list again; an Undo that is refused or throws is reported and told to attach the file again from Documents (CH-6009). |

## 14 — Retry / recovery

Status: DEFINED

The failure toast's Retry runs the same write again with the same arguments and,
when it lands, does everything the button would have done: the editor or sheet
closes, the panel clears, the page reads again, the new link shows, the new file
shows and the reply shows as chosen (61401; until 2026-09-30 it only re-sent the
write, see the changelog). Try again on a page notice has the server read the
page again, and inside a section it reads only that section (61402); with
several reads failed the one Try again is the page's (CH-1209). Attendance
offers Retry too; it sends every changed mark again, including the ones that had
saved, which is harmless because each mark is an upsert.

What this is proved on. The Retry tests run in jsdom, where a toast can be
clicked while a dialog is open. In a browser a native modal dialog makes
everything outside it inert, and the toasts are outside it, so a Retry raised by
a failure inside a dialog (the editor, the two confirms, the busy time, file and
calendar-app sheets, and every panel sheet on the phone) is probably not
clickable until the dialog closes; the button that failed is still there to
press again. This was not verified in a browser. The fix is in the shell's Toast
and Modal, not in this page, and it affects every page's Retry.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61401 | — | `RETRY_FINISHES_THE_JOB` | The error toast's Retry runs the same write again with the same arguments, and when it lands everything the button would have done follows: the editor or sheet closes, the panel clears, the page reads again, the new link shows in place of Create link, the new file shows, and a reply shows as chosen. This holds for publishing or saving an event, cancelling an event, creating a calendar-app link, removing busy time, adding busy time, attaching a file and a player's reply. |
| 61402 | — | `TRY_AGAIN_REREADS` | Try again on a page notice (busy time, classes, timezone, replies) has the server read the page again; Try again inside a section (calendar-app links, an event's files, documents, attendance) reads only that section and leaves the rest of the page as it was. |

From the shell (P001): 11401 ROUTE_TRY_AGAIN, 11402 TOAST_RETRY.

## 15 — Data freshness / sync

Status: DEFINED

"Checked 2:40 PM" in Sources is the hour the server read the data (61501).
Another coach's change to an event arrives on the realtime feed and re-reads the
page; a player's reply shows on the next read (replies are not on the feed, as
in production). The now line and "today" follow the browser's clock in the
team's zone.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61501 | — | `CHECKED_TIME_IS_THE_SERVERS` | "Checked 2:40 PM" in Sources is the hour, in the team's zone, at which the server read the data; it is not the browser's clock. |

## 16 — Micro animation

Status: DEFINED

Calendar's own motion (61601 to 61606): an event lifts on a soft shadow and
takes a ring when selected, the Find a time band follows the pointer in
15-minute steps, the now line moves down the grid, another view settles in (Day,
Week, Month and List; Day, Month and List on the phone), and another day, week
or month slides the way it went; an agenda row deepens its tint on press. On the
phone (2026-10-08) the chosen day's green plate glides along the week strip to
the day you tap while the day's heading and agenda slide 12px the way the day
went (CH-6606); every row, day and month cell answers a press with the Ledger's
tint and never scales. The shell's: the page crossfade, the press on keys,
sheets and pushes (11601 to 11613, D-64); there is no first-paint rise. All six
are checked in the browser preview; calendar.test also forces the view, period
and day swaps (CH-6604, CH-6605, CH-6606), and the phone's were frame-sampled in
WebKit at 390 (instant with reduced motion). Since MO-8 (3 Dec 2026) every `Swap` crossfades over 180 ms under
Reduce Motion with nothing moving, and is instant with Animations off.

Practice hours (MO-17, 3 Dec 2026, 61608): changing how an event counts clears its warning visibly. The warning that
cleared leaves through `ListPresence` (keyed by which warning it is, never its place: `flagKeys`), shrinking to .96 over
180 ms while the ones below close up over 260 ms; the list stays mounted and CSS hides it once empty, so the last one
leaves the same way. The day's cell and the event's line take the 520 ms changed-wash (`.ch-hrs-wash`, opacity on a
layer). Reduce Motion: the warning fades and the gap closes at once, the washes the same; Animations off: the warning
goes at once and the washes hold, then go.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61601 | CH-6601 | `HOVERING_OR_SELECTING_AN_EVENT` | Hovering or selecting an event |
| 61602 | CH-6602 | `DRAGGING_THE_TIME_BAND_IN_FIND_A` | Dragging the time band in Find a time |
| 61603 | CH-6603 | `THE_CURRENT_TIME` | The current time |
| 61604 | CH-6604 | `SWITCHING_BETWEEN_DAY_WEEK_MONTH_AND_AGENDA` | Switching between Day, Week, Month and List (Day, Month and List on the phone) |
| 61605 | CH-6605 | `STEPPING_TO_ANOTHER_DAY_WEEK_OR_MONTH` | Stepping to another day, week or month (the arrows, the arrow keys, Today or a date) |
| 61606 | CH-6606 | `CHOOSING_ANOTHER_DAY_IN_THE_PHONES_WEEK` | Choosing another day in the phone's week strip |
| 61607 | CH-6640 | `TOURNAMENT_CHOSEN_TRACK_TURNED_ON_OR_OFF` | Tournament chosen (Track on), Track turned on or off, More details opened |
| 61608 | CH-6607 | `PRACTICE_HOURS_A_CHANGE_TO_HOW_AN` | Practice hours: a change to how an event counts clears or moves a warning (MO-17) |

From the shell (P001): 11601 CH-1601, 11602 CH-1602, 11603 CH-1603,
11604 CH-1604, 11605 CH-1605, 11606 CH-1606, 11607 CH-1607, 11608 CH-1608,
11609 CH-1609, 11610 CH-1610, 11611 CH-1611, 11612 CH-1612, 11613 CH-1613,
11614 CH-1614, 11615 CH-1615, 11616 CH-1616, 11617 CH-1617, 11618 CH-1618,
11619 CH-1619, 11620 CH-1620, 11621 CH-1621, 11622 CH-1622.

## 17 — Haptic

Status: DEFINED

Calendar's own haptics (61701 to 61703) on the v2 grammar (D-70): selection for
opening and choosing, the warning pattern for a form with a problem and for
closing the editor with changes, success when a link is copied. Success on a
landed change and error on a failed one come from the shell's save hook (60901).
The shell's own are 11701 to 11706.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61701 | CH-6701 | `OPENING_AN_EVENT_A_DAY_OR_A` | Opening a day from the week header or choosing a List row; changing view, week or players; each Find a time step (opening an event is a plain navigation tap and is silent, D-70) |
| 61702 | CH-6702 | `A_FORM_WITH_A_PROBLEM_OR_CLOSING` | A form with a problem, or closing the editor with changes |
| 61703 | CH-6703 | `A_LINK_IS_COPIED` | A link is copied |

From the shell (P001): 11701 CH-1701, 11702 CH-1702, 11703 CH-1703,
11704 CH-1704, 11705 CH-1705, 11706 CH-1706, 11707 CH-1707, 11708 CH-1708,
11709 CH-1709.

## 18 — Accessibility

Status: DEFINED

Calendar's own (61801 to 61804): each event is a button named with its title and
time and, when it has one, "schedule overlap"; the detail panel is a polite live
region and form errors are tied to their field; changing the people filter is
announced; axe runs at 1280 and 390 (`clubhouse:a11y`), with one known
exception, the 7-day week at 390px, which the phone build replaces. The shell's
skip link, landmarks and dialog behaviour (11801 to 11811).

CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808, 11809
CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813, 11814
CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822, 11819
CH-1830, 11820 CH-1831, 11821 CH-1832, 11822 CH-1840, 11823 CH-1841, 11824
CH-1842, 11825 CH-1816.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61801 | CH-6801 | `EACH_EVENT_IS_A_BUTTON_NAMED_WITH` | Each event is a button named with its title and time, and "schedule overlap" when it has one; each day header opens the day |
| 61802 | CH-6802 | `THE_DETAIL_PANEL_IS_A_POLITE_LIVE` | The detail panel is a polite live region; form errors are tied to their field |
| 61803 | CH-6803 | `CHANGING_THE_PLAYER_FILTER_IS_ANNOUNCED` | Changing the player filter is announced ("Showing 2 players") |
| 61804 | CH-6804 | `NO_AXE_VIOLATIONS_IN_ANY_PREVIEW_VIEW` | No axe violations in any preview view and state, 1280px and 390px. One known exception, listed in the scan: the 7-day week at 390px squeezes overlapping events under 24px until the phone Calendar is designed |
| 61805 | CH-6805 | `A_COMPLETED_MOVE_IS_SAID_ONCE_NEVER` | A completed move is said once, never during a drag: "Practice moved to 4:00 PM, Wednesday 15 October. Undo with Command Z." (Control Z off a Mac; on touch "Undo is in the notice."); a resize "Practice now ends at 6:30 PM."; a clash appended; Undo "Move undone." |
| 61806 | CH-6806 | `MONTH_DRAG_IS_ANNOUNCED_PICKED_UP_FALL` | Month drag is announced: "Picked up Fall qualifier R2, Thursday 16 October. Arrow keys choose a day, Space drops, Escape cancels.", "Over Friday 17 October.", "Fall qualifier R2 moved to Friday 17 October at 8:42 AM.", or "Move cancelled. Fall qualifier R2 stays on Thursday 16 October." |
| 61807 | CH-6840 | `THE_TOURNAMENT_SECTION_IS_SHOWN_OR_HIDDEN` | The tournament section is shown or hidden (Tournament chosen, Track turned on or off): one polite line: "Tournament details shown. 3 rounds." or "Tournament details hidden." |
| 61808 | CH-6841 | `THE_ROUNDS_CHANGE_WITH_THE_DAYS_OR` | The rounds change with the days, or reorder after a day or tee change: one polite line: "3 rounds, Thursday 5 November to Saturday 7 November." or "Rounds reordered. Round 2 is now Friday 6 November at 8:30 AM." |
| 61809 | CH-6842 | `ESCAPE_WHILE_THE_TOURNAMENT_IS_BEING_CREATED` | Escape (or the close button) while the tournament is being created: the editor stays open and says "Still creating the tournament." |
| 61810 | CH-6843 | `A_ROUND_DROPPED_WHERE_IT_WOULD_START` | A round dropped (or moved with Alt and an arrow) where it would start before the round ahead of it, or after the one behind: it snaps back, felt as an error, nothing asked or written. One polite line: "R2 can’t move before R1. Move R1 first." (or "R2 can’t move after R3. Move R3 first.") |
| 61880 | CH-6880 | `PRACTICE_HOURS_DESKTOP_IS_A_TABLE_A` | Practice hours (desktop) is a table: a row header per player, a column a day, “Week” as “20.5 of 20”, Days off; a cell over a limit carries its warning in words, never colour alone, and the warnings row names each bylaw. On the phone each player is a list item with their days as a list |
| 61881 | CH-6881 | `THE_WEEKS_VERDICT_IS_ONE_POLITE_LINE` | The week's verdict is one polite line: “2 players with a warning”, “A team warning” (Division III with no team day off, CH-6383; both join with “·”), “A warning this week” (a player), “Can’t check this week” (no warning, but an event’s hours can’t be read, CH-6381), “Can’t check this week until your season dates are set” (a player: “until your coach sets the season dates”, CH-6384) or “No warnings this week” |

From the shell (P001): 11801 CH-1801, 11802 CH-1802, 11803 CH-1803,
11804 CH-1804, 11805 CH-1805, 11806 CH-1806, 11807 CH-1807, 11808 CH-1808,
11809 CH-1809, 11810 CH-1810, 11811 CH-1811, 11812 CH-1812, 11813 CH-1813,
11814 CH-1814, 11815 CH-1815, 11816 CH-1820, 11817 CH-1821, 11818 CH-1822,
11819 CH-1830, 11820 CH-1831, 11821 CH-1832, 11824 CH-1842, 11825 CH-1816,
11826 CH-1817, 11827 CH-1823, 11828 CH-1824.

## 19 — Responsive layout

Status: DEFINED

At 820px and below Calendar is the phone build (61901): Day with a week strip,
the day's agenda, classes in their slots and the now line; Month as a compact
grid (the arrows walk its days, Page Up and Down and a sideways swipe turn the
month); List; an event opens in a sheet and New event is the full editor as a
sheet. Below a 860px container the desktop reflows without a horizontal page
scroll. The phone Day row's time column grows with Dynamic Type
(`60 × --ch-type-k`) and never wraps a time (CAL-10). The week strip's dots and the day's count are
the team events that are on, as the desk's count is: a cancelled event is still
listed, struck, and the count adds "· N cancelled". A player's List row says
Accept where they still have to accept, as the Day row does (Calendar tab scout,
2026-12-03; Reply until the owner's accept). A coach's Day and List rows end with
how many haven't accepted ("4 not accepted", amber on the event's own day,
tertiary before it) on an event that asks players to accept and would still take
it; it gives way to an Accept, Cancelled, change or Now badge, and is not shown
when the replies read failed (CAL-6, owner pick 2026-12-03). A player's Day row
shows "Accepted" in green as its mark until the event starts, last in the same
order (an older Maybe or Can't make it shows no mark); when the re-read confirms
the accept, Accept and Accepted crossfade on the quick beat (iOS curve) and
the row takes L6's changed wash (`data-ch-saved`, 520 ms), on the viewer's own
row only (CAL-12, owner pick 2026-12-03). On today, a coach's phone Day leads
with a card for the event that is on (else the one starting within 30 minutes,
else one that ended within 2 hours with marks not all saved): its phase, time
and place, the attendance so far and Take attendance, which opens the existing
Attendance panel, silently. It is never for a cancelled event, a class, busy
time, a trip, an all-day event or one with no invitees. Its counts are the
Attendance panel's own read and saves ("12 invited · 3 marked"; "12 invited"
before the panel has read the event); once every mark is saved it quiets to
"12 marked · 11 here" with a plain Attendance key, and after the event it
leaves. The rows below keep theirs; players get no card (CAL-5, owner pick
2026-12-03). The phone Day sets all-day items, and a timed run's whole middle
days, in a band above the times, as iOS Calendar does: one 44px row each with
its type dot, title and "Day 2 of 3" (the run's team days; "All day" for one
day), the same tap to the sheet, not draggable; the timed list below starts at
the first time, and the heading's counts are unchanged (CAL-9, owner pick
2026-12-03, amends D-22). The phone spec is `docs/clubhouse/phone/calendar.md` (approved, D-22);
its differences from the board are Q-67.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 61901 | — | `PHONE_LAYOUT` | At 820px and below Calendar is the phone build, never a shrunken desktop: Day with a week strip, Month and List; an event opens in a sheet and New event is a sheet. State, writes and dialogs are the desktop's. |

From the shell (P001): 11901 PHONE_CHROME.

## 20 — Keyboard / input

Status: DEFINED

On the desktop N opens New event (coach), T goes to today, the arrows step a
day, week or month, and Esc closes the panel; none fires while typing or with a
dialog open (62001). A coach can also press on empty time in the desk's week or
day and drag: a dashed window grows in 15-minute steps with its times, and
letting go opens New event on that day and window (every field and check;
nothing is written until Publish; closing it untouched asks nothing). A press
that doesn't travel is a plain click and opens nothing; Esc cancels mid-drag; a
press on an event, a class or a control is theirs; touch and a player's grid
draw nothing (CAL-8, owner pick 2026-12-03). The arrows are not the page's while a control that uses
them has focus (the View radios, a menu, the jump panel or the people picker),
and a key a control already handled (a popover's Esc) is not also a shortcut.
New event opens on its title field on the desktop; an edit and the phone open on
the heading. The jump panel and the people picker take focus as they open and
hand it back to their button on Esc, Close, Done or a pick. An event opened with
Enter or Space takes focus to its panel's heading, and Esc or Back hands it back
to the event (audit 2026-10-14, A-09 to A-25; calendar-keyboard-focus.test.tsx).
The Find a time band moves a quarter hour with the left and right arrows and an
hour with Shift (read in the code, not tested). The shell's edge swipe and
browser back pop a pushed screen (12001).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 62001 | — | `KEYBOARD_SHORTCUTS` | On the desktop N opens New event (coach), T goes to today, the left and right arrows step a day, week or month (not in the agenda), and Esc closes the open panel. None of them fires while typing in a field or with a dialog open. |

From the shell (P001): 12001 CH-1906, 12002 CH-1907, 12003 CH-1908.

## 21 — Performance

Status: DEFINED

One loader for the whole screen, in three rounds of reads and no request from
the browser at first paint (62101). The browser reads more only for the sections
a person opens (calendar-app links, an event's files, the documents to attach,
attendance), each once per opening. Web vitals are the shell's (12101). Not
measured: layout shift, and the cost of drawing a busy month.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 62101 | — | `LOADER_READS_IN_THREE_ROUNDS` | The server loader reads each table once for the whole screen, in three rounds and never per event or per player: the team's zone, name and roster; then events, class schedules and (for a coach) their busy time together; then every event's replies, one read for each 200 events. A read that fails is flagged and logged, never thrown. |

From the shell (P001): 12101 CH-1954.

## 22 — Analytics

Status: DEFINED

The shell records rage, dead and slow clicks for every page (12201 to 12203).
Calendar adds no events of its own.

From the shell (P001): 12201 CH-1951, 12202 CH-1952, 12203 CH-1953.

## 23 — Logging / observability

Status: DEFINED

Loader reads log through `chLogServer("calendar", <read>)` and are named on the
page; failed writes and sections are reported through `chReport` and each intent
leaves a `chTrail` breadcrumb (62301). Handled failures are low severity and a
crash is high.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 62301 | — | `FAILURES_REPORTED` | A read that fails in the loader is logged through chLogServer("calendar", {read}) and named on the page; a write that fails is reported through chReport under the calendar surface with its action (calendar.saveEvent and the rest), after a chTrail breadcrumb for the intent; a section that cannot load reports under its own surface (calendar.subscribe, calendar.files, calendar.attendance). |

From the shell (P001): 12301 FAILURES_REPORTED.

## 24 — CI / automated test

Status: DEFINED

Every catalog code of kinds 0 to 5 that is not marked preview is forced by a
named test, and every hand contract on this page is named by its Bridge ID in a
test title (62401). The calendar model (weeks, months, lanes, overlaps, open
times) is checked in `logic.test.ts`.

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 62401 | — | `TESTS_NAME_CONTRACTS` | src/clubhouse/__tests__/calendar.test.tsx names in a test title every Calendar catalog code of kinds 0 to 5 that is not marked preview, and every hand contract on this page it proves by its Bridge ID; the calendar model checks are in logic.test.ts. |

From the shell (P001): 12401 TESTS_NAME_CONTRACTS.

## 25 — Helm Bridge action

Status: DEFINED

What the Bridge does with this page (owner decision D4, plan §6): it opens the
page as a dossier, reads the signals the page sends, and builds the page's
context pack for Claude Duet. The rows below are the Bridge's, not the page's,
so they never count as the page's own contract (B11 drift list 8).

| Bridge ID | Code | Name | Meaning |
| --- | --- | --- | --- |
| 62501 | — | `OPEN_IN_BRIDGE` | The Bridge opens P006 Calendar as a dossier (B02): its contract, states, controls, actions and docs, read from the graph this deploy shipped with. |
| 62502 | — | `SIGNAL_THE_BRIDGE_READS` | P006 Calendar's signals (views, actions, outcomes, failures) reach the Bridge through POST /api/ch/signal and are read against the graph (plan §4). |
| 62503 | — | `CONTEXT_PACK` | The Duet desk (B13) builds P006 Calendar's context pack: the contract, the code, what to read, how to reproduce and what done means (plan §9.1). |
