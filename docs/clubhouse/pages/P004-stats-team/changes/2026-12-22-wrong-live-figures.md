# P004 — Changelog

## 2026-12-22 — Team Stats says only what the rounds can show

```text
Design package: none (root causes STAT-C2 and STAT-C3; items stats-02, stats-03)
PR/commit: claude/project-thread-ikw33k
Contract IDs: none
Actions: none
Data impact: none; no new read, no write, no migration
Held items: none
```

### Changed

- The "gap closed" ring is gone. It set the first week of the season against the
  latest one, so one good or bad week could swing it from 0 to 80 percent. One
  sentence takes its place: better, worse or no clear change against the window
  before, and what a normal swing is.
- The trend shades the team's usual week (mean and one spread, over the weeks
  with 3 whole rounds or more, 4 such weeks at least). A week resting on fewer
  than 3 rounds is an open dot. Tournament dots moved to the foot of the chart.
- "Biggest mover" is "Biggest movers": up to three players, those slipping
  first, and only a change past 2 standard errors (`deltaTone`, the rule the
  rest of Stats uses). With nobody past it the tile says so. It used to name the
  largest change, climbing or slipping, however few rounds it rested on.

### Verification

- `data/__tests__/stats-ledger.test.ts`, `__tests__/stats-ledger-ui.test.tsx`:
  the new cases failed on the old code first.
