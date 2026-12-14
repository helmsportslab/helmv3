# P004 — Changelog

## 2026-12-14 — Strokes ledger, part 4: its loading shape and the phone swatches (flag on only)

With `clubhouse_team_stats_ledger` on, the team page loads in the ledger's shape. Off (every environment), today's skeletons
are unchanged.

```text
Design package: docs/clubhouse/team-stats-ledger (SCREENS)
PR/commit: agent/team-stats-ledger-2-ui
Contract IDs: none
Actions: none
Data impact: none
Held items: the motion exception (OPEN-DECISIONS 4)
```

### Changed

- `ledger/LedgerSkeleton.tsx`: the desk (hero and legs, five pillars, heat table and tiles) and the phone (hero, tiles, the
  pillars and players lists) with titles drawn and the shared static bars (`.ch-skel`, `--ch-skel-base`). The route's loading
  page reads the flag on the server and passes it to `StatsRouteSkeleton`; the preview shows it at
  `/clubhouse-preview/stats?ledger=1&state=loading`.
- The phone's player swatches get an edge in their tone (`--ch-chart-gain`, `--ch-chart-loss`, `--ch-ink-400` when flat), so
  each swatch meets 3:1 against the card in light and dark; the fill's strength still shows the size.
