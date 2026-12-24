# Helm: engineering navigation

Helm Sports Labs builds GolfHelm (coaches and players, with CoachHelm, its AI coach), BaseballHelm and
Lift Lab: one Next.js App Router app (TypeScript strict, Tailwind) on Supabase, with a Capacitor iOS shell.
Clubhouse (`src/clubhouse/**`) is GolfHelm's only coach and player UI. This file is for every agent
(Claude Code, Codex, CI). `docs/agents/README.md` explains how the agent layer is organized.

## Invariants
- Go ahead without asking: read, build, test, branch, commit, push an
  `agent/*` branch, open a PR.
- Squash-merge without asking once every check is green: a finished redesign
  that matches the picked design, with no feature flag, or a fix batch. Anything
  touching scores, saved work, private data or database rules also needs a
  second agent's review.
- Ask once, by name: deploy (preview included), release, TestFlight upload, a
  migration or data change that deletes or overwrites stored data, deleting work
  that isn't yours. Ask every time before an email. Never repeat a question that
  is answered or still open.
- Production database changes: write a forward-only migration. Once it is
  merged to main and reviewed, apply it yourself: run it plus its pgTAP checks
  on staging (`ybmwektreyrwjscxlogv`) in one transaction ending in ROLLBACK,
  then `node scripts/db/apply.mjs <file> --apply` from a clean main, and report
  its VERIFY result. Never apply an unmerged or unreviewed migration.
- The only database changes that need Nick's yes are ones that delete or
  overwrite stored data: dropping a table or column, removing rows, replacing
  values (Nick, Dec 23). That covers doing it through `execute_sql` or a script,
  and a function, trigger or job that will do it later. Adding tables, columns,
  indexes, access policies or rows, and replacing a function, policy or index,
  delete no data. A migration held in `supabase/migrations/HELD.md` stays held
  until the reason in its row is settled.
- One Supabase project is production for all three apps
  (`qmnssrrolpinvwjjnufo`); the other (`ybmwektreyrwjscxlogv`) is staging for
  local and preview: `.env.local` is staging (`npm run env:staging`),
  `npm run dev` refuses production, and `npm run dev:prod` is the deliberate way
  to real data. Check `.env.local` before any script that writes. Keep RLS and
  the sport prefixes (`golf_*`, `baseball_*`, `helm_lifting_*`) intact.
- Never print or commit credentials. Never send email or messages on Nick's behalf unasked.
- Files you did not change that are dirty belong to another session: leave them alone.
- Report failed or skipped checks plainly. Never weaken, skip or delete a test to get green.

## Where things are
- Repo: `~/Helm/helmv3`. Task checkouts: `scripts/new-worktree.sh <task>` makes `agent/<task>` in
  `~/worktrees/helmv3/`; its `node_modules` is cloned from a shared store (never symlink it).
  Commit early: the clean-up sweep removes a clean checkout with no commit of its
  own once it has been idle for 6 hours, unless it was made with `--keep`.
- Is it live: `npm run release:status`. What the database has: `npm run db:status`. Reports, screenshots and handoffs
  from earlier tasks: `~/helm-audit-runs/INDEX.md` (`docs/agents/README.md`, Handoffs).
- Knowledge: start at `docs/INDEX.md` and read only the feature you are touching. Trust order:
  live state and generated files (`src/lib/types/database.ts`), then code and tests, then docs.
- UI work: `src/clubhouse/AGENTS.md` and the `ux-check` skill. Tools, browsers and sign-in:
  the `helm-tools` skill. Supabase: the claude.ai connector, all tools; `project_id` picks the database.

## Commands
- `npm run dev`; `npm run check:changed` (changed-file lint, fast typecheck, related tests);
  `npm run test:file -- <paths>`; `npm run typecheck`; `npm run lint`.
- `npm run build` when a `'use server'` surface changes (minutes: run it in the background to a log).
- `npm run test:rls` for a migration or policy; `npm run db:types` after a schema change.
- Never commit `docs/clubhouse/generated/**`, `WORLD_MODEL.*`, the document
  authority inventory or `component-catalog.json`: only main writes them. `npm
  run generated:build` refreshes your local copies, `npm run generated:restore`
  drops them from a branch.
- A merge that conflicts only in generated files: `npm run regen:resolve`. After a cleanup trips "lower it"
  ratchet tests: `npm run ratchets:lower` (only ever lowers records).
- Every script, one line each: `docs/generated/NPM_SCRIPTS.md`.
  Machine tools: `npm run doctor`.
- `npm run docs:check` after editing docs or agent files. Vercel CLI: `npm run vc -- <cmd>` (read-only; deploys: Invariants).
- New tests go in a `__tests__/` folder next to the code. Unit tests run offline.

## Usage

Default model is Sonnet 5.6 at high effort, subagents included. One session is
one job: `/clear` with a 5-line handoff when it changes. Run the narrowest check first, never paste whole
files or logs, and spawn a subagent only for parallel work. Full rules:
`docs/agents/USAGE.md`.

## Done
The change works and the checks that fit it ran with real exit codes; anything not run is named (the `finish-task`
skill has the full sequence).
Update the feature hub in `docs/features/` when behavior changes. Commit on a task branch, push,
open a PR, and write its title and body in the format of `docs/operations/PR_FORMAT.md`.

<!-- Written and kept by Next.js (`experimental.agentUpgrade`, on by default as
'security'): `next dev` re-adds the block between the markers if it is
missing or changed, so it is committed exactly as Next writes it. The
markdownlint comments sit outside the markers, where Next does not look. -->
<!-- markdownlint-disable MD013 -->
<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
<!-- markdownlint-enable MD013 -->
