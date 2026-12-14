# P016 — Changelog

## 2026-12-12 — Tournaments: the trophy from the section map

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2905)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `TournamentsHome.tsx` and `History.tsx`: the trophy comes from
  `CH_SECTION_ICON.tournaments`, the glyph the nav now draws (it was the medal).

### Why

- #2905: the nav drew Qualifiers as a trophy and Tournaments as a medal while
  their own pages drew the opposite (UI Constitution Art. VI, one icon family).

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
