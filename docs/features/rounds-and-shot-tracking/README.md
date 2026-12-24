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
- Rules: `src/lib/golf/shot-entry-rules.ts`, `round-entry-validation.ts`, `round-countable.ts`, `shot-tracking-classification.ts`.

## From the iPhone (2026-12-23)
- "Continue my round" (Siri, Shortcuts) opens `/golf/dashboard/rounds/continue`, which redirects to the player's own
  unfinished round, or the library with none.
- A Lock Screen card for the round being scored is driven from `entry/use-live-round.ts` and
  `src/lib/native/live-round.ts`. It does nothing until an app build announces `liveActivityV1`; the widget target it
  needs does not exist yet (`ios/App/HelmWidgets/README.md`).

## Shared references
- `docs/features/SHOT_TRACKING_DATA_FLOW.md`, `docs/features/SHOT_TRACKING_VERIFICATION.md`, `docs/clubhouse/pages/P011-rounds/`.

## Verification
`npm run test:file -- src/lib/golf`; Clubhouse round entry e2e `e2e/clubhouse-round-entry.spec.ts`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
