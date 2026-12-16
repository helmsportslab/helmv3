# P017 — Changelog

## 2026-12-16 — Practice: every hand-rolled write says how it ended

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `PlanAlerts.tsx`, `MakeupCard.tsx`, `ScheduledPublish.tsx`,
  `PlanFollowUp.tsx`, `LibraryPages.tsx`, `CoachPlanBar.tsx`: success once the
  server confirmed, error beside each failure; Archive drill, Delete group,
  Delete template, Take down and Discard edits play warning as the write lands,
  and their confirm keys drop `feel="warning"`; Mark done and Schedule drop
  `feel="press"` so the outcome is the one haptic.
- `LibraryPages.tsx` area chips and `NewPlanSheet.tsx` start options and Work on
  chips tick `select` when the value changes.
- `CoachPlanBar.tsx`: the Share menu's ChevronDown turns while the menu is open
  (Button marks it).

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only
  after the server answers, a choice ticks only when it changes, and a state's
  icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests;
  Playwright WebKit at 402 px on the preview fixtures.
