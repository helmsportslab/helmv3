# P007 — Changelog

## 2026-12-12 — Messages: the poll tick at the icon weight

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2906)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `polls.tsx`: the voted tick keeps its draw-in path and takes `iconStroke(12)`
  (1.5 px), not 3 px.

### Why

- #2906: hand-drawn glyphs skipped `ui/Icon`, so the same glyph was drawn at
  weights from 1.5 to 3 px.

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
