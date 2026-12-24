# P011 — Changelog

## 2026-12-23 — No words sit on each other in the running score

```text
Design package: "RD-007 Build: TestFlight fixes" (Doc), fix 4
PR/commit:      claude/rd-007-testflight-fixes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     rounded white areas (PR 2, after RD-008 and RD-009)
```

### Changed

- The stretch's sentence and the past round's name are no longer written inside
  the chart. The sentence above it and the line under it say them.
- That replaces the row the stretch's sentence had under Out and In (EAR-C22):
  with no words in the chart there is nothing left to run over them.
- Rows, scale figures, score columns, hole numbers and the costliest hole's
  label are placed from the size the words are drawn at.
- The stretch's first and last hole numbers are bold.

### Verification

- `screens/rounds/__tests__/score-flow-labels.test.tsx`; WebKitGTK at 390 and
  1440. Not checked on an iPhone.
