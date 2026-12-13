# P002 — Changelog

## 2026-12-13 — Home shows the coach's asks, and the coach Home's spacing

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/home/PlayerHome.tsx`: a player with no rounds but asks waiting
  (events to accept, posts to acknowledge, tasks due) gets the loaded Home
  with those asks, not the first-run welcome. The welcome draws no asks, so
  two posts to acknowledge went unseen on Home while Messages counted them.
- `styles/home.css`: the coach Home's queue has no bottom margin. The page's
  section gap already parts it from Latest rounds, and the two stacked into
  52pt against 12pt between the cards above.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
