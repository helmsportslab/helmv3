# P002 — Changelog

## 2026-12-23 — The coach's Home, its parts redrawn

```text
Design package: RD-011, coach Home first
PR/commit:      claude/rd-011-home-parts
Contract IDs:   one control numbered (the scoring slider)
Actions:        none
Data impact:    none (every figure reads a field Home already had)
Held items:     Player Home, dark and the other tabs wait for the owner's yes
```

### Changed

- The green head runs down behind Up next, which is now a tick dial that counts
  to the next event.
- Today's plan is a timeline whose blocks are as wide as they are long.
- Team scoring is one large figure over a drawn trend a thumb can move along,
  round by round. Arrow keys move it too.
- The latest round is a scorecard: eighteen holes, birdies circled and bogeys
  boxed.
- The week, Waiting on you and Recent rounds each have their own shape and tone
  in place of one white card repeated.
- The dial stays up while an event is on: it says Now, with the time left and
  that share of the ring lit. Days away it counts days and hours. With nothing
  coming it is unlit and offers New event.
- New team, loading and failed states are drawn in the same parts.

### Verification

- The Home suites in `src/clubhouse/screens/home/__tests__` and
  `src/clubhouse/__tests__/home.test.tsx`.
- Contrast read from the page in WebKitGTK at 390 and 1440 on sample data.
