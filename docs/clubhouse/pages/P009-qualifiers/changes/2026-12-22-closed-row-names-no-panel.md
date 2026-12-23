# P009 — Changelog

## 2026-12-22 — A closed leaderboard row names no scorecards panel

```text
Design package: none
PR/commit:      agent/qualifiers-2
Contract IDs:   CTL-P009-017
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

On the desktop board, a row's scorecards button names its scorecards to a screen
reader only while they are open. Closed, it named a panel that was not on the page.

### Verification

- `src/clubhouse/__tests__/qualifiers.test.tsx`: 92003.
