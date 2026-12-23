# P017 — Changelog

## 2026-12-23 — Plan an all-day practice from New plan, and the drill search stays

```text
Design package: none (Practice major issues)
PR/commit:      agent/practice-majors
Contract IDs:   PRAC-C2, PRAC-C26, CH-13181, CH-17110
Actions:        createPracticePlan takes `on.times`
Data impact:    New plan can set an all-day practice's start and end; no migration
Held items:     none
```

### Changed

- New plan can plan an all-day practice. It asks for the start and end right
  there, and puts them on the calendar with the plan. The day and place stay as
  the calendar has them. Times another coach gave it meanwhile are never replaced.
- When the times save but the plan doesn't, the sheet says so, and trying again
  makes only the plan.
- An all-day entry over several days still can't be picked. Its line says to set
  its times on the calendar.
- The drill search and the picked area stay when a coach opens a drill and comes
  back.
