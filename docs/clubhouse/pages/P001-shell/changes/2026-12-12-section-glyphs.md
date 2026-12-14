# P001 — Changelog

## 2026-12-12 — Shell: one glyph per section

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2905)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `nav.ts` exports `CH_SECTION_ICON` (hub, roster, stats, rounds, qualifiers,
  tournaments, practice) and the nav takes its glyphs from it: Qualifiers is the
  medal, Tournaments the trophy.
- `command/commands.ts`: "New qualifier" and the qualifier event rows draw the
  medal; tournament event rows the trophy.

### Why

- #2905: the nav drew Qualifiers as a trophy and Tournaments as a medal while
  their own pages drew the opposite (UI Constitution Art. VI, one icon family).

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
