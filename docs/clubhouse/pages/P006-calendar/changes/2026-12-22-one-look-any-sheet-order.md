# P006 — Changelog

## 2026-12-22 — The hand-drawn switch is shared

```text
Design package: docs/clubhouse/changes/2026-12-22-one-look-any-sheet-order.md
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The switch that forms draw by hand moved from `calendar.css` to
  `controls.css`. Calendar looks the same; New message and the tournament form
  now have their switches from the start.

### Verification

- `src/clubhouse/__tests__/sheet-reach.test.ts`.
