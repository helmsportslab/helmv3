# P001 — Changelog

## 2026-12-16 — A push hides only the figures that fly

```text
Design package: none (continuity pass, owner ask 2026-12-16)
PR/commit:      agent/premium-continuity
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `styles/shell.css`: while a push carries figures (`data-ch-sharing`), a
  marked figure nothing flies to (`data-ch-share-stay`, set by
  `lib/share-morph.ts`) stays on show instead of hiding until the push lands.

### Why

- A push now carries several figures; one with no match on the row (the
  profile's other figure) no longer blinks in at the end.

### Verification

- Unit: `lib/__tests__/share-morph.test.ts`; frames in Playwright WebKit at
  402 x 874 (PR description).
