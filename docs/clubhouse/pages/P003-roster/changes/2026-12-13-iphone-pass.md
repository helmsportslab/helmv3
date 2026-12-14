# P003 — Changelog

## 2026-12-13 — Roster holds together at the accessibility text sizes

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/roster/RosterPhoneCrh.tsx`, `RosterTeamCard.tsx`,
  `TeamRosterPhoneCrh.tsx` and `styles/roster.css`: the figure word scales
  with its figure, the handicap drops under the name at the accessibility
  sizes instead of squeezing it, a legend figure stays with its word, and the
  updated stamp's dot stays on the team's line.
- The figure word joins NA-9's capped scope (`tokens.css`) as a fixed frame.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
