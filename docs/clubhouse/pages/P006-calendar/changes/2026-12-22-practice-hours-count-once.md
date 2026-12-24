# P006 — Changelog

## 2026-12-22 — Practice hours count overlapping events once

```text
Design package: none (root cause PRAC-C30)
PR/commit:      agent/practice-scores-and-plans
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Practice hours count a player's time at two events that overlap once.

### Verification

- The hours tests (`practice-hours.test.ts` and beside it).
