# Roles and permissions
Status: current. Behavior lives in the Clubhouse page docs linked below; this hub only routes. Owner: Nick.

## Purpose and roles
Who can see and change what: coach, player, staff and admin, per team; enforced by RLS in the database.

## Observable behavior
Written down and approved in the Clubhouse page docs. Read these, not this file:

| Page | Behavior, design, wiring | Every state (errors, empty, loading, toasts) | Every button and action |
| --- | --- | --- | --- |
| P015 — Auth | [page docs](../../../docs/clubhouse/pages/P015-auth/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/auth.md) | [manifest](../../../config/clubhouse/pages/P015-auth.json) (3 actions) |
| P008 — Settings | [page docs](../../../docs/clubhouse/pages/P008-settings/PAGE.md) | [catalog](../../../docs/clubhouse/catalog/settings.md) | [manifest](../../../config/clubhouse/pages/P008-settings.json) (29 actions) |

Who can open each address: [CLUBHOUSE_ROUTE_MAP](../../clubhouse/generated/CLUBHOUSE_ROUTE_MAP.md).

## Implementation pointers
- Server: `src/lib/auth/` (`golf-dashboard-role.ts`, `ownership.ts`, `verify-player-access.ts`, `session.ts`).
- Database: RLS policies in `supabase/migrations/`, tested by pgTAP in `supabase/tests/`.
- A team's name and join code, and the school's details, are the head coach's to change; nobody signed in deletes a
  team. Baseball also lets staff with the settings permission change the school. One coach's staff never reach another
  team's records: `supabase/tests/rls/golf_team_and_school_head_coach_only.sql`, migration 20261223050100.
- Account deletion (App Store 5.1.1(v)):
  `src/app/api/account/delete/route.ts`, one atomic auth delete. The
  shared demo accounts get 403 (`src/lib/demo/shared-demo-account.ts`).
  No foreign key may block it, and team content (goals, lineups, camps,
  plans, tasks, conversations) stays with the creator set to NULL:
  `supabase/tests/rls/account_delete_never_blocked.sql`, migration
  20261213140000. A person's own messages go with them. Behavior: P008.

## Shared references
- `docs/architecture/USER_ROLE_DATA_OWNERSHIP.md`; `docs/architecture/system-maps/helm-database-map.md`.

## Verification
`npm run test:rls`; `npm run test:file -- src/lib/auth`.

## Gaps and history
Older plans and audits stay where they are; link them here when they matter.
