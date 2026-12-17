# Practice — 2026-12-17 — a plan's own time (O-2)

Owner, 17 Dec 2026: "Can you land the migration", then "Yeah" to writing it
as a pull request first.

- "Move the calendar event too" Off now saves. The plan takes the new day and
  time; the calendar event keeps its own. The line under the switch says so:
  "The calendar event keeps its time. Players see the new time on the plan."
- On, for a plan that had its own time: the event moves to the new time and
  the plan follows it again.
- Moving the practice on the calendar (or Run's start nudge) carries a plan's
  own time by the same amount.
- Plan-facing reads show the plan's time: the builder and call sheet, a
  player's plan and Practice page, Practice home rows and Up next, the team
  chat card, publish checks and notices, CoachHelm's plan card and practice
  read. The calendar, the week strip and open practices keep the event's.
- A published version keeps the time players were given (`eventStart` and
  `eventEnd` in its body), so the overrun check compares against it.
- Migration `20261217200000_golf_practice_plan_own_time.sql` is held until it
  is merged, reviewed and applied. Until then Off holds Save with the old line,
  and every plan follows its event.
