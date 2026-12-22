# Qualifiers
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Coaches run qualifying rounds; standings decide who travels.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P009 — Qualifiers | [page docs](../../../docs/clubhouse/pages/P009-qualifiers/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/qualifiers.md) | [manifest](../../../config/clubhouse/pages/P009-qualifiers.json) (17 actions) |
| P016 — Tournaments | [page docs](../../../docs/clubhouse/pages/P016-tournaments/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/tournaments.md) | [manifest](../../../config/clubhouse/pages/P016-tournaments.json) (16 actions) |

## Implementation pointers
- UI: `src/clubhouse/screens/qualifiers/`, route `src/clubhouse/routes/qualifiers.tsx`.
- The coach's phone leaderboard is Zones + Race (`src/clubhouse/screens/qualifiers/board-v2/`, design in `docs/clubhouse/qualifier-leaderboard/`). It has no feature flag: the route draws it for a coach, and a player's page is unchanged.
- Rules: `src/lib/golf/qualifier-*.ts` (standings, lifecycle, exemptions, adjustments).

## Shared references
- How it was built, in detail (engineering notes; the code wins where they disagree): [`qualifiers`](../../../memory/features/qualifiers.md).
- `docs/clubhouse/pages/P009-qualifiers/`.

## Verification
`npm run test:file -- src/lib/golf`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
