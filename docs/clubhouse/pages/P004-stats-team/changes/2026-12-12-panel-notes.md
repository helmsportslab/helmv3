# P004 — Changelog

## 2026-12-12 — Game detail: one short note, the method behind How (#2913)

```text
Design package: Clubhouse issue fixes, lane ch-icons-words (#2913)
PR/commit: agent/ch-icons-words
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `GameMore.tsx`: eleven panel captions keep a short line that names the figure
  (at most 90 characters) and move the method into `how`, the closed "How this
  is measured" disclosure: By round type (mixed lengths), Toughest holes,
Strokes
  to hole out, Misses by distance, Where approaches finish, Strokes to hole out
  from around the green, Up and down by where the green was missed, Finish after
  the chip, Putting by distance, Short, low and high misses by break and Against
  the Tour. "Make rate by break and distance" is left to open PR #2962.
- `stats.css`: one caption style on phone and desk (`--ch-type-13`,
  `--ch-text-secondary`, no italic); the italic green desk rule and the phone
  copy of the plain rule are gone.
- Guard: `screens/stats/__tests__/panel-note-length.test.ts` fails on a
  `<Panel note>` string over 90 characters.

### Why

- #2913: method captions ran to three and four lines under the charts on a
  phone (DESIGN_LANGUAGE §10, no captions over two lines).

### Verification

- Targeted vitest suites, `tsc`, `npm run clubhouse:check`. Seen in Playwright
  WebKit at 402 on the fixture preview. Not seen in Safari or on an iPhone.
