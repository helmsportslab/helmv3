# 2026-12-23 — classes

## 2026-12-23 — The import asks before it saves, and Classes says what isn't on the calendar

```text
Design package: none (fixes from the December audits)
PR/commit:      agent/calendar-majors
Contract IDs:   CH-12115, CH-12116 (new)
Actions:        ACT-P012-IMPORT-SCHEDULE (waits for rows with a problem); CTL-P012-068, CTL-P012-069 (new)
Data impact:    a class whose end is before its start is refused by the page's save and by the calendar sync; no migration
Held items:     none
```

### Changed

- **Import review** shows the term and its dates, puts rows with a problem first
  and opens each row in the class form. Import waits until they are fixed
  (CH-12115). A term that is over is asked about, not refused (CH-12116).
- **A class with no time** is saved that way only when the player says "Online
  or arranged".
- **The term is read** from the schedule's heading, not from a season inside a
  course name.
- **Class times** move in 5 minute steps, with the usual lengths one tap away.
- **A class that never reached the calendar** is named on the next visit too.
- **Credits** are a total only when every class has them.
- **Who sees a class** is one sentence, the same in both places, and matches the
  access rule.
- **Home** offers the first term that isn't over and has no dates yet.

### Why

The review called rows "Read clearly" with no end time, or an end before the
start. They were saved, the calendar refused them, and nothing said so after a
reload.

### Verification

- `classes.test.tsx`, `class-awareness.test.tsx`, `term-offer.test.ts`,
  `class-semester-boundaries.test.ts` and `term-form.test.ts`. Each new test
  failed before its fix.
- No pictures taken; those are the batch branch's.
