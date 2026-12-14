# P013 — Changelog

## 2026-12-12 — CoachHelm: chevrons and drill glyphs through ui/Icon

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2906)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `file/cards.tsx` and `team/parts.tsx`: the copied 8 x 14 chevron is `Icon` +
  `ChevronRight` at 16.
- `team/panels.tsx`: the drill target and clock are lucide `Target` and `Clock`
  at 20; the player head's flag is lucide `Flag` at 16, all through `Icon`.

### Why

- #2906: hand-drawn glyphs skipped `ui/Icon`, so the same glyph was drawn at
  weights from 1.5 to 3 px.

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
