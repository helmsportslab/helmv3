# 2026-12-23 — calendar

## 2026-12-23 — The calendar says what it knows and asks what it doesn't

```text
Design package: none (fixes from the December audits)
PR/commit:      agent/calendar-majors
Contract IDs:   CH-6062, CH-6063, CH-6383 (new); CH-6381, CH-6881 (changed)
Actions:        ACT-P006-LINK-TRIP (new), ACT-P006-PUBLISH-EVENT and ACT-P006-EDIT-EVENT (more fields); CTL-P006-186 to CTL-P006-189 (new)
Data impact:    a new coach-only read of golf_recruits; a trip's event_id is written on the coach's yes; no migration
Held items:     the roster keeps no leave date, so a player who left is marked without the day they left
```

### Changed

- **Who is free** names the days and people that were checked before it says
  everyone is free, and says so when it couldn't read them all.
- **Practices repeat on several days** of the week. A series edit can change the
  type and the players on coming dates; replies already given stay. Dates
  already played keep their players and attendance, also the one a coach opened
  for "This and following". A date open to the whole team stays open when one
  player is added across a series, also when the coach starts from an open date
  already played. When every date to come is open, the coach is told no one was
  added instead of seeing a plain save.
- **Trips** show on travel days outside their event. A trip with no event asks
  once "Is this the trip for this event?" when exactly one tournament is on its
  days (CH-6062).
- **Practice hours** ask once what an untimed practice counts as, show a player
  which events weren't theirs, keep people who left in past weeks, and for
  Division III look for one day off shared by the whole team (CH-6383).
- **Practice hours never say all clear when they couldn't check.** With no
  warning but an event whose hours can't be read, the line says "Can't check
  this week". An event of 12 hours or more says that, not that it has no times
  (CH-6381, CH-6881). The hours file says the same thing in the same words.
- **Prospects' dated next steps** show on the coach's calendar as all-day rows
  that open the prospect. Players never see them and their calendar never asks
  for them.
- **On the phone** the month follows the finger, and a drag stays with the
  finger that started it.
- **The form** gives the date and the two times their own lines, and the round
  form names each time. Titles on a colored plate are light in the phone sheet
  too.
- **Words** in a series, a trip and a tournament go through the same check as
  single events (CH-6063). So do another team's name in Add the field, a score's
  note, and the reason for reopening, suspending or cancelling. A refused word
  leaves the sheet open with what was typed. A team name that was already saved
  is not checked again.

### Why

The calendar said "everyone is free" without having read everyone, dropped a
trip from the days it was needed most, and left untimed practices out of the
hours without asking.

### Verification

- `calendar.test.tsx`, `calendar-trips.test.tsx`, `calendar-prospects.test.tsx`,
  `calendar-drag-touch.test.tsx`, `practice-hours.test.tsx`, and the tests
  beside `screens/calendar/` and `data/`. Each new test failed before its fix.
- No pictures taken; those are the batch branch's.
