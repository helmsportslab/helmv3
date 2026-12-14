# P005 — Changelog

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

- `stats-player.ts` gives each comparison row its registry metric id
  (`STATS_ROW_METRIC`) and the count it rests on (`sample`: made of n attempts
  for a rate, the holes, shots or rounds behind an average), each round its
  greens, fairways and scrambles as counts, and `extra` the strokes gained over
  the previous window (`sgCompare`), the window by round type (`byType`) and
  hole conversions (`holeSplits`: birdie conversion, par or better,
  bounce-back). `stats-detail.ts` reads `gir` with each hole. `stats-common.ts`
  adds `rateCount`; `stats-figures.ts` adds `holeSplits` and `splitByType`.

### Why

- Ask reads the figures through this page's loader, so its counts and splits are
  the page's own (one number, one source). The page draws none of the new
  fields.

### Verification

- Clubhouse stats tests (golden, parity, one-rate-source) unchanged and passing;
  `stats-ask-splits.test.ts`; `npm run check:changed` and `npm run
  clubhouse:check`. Nothing on the screen changes, so no browser pass was made.
