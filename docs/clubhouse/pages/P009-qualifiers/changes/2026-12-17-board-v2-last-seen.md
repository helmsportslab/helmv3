<!-- markdownlint-disable MD013 -->
# P009 — Changelog

## 2026-12-17 — Qualifier board v2: new since you last looked (PR 8 of 8)

```text
Design package: docs/clubhouse/qualifier-leaderboard (Zones + Race: STATES.md, SPEC §7, MOTION.md, DATA-CONTRACT.md)
PR/commit:      agent/qualifier-board-v2-8-last-seen
Contract IDs:   none new
Actions:        none
Data impact:    none on the server; a per-device mark in localStorage, key ch.qv2.seen.{userId}.{qualifierId}, and a cookie hint ch_qv2_{qualifierId} (user prefix + rounds signature, no scores or names)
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

- The server's hint (`board-v2/seen-hint.ts`): writing the mark also sets the
  cookie `ch_qv2_{qualifierId}` (first 8 characters of the user id, a dot, a
  hash of the round ids and strokes; a year, SameSite=Lax). The route reads
  it and, when the device last saw a different set of rounds, the server
  draws the board's parts hidden (`data-qv2-pending`, opacity 0 with a 1 s
  CSS failsafe). Hydration releases them in a layout effect, so the first
  frame the coach sees is already the old order and the replay moves from it.
  Measured in Chromium and WebKitGTK: before this, a reload showed today's
  order for about 1 s, then the climbers snapped back to their old places.

### Reduced motion

- The banner appears without movement; nothing slides or pops. The New tags,
  rings and rank chips still say what changed.

### Not built

- Across devices: a coach on two devices sees the banner on each, until the
  held table (Open decision 1) replaces the localStorage mark.
- A page that takes longer than 1 s to hydrate (a slow phone, or JS off)
  reveals today's order at the failsafe, as before the hint; it is a
  trade against a blank board that never comes back.

### Why

- `BUILD.md` step 8; DATA-CONTRACT.md names localStorage as the fallback
  while the migration is held.
