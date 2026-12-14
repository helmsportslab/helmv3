# P005 — Changelog

## 2026-12-14 — Strokes ledger flag threaded through the shared stats route

Nothing on a player's page changes. `routes/stats.tsx` (shared with P004)
reads `clubhouse_team_stats_ledger` for the team page only; `StatsPlayer` is
untouched.

```text
Design package: docs/clubhouse/team-stats-ledger
PR/commit: agent/team-stats-ledger-1-flag-data
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Verification

- The stats route and player tests pass.
