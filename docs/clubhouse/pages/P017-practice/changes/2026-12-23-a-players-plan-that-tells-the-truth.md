# P017 — Changelog

## 2026-12-23 — A player hears about a change, and about what did not load

```text
Design package: rootcause PRAC-C48, C50, C51, C55
PR/commit: agent/practice-polish-2
Contract IDs: none added
Actions: livePlanVersion (new, reads a version number)
Data impact: none
Held items: none
```

### Changed

- With the plan open during practice, a change the coach publishes shows within
  a minute, with "Your coach changed the plan" (CH-17123).
- Scores and own work that didn't load say so with Try again (CH-17122). Before,
  they were left out as if there were none.
- Each drill's own past results are read, so an old drill keeps its "Last"
  scores.
- Your scores on its own card keeps its words and buttons in from the edge.
