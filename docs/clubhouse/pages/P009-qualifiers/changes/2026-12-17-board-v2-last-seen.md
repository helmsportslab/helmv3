<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: new since you last looked (PR 8 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race: STATES.md, SPEC §7, MOTION.md, DATA-CONTRACT.md)
PR/commit:      agent/qualifier-board-v2-8-last-seen
Contract IDs:   none new
Actions:        none
Data impact:    none on the server; a per-device mark in localStorage, key ch.qv2.seen.{userId}.{qualifierId}
Held items:     Open decision 1 (golf_qualifier_view_marks migration, held); this is the localStorage fallback
```

### Added

- The coach's own mark for each qualifier, on this device: each round's id
  and strokes, and the scored field's order. Written after 3 s on the board
  and when the coach leaves (unmount or pagehide). Only with
  `clubhouse_qualifier_board_v2` on, for a coach, with a signed-in user.
- A round is new when the mark has not seen its id, or its strokes changed
  since (a correction). With no mark, nothing is new: the first visit only
  writes one.
- Banner over the board (STATES.md): "**1 new round since you last
  looked.** Eli Brandt, 68", "**3 new rounds since you last looked.** Eli
  Brandt 68, Ava Lindqvist 72 and 1 more", or "**First round in.** Theo
  Marchetti, 73". It goes once the coach scrolls past it, and never shows
  twice for the same rounds.
- Each card with a new round gets a brass "New" tag after the name, line 2
  "Posted 68", and a brass ring, for the visit.
- Replay (MOTION.md): the cards start from the order the coach last saw and
  move to today's (climbers lift, others slide, a newly scored card enters
  from below), the new dots pop and the cards flash their tint once. The
  banner drops in. Movers keep their rank chip for 1.5 s, then a quiet chip.

### Reduced motion

- The banner appears without movement; nothing slides or pops. The New tags,
  rings and rank chips still say what changed.

### Not built

- Across devices: a coach on two devices sees the banner on each, until the
  held table (Open decision 1) replaces the localStorage mark.
- On a page the server drew, the board shows today's order for the first
  frame before the replay starts from the old one (the mark is only readable
  in the browser).

### Why

- `BUILD.md` step 8; DATA-CONTRACT.md names localStorage as the fallback
  while the migration is held.
