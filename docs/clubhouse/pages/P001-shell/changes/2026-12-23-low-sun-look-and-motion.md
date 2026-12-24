# P001 — Changelog

## 2026-12-23 — low sun page, fresh-cut controls and new motion (RD-011, part 1)

```text
Design package:  RD-011 Build Doc, part 1
PR/commit:       claude/rd-011-restyle-1
Contract IDs:    none changed
Actions:         none changed
Data impact:     none
Held items:      part 2 (card and chart looks)
```

### Changed

- The page takes the RD-011 page light and controls: one action green, pill text
  buttons, stone fields and one blocked look.
- Press, quick, standard and sheet motion follow the RD-011 motion values on one
  curve.
- A placeholder fades out as its page fades in, in place, over the quick beat.
- A block placeholder on desktop is drawn as the card that will replace it.
- Moves made by code push and pop like taps; the section menu arrives in one
  piece.

### Verification

- Token, style and motion tests in `src/clubhouse`.
- Playwright WebKit screenshots at 390 px and 1440 px of preview routes. Not
  tried on a phone.
