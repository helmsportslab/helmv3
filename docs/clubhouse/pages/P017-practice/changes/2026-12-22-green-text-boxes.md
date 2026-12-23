# P017 — Changelog

## 2026-12-22 — The practice boxes are green and line up

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Day and time: the three boxes start on one line with room between them. The
  values were bare text at the right edge.
- Plan name: a green box while it is edited, at the name's own size. A phone used
  to shrink it to 16 px.
- Desktop plan details: the day and time keys match the fields under them.
- The minutes control takes the same fill and edge.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
