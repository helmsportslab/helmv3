# P011 — Changelog

## 2026-12-17 — Rounds: Team rounds as event boards with a player filter (RD-004)

```text
Design package: RD-004 Team rounds, build package
(https://claude.ai/artifact/W1BqN5FfvWbyoVGT9e63Zw), option A PR/commit:
claude/rd-004-team-rounds Contract IDs:   CH-11925 to CH-11934 (new); CH-11809
Actions:        CTL-P011-178 to CTL-P011-181, CTL-P011-187, CTL-P011-190 to
CTL-P011-193 (new); CTL-P011-188 and -189 (the Players rail rows) retired Data
impact:    none (loadTeamRounds adds fields, never renames; qualifier_id joins
the rounds query; no migration) Held items:     none
```

### Changed

- `screens/rounds/TeamRounds.tsx`, `EventBoard.tsx`, `PlayerForm.tsx`,
  `LiveEventCard.tsx`, `team-motion.ts`, `styles/rounds.css` (`.ch-trb-`):
  Events, Practice and All tabs replace By month and By player; one leaderboard
  per tournament or qualifier, newest first, the latest on the green; a player
  filter (the Select in the tools row, `?player=`; no Players rail) with a form
  card, that player's four figures and a polite announcement.
- The live round takes the feature slot as its own green card (`LiveEventCard`)
  instead of the shared Live now band: kicker with the pulsing dot, type pill,
  event name, course and player count, a row per player, and the foot. A failed
  live read still says so (CH-2222, CH-16604).
- `data/team-events.ts`, `data/team-rounds.ts`, `data/team-rounds-shape.ts`: the
  season's events are built on the server.
- States and skeletons for every state of the design page; dark contrast;
  haptics once per pick.
- Picture over package (Nick's decision): the layout follows the design
  pictures. Desktop: the latest event's card with Practice beside it, other
  events two across, no rail, no extra figures card. Practice is by day and sits
  after the boards on the phone. The full list of switched spots (old to new) is
  in the PR description.
- Motion: a named exception to the no-stagger and no-count-up rules on this page
  only (DESIGN_RULES, the ninth), one 180 ms fade under Reduce Motion.

### Why

- Team rounds listed rounds by month and could not answer "how did the team do
  at the Fall Finale" or "how is Theo playing". Events and a per-player view are
  what a coach reads here (RD-004).

### Verification

- `team-rounds-*.test.tsx`, `team-events.test.ts`, `event-board.test.tsx`,
  `motion-gate.test.ts`; Playwright Chromium at 390 and 1440 on the preview
  fixtures (`/clubhouse-preview/team-rounds`, states loaded, player and live),
  filed with `clubhouse:shots` and listed in VERIFY.md.
- Compared with the design pictures at 390 and 1440 (loaded, live, stale,
  empty); preview fixtures carry the picture's sample numbers (117 rounds, 26
  practice, 9 players, average 75.6, low 67 Theo Oct 21).
