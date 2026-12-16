# P006 — Changelog

## 2026-12-16 — Calendar: haptics grammar

```text
Design package: none (haptics review, Dec 2026; UI Constitution Article XX)
PR/commit: agent/haptics-grammar
Contract IDs: none
Actions: none
Data impact: none
Held items: the destructive `commit` needs the owner's sign-off (D-70)
```

### Changed

- Cancel R2, the editor's discard and every destructive write that lands play `commit`, not the warning; the round editor's discard question opens silent; the busy-time form's refusal is silent; `lift` is prepared as a finger lands on a month chip, ribbon or bar the coach can move.

### Why

- `warning` means something went wrong; a confirmed delete is not that. The
  shared note is `docs/clubhouse/changes/2026-12-16-haptics-grammar.md`.

### Verification

- The page's unit tests, with each expected haptic changed on purpose. Not
  felt on an iPhone.
