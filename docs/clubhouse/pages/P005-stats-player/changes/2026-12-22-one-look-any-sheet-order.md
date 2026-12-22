# P005 — Changelog

## 2026-12-22 — The change chip keeps to Stats

```text
Design package: docs/clubhouse/changes/2026-12-22-one-look-any-sheet-order.md
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `stats.css` styles only its own change chip (`.ch-sgchg > .ch-delta`). It had
  also restyled the shared chip on other screens. Stats looks the same.

### Verification

- `src/clubhouse/__tests__/sheet-reach.test.ts`.
