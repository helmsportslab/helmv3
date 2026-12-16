# Scoring: swipe sideways between holes

- On a phone, a sideways swipe on the hole (its number and drawing) turns
  to the hole played before or after it, in play order. The hole follows
  the finger; past 40% of the width, or flicked, it turns with the
  selection tick, and a short swipe springs home.
- A swipe goes only where a tap on the hole strip could go
  (`holeCanJump`, now shared with the strip) and calls the strip's own
  handler, so saving and the unsaved-shots question are exactly a tap's.
  When that question opens, the hole springs home with no tick.
- A tap on the drawing still opens the course view; a swipe on it
  swallows that tap. The course view's map and shot panel, the shot log,
  the strip and the entry card never start the swipe, and the left 20 px
  edge stays Back's.
- The strip stays the way to move by tap, keyboard and VoiceOver.
- Reduce Motion: nothing travels under the finger; a swipe past the mark
  still turns, and the hole swaps with its own fade. Animations off: at
  once.

Code: `hole-swipe.ts`, `RoundTracking.tsx`, `parts.tsx` (TrackStrip,
ShotLog), `lib/tab-swipe.ts` (a turn the screen holds back),
`rounds-track.css`.
Verification: `track/__tests__/hole-swipe.test.ts`,
`lib/__tests__/tab-swipe.test.tsx`, Playwright WebKit at 402x874.

Review fixes: while a holed hole saves, a swipe springs home, as Back to
hole is off then. The swipe and its `touch-action: pan-y` now share one
predicate (`data-ch-hole-swipe`), so the swipe is never live without it.
