# P013 — Changelog

## 2026-12-16 — CoachHelm: one haptic per moment, choice ticks, chevrons

```text
Design package: none (premium feel pass against docs/clubhouse/DESIGN_RULES.md, Article XX haptics and the motion doctrine)
PR/commit:      agent/premium-feel-1
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `Proposals.tsx`: Accept no longer plays `feel="press"`; its useAction's
  success is the one haptic.
- `chat/cards/NoteChip.tsx`: Undo plays success once the server removed the note
  and error beside its failure toast.
- `file/IntentSheet.tsx`, `plan/PlanIntake.tsx`, `chat/studio/MissCompass.tsx`,
  `team/TeamBoard.tsx` (station chips and the hole's spots): a choice ticks
  `select` only when its value changes, prepared on pointer down.
- `views/Standing.tsx`, `EngineState.tsx`: the disclosure's ChevronDown turns on
  `aria-expanded` instead of swapping to ChevronUp.

### Why

- Premium feel gap audit (16 Dec 2026): one haptic per moment, outcomes only
  after the server answers, a choice ticks only when it changes, and a state's
  icon moves instead of jumping.

### Verification

- `npm run check:changed`, `npm run clubhouse:check` and the screen's tests;
  Playwright WebKit at 402 px on the preview fixtures.
