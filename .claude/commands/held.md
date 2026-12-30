---
description: List migrations still on HOLD in supabase/migrations/HELD.md (read-only)
---

`/held` — run `npm run db:status` first (it reads both databases and says when
HELD.md is wrong). For the reasons, read `supabase/migrations/HELD.md` and print
only the rows of "The register" table whose `status` column is **HOLD** (skip OBSOLETE, APPLIED and
any other status): migration filename, why, and decided date, plus any ordering
prerequisite the row names.

A row records why a migration was not applied. This command only lists. To apply
one, settle the row's reason first (AGENTS.md "Invariants" says which changes need Nick's yes),
follow `docs/operations/APPLY_PATH.md` (`--held-override <row anchor> --reason
"..."`), and update the row when you do.
