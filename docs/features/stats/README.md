# Stats
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Team and player statistics: scoring, strokes gained and trends, for coaches and players.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P004 — Stats (team) | [page docs](../../../docs/clubhouse/pages/P004-stats-team/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/stats-team.md) | [manifest](../../../config/clubhouse/pages/P004-stats-team.json) (5 actions) |
| P005 — Stats (player) | [page docs](../../../docs/clubhouse/pages/P005-stats-player/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/stats-player.md) | [manifest](../../../config/clubhouse/pages/P005-stats-player.json) (9 actions) |

## Implementation pointers
- UI: `src/clubhouse/screens/stats/`, route `src/clubhouse/routes/stats.tsx`, page `src/app/golf/(dashboard)/dashboard/stats/`.
- Formulas: `src/lib/golf/stat-formulas.ts`, `strokes-gained.ts`, `sg-benchmarks.ts`, `countable-round-stats.ts`.
- Shot reads: `src/clubhouse/data/stats-common.ts` (`loadMeasuredRounds`,
  `loadPutts`) call `golf_round_tracked_holes` and `golf_round_putts`
  (migration `20261216153200`), one call per chunk of rounds; while either
  function is missing (PGRST202/42883) they fall back to the paged
  `golf_shots` reads, which `stats-shot-rpcs-parity.test.ts` holds them to.

## Shared references
- How it was built, in detail (engineering notes; the code wins where they disagree): [`stats-analytics`](../../../memory/features/stats-analytics.md).
- `docs/clubhouse/pages/P004-stats-team/`, `P005-stats-player/`.

## Verification
`npm run test:file -- src/lib/golf`; speed: `npm run clubhouse:perf` (see its header).

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
