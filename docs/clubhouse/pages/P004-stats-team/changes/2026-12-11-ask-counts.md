# P004 — Changelog

## 2026-12-11 — Counts and splits for Ask, nothing drawn changes

```text
Design package: Nick, 11 Dec 2026, Ask data package ("Attempts beside every rate", "One metric id per stat", splits)
PR/commit:      agent/ask-data
Contract IDs:   none
Actions:        none
Data impact:    none (new optional fields on the loader's return; one more column read, golf_holes.gir)
Held items:     none
```

### Changed

- `stats-team.ts` gives the greens and scrambling figures the count they rest on
  (`sample`, from `stats-common.ts` `rateCount`). Shared with P005:
  `stats-figures.ts`, `stats-detail.ts` (new optional fields only).

### Why

- Ask reads the figures through this page's loader, so its counts and splits are
  the page's own (one number, one source). The page draws none of the new
  fields.

### Verification

- Clubhouse stats tests (golden, parity, one-rate-source) unchanged and passing;
  `stats-ask-splits.test.ts`; `npm run check:changed` and `npm run
  clubhouse:check`. Nothing on the screen changes, so no browser pass was made.
