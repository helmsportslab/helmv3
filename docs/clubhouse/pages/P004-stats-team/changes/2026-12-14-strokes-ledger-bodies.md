# P004 — Changelog

## 2026-12-14 — Strokes ledger, part 3: the desk and phone bodies (flag on only)

With `clubhouse_team_stats_ledger` on, the team page's overview cards give way
to the Strokes ledger. Off (every environment), nothing changes.

```text
Design package: docs/clubhouse/team-stats-ledger (SPEC, PLACEMENT)
PR/commit: agent/team-stats-ledger-2-ui
Contract IDs: none
Actions: none
Data impact: none (reads part 2's fields)
Held items: the motion exception (OPEN-DECISIONS 4)
```

### Changed

- `screens/stats/ledger/`: `LedgerDesk` (the 12-column body: hero 8 and
  "Where the strokes go" 4, five pillar widgets, heat table 9 and tiles 3,
  footnote), `LedgerPhone` (its own column: hero, tile carousel, the five
  pillars as one list, the players as one list), `LedgerHero` and
  `LedgerTrend` (figure, chips, gap ring, weekly trend with tournament pins
  and a desktop tip), `LedgerLegs`, `PillarWidget`, `PlayerHeat`,
  `LedgerTiles`, `ledger-model.ts` (copy and rules, pure).
- `StatsTeamPhoneShs`: with the flag on, the ready branch renders the ledger;
  every state before it (failed, first run, empty, filter empty, nine-hole,
  early read) is unchanged. A pillar opens the team game detail pinned at its
  leg, or team scoring (OPEN-DECISIONS 6).
- `StatsTeam`: the desk keeps Team putting, then Season bests, under the
  ledger (OPEN-DECISIONS 5).
- `styles/stats-ledger.css` (`.ch-stl-*`), loaded by the stats route.
- Preview: `/clubhouse-preview/stats?ledger=1` (and `&state=noevents`), the
  flag's body on sample preview data; the flag itself stays off.

### Interpretations

- The class year is not in the team read, so a player's second line is their
  rounds and scoring average.
- The Up next tile's progress bar and "qualifier rounds left" line have no
  data behind them and are left out; the tile shows the countdown, the event
  and the focus line built from the biggest gap.
