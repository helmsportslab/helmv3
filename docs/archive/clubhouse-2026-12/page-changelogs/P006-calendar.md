# P006 — Calendar: changelog

## 2026-10-22 — Coach lists show who is injured or away

```text
Design package: none (coach dashboard parity, availability on Home and Calendar)
PR/commit:      claude/coach-parity-availability
Contract IDs:   none
Actions:        none
Data impact:    reads golf_team_members.availability beside the roster the page already reads; no migration
Held items:     none
```

### Changed

- For a coach, the event's Responses/Invited list and the invite picker say
  "Injured" or "Away" beside a name, in tertiary ink. Replies and counts are
  unchanged: a player who is out can still answer or be invited.
- The loader reads `availability` with the team members only for the coach; a
  player's page never carries it (availability is a coach view in v1).

## 2026-10-19 — Type, shape and touch in the page stylesheet

```text
Design package: none (complete-and-elevate plan, lane W4b: type, shape and touch in the page stylesheets)
PR/commit:      lane W4b commits on agent/clubhouse-complete
Contract IDs:   none changed
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (calendar.css)

- The week grid, rail, month and lane cells keep a fixed 12px (their phone
  block says so); the remaining fixed label moves to the text size.
- Radii on the 5, 7, 10, 14, 20 scale (pills and circles stay).
- The busy block and the next-event bar take the hover the other events have; the title year, the kicker and the day headers use tabular numerals.

### Why

- Pixel font sizes did not follow Dynamic Type, radii were off the 5/7/10/14/20 scale, some phone controls were under 44px, some clickable things did not answer a pointer, and the font shorthand had dropped tabular figures from figures that sit in columns.

### Verification

- WebKit (headless) at 390 and 1280, light and dark: Rounds, a round, sign-up, sign-in, Home, a CoachHelm thread and Team Hub looked at after the change; the phone with `--ch-type-scale: 1.4` scales text with no sideways overflow (scrollWidth equals clientWidth). Touch reach was measured with `elementFromPoint` 21px beyond each short control; hover was measured by comparing computed styles under the pointer; figures were measured by computed `font-variant-numeric`. `npm run clubhouse:css`: its two findings are existing shadows in `auth.css` (lines 1809 and 1872).

## 2026-10-19 — In-flight saves are busy; icon buttons have tooltips; attendance marks use the shared segmented control

```text
Design package: none (complete-and-elevate plan, lane W4a: controls behave one way everywhere)
PR/commit:      lane W4a commits on agent/clubhouse-complete
Contract IDs:   none changed
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Save event, Attach, Save attendance and a feed link's confirm are busy
  while they run instead of disabled.
- More, More actions and Remove file show their name on hover and focus.
- A player's attendance marks (Present, Late, No-show) are the shared `Segmented`: the same markup and tones, now with the sliding chip and arrow keys.

### Why

- The same control behaved differently from page to page: a save greyed its button out at 42%, five places drew their own spinner, icon-only buttons had no words on desktop and a scroller gave no sign there was more. They now come from the shared owners (`Button` busy, `Spinner`, `Tooltip`, `use-hscroll`).

### Verification

- Targeted tests for this page and `ui/__tests__/controls-consistency.test.tsx`; the busy ring was captured at 390 and 1280, light and dark, on `/clubhouse-preview/classes` (the same Button owner draws it here); tooltips and edge fades on the messages, roster and CoachHelm previews. Pages other than the one captured were checked in source only.

## 2026-10-18 — Pickers and controls: dates, times, saving

```text
Design package: none (complete-and-elevate plan, lane L2)
PR/commit:      uncommitted (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, L2 pickers and controls)

- The browser's own date and time inputs are gone. The event editor, the blocked-time sheet and Until shows the value as the app writes it ("Thu 15 Oct 2026", "3:30 PM") and opens a month (dates) or a list by the quarter hour (times): a popover under the field on desktop, a bottom sheet on the phone. On desktop the field stays typable ("10/15", "oct 15", "tomorrow", "fri"; "3p", "1530") and says "Try 10/15, oct 15 or tomorrow." when it can't read what was typed. Today carries a dot, the chosen day is the segmented control's lit chip, days outside the range are off, and arrows, PageUp and PageDown, Home and End and Enter work in the grid. The saved value is the same `yyyy-mm-dd` / `HH:mm` string as before.
- Publish, Remove and Cancel event in the event editor stays lit while it works (Button's `busy`: aria-busy and no second press) instead of going unlit like a button that is unavailable.

## 2026-10-18 — Wave 10: one verb for a new event

```text
Design package: none (wave-10 first-run review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   CH-6309
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, wave-10 first run)

- The first run's action (CH-6309) is "New event", the verb Home, the editor
  and the top bar use, not "Create event".

## 2026-10-18 — Wave 7: a player's meetings, replies and clashes

```text
Design package: none (wave-7 player journey review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none (the attendance read is unchanged)
Held items:     works before and after 20261017102000 (HELD.md)
```

### Fixed (2026-10-18, meeting privacy)

- Decision B: a player's Calendar holds a meeting only when they are on its
  invite list (their own attendance row), so a teammate's 1:1 or a captains'
  meeting no longer shows its title or room to everyone. When the attendance
  read fails, D2-8 decides from the counts; when that fails too, no meeting
  is shown (fail closed). The preview player calendar is
  built the same way (no Parent call, no teammate's reply).

### Changed (2026-10-18, player Calendar)

- Phone Day: an event still waiting on the player's reply has a Reply badge,
  "needs your reply" in its label, and an amber dot on its day in the strip
  (`playerReplyNeeded`, the same rule as Needs your reply).
- A player sees their own clashes: the day's panel lists them ("Overlaps
  your ECON 101 class 1:00–2:15 PM") and the event says so with Message
  coach. Moving or keeping it stays the coach's Overlap panel. A class that
  starts after the team event it clashes with is now found too (for coaches
  as well); it was missed before.
- A player's own class is titled "ECON 101", not "Jonah · ECON 101".

## 2026-10-18 — Wave 5: the empty phone day has New event

```text
Design package: none (wave-5 first-use and round-flow review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, empty day)

- Phone Day, a coach's empty day (CH-6308): "Plan something for the team."
  with a New event button, and no "0 events" over it.

## 2026-10-18 — Wave 5: a move is written when its Undo goes

```text
Design package: none (wave-5 feedback review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, move Undo)

- A dragged or Alt+arrow move (CH-6015) is written by its toast's
  `onExpire`, not by a separate 4-second timer: the write happens exactly
  when Undo stops being offered. Hovering, focusing or holding the toast
  pauses both, so Undo can no longer silently do nothing. Leaving the page
  still writes a waiting move at once; an Undo pressed after a move was
  written says "Already saved. Drag it back to undo."

## 2026-10-18 — Wave 4: Dynamic Type for the phone's text

```text
Design package: none (wave-4 Dynamic Type brief)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, Dynamic Type)

- `calendar.css`: the phone's text (day head, events, agenda, now pill,
  event sheet, editor, busy sheet rows, people picker) is set in
  `calc(N * var(--ch-type-k))`, so it follows the iPhone's Text Size up to
  XXL. The phone agenda's time column grows with it (62px at the default
  size), so "10:15 AM" holds one line. The phone text floor follows from 12px
  for labels.
- Left fixed on purpose: the week strip and month grid cells, the RSVP
  count figures, the busy lanes chart and the desktop week, month and
  mini-month grids. At the default size every value is the same pixel.

- An event's peek card (the hover card) sets its kind label ("Tournament")
  in `--ch-type-label-s`. It read `font: var(--ch-type-k)`, a bare length,
  so the label fell back to the inherited 14px/21px, larger than the line
  under it.

### Verification (2026-10-18, Dynamic Type)

- WebKit 390 (Playwright, dev preview, `--ch-type-scale` 1.353): unscaled
  text 67 to 21 on `calendar`, 54 to 20 on `calendar-player`, 89 to 10 in
  the list, 127 to 66 in the editor (the rest are shared controls and the
  kept grids). Scale-1 screenshots are pixel identical to before; no
  horizontal overflow at XXL.
- WebKit 1280: the peek label is 12.5px/1.3 weight 500 (was 14px/21px
  weight 400).

## 2026-10-18 — Wave 3 accessibility: readable ended events, today

```text
Design package: none (wave-3 accessibility review, items 10, 15)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, a11y wave 3)

