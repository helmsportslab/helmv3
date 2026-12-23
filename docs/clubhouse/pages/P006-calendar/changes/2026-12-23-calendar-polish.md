# 2026-12-23 — calendar

## 2026-12-23 — Calendar polish: times, replies, practice hours

```text
Design package: none (fixes from the December audits)
PR/commit:      #3156
Contract IDs:   CH-6384 (new); CH-6001, CH-6881 (changed)
Actions:        no new action; CTL-P006-190 to CTL-P006-197 (new)
Data impact:    practice hours read the season's tournaments for a coach with no season dates; an event with no end keeps none; no migration
Held items:     the fit of the round form's date line on a phone wasn't measured (no browser on the build machine)
```

### Changed

- **The event form** keeps a typed time as typed, lets an all-day event end on a
  later day, and Find a time covers 6 AM to 9 PM. The calendar link says what it
  holds.
- **The event panel** says who, when and where, and every overlap is listed.
- **On the phone** the day has its own arrows, opening an event is silent, and a
  drag eases home.
- **The month** marks days in the week view's colors. The round form's date, tee
  time and end each keep their line.
- **A coach's busy time** can be edited, not only deleted and made again.
- **Practice hours** split what is done from what is planned, so a warning comes
  while the plan can still change. The title gives the week's first and last
  day.
- **A Division I or II team with no season dates** is asked for them (CH-6384),
  and no week passes until they are set, because the limit outside the season is
  lower.
- **An event with no end time** says only its start. It draws as an hour, sends
  no end until the coach picks one, and adds no practice hours.
- **Taking a player off an event** gives two saves: Save, and Save and tell,
  which puts one notice in that player's Bell. A series is one notice, not one
  for each date.
- **A new series** that asks for replies tells only the players picked, and no
  one when none were.
- **Replies** to an event a coach picked players for are for those players only.
- **The place** of a tournament, qualifier or trip opens Maps. A room on campus
  stays text.

### Verification

Tests written first for each fix. No picture or phone check on the build
machine.
