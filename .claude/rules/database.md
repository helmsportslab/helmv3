---
paths:
  - "supabase/**"
  - "**/*.sql"
  - "src/lib/supabase/**"
  - "scripts/db/**"
---
# Database work
- Read `src/lib/types/database.ts` before writing SQL; guessed column names are the most common failure.
- Migrations are forward-only files in `supabase/migrations/`; what each must have (RLS, grants, indexes, headers):
  "What a migration must have" in `docs/operations/APPLY_PATH.md`. Try risky ones
  (RLS, grants, `DROP`, type changes, backfills) on the local stack first
  (`docs/operations/LOCAL_DATABASE.md`), then `npm run test:rls`. Once a
  migration is merged and reviewed, apply it yourself: rehearse it with its
  pgTAP checks on staging in one transaction ending in ROLLBACK, then run
  `node scripts/db/apply.mjs <file> --apply` from a clean main
  (`docs/operations/APPLY_PATH.md`). Deleting or overwriting stored data needs
  Nick's yes first, and no other database change does (`AGENTS.md` "Invariants").
- A migration that creates a `public` table or view names who may use it, with a `GRANT` or `REVOKE` in the same
  file (`src/test/schema/new-tables-name-their-access.test.ts` checks it).
- Everything about the database starts at `docs/database/README.md`. `supabase/migrations/HELD.md` lists migrations
  deliberately not applied: read its row before touching one.
- Server code uses `createClient()` from `@/lib/supabase/server`; client components use `@/lib/supabase/client`.
- Supabase: the claude.ai connector with all its current tools (SQL, migrations, branches, logs, advisors, edge
  functions, notebooks); `project_id` picks production (`qmnssrrolpinvwjjnufo`) or staging (`ybmwektreyrwjscxlogv`).
  Nothing blocks a tool or a destructive statement (`apply_migration` only asks first): check the target. Guidance: the `supabase` and
  `supabase-postgres-best-practices` skills (Supabase's official agent skills), plus `helm-supabase` for this repo's
  traps. What is enforced: `docs/CONTROL_PLANE_ENFORCEMENT.md`.
