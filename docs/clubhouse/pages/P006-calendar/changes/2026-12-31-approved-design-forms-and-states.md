# P006 — Changelog

## 2026-12-31 — Forms, page states and movement take the approved design

```text
Design package: Calendar, approved design A (30 Dec 2026), stage 2 of 2
Branch:         claude/calendar-clubhouse
Actions:        none added or removed; "N more" in Month opens its day
Data impact:    none; no migration and no server action changed
```

- Every form, sheet and question has one shape: large head, cards of fields, a
  foot with the main button last. A form with changes asks before it closes.
- A failed save is said inside its form, which keeps what was typed. A late
  answer never closes, clears or fills the form opened after it.
- Desktop: the open event stands over the week on the side away from its
  block. Names come first in a block, and two overlapping events lean over
  each other. The view switch on the masthead is the dark one.
- Month: names take up to three lines and never end in dots, a press opens the
  event pressed, a run opens from any of its days, and "N more" opens its day.
- List and Day name what an event overlaps, in one look, under its words.
- Loading pages take the shape of the page to come, by view and role. Empty,
  failed, first-run and no-team pages follow the design. When part of the page
  failed, Day and Week open at the top, where the page says so.
- Views and dates slide the way they went; Reduce Motion swaps them.
- Largest text: a row's tag goes under its name on a narrow iPhone, so a name
  is never cut to one letter a line.

Two things wait for Nick's pick, and come out on their own: Accept on a
player's rows outside the event, and Day and Week opening at the current time.
The pull request holds the steps.
