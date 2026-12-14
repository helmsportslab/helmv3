# P006 — Changelog

## 2026-12-12 — Calendar: the tournament editor draws the section trophy

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2905)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `editor-tournament.tsx`: the trophy comes from `CH_SECTION_ICON.tournaments`
  (unchanged glyph).

### Why

- #2905: the nav drew Qualifiers as a trophy and Tournaments as a medal while
  their own pages drew the opposite (UI Constitution Art. VI, one icon family).

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
