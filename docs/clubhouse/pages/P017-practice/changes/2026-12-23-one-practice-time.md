# P017 — Changelog

## 2026-12-23 — One time for a practice everywhere

```text
Design package: rootcause PRAC-C9
PR/commit:      #3207
Contract IDs:   none new
Actions:        none
Data impact:    none; Insights and Calendar now also read the plans' own times
Held items:     none
```

### Changed

- A plan that runs at its own time shows on that day and at that time in every
  part of Practice: the week strip, Up next, the plan lists, Insights and the
  player's week. The strip and Insights used the calendar's day while the rows
  used the plan's.
- Where the two differ, the row and Up next say what the calendar holds: "On the
  calendar: Wed, Nov 18 · 3:00 to 5:00 PM".
- The week's line gives both totals once something is planned: "8 h on the
  calendar this week · 6 h planned". A week with no plans still reads "2 h of
  practice this week".
- The builder shows a plan's own time on a practice that was turned back to all
  day. It said All day.
- Calendar keeps the event at its own time, and the practice's Plan row says
  when the plan runs (P006).

### Known limit

- Insights reads the practices on the calendar in its window. A plan moved into
  that window from a practice outside it is not counted.
