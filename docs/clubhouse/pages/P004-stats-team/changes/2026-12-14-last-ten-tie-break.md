# Team stats: one tie-break at the tenth round

- `lastTenRounds` breaks a same-day tie the way the season read orders
  rounds (`newestFirst`: the later posted first, then id). The strokes
  gained headline and leg totals now read the same ten rounds as the grid,
  trend and previous-window comparison when two rounds share the date at a
  player's tenth-round boundary. Codex flagged it on the merge train (#3004).

Verification: a new case in `data/__tests__/last-ten-hole-rounds.test.ts`,
the figure-window and team-figure suites, `npm run check:changed`.
