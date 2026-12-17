# P011 — Changelog

## 2026-12-17 — Rounds: Team rounds as event boards with a player filter (RD-004)

```text
Design package: RD-004 Team rounds, build package (https://claude.ai/artifact/W1BqN5FfvWbyoVGT9e63Zw), option A
PR/commit:      claude/rd-004-team-rounds
Contract IDs:   CH-11925 to CH-11934 (new); CH-11809
Actions:        CTL-P011-178 to CTL-P011-181, CTL-P011-187 to CTL-P011-190 (new)
Data impact:    none (loadTeamRounds adds fields, never renames; qualifier_id joins the rounds query; no migration)
Held items:     none
```

### Changed

- `screens/rounds/TeamRounds.tsx`, `EventBoard.tsx`, `PlayerForm.tsx`, `PlayersRail.tsx`, `LiveEventCard.tsx`,
  `team-motion.ts`, `styles/rounds.css` (`.ch-trb-`): Events, Practice and All tabs replace By month and By player; one
  leaderboard per tournament or qualifier, newest first, the latest on the green; a player filter (Select on the phone, the
  Players rail on desktop, `?player=`) with a form card, that player's four figures and a polite announcement.
- The live round takes the feature slot as its own green card (`LiveEventCard`) instead of the shared Live now band: kicker
  with the pulsing dot, type pill, event name, course and player count, a row per player, and the foot. A failed live read
  still says so (CH-2222, CH-16604).
- `data/team-events.ts`, `data/team-rounds.ts`, `data/team-rounds-shape.ts`: the season's events are built on the server.
- States and skeletons for every state of the design page; dark contrast; haptics once per pick.
- Motion: a named exception to the no-stagger and no-count-up rules on this page only (DESIGN_RULES, the ninth), one 180 ms
  fade under Reduce Motion.

### Why

- Team rounds listed rounds by month and could not answer "how did the team do at the Fall Finale" or "how is Theo
  playing". Events and a per-player view are what a coach reads here (RD-004).

### Verification

- `team-rounds-*.test.tsx`, `team-events.test.ts`, `event-board.test.tsx`, `motion-gate.test.ts`; Playwright Chromium at 390 and
  1440 on the preview fixtures (`/clubhouse-preview/team-rounds`, states loaded, player and live), filed with
  `clubhouse:shots` and listed in VERIFY.md.
- The live card was compared with the design page's live pictures; the figures row of the picture differs (it shows a 2x2
  grid and other numbers from the harness), which is not part of the live card.
