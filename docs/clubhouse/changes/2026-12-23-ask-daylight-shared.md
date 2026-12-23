# Clubhouse cross-page changes

## 2026-12-23 — Shared pieces for Ask's Daylight look (RD-010)

```text
Design package: RD-010 Build Doc, "CoachHelm Ask, 2 Centered, Daylight"
PR/commit:      claude/confident-pasteur-au42e1
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `ui/Menu.tsx` takes a `className` for its list, which is portaled out of the
  screen. Ask's menus use it; every other menu is as it was.
- `styles/tokens.css`: Ask's Daylight tokens and beats. Under Reduce
  Transparency and Increase Contrast, Ask's menus turn solid with its sheets.
- `styles/motion.css`: `ch-ask-shimmer`, the light over Ask's thinking words.
  It moves a background position, the one keyframe there that is not transform
  or opacity; the tests name it as the exception.

### Why

- Nick picked "2 Centered" in the Daylight look. The page's own change is in
  `pages/P013-coachhelm/changes/2026-12-23-ask-daylight.md`.

### Verification

- `__tests__/coachhelm-ask-a-motion.test.ts`, `coachhelm-ask-a-wiring.test.tsx`,
  `motion-gate.test.ts`, and the full Clubhouse suite.