- An ended event no longer fades as a whole (0.56, with its time at 0.82 on
  top, measured 2.4–3.3:1). It keeps the desaturated fill; a tinted block's
  words go to `--ch-ink-500`, and a filled competition keeps its ivory on the
  green mixed a quarter toward the page (half at night). Hover, focus and
  selection still bring an ended event back. The month's ended chips follow
  the same rule instead of fading to 0.6.
- Phone month: a day's label says "today" (for example "Wed 14 October,
  today: 4 events").

### Verification (2026-10-18, a11y wave 3)

- `npm run test:file` on `calendar.test.tsx`.
- WebKit (Playwright, dev preview, 1280): the weakest ended-event text is
  4.95:1 light and 6.02:1 dark in the week (was 2.4 and 2.62), 4.95:1 and
  7.0:1 in the month (was 3.39 and 3.39). Week and month screenshots, light
  and dark, read the ended events as past.

## 2026-10-18 — Wave 3: the week's day keys take a solid focus ring

```text
Design package: none (wave-3 accessibility review, items 1)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, accessibility: day ring)

- A week day key's focus ring is solid `--ch-border-focus` where it was 45%
  green, and its night override is gone: light 2.15:1 to 7.23:1, dark 2.57:1
  to 7.8:1.

### Verification (2026-10-18, accessibility: day ring)

- WebKit (Playwright, dev preview, 1280 week and 390 month): ring contrast light
  and dark, close-ups checked.

## 2026-10-18 — Wave 3: the title on the shared line

```text
Design package: none (wave-3 design review, items 5)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, page-head line)

- On desktop the page head sits on the shared line: the main takes
  `--ch-page-gutter` (40px) at its sides and `--ch-page-head-top` (34px) above
  the head (tokens.css), and keeps its own max width, so at 1280 and below the
  title holds still between tabs. The week's title has no eyebrow over it, so
  the top adds its 24px; the gutter is 40px where it was 32px.

### Verification (2026-10-18, page-head line)

- WebKit (Playwright, dev preview): every full-head tab title (Home, Hub, Stats,
  Calendar, Settings, Qualifiers, Rounds, Classes, CoachHelm) at y 156 (156.9 on
  Rounds) at 1280 and 1440, and at x 284 at 1280; at 1440 a page narrower than
  the canvas still centres (Home x 320, Settings 340, CoachHelm 290). Loading
  states keep the loaded head line. At 1024 the same line holds where a page's
  narrow layout does not take over (Settings keeps its 16px); at 390 every main
  keeps its phone padding.
- `clubhouse:check`, `typecheck:fast` and eslint pass. `clubhouse:css` exits 1
  on five `shell.css` findings (lines 3743 to 3822) from earlier work, none in
  this change.

## 2026-10-18 — Wave 3: a block's time is never cut

```text
Design package: none (wave-3 design review, items 8)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, block times)

- Week and day grids: a block's time is set in whole parts ("8:00", " AM",
  " – 9:30 AM", " · location") on one line, and a part that doesn't fit
  drops with the parts after it, so a block shows the longest start of its
  time that fits: the range, then "8:00 AM", then "8:00". Shared blocks
  showed a bare "8:00" and narrow ones a cut "9:00 – 10:0…" (`views.tsx`,
  `calendar.css`).
- The start always carries AM or PM, so a range reads "8:00 AM – 9:30 AM";
  the button's name, the peek and the inspector keep "8:00 – 9:30 AM". A
  location shows whole or not at all, never as "· Le…".
- A short block's time keeps its width and its title ellipsizes ("Travel
  bri… 1:30 PM"); the meridiem drops only when the title would be left under
  24px.

### Verification (2026-10-18, block times)

- WebKit at 1280 and 1440, every block in the preview week: no time part
  ends past its block. At 1280 every full-width block shows its range, a
  64px lane "3:30 PM", short blocks "5:30 PM"; at 1440 (95px columns)
  blocks show "8:00 AM", 49px lanes the bare start, short blocks "5:30 PM".
- `npm run test:file` on the eight calendar test files: 201 passed.

## 2026-10-18 — Polish: week bars lift on hover; inbox rows keep their ring

```text
Design package: none (wave-2 interaction review rows 6, 13)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, interaction review)

- Desktop week: tournament, qualifier and travel blocks and the all-day bars
  lift on hover like practice and meeting blocks.
- Needs your reply rows draw their focus ring inside the row, where the
  inbox scroller no longer clips it.

### Verification (2026-10-18, interaction review)

- WebKit (Playwright) checks: focused vs blurred and hovered vs resting
  computed styles and crops, `scratchpad/w2-interact/`.
- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` exits 1 on the five
  existing `shell.css` findings (lines 3742-3821), none in this change.

## 2026-10-18 — Polish: the phone skeleton's eyebrow line

```text
Design package: none (wave-2 states review row 8)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, loading)

- Phone skeleton (CH-6401): the eyebrow's bar sits in its loaded 15.6px line
  (13px type), so the title row lands where it loads (`CalendarSkeleton.tsx`).

### Verification (2026-10-18, loading)

- WebKit (Playwright, dev server, preview fixtures) at 390: the title row at
  119 vs 119 (was 116).
- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint.

## 2026-10-18 — Polish: no-team way out, the itinerary lands on the trip

```text
Design package: none (wave-2 states review rows; no new pattern)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, states review)

- No team (CH-6307): the page empty offers "Open team settings"; a coach goes
  to Team, a player to Golf profile (CH-8302).
- View itinerary links to `/golf/dashboard/team-hub?tab=travel&trip=<id>`.
  It went to `/travel?trip=`, whose Clubhouse redirect (a layout, which can't
  read search params) dropped the trip.
- Phone, events failed (CH-6201): Day keeps its week strip, without event
  counts, and the week arrows, so the page still moves; the notice stands
  where the day's list goes, where the whole view was blank under it.

### Verification (2026-10-18, states review)

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` exits 1 on five
  `shell.css` findings from commit 3730926bb, none in this change.
- WebKit (Playwright, dev preview, 390px): `?state=failed` keeps the 7-day
  strip and both week arrows over CH-6201; Next week moves the day 7 on.

## 2026-10-17 — Polish: editor times on the phone, class lines

