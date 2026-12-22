# P003 — Changelog

## 2026-12-22 — The stacked empty-state rule is shared

```text
Design package: docs/clubhouse/changes/2026-12-22-one-look-any-sheet-order.md
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The rule that stacks an empty state's buttons on a phone moved from
  `roster.css` to `shell.css`. Roster looks the same; every other screen now
  has it from the start and not once Roster's sheet arrives.

### Verification

- `src/clubhouse/__tests__/sheet-reach.test.ts`.
