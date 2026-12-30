# Phone design: Calendar (coach and player)

<!-- clubhouse:release-audit:start -->
## Phone acceptance audit — 2026-10-06

Calendar month/week/day, editor, overlap, busy and subscribe sheets. Check
event sizing and collision layout, keyboard edit flows and Retry inside the
native dialog top layer.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p006-calendar). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Status: approved. The owner's v2 phone board is the spec (D-22): `design/handoff/Coach - Calendar - Mobile.html`, `m-cal.jsx`, `m.css`. It replaces the earlier draft in this file. Built 2026-09-30 as `src/clubhouse/screens/calendar/CalendarPhone.tsx`, inside the desktop `Calendar` container (state, writes and dialogs shared). The iPhone pass is open.

The boards: Day (week strip, agenda with classes), Event detail (conflict and suggested times), Month (competition days marked), New event (class-schedule check).

## Layout

| Board piece | Built as |
| --- | --- |
| Top bar "Calendar" with + | Coach: the tab root (D-66 makes Calendar a coach tab) titled Calendar, with New event. Player: "‹ More" (Calendar opens from More), with Add to calendar app |
| The month and Day, Month, List | `h2` month and a `Segmented`; the desktop's week and day views are the phone's Day, agenda is List |
| Day: week strip, day heading with counts, agenda | `DayView`: the anchor's week (Sun to Sat) with dots, the day's events and class or busy blocks, the now line on today, overlap marks (coach), Now on a live event |
| Event detail sheet | The desktop detail panel (`EventDetail`, `Attendance`, `Overlap`) in a `Modal` sheet: type, facts, overlap with Review (suggested open times), responses, invitees, files, Edit and Attendance (coach), the player's reply |
| Month | `MonthGrid` (`month.tsx`, react-day-picker in Clubhouse markup): dots, competition days dark; a day opens its Day view. The arrows walk the days, Page Up and Down and a sideways swipe turn the month |
| List | The desktop `AgendaView` |
| New event sheet | The desktop `EventEditor` (a sheet on the phone), with its class-schedule check |

## Differences from the board (Q-67)

- **Top bar.** The board draws "‹ More"; D-66 made Calendar a coach tab, so the coach's top bar is the tab root. A player still comes from More.
- **Message invitees** (the event sheet's footer): Messages has no link that starts a group with chosen people, so it isn't built. A one-invitee event could link to that direct thread; left for the Messages owner.
- **New event** is the full desktop editor as a sheet, not the board's compact form: every field and its checks stay (the owner's rule for phone forms, D-33 by analogy).
- **Workout** type: there is none (as on Home, Q-66).

## Player

A player has the same three views and the same sheet with their own permissions: the reply on an event they are invited to,
their own classes, no New event and no editor, and Subscribe in your calendar app offering only My schedule (60801, 60804).

## States

The failed-read notices are the desktop's (CH-6201 to CH-6203, CH-6212). A day with nothing: CH-6308. The list's empty range: CH-6301. The view crashes on its own (CH-6210), the sheet likewise (CH-6211).

## Gestures and haptics

Selection on a day, a view change and opening an event; the sheet drags shut (the shell's CH-1611). Reduced motion turns the press and reveal off.

## Owner amendments, 2026-12-03 (Calendar design options, D-22)

The owner picked these over the approved board; each is built and tested on `agent/calendar-picks`:

- **What needs you this week (CAL-1).** One line under the month, from the desk Summary's source (`attentionOf`):
  "1 overlap · 9 not accepted this week" for a coach, "2 events to accept" for a player; a tap opens the
  Summary's Needs attention list as a sheet. No line when nothing is due; a failed replies read says so (CH-6205).
- **A player opens on Up next (CAL-2).** With no `?view`, `?date` or `?event`, a player lands on List from today, with
  the events they still have to accept at its head, under a quiet "To accept" label, with no deadline line. Any address still wins; a coach keeps Day.
  The page writes `?view` for any other view, so a player's choice survives a reload.
- **All-day band (CAL-9).** All-day items, and a timed run's whole middle days, sit in a band above the day's times,
  one 44px row each with "Day 2 of 3"; the timed list starts at the first time.

The same pass adds, without changing the board's layout: Accept leading the sheet (CAL-4), "N not accepted" on a
coach's rows (CAL-6), Responses grouped Not accepted (with Nudge) then Accepted (CAL-7), the time column's overnight and AM/PM lines (CAL-10), the
device's own time when it is in another zone (CAL-11), an accept landing on its row (CAL-12) and the on-deck card with
Take attendance (CAL-5). `docs/clubhouse/pages/P006-calendar/changes/2026-12-03-cal-*.md` has each. The owner then
replaced the RSVP choice with one Accept across Calendar (`2026-12-03-accept-not-rsvp.md`).

Subscribe in your calendar app (NA-5, owner pick 2026-12-03): in Safari on an iPhone, an iPad or a Mac, a link's row leads with Subscribe, which opens the `webcal:` link so Calendar shows its own Subscribe prompt (no haptic: the prompt is the answer); Copy link moves beside New link and keeps its success tick. Elsewhere, and in the app until a native piece hands webcal links to iOS (Capacitor keeps a link on an allowed host, helmsportslabs.com, inside the WebView), Copy link stays the row's action. An event's peek (NA-6) ends with Add to Calendar after Directions: it opens the event as a calendar file, which Safari shows as iOS's event preview with Add. It is offered on the web only, for an event that is not cancelled, not over, not a class, busy time or trip, and when no feed of the person's was read by a calendar app in the last seven days (that calendar already has it). In the app it is hidden until a build ships the native piece (`calendarEventV1`).