```text
Design package: none (polish review rows; no new pattern)
PR/commit:      uncommitted (Clubhouse polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- New event on the phone: the date takes its own line and the two times share
  the one under it; three across left each time 99px and clipped "07:00 AM"
  to "07:00 AV" (`calendar.css`).
- Phone agenda: a class row's second line names only its room; the code was
  already in its title ("Priya · STAT 201", then "STAT 201 · Hanes Hall 120")
  (`CalendarPhone.tsx`).
- Tabular figures come back on 10 rules in `calendar.css` whose `font` shorthand
  reset `.ch-num` (counts, times, scores and facts in rows); display
  numerals keep their proportional figures.

### Verification

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` reports five findings,
  all in `shell.css`, which this change does not touch. The WebKit pass is
  the coordinator's.

## 2026-10-17 — Production's event actions, live updates, linked trips, team replies, the whole window

```text
Design package: none (new menu items and a dialog in the existing patterns; one facts row)
PR/commit:      uncommitted (Calendar and Classes production-parity audit, coordinator follow-up)
Contract IDs:   CH-6016 (60629), CH-6017 (60630), CH-6506 (61105) new; 60104, 60807 wording
Actions:        ACT-P006-RESTORE-EVENT, ACT-P006-DELETE-EVENT, ACT-P006-OPEN-TRIP (new); ACT-P006-REPLY widened
Data impact:    reads golf_travel_itineraries (getItineraryForEvent); realtime on golf_events by team; the window
                read and the replies read are by overlap; the replies read adds notified_at
Held items:     supabase/migrations/20261017102000_golf_event_attendance_players_own_rows.sql (HELD.md), for the
                open-reply count (below)
```

### Added

- Restore event and Delete permanently on a cancelled event's menu (coach), as
  Fairway's event menu offers them. Restore sends `updateGolfEvent` with
  `status: 'confirmed'` (no question: it destroys nothing; CH-6016 when it
  fails). Delete permanently asks first (CH-6506, the warning haptic on the
  red button, D-70), calls `deleteGolfEventPermanently` (the server allows it
  only for a cancelled event or one with no attendance), closes the panel and
  reads again (CH-6017 when it fails). A live event and a player get neither.
- Live updates: one realtime channel on `golf_events` for the team
  (`useCalendarLive`, live.ts), as Fairway's range hook. A change, or a
  reconnect after the feed dropped, re-reads the page (`router.refresh`, one
  read per burst, 800 ms); a dropped feed is reported. Replies are not on the
  feed, as in production.
- The trip linked to an event: "View itinerary" and the destination in the
  facts, to Travel with that trip open (`getItineraryForEvent`, every viewer, as
  Fairway's drawer). Nothing is drawn with no trip or on a failed read
  (reported).
- An event that asks for replies and invites no one is the team's: any player
  may reply ("Open to the whole team"), and Needs your reply asks them, as
  production allows (`golf_event_attendance_insert_self`). The invite list is
  read from the rows the coach's invitation wrote (`notified_at`), so a
  teammate's own reply keeps it open. A meeting with no invitees stays the
  coach's own (D2-8 wins).

### Fixed

- The window read events by their start only, so an event that began before
  the window and ran into it (a ten-day camp, a tournament that began the
  Friday before) was missing from the window's first days. The loader now reads
  every event that overlaps the window (`end_time` on or after its start, or a
  start inside it) and fills each day it covers; the replies read follows the
  same rule. Fairway's read (`page.tsx`) still has the gap; flagged, not
  changed.

### Open question

- Once migration 20261017102000 is applied, the count function cannot tell a
  coach's invitation from a player's own reply, so the first reply to a team
  event closes it to the other players. Recommended default: add an
  `invited_by_coach` count (rows with `notified_at`) to
  `golf_event_attendance_counts` before the migration is applied.

### Verification

- `calendar.test.tsx` (CH-6016, CH-6017, CH-6506, a live event and a player get
  neither) and `calendar-parity.test.tsx` (the feed: channel, filter, one read
  per burst, reconnect, removal, off by default; the linked trip for coach and
  player, none and a failed read; team replies on screen and in the loader; the
  overlap read and the days it fills). No screenshots: not captured.

## 2026-10-17 — Parity with production: events over several days, reply locks

```text
Design package: none (copy only: "From 7:00 AM", "Until 4:30 PM", "Starts … · ends …", "Ends Sun 18 Oct",
                "Replies closed at the deadline the coach set.")
PR/commit:      uncommitted (Calendar and Classes production-parity audit)
Contract IDs:   60104, 60807 (wording)
Actions:        none new; the editor's payload for a timed run over several days
Data impact:    the loader also reads golf_events.rsvp_deadline
Held items:     none
```

### Fixed (2026-10-17)

- A timed event that runs past midnight (a tournament from Friday 7 AM to
  Sunday 4:30 PM, an overnight trip) was drawn on its first day only, ending at
  midnight. Production's calendar puts it on every day it covers
  (`eventDaySpan`), and now so does `loadCalendar`: its start to midnight,
  whole days, then midnight to its end, each entry carrying the run in `span`.
  Each day says its part (From, All day, Until); the panel says when the run
  starts and ends. Production has eight such rows; all eight now land on the
  same days in both (spot check, below).
- Editing such an event from any of its days opens on the run (its first day,
  start, last day and end), where it had opened on the clicked day's part (a
  later day started at 12:00 AM). A save that leaves its days and times alone
  sends no end, so the stored end is kept; one that changes them sends the end
  moved by any clock change between the two days (the server builds the end
  with the start's offset: a run from Saturday 31 October to Monday 2 November
  would otherwise end an hour early). Duplicate publishes the same days and
  times, at the right instants, instead of a "24:00" end the server refuses.
  It never drags (`movable`), its invitees are busy on every day it covers, and
  a week that holds only a later day of it opens on a real start, not midnight
  (`focusHour`).
