# P005 — Changelog

## 2026-12-14 — Strokes ledger body and its loading frame in the shared stats files

Nothing on a player's page changes. The ledger body, its loading skeleton and
its first-view motion are drawn for the team page only, and only with
`clubhouse_team_stats_ledger` on (off everywhere). The shared stats route and
skeleton files (`routes/stats.tsx`, `StatsRouteSkeleton`, `ShsSkeleton`,
`StatsBentoSkeleton`) take a `ledger` prop that a player's page never sets.

```text
Design package: docs/clubhouse/team-stats-ledger
PR/commit: agent/team-stats-ledger-2-ui
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Verification

- With the flag off, the team page's markup matches today's on desktop and
  phone (stats-ledger-ui), and today's skeletons are unchanged.
- The whole Clubhouse suite passes (1396 files).
