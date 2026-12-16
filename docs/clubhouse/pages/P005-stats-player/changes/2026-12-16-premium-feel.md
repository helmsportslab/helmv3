# P005 — Changelog

## 2026-12-16 — Stats: scrubbing a player's rounds ticks each round

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/stats/PlayerStage.tsx`: a finger on the form bars plays the scrub
  detents (`hapticScrub` start, one step per round crossed, end on lift, cancel
  or leave), as a chart's scrub does; a mouse stays silent.

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only
  after the server answers, a choice ticks only when it changes, and a state's
  icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests;
  Playwright WebKit at 402 px on the preview fixtures.
