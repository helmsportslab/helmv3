# P011 — Changelog

## 2026-12-22 — Home reads the same open rounds

```text
Design package: none (root cause home-02)
PR/commit:      claude/project-thread-es15cx
Contract IDs:   none on this page (Home: CH-16686, CH-16687, CH-16688)
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- The in-progress cards' read (`loadUnfinished`) is shared with player Home
  (`loadOpenRound`). It takes the posted rounds as a function, asked only when
  a card has every hole in. The Rounds page looks and reads as before: its
  completed list still goes beside the cards, not after them.

### Verification

- `src/clubhouse/__tests__/rounds-reads.test.ts` (same reads, same waves).