- A player's reply locks when the server locks it (`lib/calendar/rsvp.ts`, the
  same rule Fairway's drawer shows): an all-day event stays open through its
  day (it had closed at the start of the day, while the server takes replies
  for 24 hours from its UTC midnight), every day of a run locks with the run,
  and a reply deadline (Fairway's editor can set one) closes it and says so.
  One rule (`replyLock`, model.ts) serves the event and Needs your reply, which
  no longer asks a player for a reply the server would refuse.

### Verification (2026-10-17)

- `src/clubhouse/__tests__/calendar-parity.test.tsx` (loader, labels, the
  editor's payload from a later day, Duplicate, the reply locks), and the
  updated 60104 case in `calendar.test.tsx`.
- Read-only spot check of production rows (scratch script, not committed):
  three teams, next 30 days, coach and one player each: identical event-days in
  Clubhouse and Fairway. The eight timed multi-day rows: 8 of 8 on the same
  days (Clubhouse showed one day each before).
- No screenshots: not captured in this pass (VERIFY has no new rows).

## 2026-10-17 — A player's meeting rule reads invite counts

```text
Design package: none (no visible change)
PR/commit:      uncommitted (owner-flagged attendance RLS, docs/clubhouse/STATUS.md)
Contract IDs:   none new (D2-8 unchanged)
Actions:        none
Data impact:    reads golf_event_attendance_counts (held migration 20261017102000)
Held items:     supabase/migrations/20261017102000_golf_event_attendance_players_own_rows.sql (HELD.md)
```

### Changed

- `loadCalendar` (`data/calendar.ts`), player only: D2-8 (a meeting with no
  invitees is the coach's own) asks `golf_event_attendance_counts` how many
  each meeting in the window invites, beside the attendance read (no extra
  round trip). The player's own place and reply still come from their own row.
  Until the migration is applied the rows decide, as before; a failed count is
  logged (`meetingInvites`) and never hides a meeting.

### Why

- Migration 20261017102000 narrows `golf_event_attendance` so a player reads
  only their own row. Without the count, every meeting that invites teammates
  but not this player would have read as having no invitees and disappeared.

### Verification (2026-10-17, 2)

- `npm run test:file -- src/clubhouse/__tests__/attendance-counts.test.ts
  src/clubhouse/__tests__/calendar.test.tsx`. No screenshots: nothing visible
  changed.

## 2026-10-17 — Retry cannot add the same busy time twice; stale VERIFY rows corrected

```text
Design package: none (no visible change)
PR/commit:      uncommitted (owner request "fix whatever needs it")
Contract IDs:   60606 (CH-6006), 60409 (CH-6309)
Actions:        addCoachBlockedTime takes an optional requestId
Data impact:    none (no migration; the id becomes the busy-time row's primary key)
Held items:     none
```

### Fixed (2026-10-17, 2)

- VERIFY's open bug "Retry can create the same event twice when a create's
  answer is lost" was already fixed for events: New event and a repeating
  series have sent a request id that becomes the row's key since C-17. Busy
  time was the last create the toast can retry without one. The sheet now
  makes one id per set of contents and keeps it across Retry, Add again and a
  reopened sheet until an add lands; `addCoachBlockedTime` stores the block
  under it, and a repeat that hits the key answers with the block that landed
  once it reads back as the coach's own with the same title and start (anything
  else keeps the existing failure). Messages are unchanged. Without an id
  (Fairway's availability screen) the add behaves as before.
- VERIFY said the D-71 first-run page was not built; it is (CH-6309,
  2026-09-30). Both rows now name only what is still unverified.

### Verification (2026-10-17, 3)

- Unit tests: `blocked-time-idempotency.test.ts` (server: no second row, a
  mismatched or another coach's id refused) and `calendar.test.tsx` CH-6006
  (client: the same id across Retry and a reopened sheet, a new one for new
  contents or after a landed add). Not run against a database or in a browser.

## 2026-10-16 — The attendance switch takes the shared green chip

The chosen attendance choice is ivory on the shared green chip, whatever it is:
amber ink on green was unreadable, so Late no longer draws its own colour, and
Absent keeps its strike in a lighter line (`calendar.css`, `.ch-in__att`).
Shared detail: docs/clubhouse/CHANGELOG.md.

## 2026-10-14 — Keyboard and focus (runtime audit A-09, A-14, A-23, A-24, A-25)

WebKit audit of the desktop calendar, coach and player:

- A-09: the arrows on the View radios changed the view and also stepped the
  day or week (the page's own arrows answered the same key). The page's
  shortcuts now skip a key a control already used, and arrows inside a radio
  group, menu, grid, list or popover; N and T still work there.
- A-14: New event opens on its title field. An edit keeps the heading first,
  and so does the phone, so the keyboard doesn't rise over the sheet (shared
  `Modal` `initialFocus`, docs/clubhouse/CHANGELOG.md).
- A-23: the jump panel pops in and out on the menu's quick pop (instant with
  reduced motion or Animations off). Esc, Close and a picked day hand focus
  back to the title; an outside click leaves it where it went. Its Esc no
  longer also closes the open event, and a press on the title while it is
  open closes it instead of reopening it.
- A-24: the people picker pops the same way, takes focus into its search as
  it opens, and Esc or Done hand focus back to its button.
- A-25: Enter or Space on an event (week or day block, all-day bar, agenda
  row) moves focus to its panel's heading, and Esc or Back hands it back to
  the event. Read in the code, not re-run in WebKit: the card that appeared
  about 600ms later is the event's focus peek (`PEEK_FOCUS_MS`, ui/Peek.tsx),
  not the panel, which renders in the same commit as the key. Focus moving into
  the panel blurs the event, which puts that peek away; Esc returning focus to
  the event starts its peek again, as a Tab onto it does.

## 2026-10-14 — A finger places the event time on a tap, not as it lands

Simulator audit: a scroll of the New event sheet that began on a free-time lane
moved the event to where the finger landed (7:00 became 9:45), and Close then
asked to discard. A touch now places the time on the lane's click, which iOS
sends only when the finger lifts without scrolling; a mouse still places it on
the press. The phone intro's view switch wraps under larger page text (shared
`.ch-intro__row`, docs/clubhouse/CHANGELOG.md).

## 2026-10-12 — A section root on the phone (no "‹ More")

The phone shell's section strip replaced the tab bar and the More sheet
(docs/clubhouse/phone/section-strip.md). Calendar's phone top bar no longer
draws a "‹ More" back link: its title is a start title (`PhoneTop start`),
which the shell turns into the section switcher. The page's action, where it
has one, is unchanged. Shared change: docs/clubhouse/CHANGELOG.md.

## 2026-10-10 — RSVP only when the coach requires it

Owner: do not always require RSVPs unless the coach explicitly toggles it.

- The editor has a Require RSVP switch under the invite list, off for a new
  event and seeded from the event on edit or Duplicate. It is sent as
  `requiresRsvp` on create, series create and edit; a series edit sends it only
  when the coach changed it (`editRecurringEvent` now accepts it). The receipt
  gains an RSVP row (Required / Not asked).
- Copy follows the switch: the header, footer and Published toast promise a
  notification only when RSVP is on, and the cancel question says no one is
  notified for an event without it (the 2026-10-08 notification gates).
- An event without RSVP shows no reply counts, badges, player reply control,
  Needs attention row, peek count or Nudge; the coach's panel lists it as
  Invited with the player count, and attendance shows Not marked instead of a
  reply. `ChCalEvent.rsvpRequired` carries the flag (null reads as off).
- The first-run line says players reply when you require an RSVP.

## 2026-10-08 — the details panel: a plate for every event type, darker grey text, smooth scroll

Owner review of the column beside the week ("black on ivory", "rough to
scroll"):

- Every panel opens on a lit plate in the colour its block has on the grid, in
  ivory ink: green for practice, forest for competition, slate for a class or
  travel, ink for a meeting or other, champagne for busy time, amber for an
  overlap (`ch-in__plate`, `data-tone`; `inspector.tsx`, `extras.tsx`). A class
  names the course on the plate with its code and the player.
- The secondary and tertiary text tokens are one step darker everywhere in the
  light theme (`--ch-text-secondary` ink-700, `--ch-text-tertiary` ink-600;
  tokens.css); the dark theme gets a step more contrast the same way.
- The panel scrolls with Lenis like the canvas (`usePanelSmoothScroll` in
  `lib/smooth-scroll.ts`): same duration and curve, a trackpad left native, and
  `overscroll-behavior: contain` so its ends don't drag the page behind it.

## 2026-10-08 — the day panel gets colour

Owner review: the panel beside the week (nothing selected) was black text on
ivory. Today is now a lit green plate (the day, the count, the next event on a
translucent chip), what needs attention sits on raised tiles, and each source
carries the colour it has on the grid: green for team events, slate for
classes, champagne for your own busy time. `inspector.tsx` (`Summary`, `Fact`)
and `calendar.css`; the plate's title outranks the canopy's `h2` ink.

## 2026-10-08 — the class block and card; the week in the day's light

Owner review, same session:

- A class block's title is "Class", set apart from the words under it: the
  first player, then "N more" (or "Holden +3" on one line). Nothing is cut
  mid-word.
- The slate deepens with how many are in class (2–3, 4–6, 7 and up; the
  deepest is filled slate with light text), so the full hours read at a glance.
- A press opens the class card (`class-group.tsx`) instead of the generic menu,
  whose rows overlapped on long registrar titles: a slate band with the day,
  the slot and the count, then a row a player (avatar, name, course code in
  slate and the course name). A row opens that class in the inspector.
- The week sits in the global light: a new derived token, `--ch-light-surface`
  (tokens.css, both themes), washes the grid and the pinned days from the sun's
  side.

## 2026-10-08 — players' classes fold into one block per slot

Owner review on a coach whose whole roster's class schedules are in: the Week
and
Day grids drew every class as its own block, cascading up to eight deep into
one-letter slivers that also painted over the pinned day header. Now:

- Classes that start in the same half hour are one block (`groupClasses` in
  `model.ts`); a class alone in its slot joins the group it overlaps most, and
  groups that only brush (half an hour or less) stack at full width.
- The block reads the first player and "N more" (whole words, nothing cut off);
  a press opens the list of every class in it (`ui/Menu`), and picking one opens
  it in the inspector as before. A one-player filter still shows that player's
  classes one by one.
- Classes take the info slate (fill, text, edge and legend dot) instead of ivory
  on ivory; no side stripe. The legend reads "Classes", not "Class · busy".
- The grid isolates its stacking, so no block paints over the pinned days.

Covered in `calendar-premium.test.ts`. Seen in Safari at 1440 on a live coach
account (read only).

## 2026-10-08 — the page opens at its top (P006-B1)

Owner call: the Calendar opens at the top of the page, like every other page.
The Week and Day grids no longer scroll to now on first paint (at 10 PM that
parked the canvas on the empty bottom of the grid). T and Today still bring now,
or the next event, about 30% down; outside 6 AM to 9 PM they bring the next
timed event in view instead of the grid's empty end. `useOpenOnNow` in
`Calendar.tsx`, `focusHour` in `model.ts`; covered in
`calendar-premium.test.ts`.

## 2026-10-08 — phone: Month on react-day-picker

The phone's Month grid (`screens/calendar/month.tsx`, out of
`CalendarPhone.tsx`) is drawn by `react-day-picker` in Clubhouse markup and
classes: the same weeks (Sunday first, whole weeks, four to six rows, the other
months' days lighter), the same dots (a dark one for a competition), today the
green disc and the chosen day the green ring, and a day still opens its Day view
with a selection tick. Dates stay the team-timezone calendar dates: each crosses
into the grid at local noon and comes back by its local fields, so the browser's
zone never moves a day; data loading is unchanged.

New: the grid is an ARIA grid with one day in the tab order, so the arrows walk
the days (and cross into the next or previous month), Page Up and Page Down turn
the month, and Home and End reach the week's ends; inside the grid the arrows no
longer also step the Calendar's month. A sideways swipe across the grid turns
the month, and so does the keyboard inside it, through the Calendar's own step
(`step`, one tick), as its arrow keys still do from outside the grid: a second
turn while the next window loads steps on from the month it is headed to
(60302). A longer jump (Shift with Page Up or Down, a year) goes straight to
that month. Day and List are unchanged. Not verified on a device: the swipe
against WebKit's edge gestures.

## 2026-10-08 — the player peek (P003-C1)

The shared PlayerPeek: for the coach, each attendee row in the event panel peeks
at the player (a hold on the phone, a rest of the pointer on desktop), from the
roster the Calendar already loaded. No new reads.

## 2026-10-08 — premium pass: findings D2, D3, D4, D6

- D2: a week or day block on its own wraps its title to the lines its height
  leaves above the time, up to three (`--ch-ev-lines`, `.ch-ev--wrap`), so "Bus
  to Pine…" reads in full. A block with room for only one line keeps the plain
  cut-off.
- D3: a new event opens on the first two free hours for everyone invited
  (`seedWindow`): after now today, from 9 AM on another day, and on the first
  free window when the day's free time is past. It no longer opens on daily
  practice with the whole team Busy.
- D4: Find a time's proposed band is an outline over a faint wash, and a
  clashing block sits above it in amber, so you can see the clash in the lanes,
  not only in the list.
- D6: Agenda keeps the arrows' place in the toolbar, hidden and inert, so the
  toolbar doesn't shift by about 80px when you switch views.

## 2026-10-08 — premium pass: peek an event (P006-C3)

An event peeks where it is listed, through the shared peek (`ui/Peek.tsx`): a
hold on a phone agenda row, a rest of the pointer (or keyboard focus) on a
desktop week block. The card (`screens/calendar/peek.tsx`) shows kind, title,
day and time, and place; for the coach, how many are going, how many can't, and
who hasn't replied. Its actions are Open; for the coach, Nudge the people who
haven't replied, which opens Messages prefilled with them and a short draft that
the coach sends; and, for a qualifier, tournament or trip with a place,
Directions as a plain Apple Maps link. Classes and busy time don't peek; a block
that is being dragged doesn't either. Not built: answering the invite from the
peek.

## 2026-10-08 — premium pass: daylight on the grid (P006-A1)

The Week and Day grids carry the day's light from the global light's sun at the
team's place (`daylightOn` over `sunTimes`, `useLightPlace`): a night wash
before sunrise and after sunset, a warm band through golden hour, and "Sunset
6:31" on the last column shown. Washes sit on the frame under the events and
never tint an event; dark mode has its own night; print drops them.

## 2026-10-08 — premium pass: drag to reschedule, with Undo (P006-B3)

On desktop a coach picks up one of their events and drops it on another day and
time, in 15-minute detents (a selection tick per detent). The block held steps
back, a dashed ghost shows where it lands, and an invitee's event or class there
lights amber while it is held (`clashesAt`). Alt+↑/↓ on a focused block moves it
15 minutes. A drop shows "Moved to 4:00 PM" with Undo for the done toast's life
(4 s); the move is optimistic and nothing is written until the window closes, so
invitees are notified only once it stands, and an undone move never reaches
anyone. Leaving the page writes a waiting move at once. A failed write puts the
block back (CH-6015); offline nothing is held (CH-1903). Series, multi-day,
all-day, class and busy blocks don't drag (a series still asks "this event or
all" in the editor). Not built: changing length by dragging the bottom edge. The
notification timing needed no server change.

## 2026-10-08 — premium pass: swipe through days and weeks on the phone (P006-B2, D5)

The phone Day view's agenda pages left and right with the phone's own momentum
(scroll-snap, one day a page; `DayPager` in `CalendarPhone.tsx`), with one
selection tick when a page settles (`scrollend`, or the scroll going quiet where
WebKit lacks it). Past Saturday the strip turns to the next week. The
neighbouring days are rendered for the swipe, clipped to the day's height, inert
and hidden from assistive tech; a day outside the loaded window shows only its
heading until its week arrives. A swipe doesn't also slide the agenda (CH-6606
still slides for a tap). ‹ › Previous week and Next week sit at the day
heading's end, the same reach for VoiceOver and the keyboard (D5). They sit
there rather than at the strip's ends so the seven day keys keep their width.

## 2026-10-08 — premium pass: coach-only meetings (D2-8, D7)

A meeting with no invitees is the coach's own (a parent call, a staff meeting):
the Calendar loader leaves it out of a player's payload, and the player's Home
leaves it out of Up next and Today. Only once the invite list has loaded; when
replies fail to load, nothing is hidden. No schema change.

## 2026-10-08 — premium pass: open on now (P006-B1, D1)

The Week and Day grids open with the now line, or the next event when today is
not on show, about 30% down the canvas, on first paint and on T or Today
(`focusHour` in `model.ts`, `useOpenOnNow` in `Calendar.tsx`). Opening is
instant; Today eases unless motion is reduced. Back and Forward keep the place
RouteFrame restored, and stepping a week keeps the canvas where it is.

## 2026-10-08 — dark: Clubhouse at night

Calendar follows GolfHelm's dark theme ("Clubhouse at night"). A tournament or
qualifier block, the month's competition chip and the detail panel's next-up
card keep their filled green with ivory type; practice blocks, agenda times and
lane events take the light text green; the competition dot, the phone's now line
and its competition dots lift to the light green so they hold on the dark
ground; selection, today, travel, the class hatch and the coach's busy hatch are
redrawn as ivory or champagne washes. Light mode is unchanged (every rule is
scoped to `html[data-fw-theme='dark']`).

## 2026-10-08 — phone: Mobile clubhouse pass

Phone Calendar follows the owner's "Mobile clubhouse pass" board (carried from
Coach Home), with no cards:

- the month opens under the engraved double rule in the 31px bold sans, with the
  year and the team's timezone engraved over it and the Day, Month and List
  switch beside it (the serif title is gone);
- the week is flush on the parchment; the chosen day is one green plate that
  glides along the strip to the day you tap, and the day's agenda slides 12px
  the way the day went (CH-6606, instant with reduced motion);
- the day is a section on its own double rule, its events rows on soft seams
  along Home's Today rail (time, a dot in the event's colour, title and place),
  class and busy blocks still hatched, past rows in a lighter ink;
