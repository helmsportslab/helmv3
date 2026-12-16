# P006 — Changelog

## 2026-12-16 — Calendar: Show earlier days turns its chevron

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/calendar/views.tsx`: the agenda's Show earlier days key says
  `aria-expanded` and its one ChevronDown turns a half turn as the days open
  (shared `.ch-chev` rule), instead of swapping to ChevronUp.

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only
  after the server answers, a choice ticks only when it changes, and a state's
  icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests;
  Playwright WebKit at 402 px on the preview fixtures.
