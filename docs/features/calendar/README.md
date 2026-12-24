# Calendar
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Team events (practices, qualifiers, tournaments, classes) on one calendar for coaches and players.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P006 — Calendar | [page docs](../../../docs/clubhouse/pages/P006-calendar/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/calendar.md) | [manifest](../../../config/clubhouse/pages/P006-calendar.json) (28 actions) |

## Implementation pointers
- UI: `src/clubhouse/screens/calendar/`, route `src/clubhouse/routes/calendar.tsx`; logic `src/lib/calendar/`.

## Accepting from a notification (iPhone, 2026-12-23)
An RSVP reminder push that names its event carries an Accept button (`src/lib/native/push-answers.ts`,
`src/clubhouse/shell/PushAnswers.tsx`); it writes through `respondToEvent`, so locks, invitations and membership are
checked as on Calendar. Needs an app build that registers the button.

## Shared references
- `docs/clubhouse/pages/P006-calendar/`; `docs/features/CALENDAR_COMPREHENSIVE_IMPLEMENTATION_PLAN.md` (history).

## Verification
`npm run test:file -- src/lib/calendar`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
