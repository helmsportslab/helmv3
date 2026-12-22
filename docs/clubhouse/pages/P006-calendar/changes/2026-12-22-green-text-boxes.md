# P006 — Changelog

## 2026-12-22 — The event title is a box

```text
Design package: docs/clubhouse/changes/2026-12-22-green-text-boxes.md
PR/commit:      agent/form-boxes
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The title in New event and Edit event was a line of text over a hairline. It is
  now a green box like the fields under it. A missing title turns its edge amber.

### Verification

- `src/clubhouse/styles/__tests__/input-box.test.ts`; Playwright WebKit at 402 px.
