# P016 — Changelog

## 2026-12-16 — Tournaments: haptics grammar

```text
Design package: none (haptics review, Dec 2026; UI Constitution Article XX)
PR/commit: agent/haptics-grammar
Contract IDs: none
Actions: none
Data impact: none
Held items: the destructive `commit` needs the owner's sign-off (D-70)
```

### Changed

- Cancel tournament, Stop tracking, Finish round, Lock lineup, Remove R{n} and Start over play `commit`, not the warning.

### Why

- `warning` means something went wrong; a confirmed delete is not that. The
  shared note is `docs/clubhouse/changes/2026-12-16-haptics-grammar.md`.

### Verification

- The page's unit tests, with each expected haptic changed on purpose. Not
  felt on an iPhone.
