# P008 — Changelog

## 2026-12-22 — The wrapping card head is shared

```text
Design package: docs/clubhouse/changes/2026-12-22-one-look-any-sheet-order.md
PR/commit:      agent/ask-maximize
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The rule that lets a card's head wrap where room is narrow moved from
  `settings.css` to `ui.css`. Settings looks the same.

### Verification

- `src/clubhouse/__tests__/sheet-reach.test.ts`.
