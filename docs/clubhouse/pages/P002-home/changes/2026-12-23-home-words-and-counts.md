# P002 — Changelog

## 2026-12-23 — Home says the right day, counts and next step

```text
Design package: none (root causes C3, C4, C6 to C11, C19 to C21, C26 to C29, C31, C34 to C37, EAR-C89)
PR/commit:      agent/home-data-words
Contract IDs:   CTL-P002-106 (a day of the week card)
Actions:        none
Data impact:    none (one more read of the player's own membership row, for the day they joined)
Held items:     how the week card, a failed card and the desk's "Since you last looked" look: with the Home redesign
```

### Changed

- **Days.** Events and coach asks name the team's day. A practice plan with a
  start time says when it starts, and the plan's names no longer run together.
- **Recent rounds, Your rounds.** The count is of every round on the newest
  day, nine-hole rounds included. The player's card opens their rounds.
- **Scoring.** The verdict says which rounds it read. One round is shown as one
  round, not as an empty card.
- **Up next.** Six faces, then how many more are invited. Two players with the
  same name are two faces. The countdown is in the first drawing.
- **From your coach.** The card names the ask to answer first (an overdue task,
  then the soonest event, the soonest task, the newest post), what it wants and
  by when, and how many more there are. The empty words say what lands there.
- **This week.** On the desk each day opens the calendar's day view on that
  day. On the phone the days are too narrow to press, so the whole card opens
  the calendar and each day is read out. The player's desktop lists the week's
  events, as the coach's does.
- **Since you last looked.** The list stays for the whole visit: a reload no
  longer clears it. Half an hour away is a new visit.
- **Welcome to the team** shows in a player's first seven days on it. After
  that an empty page greets them by the time of day.
- **Failed reads.** Desktop, which lists no schedule changes, no longer says
  they didn't load.
- **Loading.** The outline leaves a card's title blank until it knows whether
  the page is a coach's or a player's.

### Verification

- `src/clubhouse/screens/home/__tests__/home-words-and-days.test.tsx`,
  `scoring-window.test.tsx`, `home-dates.test.ts`, `board-model.test.ts`,
  `player-board.test.tsx`, `src/clubhouse/__tests__/home.test.tsx`,
  `player-home.test.tsx`, `home-day.test.tsx`, `home-change-marks.test.tsx`.