- Month is flush under the weekdays' rule, and List is each day on its double
  rule with rows on seams;
- every row, day and month cell presses with the Ledger tint, never a scale.

The phone route skeleton draws the same shape in the loaded page's geometry (0px
shift at 390, WebKit).

## 2026-10-08 — One notice when several reads fail; the page's own words take curly apostrophes

With more than one read failed (team events, the team's timezone, the roster,
busy time, classes, replies), the calendar says so once above the grid, naming
the parts, with one Try again that reads the page again (the shell's CH-1209).
The grid and the inspector keep only their notice's title where the data would
be. The timezone, roster, busy-time and class notices have no place but the
stack under the toolbar, so they fold into the page's notice rather than repeat
it on the next line. One failed read keeps its own notice and Try again (states
audit b6). Every line the page writes, its toasts included, takes the curly
apostrophe; words a server sends are shown as sent (b8, held by
`copy-apostrophes.test.ts`).

## 2026-10-08 — Whole-page empties: visible on the phone, under the framed head on desktop

The first-run page (CH-6309) and the no-team page (CH-6307) were blank on a
phone: the rule that hides the server-drawn desktop page until the phone view
takes over also caught them (states audit c1). They now carry their own class
and show from first paint. On desktop both open under the page's framed head
("Calendar", no action of its own), like every other page (c4). Empty titles
drop their full stop and take curly apostrophes ("You aren’t on a team yet",
"Nothing on this day").

## 2026-10-08 — Server-action imports follow the golf.ts split

```text
PR/commit:      #2176, agent/phase-7
Design package: none
Contract IDs:   none changed
Data impact:    none
Held items:     none
```

The screen's imports and test mocks now point at the files that own the server
actions (calendar-events.ts and calendar-blocked-time.ts) after `golf.ts`,
`insights.ts` and `admin-data.ts` were split by domain. No behavior change.

## 2026-10-07 — Views settle in; weeks slide

Switching Day, Week, Month and Agenda (Day, Month and List on the phone) settles
the new view in with a 6px rise (base) while the old one fades out (quick),
hidden from assistive tech (CH-6604). Stepping to another day, week or month
slides the grid 12px the way it went (CH-6605). Both are instant with reduced
motion. An agenda row presses with the row press tint. CH-6601 no longer claims
an event shrinks on a press: it lifts on hover and rings when selected. New
test: calendar.test › CH-6605 CH-6604.

## 2026-10-07 — The Ledger: the calendar sits flush on the canvas

On desktop the week, day, month and agenda views lose their card. The grid sits
on the ivory canvas with its own lines in the ledger's rules: soft column and
hour lines, an engraved rule under the all-day row and under the month's
weekdays, and open sides. The agenda's days open on an engraved rule, with
their events as rows on soft seams. The detail panel is a flush column behind
one soft rule that runs the body's full height; on a narrow canvas it stacks
under the view, below a rule. Event chips keep their tint, and the next-event
plate, the overlap notice and the lanes keep their material. The now dot, the
now label and a cascaded event's edge take the canvas tone, and the failed
notice sits flush. The route skeleton draws the same flush shape (the toolbar
with its legend, the week's full height, the panel column), so nothing moves
on load at 1440, 1280 or 1100 (WebKit). The phone is unchanged.

## 2026-10-07 — Narrow cascaded events keep their time

An event stepped in by an overlap can be under 50px wide. Its title wrapped to
two lines, which pushed the time out of a one-hour block and cut the title
through its second line ("Busy · Staf"). Lane events now measure themselves
(`container-type: inline-size`): with under 60px for text, the title keeps one
line and ellipsizes, so the time shows. Wider events still wrap to two lines.
Checked in WebKit at 1440 and 1200: no lane event overflows.

## 2026-10-07 — Overlapping events cascade

Overlapping events in the week and day grids no longer split a column into equal
lanes, which crushed titles into mid-word fragments. They cascade as Apple
Calendar does: each later lane steps right and lies over the earlier ones,
reaching the column's right edge, edged in the sheet's ivory. An event that
starts earlier shows in full above where the next begins. A cascaded title wraps
at word boundaries only, over at most two lines. The phone's month title is set
in the display serif; the desktop's numeric date-range title stays in the sans,
because the serif's 1 reads as l.

## 2026-10-06 — Display type relaxed

The owner found the display type too compact. Display headings on this page
widen (width axis 88 → 96) and the tightest tracking eases to -0.026em, as on
every Clubhouse page. Layout and content are unchanged.

## 2026-10-06 — Short-screen popup and hover verification

Full-page WebKit Axe checks pass with either date/people popover open and with
both closed at 1280×400. The date-button year now uses secondary text so its
hover background retains adequate contrast. The prior target-size warnings
disappeared once the people popover fit inside the viewport.

## 2026-10-06 — Popovers fit short desktop viewports

```text
PR/commit:      #2155, codex/clubhouse-smoothness-audit
Design package: approved date-jump and people popover layouts
Contract IDs:   existing calendar picker and shell overlay contracts
Data impact:    none; client placement and overflow only
Held items:     physical Safari/iPhone acceptance
```

Date-jump and people popovers choose available space beside their anchors,
clamp horizontally and scroll within the viewport. At 1280×400 they previously
ended at y=416/694; both now end at y=392. Their scoped axe scans are clean.
The event action menu also receives clicks inside its native dialog top layer.
See [popup evidence](../../../clubhouse/POPUP_AUDIT.md).

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Whole-app release audit

Reconciled page purpose, design acceptance, contract status, wiring and
verification against the current flagged implementation. Indexed 21 mapped
actions and 12 overlay/control call sites in the [all-page
audit](../../../clubhouse/ALL_PAGE_AUDIT.md#p006-calendar). Approved handoffs and contract
IDs are preserved; runtime gaps stay explicit.
<!-- clubhouse:release-audit:end -->

Newest first. Earlier history is in `docs/clubhouse/PROGRESS.md` (verification
log and decisions).

## 2026-10-06 — ESLint 10 cleanup in the calendar loader

```text
PR/commit:      #2146 (agent/deps-lint-tooling)
Design package: none
Contract IDs:   none changed
Actions:        none
Data impact:    none
Held items:     none
```

`loadCalendar` declares the parsed busy-block recurrence rule with its type
instead of a `null` initializer that was always overwritten before use
(ESLint 10 `no-useless-assignment`). No visible change and no behavior change:
the try/catch still assigns or skips the block exactly as before.

## 2026-10-01 — Readable agenda cards on mobile Safari

```text
PR/commit:      codex/clubhouse-design-fidelity (working tree)
Design package: Coach home dashboard redesign (6), mobile boards
Contract IDs:   none changed
Actions:        none
Data impact:    none; layout and material only
Held items:     real iPhone Safari device verification
```

Calendar event titles and locations now wrap instead of cutting off on one line,
with 16px titles, 14px detail, taller rows and 8px spacing. The date/count
header wraps safely on narrow phones. Upcoming event cards use the shared
layered sheet surface; past events and busy blocks keep their distinct
treatment.

Verified in Playwright WebKit with iPhone 13 emulation at 375, 390 and 430px:
the document stays within the viewport and Instrument Sans is loaded. Before and
after captures at 390px are logged in VERIFY.md. This verifies layout, not
physical iPhone scrolling performance or live database data.

## 2026-10-01 — Aesthetic audit: events that share a column wrap their title

```text
PR/commit:      agent/swap-audit (#2111): 2b0486765
Design package: none (owner's aesthetic audit guide, 2026-10-01)
Contract IDs:   none new
Actions:        none
Data impact:    none; visual only
Held items:     none
```

- **Issue.** In the week view a three-way overlap leaves 29px of text, and the
  one-line title showed "Sh..." and "Te..." (15 labels under half visible at
  1440). The audience coins' initials ran under the next coin (26px coins, 8px
  overlap).
- **Fix.** `views.tsx` marks a block that shares its column (`ch-ev--lane`) and
  gives it the start time only; `calendar.css`: that block has 5px padding and
  wraps its title to three lines, a short one keeps its row and drops the time
  (the range stays in the button's name and the side panel); the audience stack
  overlaps 5px. Under half visible: 15 to 4.
- **Not done, on purpose.** An overlap of four or more events is still narrow; a
  cascade layout is a redesign.
- **Contrast pass (`d4367ee`).** The unselected labels of the view switcher were
  4.1:1 on the well (shared `.ch-seg__b`, secondary ink now); the time on a
  class or busy block faded to 3.6:1 and 4.0:1 and keeps its own color (5.2:1,
  6.0:1). Past rows stay faded (0.55, 2.3:1 to 3.6:1): Q-152.
- **Verification.** Before and after at 375, 390, 430 and 1440, coach and
  player. `calendar.test.tsx` 83 of 83.

## 2026-10-01 — Page pass: the week stays on screen while the next one loads

PAGE_PERFORMANCE.md rules 4, 8 and 11. The audit found every failed read
already has its notice; empty copy only draws on loaded data.

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none
Contract IDs:   none new (CH-6010, CH-6401 unchanged)
Actions:        respondToEvent (unchanged)
Data impact:    none
Held items:     none
```

- **No blank phone page while busy.** The phone skeleton's rule hid every
  child of a busy `.ch-cal`. The live page is busy during a step outside the
  loaded window, or a Try again, so a phone went blank until the payload
  landed. The rules now target `.ch-cal--skel` only; the live page dims.
- **Quick steps.** A second Next or Previous tap before the new window lands
  steps on from where the first was headed, so the last choice wins. The
  title keeps labelling the week on screen until then.
- **Honest reply.** A player's RSVP that never reached the server (the send
  threw) goes back to the last confirmed reply. Before, it stayed showing as
  sent.
- **Left as is:** the player filter lives in component state and is lost on
  Back (view and date are in the URL).

## 2026-10-01 — A repeating event keeps its time across a clock change (CAL-05)

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none
Contract IDs:   none new
Actions:        calendar create and series edit (unchanged calls; the editor now also sends the IANA zone)
Data impact:    none to existing rows; new series rows store each occurrence's own offset
Held items:     none
```

- **Issue.** A series took one UTC offset at save time, so every occurrence
  after the 1 Nov change landed an hour off (3 PM became 2 PM).
- **Fix.** With the series' zone, each occurrence (and each one a rule change
  appends) takes that zone's offset on its own date. Without one, the single
  offset applies as before. Existing series are not rewritten.
- **Checked.** `recurring-events.test.ts` CAL-05 (Chicago, 22 Oct to 5 Nov);
  calendar suites 158 tests.

## 2026-10-01 — Only invited players are notified about a new event (Q-108)

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none (the editor already says "Attendees will be notified")
Contract IDs:   none new
Actions:        calendar create (unchanged call)
Data impact:    none; createGolfEvent's after() fan-out (bell, email, push) reads only the invited, active players
Held items:     none
```

- **Issue.** Creating an event told every active player on the team, invited
  or not, while the editor promised only attendees would hear.
- **Fix.** The fan-out reaches only the invited players still on the active
  roster; an event with no invitees notifies nobody (owner, 2026-10-01).
- **Checked.** `golf-events.test.ts` 24/24, including the no-invitee and
  one-invitee cases.

## 2026-10-01 — A calendar link can be replaced or removed (swap audit §14 D3)

```text
PR/commit:      agent/swap-audit (#2111): 40419c193, 279d7ed6f
Design package: none (sheet rows in the existing Add to calendar app grammar)
Contract IDs:   CH-6013, CH-6014, CH-6504, CH-6505
Actions:        calendar.regenerateFeed, calendar.removeFeed
Data impact:    reuses regenerateCalendarFeed and deleteCalendarFeed; no schema change
Held items:     none
```

- **Issue.** The feed URL is a bearer link, and Clubhouse could only read and
  create one: a leaked link could not be rotated or revoked.
- **Fix.** New link and Remove under each link, each asking first and saying
  the current link stops working. A failed replacement re-reads the links and
  offers no Retry (the server deletes the old link first).
- **Checked.** `calendar-feed-manage.test.tsx`; calendar suites green.

## 2026-09-30 — Duplicate, Print and the jump panel's Close (Clickables gaps 9, 15, 21); Compare schedules on a class (Clickables gap 17)

```text
PR/commit:      agent/clubhouse
Data impact:    none
```

### Duplicate, Print and the jump panel's Close (Clickables gaps 9, 15, 21)

- **Issue.** The board draws Duplicate, Print and a Close on the jump panel;
  none existed.
- **Fix.** Event actions › Duplicate (coach) opens New event seeded from the
  event and publishes a new one; More › Print week (day, month or agenda by
  view) prints the view with the shell dropped; the jump panel has its own
  Close.
- **Checked.** calendar 74/74, 5 of 5 mutations caught.

### Compare schedules on a class (Clickables gap 17)

- **Issue.** A coach looking at a player's class had no way to set it against
  the team's schedule.
- **Fix.** A class's detail ends with Compare schedules: New event on the
  class's day with only its player invited, so Find a time compares the two.
- **Checked.** calendar 75/75, the mutation caught.

## 2026-09-30 — The editor keeps what was typed through a page re-read

```text
PR/commit:      agent/clubhouse
Contract IDs:   none new (60103's editor)
Data impact:    none
```

### Fixed (with a test that fails without the fix)

- **A re-read wiped the editor.** The editor seeded its fields whenever the team
  list changed identity, and every page re-read brings it in a new array. A
  refresh that landed while the editor was open (one still in flight from
  deleting busy time, or a Retry elsewhere) cleared the title and reset the
  type. It now seeds once per opening.

## 2026-09-30 — The first-run page (D-71, CH-6309)

```text
Design package: design/handoff/ v2 (gh-states EMPTY.calendar)
PR/commit:      agent/clubhouse (1f51b49c1; renumbered from CH-6308, which the phone Day view already owned)
Contract IDs:   60409 (CH-6309)
Actions:        none new (Create event opens the existing editor)
Data impact:    one read added: a coach's head count of the team's events, in the same round as the window's events
Held items:     none
```

### Added (2026-09-30)

- `CalendarFirstRun`: a coach whose team has never scheduled anything gets the
  v2 page empty state and Create event instead of an empty month. Once anything
  exists, an empty range keeps CH-6301. A player never gets it, and neither does
  a count that failed or an events read that failed.

### Fixed (2026-09-30)

- The first-run row reused CH-6308, the phone Day view's empty day;
  `clubhouse:check` reported the code catalogued twice. It is CH-6309 now, with
  its own Bridge ID.

## 2026-09-30 — V2 page docs and contracts, proven by tests; Retry finishes the job; a player's data trimmed

```text
Design package: design/handoff/ v2 (Coach - Calendar.html, Coach - Calendar - Mobile.html)
PR/commit:      agent/clubhouse (this change)
Contract IDs:   60101 to 62401 (85 on this page: 55 from the catalog, 30 new behaviour contracts without a code; 29 implemented,
                60806 reserved)
Actions:        21 (ACT-P006-*)
Data impact:    none
Held items:     none
```

### Changed (2026-09-30)

- The six page docs, the manifest's 21 actions, and the 30 behaviour contracts
  (the address, the seeds, the team's zone, the loaded window, offline file
  removal, the role gates, success, the two warnings, kept state, the two
  optimistic changes, Retry and Try again, the checked time, the phone layout,
  the keys, the loader's rounds, failures reported and the tests).
- The catalog: CH-6305 now names its test; CH-6009 says the Undo may also throw,
  and what it says offline.

### Fixed (2026-09-30, 2)

- The toast's Retry now finishes the job. Seven writes did their follow-up in
  the button's handler after `await action.run()`, so a Retry that landed sent
  the write and left the page as it was: publishing or saving an event (the
  editor stayed open, the panel and the grid did not update), cancelling an
  event, creating a calendar-app link (Create link stayed, and pressing it again
  made a second link), removing busy time, adding busy time (pressing Add again
  made a duplicate), attaching a file, and a player's reply (the choice went
  back to what it was and the page did not re-read). Each follow-up now lives
  inside the action passed to `useAction`, guarded by `normalise(res).success`
  (61401). The reply keeps the last confirmed answer in a ref, because the Retry
  runs an earlier render's action.
- A player's browser was sent every invitee's id and reply for every event,
  though the screen never showed them (the database lets a team player read them
  anyway). The loader now sends a player only their own place on each invite
  list and their own reply (60803).
- Add to calendar app offered a player a Team schedule link that the server
  refuses ("Only coaches can create team feeds"), a button that could only fail.
  A player is now offered only My schedule (60804).
- Undo on a removed file did not catch a thrown error (no toast, nothing
  reported) and tried to send while offline. It now reports, says "Couldn't put
  … back" (CH-6009), and sends nothing offline (60701).
- The Cancel event question promised "Replies and attendance are kept, and the
  event stays on the calendar marked cancelled" for a series too, but This and
  following and All in series call `deleteRecurringEvent`, which deletes the
  events and their replies and attendance. The question now says what those
  scopes do (61101).
- `?date=2026-02-30` was accepted and rolled forward; the loader now takes only
  a real date (60102).
- The loader read a coach's busy time after the replies, a fourth round for no
  reason; it now reads it with the events (62101).

### Why (2026-09-30)

- D-62 and D-69: every page answers all 25 categories and proves each behaviour
  by a test that names it. The Retry class of bug was found on Qualifiers the
  same day (Retry re-ran only the write).

### Verification (2026-09-30)

- `npx vitest run src/clubhouse/__tests__/calendar.test.tsx` 67/67; `npm run -s
  typecheck:fast` exit 0; eslint exit 0.
- Mutation-checked: 37 changes to the guarded code, all caught (VERIFY.md).

### Found, not fixed

- Shell, not this page: the toasts sit outside a native modal dialog, which a
  browser makes inert, so a Retry (and the announcement of an error toast)
  raised by a failure inside a dialog is probably not reachable until the dialog
  closes. Not verified in a browser; the jsdom tests do not see it. It affects
  every page's Retry.
- A create whose answer is lost on the way back can be created twice by Retry
  (no idempotency key on `createGolfEvent`, `addCoachBlockedTime` or
  `createCalendarFeed`).
- The editor sets its fields again whenever the page re-reads while it is open.
  Not reproduced. (Reproduced and fixed since, above.)
- Cancelling a series by scope deletes the events (with their replies and
  attendance) instead of soft-cancelling them as one event does; whether it
  should soft-cancel is the owner's call. Editing or cancelling a series by
  scope is limited to the coach who created it (`Not authorized` for a second
  coach), though the screen offers the scopes to every coach.
- Attendance's Retry sends every changed mark again, including those that had
  saved; harmless, each is an upsert.
- `getAttendanceReport` and the attendance select policy let an active team
  player read a whole event's attendance; the Clubhouse never asks for it for a
  player.
- The v2 first-run page empty state for a team that has never scheduled anything
  (D-71) is not built. (Built since: CH-6309, above.)

## 2026-09-30 — V2 phone build

- `CalendarPhone` on the owner's v2 phone board (Day, Month, List, the event in
  a sheet, New event as a sheet); the container, its writes and its dialogs are
  shared with the desktop. New catalog row CH-6308. Gaps in Q-67.

## 2026-09-30 — `?new=1&type=`

- The editor opens on a type named in the address, for the phone Home's quick
  chips.

## 2026-09-29 — Desktop build

- Desktop Calendar on the existing server actions (week, day, month and agenda;
  the panel; the editor with Find a time; attendance; busy time; files;
  calendar-app links; the player's view) and the state catalog (CH-60xx to
  CH-68xx).
