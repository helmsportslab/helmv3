# P011 — Changelog

## 2026-12-23 — Rounds: boards that open, a fuller export, saving with no signal

```text
Design package: none (root causes RND-C9, C14, C15, C34, C40, C41, C45, C47, C49 to C52 and EAR-C31, C38, C58, C84 to C86)
PR/commit:      agent/rounds-polish
Contract IDs:   CH-11947, CH-11948 (new); CH-11010, CH-11080, CH-11480, CH-11503, CH-11106 (what they say)
Actions:        CTL-P011-222, CTL-P011-223 (new)
Data impact:    read-only (the export also reads golf_rounds); no database change
Held items:     none
```

### Changed

- Save for later works with no signal: the round stays on the phone and the
  player leaves, told where it is picked up (CH-11948). A server that answered
  and said no still keeps them on the round (CH-11010).
- Hiding the page sends the round only when the server doesn't already have it.
  The copy on the phone is always kept.
- Event boards: a row opens to its rounds, each a link to its review, and a line
  names the nines (CH-11947).
- Export carries the event, penalties and strokes gained as well as the holes.
- Round review: the strokes gained parts add up to the total shown.
- Penalty: a stroke not entered yet asks its club, and the sheet names the shot
  it is about and the stroke that comes next.
- At 15 strokes the note says to finish the hole. It named a pick up that
  tracking doesn't have.

### Verification

- `use-continue-round-session.scored-holes`, `use-new-round-session.scored-holes`,
  `round-entry-wiring`, `round-tracking`, `round-setup`, `event-board`,
  `rounds-polish`, `exports`, `export`, `rounds-export`, `format-number`.
