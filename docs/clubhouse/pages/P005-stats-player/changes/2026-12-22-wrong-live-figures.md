# P005 — Changelog

## 2026-12-22 — Greens hit, the weakest part and few chances

```text
Design package: none (root causes STAT-C1, C4, C5, C7; items stats-01, stats-04, stats-05, stats-07, stats-08)
PR/commit: claude/project-thread-ikw33k
Contract IDs: none
Actions: none
Data impact: none; these figures are worked out when the page is read, so nothing stored needs a rebuild
Held items: none
```

### Changed

- Greens hit by distance and by lie count where the approach finished. They
  asked whether the hole was a green in regulation, so a full shot onto the
  green after a punch out or a penalty read as a miss. Both now cover the same
  shots, from 50 yards out. Greens in regulation is its own figure and did not
  change.
- The part of the game that costs most is ranked over the same rounds as the
  others, and marked early while it is under its own floor. "What changed" takes
  its words from the same test as its color, so steady scoring says steady.
- The putting lead in Game detail names the range that costs the most putts (the
  gap in make rate times how often it comes up), with the cost, and an early
  mark under 30 putts.
- CoachHelm Ask counts a green hit by lie the same way (`approach_on_green`),
  held by `ask-stats-parity.test.ts`.

### Verification

- `src/lib/utils/__tests__/golf-stats-calculator-shots.greens-hit.test.ts`, `__tests__/what-stats-says.test.ts`,
  `__tests__/game-detail-floors.test.tsx`: each failed on the old code first.
