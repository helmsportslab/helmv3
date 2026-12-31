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
  from the confirmed squad. `tiePlaceReason` now decides it for both. Once
  confirmed, the kept reason stays even if a later round parts the players.
- **A player's live page follows the standings.** A player's feed carries only
  their own rounds, so the page said Live and never changed. It now reads the
  standings again once a minute while it is on screen, and on coming back. It
  asks `/api/ping` first: a refresh that fails leaves the page. It stops once
  the qualifier is past its last day.
- **Offline is said on every board**, with the time of its standings and no
  Refresh. When the connection returns the page reads again, coach or player.
- **Rows slide when places change.** The shut section menu counted as an open
  dialog, so no row on any size ever slid. A dialog that is hidden or inert (the
  menu, the bell, a loaded quick chat) no longer counts.
- **The rows a climber passes slide too.** They used to jump under it in one
  frame. The board's MOTION.md asks for this (step 3); the desktop now matches.
  The climber passes over them. This widens W7, where only movers slid.
- **A row that crosses the line keeps its columns.** Its tint was its first
  cell, so for 1.5 s the desktop row hid Thru and showed the average there.
- The rank chip no longer covers the place, and iPhone cards keep their height
  when it goes.
- Exempt players are 44 high on touch, with names the size of the Players list.
- **Manage selections says T2, as the board does**, where it said 2 and 3 for
  level players.
- **"Change wasn't sent" goes** once that player's same change has saved.
- **Corrections read on one line**, with the note under it, and the Note box
  shows several lines.
- A pick rises into its place and its row leaves the field with a fade; More
  settings fades in when pressed open. Under Reduce Motion they fade without
  moving, as do the scorecards, the rank chip and the tint. Animations off is
  instant.
- iPhone tie rows, and the desktop board's "Tied at the line", have room.
