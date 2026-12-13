# P013 — Changelog

## 2026-12-13 — CoachHelm: the view switch fits, the scenery is quiet

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/coachhelm.css` and `coachhelm-ask.css`: the phone's view switch row
  follows its well (56px at the default size, `38 × the text scale + 18`),
  clear of the sheet lip, and sizes each option from its label so "Standing
  Deep dive Ask" no longer runs together at the largest size.
- `styles/coachhelm-team.css`: the This week tiles join NA-9's capped scope as
  fixed frames.
- `screens/coachhelm/team/TeamHole.tsx`: the drawn scenery is hidden from
  assistive tech; VoiceOver read seven unnamed images.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
