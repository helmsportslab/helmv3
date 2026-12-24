# P005 — Changelog

## 2026-12-23 — A few shots, what strokes gained waits for, and active goals

```text
Design package: none (root causes EAR-C65, STAT-C15, STAT-C8; items new-stats-4, stats-16, stats-09)
PR/commit: agent/stats-player-majors
Contract IDs: none
Actions: none
Data impact: none; these figures are worked out when the page is read, so nothing stored needs a rebuild
Held items: none
```

### Changed

- The Goals card on a phone counts goals that are active or waiting for a first
  round. Dropped, missed and partly reached goals no longer add to "active".
- Where strokes gained is not ready, the page says how many rounds it needs and
  how many there are ("Needs 3 rounds with shots. You have 1."). Putting and
  around the green say 5. Nine-hole rounds are said to count as half.
- Every rate from a lie, a distance or a kind of miss carries its count and is
  held to a floor in `lib/stats-signal.ts`. Below it the page says what it
  needs; between the two floors it is an early read with no grade. Greens hit
  has a floor of its own (10 shots, early to 30).
- Advice from missed greens ("Taking one more club") starts at 50 misses. From
  20 to 49 the lean is an early read, and under 20 there is no panel to read.
- Up and down needs 10 chances before the headline rate shows.
- The shared shot calculator returns two more counts, `girCountByDistance` and
  `scrambleCountByDistance`. No existing figure changed.

### Verification

- `__tests__/player-page-samples.test.tsx`,
  `__tests__/game-detail-floors.test.tsx`,
  `src/lib/utils/__tests__/golf-stats-calculator-shots.greens-hit.test.ts`: each
  failed on the old code first.
- Not checked in a browser or on an iPhone.
