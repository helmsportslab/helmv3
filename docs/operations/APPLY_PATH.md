# Apply path

A migration reaches production through `npm run db:apply` or a connected
write-capable Supabase MCP. Everything before the selected path is preparation;
each path prints PASS/FAIL and refuses to proceed on the first FAIL. You run
the flow yourself once the migration is merged and reviewed; one that
deletes or overwrites stored data also needs Nick's yes (AGENTS.md
"Invariants"): rehearse risky kinds (RLS, grants, `DROP`, type changes,
backfills) on the local Docker stack, apply, then verify.

## What a migration must have

The standard for every migration and policy change, and what
`db-migration-reviewer` checks. One production project serves Golf, Baseball and
Lift Lab, with minors among its users: a leak from one team to another is the
worst failure this repo can have. RLS patterns and the tests they need:
`docs/v3-rls-template.md`.

- **RLS on every table.** `CREATE TABLE` ships with `ENABLE ROW LEVEL SECURITY`
  and at least one `CREATE POLICY` in the same migration.
- **No cross-team `USING (true)` on personal data.** Reads go through the
  canonical helpers (`is_team_coach`, `is_team_player`,
  `is_baseball_team_staff`, `current_player_id`, `can_view_baseball_player`).
- **No grant to `anon` or `PUBLIC`.** Anyone holding the publishable key is
  `anon`, and Postgres gives `PUBLIC` `EXECUTE` on every new function. So each
  `SECURITY DEFINER` function comes with
  `REVOKE EXECUTE ON FUNCTION fn(args) FROM PUBLIC, anon;` and a `GRANT` to the
  role that needs it, unless anonymous access is meant and the body gates it.
  Recreating a materialized view grants it to `anon` again: revoke again.
- **`SECURITY DEFINER` pins `search_path`** (`''`, or `'public'` where the
  existing functions do).
- **Forward-only.** Never edit a migration that is on main; fix it with a new
  one. One purpose per migration.
- **Indexes** on every foreign key column and every column an RLS predicate
  reads.
- **Enum values** arrive in a migration of their own, before the one that uses
  them (Postgres 55P04).
- **Populated tables:** a new `CHECK` is added `NOT VALID` and validated in a
  separate step.
- **Nothing a user made is lost:** no DELETE-then-INSERT in save, submit or sync
  SQL; importers update or merge. A `DROP`, `TRUNCATE`, type narrowing or
  unscoped `DELETE` needs a stated way back and a rehearsal on the local stack.
- **Repeatable:** `IF [NOT] EXISTS` guards, and `DO $$ … $$` around renames.
- **`-- ROLLBACK:` and `-- VERIFY:` blocks** (step 1 below).
- **`supabase/schemas/**` in step** (`docs/operations/DECLARATIVE_SCHEMA.md`).

A file in `supabase/migrations/` is not proof that it ran, and the ledger has
been wrong before: check `information_schema` or `pg_policies` before relying on
a column or policy.

## Flow

