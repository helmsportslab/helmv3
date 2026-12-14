# Clubhouse — Cross-page changelog

## 2026-12-12 — ui/golf-glyphs: the golf part glyphs, at the icon weight

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2906)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- New `ui/golf-glyphs.tsx`: the flag, tee, target, chip and putt glyphs lucide
  has no match for, moved out of Stats' `SummaryCard.tsx`. Strokes come from
  `iconStroke(size)`.
- Guard: `__tests__/glyph-stroke.test.ts` ratchets inline glyph-sized SVGs with
  a literal `strokeWidth` outside `ui/`, and allows no copied chevron path.

### Why

- #2906: hand-drawn glyphs skipped `ui/Icon`, so the same glyph was drawn at
  weights from 1.5 to 3 px.

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
