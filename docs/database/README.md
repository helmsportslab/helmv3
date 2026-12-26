# The database: start here

One page for every database question. Each answer is a command to run or a file to open.

## Which project is which?

All three apps (GolfHelm, BaseballHelm, Lift Lab) share one Supabase project per environment.

| Name | Project | Used by |
| --- | --- | --- |
| Production | `qmnssrrolpinvwjjnufo` | the live site and the iPhone app |
| Staging | `ybmwektreyrwjscxlogv` | `npm run dev`, previews, rehearsals |

- What this checkout uses: `npm run env:staging -- --check`. `npm run dev` refuses production; `npm run dev:prod` is the
  deliberate way to real data.
- Agents connect with the claude.ai Supabase connector (sign in once in claude.ai Settings, Connectors); `project_id`
  picks the database. `.mcp.json` defines no Supabase server, and no access token belongs in a config file.
- Traps when reading or writing (key order, the 1,000-row cap, long `.in()` lists): the `helm-supabase` skill.

## What is applied, what waits, and why?

`npm run db:status` reads both databases and prints it: applied, ready, waiting on purpose, never apply, and whether
staging has kept up. It is read-only. Trust it over any count in a document.

| You want | Read |
| --- | --- |
| Why a file waits, or must never be applied | `supabase/migrations/HELD.md` |
| The record of files already applied, up to 2026-12-20 | `docs/archive/database/HELD-2026.md` |

## How do I change it?

`docs/operations/APPLY_PATH.md` is the one path: write a migration, test it, have it reviewed, merge it, rehearse it on
staging, apply it, verify it. It also lists what a migration must have. Who may apply one is in `AGENTS.md` "Invariants".

- Try it on this Mac first: `docs/operations/LOCAL_DATABASE.md` (`npm run db:local`).
- After an apply that changes tables: `npm run db:types`, in a PR.
- The schema files are kept in step with the migrations: `docs/operations/DECLARATIVE_SCHEMA.md`.

## What does a table, rule or function look like?

| You want | Read |
| --- | --- |
| The list of tables, views, functions and enums | `docs/generated/database/TABLES.md` |
| Every column of every table | `docs/generated/database/COLUMNS.md` |
| The TypeScript types | `src/lib/types/database.ts` |
| The SQL of a table | `supabase/schemas/golf`, `baseball`, `lifting`, `shared` |
| The SQL of a function, access rule, trigger or view | `supabase/schemas/functions`, `policies`, `triggers`, `views` |
| Which tables a feature uses | the feature's hub in `docs/features/`, or `docs/generated/HELM_FEATURE_MAP.md` |
| Which tables are cleaned up, and when | `docs/operations/RETENTION.md` |
| Why a golf table works the way it does | the notes in `memory/context/golfhelm-database.md` |

Every table name starts with its app: `golf_`, `baseball_` or `helm_lifting_`. Shared ones, such as `users` and
`organizations`, have no prefix.

`docs/generated/database/` is written by `npm run docs:regen` from the types. Never edit it by hand.

## How do I check it?

| Check | What it proves | Needs |
| --- | --- | --- |
| `npm run test:rls` | who can read and write what | the local database running |
| `npm run db:check:local` | a change adds no new schema warning | the local database running |
| `npm run db:drift:check` | production still has a fixed list of things that must be true | production credentials |
| `npm run db:ledger-vs-catalog` | what the ledger says is applied really exists | production credentials |
| `npm run db:types:check` | the types match production | production credentials |

Which of these run by themselves: `docs/operations/GATES.md` and `docs/operations/SUPABASE_DRIFT_GUARD.md`.

## Getting data back

`docs/setup/BACKUP_AND_DISASTER_RECOVERY.md` says what is backed up; `docs/operations/RESTORE_RUNBOOK.md` is the
step-by-step.

## What went wrong before?

- August 2026, migrations applied but not recorded: `docs/operations/2026-08-26-migration-history-drift.md`.
- October 2026, production had changes no file described: `docs/operations/2026-10-28-prod-drift-capture.md`.
- Traps learned the hard way: `memory/context/agent-traps.md`.
