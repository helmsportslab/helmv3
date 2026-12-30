# CoachHelm — 2026-12-23 — Tour numbers, driver and approach reads, drills, Ask

- **One copy of the Tour's numbers (CH-C31).** A read's sentence, its cost and
  its bar take the same figure. Four copies in the code had stayed behind when
  the table changed in November. The nightly refresh now reports any difference.
- **Approach reads (CH-C52)** say how many feet are left beside the Tour's own
  feet, over the same shots the cost uses. Lay-ups on par 5s are out. The Tour
  has no matching figure for women's teams, so they get no approach read yet.
- **Driver reads (CH-C51)** compare driver with other tee shots on holes of the
  same par and similar length, first ball only, at least 20 of each, in strokes.
  When it is close, nothing is written.
- **A weakness costs something (CH-C32).** A player level with the Tour, an even
  putting split, and a low side no worse than teammates' are no longer saved as
  weaknesses.
- **Drills (CH-C33).** Each weakness read comes with drills from the library that
  practise the same number. Where nothing fits, none is added.
- **Ask, for a player (CH-C10).** A question takes the last six messages with it,
  so "What about last month?" is understood. They are sent as the player's own
  words, never as facts, and are not saved.
- **The full plan and What I read, on a desk (CH-C14)** slide out when closed.
  The conversation takes the room at once. Before, both vanished in one frame.
- **The player list in Ask, on a phone (EAR-C19)** measures its room again when
  the page makes way for the keyboard, and keeps room for three names.

Reads already saved change only when these scripts are run, in this order. Each
needs Nick's yes: `retire-old-approach-and-driver-reads.sql`,
`retire-reads-with-no-cost.sql`, `attach-drills-to-open-reads.sql`, all in
`scripts/coachhelm/`.
