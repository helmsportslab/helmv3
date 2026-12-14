# P011 — Changelog

## 2026-12-12 — Log a round: flat course card, nines and hole strip on the desk

```text
Design package: none (issue #2926)
PR/commit: agent/ch-golf-entry
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `rounds-setup.css`: the course card's head lost its striped green gradient on
  every width; the course name is the card's title in primary ink, the place in
  secondary. Its dark copy and the dead `.ch-rsu-crs__ic` tile (both rules and
  their dark copies) are gone.
- `rounds-setup.css`: on the desk (from 821 pt) each nine is a column of rows
  on the card's own paper: hairlines between rows, plain hole numbers, the
  shared par well, the yardage field, all following the theme. An edited hole
  carries the accent ring instead of a gold number on near-black.
- `rounds-track.css`: the desk hole strip is a row of chips on the page
  (outlined unplayed, filled played, ringed current) with no gradient band
  behind it. Phone is unchanged.
- The CSS ratchet and the raw-colour baseline drop for both files; the
  raw-colour test now also holds `repeating-linear-gradient` to the files
  whose stripes carry meaning.

### Why

- DESIGN_LANGUAGE laws 3 and 5, §4 and §10: one green surface (the setup head),
  no gradient behind text in a card, no literal colours in a page stylesheet.
  The boards were literal hex and looked the same at night.

### Verification

- `npm run clubhouse:css`, raw-colour vitest, `clubhouse:check`; before and
  after pictures at desk 1440 × 900 Chromium, iPad landscape 1180 × 820 WebKit
  and phone 402 × 874 WebKit (unchanged), light and dark.
