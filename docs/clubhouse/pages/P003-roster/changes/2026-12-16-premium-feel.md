# P003 — Changelog

## 2026-12-16 — Roster: phone rows skip off-screen work; sort arrow and Sort menu turn

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/roster.css`: `.ch-rsm-row` takes `content-visibility: auto` with a 64px intrinsic size (inset focus ring, wash inside the box, no sticky part).
- `ui/DataTable.tsx`: one ArrowUp turns over for descending instead of a glyph swap; the Sort menu key's ChevronDown turns while open.

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only after the server answers, a choice ticks only
  when it changes, and a state's icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests; Playwright WebKit at 402 px on the preview fixtures.