1. **Write the migration**, additive, meeting "What a migration must have"
   below. If it
   mutates data/DDL (INSERT/UPDATE/DELETE/DROP/ALTER), it MUST carry a
   `-- ROLLBACK:` block (how to undo it, or a named reason none is needed)
   and a `-- VERIFY:` block (`SELECT`s that must each return >= 1 row
   post-apply; continuation lines are joined until a `;`, so one query may
   span several lines, and a line starting a new top-level `select` or
   `with <name> as` ends the query before it, terminated or not). **Every
   line of a VERIFY query starts with `-- VERIFY:`**, continuation lines
   included: a plain `-- ` continuation (what a comment reflow to
   sqlfluff's 80-column LT05 limit produces) is dropped, the query runs cut
   off, and `npm run check:migration-headers` fails. Keep each query on one
   line where it fits (end a long one with `-- noqa: LT05`), or continue it
   on prefixed lines. The rollback marker is likewise the exact
   `-- ROLLBACK:` (with the colon); a pointer to `supabase/rollbacks/` goes on
   that line. Example of a two-line query:

   ```sql
   -- VERIFY: select 1 where to_regclass('public.golf_example') is not null
   -- VERIFY:   and to_regclass('public.golf_example_items') is not null;
   ```

   See `docs/operations/DECLARATIVE_SCHEMA.md` for the schema file this
   migration should also update if one exists for the object changed.
2. **pgTAP** — add/extend a test under `supabase/tests/rls/`; `npm run
   test:rls` runs it against the local stack (`npm run db:local` first).
3. **`scripts/db/check-migration-headers.mjs`** (`npm run
   check:migration-headers`) fails the PR if a new migration needs headers
   and lacks them. Pre-existing files are grandfathered in
   `config/baselines/.migration-headers-baseline.json` — a ratchet, it only shrinks.
4. **PR + review** — review the SQL and target. Use
   `db-migration-reviewer` when the risk warrants an independent look; an agent
   review is optional.
5. **Replay in CI** — the Supabase lint + RLS tests job in `ci.yml` replays
   every migration against a fresh database.
6. **Merge to `main`.**
7. **`npm run db:apply -- <migration-file>`** (dry run by default):
   - HEAD is `main`, clean, and the file is reachable from `origin/main`.
   - The file is not `HOLD`/`OBSOLETE` in `supabase/migrations/HELD.md`
     (or `--held-override <row anchor> --reason "..."` is passed
     deliberately).
   - The ledger doesn't already carry the file's version.
   - The filename matches `<14-digit version>_<name>.sql` and the file
     contains no `CONCURRENTLY` (see below).
   - Prints a PITR marker timestamp — record it before taking a backup.
   - Prints the plan: the exact SQL body `--apply` would send.
8. **Apply** — `npm run db:apply -- <migration-file> --apply` sends that one
   file, re-reads the ledger, runs the file's own `-- VERIFY:` queries, and
   prints recorded-vs-applied. A connected write-capable Supabase MCP is also
   valid after the same SQL and target review (stamp the filename's version in
   `schema_migrations` afterwards, since the MCP records its own).
9. **Verify** — inspect the executed `-- VERIFY:` results and run any
   additional schema/RLS checks needed by the change. Repeat a query only
   when its outcome is uncertain or the database changed afterward.
10. **Staging follows by itself.** After a verified apply, `db:apply` sends
    staging every file production has and staging lacks
    (`scripts/db/staging.mjs`): one transaction per file, with its `-- VERIFY:`
    queries inside, so a failed check rolls that file back. Exit 3 means
    production is applied and only staging failed. By hand:
    `npm run db:staging` lists, `-- --rehearse` rolls back, `-- --apply` applies.
    After applying through the MCP, run it yourself.
11. **`npm run db:status`** — confirm the result. It fails when a HELD.md row
    still says HOLD for a file production has, or when staging is behind.

## One-click apply — the `db-apply` GitHub workflow

`.github/workflows/db-apply.yml` (`Actions → db-apply → Run workflow`) runs
steps 7–9 above on a GitHub runner under the repo's `SUPABASE_ACCESS_TOKEN`,
`SUPABASE_PROJECT_ID` and `SUPABASE_DB_PASSWORD` secrets, so nobody types a
production password into a terminal. Inputs: `migration` (bare filename),
`mode` (`dry-run`, the default, or `apply`), `allow_out_of_order`,
`held_override` + `reason`. It refuses any ref but `main`, links the CLI,
then lists every migration production is missing: the named file must
itself be pending, and if any OLDER migration is still pending the run
stops unless `allow_out_of_order` is ticked deliberately — newer pending
migrations are simply left untouched, since this path sends only the one
named file (see "One file means one file" below). The step summary carries
the pending list, the dry-run plan, and — with `mode: apply` — the
`-- VERIFY:` results.

## One file means one file

`--apply` sends the migration through `supabase db query --file … --yes --remote`
(CLI v3: `--yes` is the go-ahead every hosted change now asks for),
not `supabase db push`. `db push` applies EVERY pending migration;
`--include-all=false` does not narrow that to the named one — it only
excludes migrations older than the remote ledger tip. The body sent is the
reviewed file byte for byte plus one appended `insert` recording the version
in `supabase_migrations.schema_migrations`, the row `db push` would have
written.

No `begin;`/`commit;` is added. The Management API behind `--linked` already
runs a multi-statement body in a single transaction, so the migration and its
ledger row commit or roll back together. Two consequences:

- A migration containing `CONCURRENTLY` cannot take this path and is refused
  up front, since `CREATE INDEX CONCURRENTLY` will not run inside a
  transaction block.
- `supabase db query --local` cannot rehearse a migration at all — it uses
  the extended query protocol and rejects any multi-statement file. Rehearse
  against the local stack with `psql` instead.

`db query` exits 1 on a SQL error and 0 on success (measured on the pinned
CLI, 2.115.0), so a failed apply throws rather than reporting green. The
ledger re-read and the `-- VERIFY:` queries still run even when the apply
reports failure, and that is deliberate: the apply can fail on the response
while the server has already committed, and those two steps are the only
partial-commit detector. Do not restructure them into an early exit.

Every read passes `--agent no` and goes through `scripts/db/query-json.mjs`.
The CLI's `--output-format json` prints `{"rows": [...]}` only when it
detects an AI agent (`CLAUDECODE`, `CODEX_*`, …) and a bare `[...]` array
everywhere else, including the workflow runner. Reading `.rows` with a `[]`
fallback turned every CI result into 0 rows: three applied migrations
(2026-09-23/24) reported FAIL on the ledger re-read and VERIFY, and the
preflight "ledger does not already carry this version" check passed
vacuously on every run until then. The parser now throws on any shape it
does not recognise instead of defaulting to zero rows.

The CONCURRENTLY refusal strips whole-line `--` comments only. A trailing
comment on a code line (`create index x; -- CONCURRENTLY was considered`)
will trip it and refuse an otherwise fine file. That is fail-closed and
deliberate — the cost is one manual review, against a half-applied migration.

Because other pending migrations are now skipped rather than swept in,
`db-apply.yml`'s guard checks for the opposite hazard: applying a file while
OLDER migrations are still pending lands it out of order, which needs
`allow_out_of_order` ticked deliberately.

## HOLD / OBSOLETE

`supabase/migrations/HELD.md` is the register for anything that can't take
this path cleanly: a migration held back on purpose, one applied through a
different route and later reconciled, or one superseded before it shipped.
`db:apply` reads it and refuses past a `HOLD`/`OBSOLETE` row without
`--held-override`. A HOLD row is guidance: read its reason and any ordering
prerequisite, then override and update the row when you apply it.
