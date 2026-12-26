# Feature: Team Access Control And RLS

## Status

- active

## Current State

Team access control defines who can see and mutate golf data across coaches, players, teams, admins, and shared team surfaces. It is enforced through a combination of Supabase RLS, server action auth checks, role/team membership tables, and route-level logic.

This feature is foundational: most GolfHelm features depend on it, and many review gates are designed to prevent accidental bypasses.

## Primary Entry Points

### Routes

- `src/app/golf/(dashboard)/**`
- `src/app/golf/join/[code]/**`
- `src/app/golf/admin/**`

### Actions And Services

- `src/app/golf/actions/auth.ts`
- `src/app/golf/actions/roster.ts`
- `src/app/golf/actions/teams.ts`
- `src/app/golf/actions/onboarding.ts`
- `src/lib/supabase/**`
- `src/lib/auth/**`

### Database And Tests

- `supabase/migrations/*.sql` — applied history, never hand-edited
- `supabase/schemas/**` — declarative current shape (Database Plan D2); see
  `docs/operations/DECLARATIVE_SCHEMA.md` for the edit → `db diff -f` → PR flow
- `supabase/tests/rls/*.sql`
- `src/test/lib/auth/**`
- `src/test/lib/cron/auth.test.ts`

## Core Data

- `users`
- `organizations`
- `memberships`
- `golf_coaches`
- `golf_players`
- `golf_teams`
- `golf_team_members`
- `golf_team_coach_staff`
- RLS policies across every `golf_*` table.

Use `docs/generated/database/TABLES.md` for table lookup and `docs/generated/database/COLUMNS.md` for exact columns.

## Business Rules

- Every server action must call `supabase.auth.getUser()` before any database access.
- Service-role key usage is allowed only in explicit admin/server-only boundaries.
- Browser code must never import server Supabase helpers or expose service-role credentials.
- Coach access to a team is through `golf_team_coach_staff`.
- Organization membership is not self-service (S1, `20261016200000_coach_organization_pin.sql`).
  From the client, a golf or baseball coach row's `organization_id` may only be set to null, left
  unchanged, or set to an organization the caller created in the last 5 minutes that nobody else
  coaches (golf onboarding). `organizations.created_by` records the client creator. Every other
  join goes through the service role (staff invites, approve and decline, baseball onboarding) or a
  SECURITY DEFINER function (`helm_lifting_accept_invite`). Triggers check `current_user`, so those
  paths pass. A Lift Lab coach cannot move their own row or reactivate it after removal. A Lift Lab
  invite needs `helm_lifting_can_invite_coach`. An organization can be deleted from the client only
  by its sole coach, or by its creator in onboarding's rollback (`can_delete_organization`). A
  baseball team stays in its organization. `supabase/tests/rls/coach_organization_pin.sql` is the
  contract.
- Players can read or mutate only their own/team-allowed records, depending on the feature.
- Every new table needs RLS enabled and policies in the same migration.
- Security definer functions must pin `search_path`.
- Completed golf rounds may be changed only by protected submit flows, with a
  separately scoped service-only exception for derived strokes-gained cache
  fields and CoachHelm terminal-processing metadata; no client or coach write
  may alter completed score history.
- Bare unprefixed sport tables such as `players`, `coaches`, `teams`, and `rounds` are wrong.

## UI Contract

- Permission-denied states should be explicit and calm, not blank screens.
- Team/admin/account destinations belong in drawer or secondary navigation,
  not duplicated across bottom nav.
- Mobile changes must follow `AGENTS.md` Standard or Action header patterns.
- A route's `loading.tsx` reserves the page's paint at t=0 — for a
  `'use client'` page holding its own `loading` state that is that
  component's loading branch, not its settled layout. A route whose
  `page.tsx` is a pure `permanentRedirect` shim renders `bg-canvas` only:
  no geometry, and no real `<h1>` for a screen that never mounts.
  Reference implementation: `dashboard/alerts/loading.tsx`.

## Known Risk Areas

- Broad `.from()` queries in server actions before auth checks.
- New migrations creating tables without same-file RLS policies.
- Coach/team joins accidentally using stale `team_id` assumptions.
- Admin or cron code leaking into client bundles.
- RLS tests passing locally while live Supabase migration history drifts.
  Production's `hlci_insert` had silently lost its organization check (found
  2026-10-16), so compare live `pg_policies` with `supabase/schemas/**` before
  trusting a local pass.
- Any policy that trusts "a coach row in organization X" is only as safe as the
  guard on `organization_id`; prefer team-staff checks
  (`is_golf_team_coach(team_id)`).

## Tests To Prefer

- pgTAP RLS tests under `supabase/tests/rls/*.sql`.
- Unit tests for auth helpers and cron auth.
- Review Gate custom rules for server action auth and table naming.
- Supabase local replay and lint for migrations.

## Related Docs

- `AGENTS.md`
- `CLAUDE.md`
- `memory/glossary.md`
- `memory/context/golfhelm-database.md`
- `docs/architecture/USER_ROLE_DATA_OWNERSHIP.md`
- `docs/v3-rls-template.md`
- `docs/security/S4_TEAMMATE_READ_AUDIT_2026-10-21.md`
