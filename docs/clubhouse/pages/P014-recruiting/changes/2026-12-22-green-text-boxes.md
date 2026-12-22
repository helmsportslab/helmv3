# P014 — Changelog

## 2026-12-22 — The prospect form shows its boxes on a phone

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Each answer in New prospect was bare text on its row. It is now a 44 px green
  box, and all of them start on one line.
- Due sits beside its label like the other rows.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
