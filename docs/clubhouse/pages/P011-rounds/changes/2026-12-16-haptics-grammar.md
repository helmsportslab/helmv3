# P011 — Changelog

## 2026-12-16 — Rounds: haptics grammar

```text
Design package: none (haptics review, Dec 2026; UI Constitution Article XX)
PR/commit: agent/haptics-grammar
Contract IDs: none
Actions: none
Data impact: none
Held items: the destructive `commit` needs the owner's sign-off (D-70)
```

### Changed

- Undo shot, Delete shot, Leave without it, Discard round and every DiscardConfirm play `commit` on the confirm; Start round's tap is silent (its `success` as it lands is the one haptic); Post round prepares `posted` on pointer down; a hole retry while offline also says "Still offline." in a polite live region.

### Why

- `warning` means something went wrong; a confirmed delete is not that. The
  shared note is `docs/clubhouse/changes/2026-12-16-haptics-grammar.md`.

### Verification

- The page's unit tests, with each expected haptic changed on purpose. Not
  felt on an iPhone.
