# P004 — Changelog

## 2026-12-23 — Team Stats says which rounds and players its figures read

```text
Design package: none (root causes STAT-C9 to C14, C22, C24, EAR-C40, EAR-C47; items stats-14 among them)
PR/commit:      agent/stats-team-majors
Contract IDs:   none new; CH-4221 and CH-4208 now also draw on the phone
Actions:        none
Data impact:    two reads added (team tournaments on golf_events, golf_tournament_rounds); no write, no migration
Held items:     none
```

### Changed

- The head gives the window's real dates ("Last 10 · Mar 9 to Oct 5"). It names
  a season only while every round in the window is from that season.
- The coverage line counts players: "From 5 of 7 players. 2 need 3 rounds with
  shots." It divided the rounds of players who already had three by all rounds,
  so rounds that were tracked read as if they were not.
- A women's team reads "the Tour, adjusted for the women's game". The figure is
  the men's Tour table with a fixed adjustment, not LPGA rounds.
- Up next and the event marks also read tournaments that are only on the
  calendar. A calendar entry that is a round of a set-up tournament is left out.
- Best round opens that round. On the phone it pointed at a part of the page
  that only the computer has.
- Phone: "Where the strokes go" follows the pillars, the weakest pillar keeps
  its key figure beside "Biggest gap", and Season bests is on Team scoring. Q-68
  had kept Season bests on desktop; item stats-14 asks for it on the phone.
- Computer: the five pillars go to three, then two, across by the page's own
  width, so an open sidebar no longer squeezes them. Words wrap.
- The loading shape brings its own styles (`stats-ledger.css`).
- The loader takes three steps, not five: everything that needs only the round
  ids starts as soon as the rounds are in. The page's frame is already first on
  screen, from `dashboard/stats/loading.tsx`, so no Suspense was added.
- One word for a round the figures count, "Counted round", in place of
  "countable"; "Strokes gained" in place of "SG / round" on the player page.

### Verification

- `data/__tests__/stats-ledger.test.ts`, `__tests__/stats-ledger-ui.test.tsx`,
  `__tests__/stats-team-reads.test.ts`, `__tests__/strokes-gained.test.tsx`,
  `screens/stats/__tests__/counted-round-words.test.ts`.
- Not checked: the card widths at 1280, 1440 and 1728 in a browser, or an
  iPhone.
