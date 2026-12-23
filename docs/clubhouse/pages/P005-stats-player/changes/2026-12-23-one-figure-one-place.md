# P005 — Changelog

## 2026-12-23 — Each figure once, and a card with nothing in it says why

```text
Design package: none (root causes STAT-C27, C31 to C34, C42, C44, REC-C20, EAR-C59, EAR-C82, EAR-C83; items stats-23, 24, 26, 27, 28, 40, new-stats-3, 5, 6 among them)
PR/commit:      agent/stats-polish
Contract IDs:   none
Actions:        none
Data impact:    one read added, only when the page is opened from Roster (the last ten rounds, the same read Roster makes); no write, no migration
Held items:     none
```

### Changed

- Opened from Roster, the page also shows the strokes gained figure Roster
  showed, with the rounds it covers. The two pages use different windows, and
  the figure seemed to change between them.
- Off the tee: the bar's parts add up to 100 and its fairway part is the same
  number as the headline. Drives with no side recorded are a part of their own.
- A card with no figures gives one line on what fills it. The empty rails and
  the empty strip are not drawn.
- Captions give the yardage the figures use, for approaches and around the
  green. The words and the figures read the same constants.
- The scoring chart fades from one window to the next. It is written once for each
  window, where it redrew on every frame.
- The team card's bars print the score against par at their ends.
- The window switch keeps 8px above and below when it sticks under the bar.
- "Set a goal" and the heading under it are 16px apart.
- The rails say which mark is the Tour and which end is the newest round.
- One tab stop on each summary card.
- The first page drawn on the phone matches the server's, so the marks that hid a
  difference are gone. Large text takes effect right after.

### Verification

- `__tests__/roster-sg-on-stats.test.ts` (data), `lib/__tests__/shares.test.ts`,
  `screens/stats/__tests__/shot-rules.test.ts`, `player-cards-clean.test.tsx`,
  `player-back.test.tsx`, `range-change.test.ts`, `team-par-bars`,
  `window-switch-rest-gap`, `__tests__/stats-filter-ui.test.tsx`.
- Not checked: a browser or an iPhone.
