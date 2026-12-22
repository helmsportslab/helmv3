# P001 — Changelog

## 2026-12-22 — The quick chat composer is a green box

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The composer at the foot of the CoachHelm quick chat takes the shared green
  fill and edge, and the shared focus ring while typing.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
