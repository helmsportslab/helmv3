# P015 — Changelog

## 2026-12-22 — The sign-in and join boxes are green

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Email and password, the emailed code, the team code and every field in the join
  steps take the shared green fill and edge.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
