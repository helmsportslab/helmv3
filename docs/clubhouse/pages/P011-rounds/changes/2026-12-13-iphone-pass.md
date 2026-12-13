# P011 — Changelog

## 2026-12-13 — Rounds: the figures fold two by two, and the eyebrow wraps cleanly

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/rounds/TeamRounds.tsx` and `styles/rounds.css`: the four figures
  fold two by two when they overflow (the largest sizes). The refit runs on
  the next frame, not inside the ResizeObserver's own callback, which WebKit
  logged as a loop with undelivered notifications.
- The phone eyebrow is inline-block, so when it wraps it keeps its caption
  line height instead of standing a body line apart.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
