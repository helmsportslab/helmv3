# P004 — Changelog

## 2026-12-14 — Strokes ledger, part 2: the ledger's data (flag on only)

Nothing a coach sees changes. With `clubhouse_team_stats_ledger` on, the team
read derives the ledger's figures from what it already reads, and reads the
team's tournaments. Off, the read is today's: no field is added and the
tournaments are not read (pinned by a test).

```text
Design package: docs/clubhouse/team-stats-ledger (DATA-CONTRACT)
PR/commit: agent/team-stats-ledger-1-flag-data
Contract IDs: none
Actions: none
Data impact: one read of golf_tournaments (id, name, start_date, end_date) for the coach's own team, flag on only; no write, no migration
Held items: none
```

### Changed

- `data/stats-ledger.ts` (pure): `fairwaysRate`, `doublesPerRound`,
  `gapClosed`, `biggestGap`, `gapShare`, the biggest mover (a player's newer
  half against their older half in one leg, four whole rounds at least),
  `ledgerEvents`.
- `data/stats-ledger-events.ts`: the tournaments read, with its own
  `eventsError`; it never throws, so it never fails the page.
- `data/stats-team.ts`: `loadTeamStats({ ledger })` adds the fields above,
  `fairwaysTour` (the Tour's `fairway_pct`) and `ledgerToday` (today on the
  team's calendar). Strokes gained stays against the team's Tour.
- `screens/stats/ledger/ledger-pillars.ts`: `LEDGER_PILLARS`, the five
  pillars (Off the tee, Approach, Around the green, Putting, Scoring).

### Verification

- `data/__tests__/stats-ledger.test.ts`: each rule, flag off adds nothing and
  reads no tournaments, flag on leaves every other field equal, a women's team
  reads the LPGA Tour, a failed tournaments read leaves the page loaded.
