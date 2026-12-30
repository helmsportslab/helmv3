# P010 — Changelog

## 2026-12-30 — An owed post names the two new announcement columns

```text
Design package: none
PR/commit:      agent/types-from-production
Contract IDs:   none
Actions:        none
Data impact:    none; the types follow columns already in production
Held items:     none
```

### Changed

- `withOwed()` fills `edited_at` and `removed_attachments`, which the generated
  types now require. The hub reads both by post id (`postMarks()`), so these
  two values are never shown and nothing on screen changes.

### Verification

- Typecheck and the hub test files, in CI on this change.
