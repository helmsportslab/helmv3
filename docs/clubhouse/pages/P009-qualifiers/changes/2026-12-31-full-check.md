# P009 — Changelog

## 2026-12-31 — Full check: every subscreen, save and motion

```text
Design package: none (fixes; layout and charts unchanged)
PR/commit:      branch claude/full-check-qualifiers
Contract IDs:   none new
Controls:       CTL-P009-088 added (View squad, iPhone)
Actions:        confirmQualifierSelection keeps a tie reason (below)
Data impact:    none; no database change
Held items:     none
```

### Changed

- **iPhone: a confirmed squad can be opened again.** View squad is in the
  Qualifier actions sheet once the squad is confirmed, so Reopen squad can be
  reached. Before, only a typed address got there.
- **A tie reason is kept at confirm.** When the other level player became the
  coach's pick, the reason written for the place was dropped from the page and
  from the confirmed squad. `tiePlaceReason` now decides it for both.
- **A player's live page follows the standings.** A player's feed carries only
  their own rounds, so the page said Live and never changed. It now reads the
  standings again once a minute while it is on screen, and on coming back.
- **Rows slide when places change.** The shut section menu counted as an open
  dialog, so no row on any size ever slid. A dialog inside a hidden or inert
  host no longer counts.
- **Manage selections says T2, as the board does**, where it said 2 and 3 for
  level players.
- **"Change wasn't sent" goes** once that player's same change has saved.
- **Corrections read on one line**, with the note under it, and the Note box
  shows several lines.
- A pick rises into its place and its row leaves the field with a fade; More
  settings fades in when pressed open. Reduce Motion fades without moving, and
  Animations off is instant.
- iPhone tie rows, and the desktop board's "Tied at the line", have room.
