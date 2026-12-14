# P006 — Changelog

## 2026-12-13 — Calendar: an empty List says so, and the calendar-sync glyph

```text
Design package: none (signed-in iPhone 18 Pro passes and a premium review against docs/design/UI_CONSTITUTION.md, 12 Dec 2026)
PR/commit:      #2978 (chore/ios-automation-kit)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `screens/calendar/views.tsx`: a List with only earlier days (folded, F22)
  shows "Nothing coming up" under the control instead of a blank page.
- `Calendar.tsx`, `CalendarPhone.tsx` and `editor.tsx`: "Add to calendar app"
  uses the calendar-sync glyph, not RSS.
- `styles/calendar.css`: the month and the year share a baseline.

### Why

- Found in the signed-in iPhone passes of 12 Dec 2026; each finding was checked
  in code before it was fixed.

### Verification

- Seen on the iPhone 18 Pro simulator, signed in on staging, in light, dark,
  the largest text size, Bold Text, Increase Contrast and Reduce Transparency
  (`tools/ios/bin/helm-ios signed-in`); the labelled screens are in the PR.
- `npm run typecheck`, `npm run clubhouse:check` and the screen's tests pass.
