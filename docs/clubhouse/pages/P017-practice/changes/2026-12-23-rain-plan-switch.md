# P017 — Changelog

## 2026-12-23 — The rain plan can be used

```text
Design package: rootcause PRAC-C12
PR/commit:      #3207
Contract IDs:   CH-17119
Actions:        switchPracticeVariant (new); publishPracticePlan and
                discardPracticePlanEdits read the layout that is on
Data impact:    none new; calls golf_practice_plan_set_variant, already in the
                database
Held items:     none
```

### Changed

- A plan with a rain layout has "Use the rain plan" on its page, on Up next and
  on On now. One confirm says who hears. On a published plan players get the
  other stops at once and those whose stops changed are told; on a draft nobody
  is told. "Use the dry plan" turns it back.
- While the rain plan is on, the plan page says so, and every part of Practice
  reads it: the stops, the times, Print, Run, Up next, the plan lists, and what
  a publish sends. They read the dry layout before, whichever was on.
- Which stops changed is read by what a player sees (time, place, work), because
  every block of a rain plan has its own id. A rain plan that matches the dry
  one tells nobody, one changed place is told as "Go to Indoor bays at 2:00 PM,
  not Range", and so is the way back. What changed on Republish reads the same.
- Running late and Trim change the layout that is on and leave the other one
  alone.
- With edits not published, the page asks for those first: a switch would send
  them too.
- Discard edits puts back the layout players have before it restores the plan,
  so it never writes one layout over the other.
