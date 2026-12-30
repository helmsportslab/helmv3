# P010 — Changelog

## 2026-12-23 — Team Hub's tiles are on screen from the first frame

Codex's review of #3224 found that the first visit's staggered tile arrival
hid each tile (up to about 325 ms for the sixth) before it rose in, against
the Clubhouse rule that content is visible on the first frame with no
first-paint stagger. Nick's call (23 Dec 2026): show the tiles from the first
frame, no staggered arrival.

```text
Design package: RD-003 Build: Team hub (option C, Score slips)
PR/commit: claude/rd-003-tiles-first-frame
Contract IDs: none new
Actions: none
Data impact: none
Held items: none
```

### Changed

- The tile rise and fade, the greens' hole-by-hole fill, the meters' growth and
  the papers' fan are gone from the first view (`board/arrival.ts`,
  `HubBoard.tsx`, and the marks in `GreensStrip.tsx`, `TasksTile.tsx`,
  `DocsTile.tsx`). Everything is drawn in place at once.
- The counts still run on the hub's first view, as before (owner exception,
  `HubFigure`).
- `CH_HUB_SLIPS` loses the delays that only the removed animations used.
  `MOTION.md` section 8 says the new rule.

### Verification

- `board/__tests__/motion.test.tsx`: on a genuine first view nothing on the
  board animates from opacity 0 or a transform (fails against the old arrival).
