# P002 — Changelog

## 2026-12-22 — The brief keeps its gap on a phone

```text
Design package: docs/clubhouse/changes/2026-12-22-one-look-any-sheet-order.md
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- On a phone the coach's brief stands 4px under the greeting, as `home.css`
  always said. A reset that loads later had taken the gap away in the app.

### Verification

- `src/clubhouse/__tests__/sheet-order.test.ts`.
