# P004 — Changelog

## 2026-12-16 — Phone tiles: wider, one line per item, the figure first (ledger, flag on only)

The owner asked for the phone tiles to "look a lot better" (2026-12-16). At 140 wide the avatar sat beside a 90px column,
so names and details broke a word a line and the three tiles came out different shapes.

```text
Design package: docs/clubhouse/team-stats-ledger (SPEC 2, tile carousel line updated)
PR/commit: agent/appstore-readiness (#3019)
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `stats-ledger.css`, phone only: a tile is `min(76%, 300px)` wide with the next one showing; the label (footnote, one
  line) heads it, the figure follows, and the player or event sits at the foot, each line ellipsized.
- Up next's practice-focus sentence is not drawn on the phone (the Five pillars section below says it); the desk keeps it.
- All three tiles are 156px tall at 390px. Checked in Playwright WebKit at 390px, light and dark, as the review coach.
