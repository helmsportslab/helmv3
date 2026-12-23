# P011 — Changelog

## 2026-12-23 — Team rounds shows a qualifier's own board

```text
Design package: none (root cause qualifiers C37)
PR/commit:      branch agent/qualifiers-polish
Contract IDs:   none
Actions:        none
Data impact:    none. The page reads each season qualifier's board beside the rounds
Held items:     none
```

### Changed

- **Same order in both places.** A qualifier on Team rounds is ranked by the
  qualifier page's own board: the best rounds that count, the coach's score
  corrections, and the standings kept at the close. Before, it ranked every round
  the page listed, so the two could disagree.
- **Withdrawn and disqualified players** sit below the field, marked WD or DQ.
- **A player who left the team** keeps their row, below the field with no place, as
  on the qualifier page.
- **Best rounds.** The heading says how many rounds count when not all do.
- **A board that can't be read** shows the season's events as not loaded, never a
  board without its corrections.

### Verification

- `src/clubhouse/__tests__/season-board-parity.test.ts` and
  `src/clubhouse/data/__tests__/team-rounds-former.test.ts`.
