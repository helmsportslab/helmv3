# P001 — Changelog

## 2026-12-16 — Shell: Keep until tomorrow plays success

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `shell/BellSheet.tsx`: keeping a notification until tomorrow (a snooze the
  coach made, kept on the device at once) plays success with its toast.

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only
  after the server answers, a choice ticks only when it changes, and a state's
  icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests;
  Playwright WebKit at 402 px on the preview fixtures.
