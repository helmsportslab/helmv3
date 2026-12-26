# Rounds and shot tracking
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Players enter rounds hole by hole (scores, and shots when tracked); coaches review them.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P011 — Rounds | [page docs](../../../docs/clubhouse/pages/P011-rounds/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/rounds.md) | [manifest](../../../config/clubhouse/pages/P011-rounds.json) (11 actions) |
| P017 — Practice | [page docs](../../../docs/clubhouse/pages/P017-practice/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/practice.md) | [manifest](../../../config/clubhouse/pages/P017-practice.json) (13 actions) |

## Implementation pointers
- UI: `src/clubhouse/screens/rounds/` (entry in `entry/`, review in `RoundReview.tsx`), live rounds `src/clubhouse/live/`.
- Routes: `round-new`, `round-continue`, `round-review`, `round-recover`, `rounds`, `team-rounds` in `src/clubhouse/routes/`.
- Rules: `src/lib/golf/shot-entry-rules.ts`, `round-entry-validation.ts`, `round-countable.ts`, `shot-tracking-classification.ts`,
  `round-correction/` (a posted hole corrected; event rounds wait for the coach).

## Shared references
- How it was built, in detail (engineering notes; the code wins where they disagree): [`golf-round-lifecycle`](../../../memory/features/golf-round-lifecycle.md), [`shot-tracking`](../../../memory/features/shot-tracking.md).
- `docs/features/SHOT_TRACKING_DATA_FLOW.md`, `docs/features/SHOT_TRACKING_VERIFICATION.md`, `docs/clubhouse/pages/P011-rounds/`.

## Verification
`npm run test:file -- src/lib/golf`; Clubhouse round entry e2e `e2e/clubhouse-round-entry.spec.ts`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
