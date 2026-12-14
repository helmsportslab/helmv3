# P004 — Changelog

## 2026-12-14 — Strokes ledger, PR 1: the flag and the leg colours

Nothing a coach sees changes. The flag the ledger will ship behind, and the
four leg colours it marks legs with.

```text
Design package: docs/clubhouse/team-stats-ledger
PR/commit: agent/team-stats-ledger-1-flag-data
Contract IDs: none
Actions: none
Data impact: none
Held items: the motion exception (OPEN-DECISIONS 4)
```

### Changed

- `config/feature-flags.yml`: `clubhouse_team_stats_ledger`, release, off in
  every environment, expires 2027-03-14.
- `routes/stats.tsx`: reads the flag on the server and passes `ledger` to
  `StatsTeam`, which passes it to the desk and phone bodies
  (`StatsTeamPhoneShs`). Off, nothing renders differently: the only mark is a
  `data-ch-ledger` attribute, written only when the flag is on.
- `styles/tokens.css`: `--ch-leg-tee`, `--ch-leg-approach`, `--ch-leg-short`,
  `--ch-leg-putting`, light and dark (SPEC 5). Nothing reads them yet.

### Verification

- `npm run flags:check` clean; the stats route and team tests pass.
