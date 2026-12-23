# P004 — Changelog

## 2026-12-23 — Team Stats says what each change is measured against

```text
Design package: none (root causes STAT-C36 to C38, C43, REC-C25, QUAL-C31, EAR-C68, EAR-C83; items stats-30, 31, 32, 33, 38, 39 among them)
PR/commit:      agent/stats-polish
Contract IDs:   CTL-P004-042 added (Try again on Up next); CTL-P004-032 retired with the second link on a summary card
Actions:        none
Data impact:    no read, write or migration added on this page
Held items:     none
```

### Changed

- The five pillars name what their change is against ("change vs the window
  before", or "vs the earlier weeks" when there is no window before). All five
  use the same comparison. The score used one and strokes gained the other.
- "Last 8 weeks" is now "Last 8 weeks played". The line breaks where weeks were
  missed, and a week on too few rounds draws an open dot.
- Up next has a Try again button when tournaments don't load.
- A player in the list is read as one sentence, with a space between the parts.
- The export is called "Export stats (CSV)". It has a Team row and, for each
  player, the change, its normal swing and what it is measured against.
- The filter button says "Show 6 rounds" while something is chosen, counted
  for the player or team on screen.

### Verification

- `__tests__/stats-ledger-ui.test.tsx`, `__tests__/stats-team.test.tsx`,
  `__tests__/stats-filter-ui.test.tsx`, `data/__tests__/stats-ledger.test.ts`,
  `screens/stats/__tests__/team-export.test.ts`.
- Not checked: a browser or an iPhone.
