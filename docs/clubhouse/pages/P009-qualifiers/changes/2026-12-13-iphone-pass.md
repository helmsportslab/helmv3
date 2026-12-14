# P009 — Changelog

## 2026-12-13 — Qualifiers: the filter fits, and ranges inside a month

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/qualifiers.css`: the phone filter sizes its options from their
  labels with 8px sides, so "Concluded 2" stays inside the well at the
  accessibility sizes.
- `screens/qualifiers/model.ts`: a date range inside one month reads "Sep
  25–29", not the month twice.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
