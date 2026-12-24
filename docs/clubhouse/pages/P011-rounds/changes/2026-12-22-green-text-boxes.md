# P011 — Changelog

## 2026-12-22 — The boxes in a round are green

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Round setup: name, course search and the yardage grid.
- Shot entry and the Edit shot sheet: the distance box.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
