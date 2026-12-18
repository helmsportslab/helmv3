# P005 — Changelog

## 2026-12-18 — Putt and measured-round reads batch into one call (no visible change)

The two shared stats loaders read a round's shots page by page. They now ask
the database once per chunk of rounds. Nothing on the player screen moves.

```text
Design package: none (no visible change)
PR/commit: agent/batch-rpcs
Contract IDs: none
Actions: none
Data impact: two read functions (20261216153200, held)
Held items: 20261216153200_golf_stats_shot_reads.sql; until it is applied
  the old paged reads answer, so the numbers are the same
```

### Changed

- `data/stats-common.ts` `loadPutts` calls `golf_round_putts` and
  `loadMeasuredRounds` calls `golf_round_tracked_holes`, one call per
  chunk of rounds.
- While either function is missing from the database (PGRST202 or 42883),
  the previous paged reads answer instead, so nothing breaks before the
  migration is applied.
