# P005 — Changelog

## 2026-12-12 — Stats: summary chevrons, arrows and part glyphs at the icon weight

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2906)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `SummaryCard.tsx`: `ShsChevron` is `Icon` + `ChevronRight` at 16; `ShsArrow`
  is lucide `ArrowDown`, `ArrowUp` or `Minus` through `Icon`; `ShsIcon` draws
  `ui/golf-glyphs.tsx`, whose strokes come from `iconStroke`.

### Why

- #2906: hand-drawn glyphs skipped `ui/Icon`, so the same glyph was drawn at
  weights from 1.5 to 3 px.

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
