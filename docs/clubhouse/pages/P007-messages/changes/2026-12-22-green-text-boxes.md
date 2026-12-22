# P007 — Changelog

## 2026-12-22 — The message boxes are green

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The composer, the poll sheet's fields and the To field take the shared green
  fill and edge.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
