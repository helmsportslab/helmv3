# P006 — Changelog

## 2026-12-30 — The main screens take the approved design

```text
Design package: Calendar, approved design A (30 Dec 2026), stage 1 of 2
Branch:         claude/calendar-clubhouse
Actions:        ACT-P006-REPLY gains two places; none is removed
Data impact:    none; no migration and no server action changed
```

- Desktop: one green masthead holds the date, the arrows, the tools and the
  view switch, and the grid hangs from it. An hour is 64 points (it was 52).
  The colour key sits under the Day, Week and Month grids; List has none.
- iPhone: a flat green head with the date, the view switch, the week strip and
  one line under it: what needs attention for a coach, what is next for a
  player. The chosen day in the strip is brass.
- Player: a card lists what overlaps and what to accept, soonest first, three
  at a time. Accept is on the row, and on the desktop's next event. The row
  says Accepted, then leaves, and the page reads again. "N to accept" rolls
  (Nick, 30 Dec 2026), never under Reduce Motion.
- Day and Week open at the current time.
- An open event leads with Accept for a player. The coach's side panel has no
  second New event: the one in the masthead stays (CTL-P006-181 retired).
- A player's Subscribe on iPhone is in More, with Practice hours
  (CTL-P006-019 retired).
- List and Practice hours take the same cards, sheets and type.
- iPhone sheets for an open event and Needs attention take the large head.
- A player's rows to accept show the day and time; the place is in the event.
- When the events don't load, iPhone Month keeps its arrows. When the replies
  don't, a player still sees overlaps. A page months away no longer says what
  is next or that nothing is owed on days it never read (player).
- `flight.ts` holds the motion helpers stage 2 builds on. Only `RowFlow` is
  used today.

Left for stage 2: every form, sheet and question, page states, the view and
date transitions, and the faults listed in WIRING.md.
