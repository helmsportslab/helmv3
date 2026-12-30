# Helm Sports Labs

[![CI](https://github.com/njrini99-code/helmv3/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/njrini99-code/helmv3/actions/workflows/ci.yml)
[![CodeQL](https://github.com/njrini99-code/helmv3/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/njrini99-code/helmv3/actions/workflows/codeql.yml)
[![Review Gate](https://github.com/njrini99-code/helmv3/actions/workflows/review-gate.yml/badge.svg?branch=main)](https://github.com/njrini99-code/helmv3/actions/workflows/review-gate.yml)

Multi-sport SaaS platform for college athletics, built by Helm Sports Labs.

## Products

- **BaseballHelm** — college baseball recruiting (coaches ↔ players) plus
  in-season team management (roster, calendar, messaging, Lift Lab).
- **GolfHelm** — college golf team management (roster, rounds, stats,
  qualifiers, travel) with the **CoachHelm** AI layer for insights,
  patterns, and player development.

## Stack

Next.js 16 (App Router) · TypeScript (strict) · Supabase (Postgres + Auth
+ Storage) · Tailwind CSS

## Getting started

Humans setting this up locally (macOS):

```bash
brew bundle               # every CLI tool the repo calls (see Brewfile)
fnm install && fnm use    # Node version from .nvmrc
npm ci                    # app deps, plus repo-pinned Supabase/Vercel CLIs
npm run doctor            # confirms Node, CLIs, Docker and tools
```

Running database audits from your machine:
[`docs/setup/RUN_ON_YOUR_MACHINE.md`](docs/setup/RUN_ON_YOUR_MACHINE.md).

AI agents working in this repo: [`AGENTS.md`](AGENTS.md) is the operating
guide; [`CLAUDE.md`](CLAUDE.md) adds Claude Code specifics (launch with `h`).

For the full documentation map, see [`docs/INDEX.md`](docs/INDEX.md).

**Git hooks:** `npm install` wires these automatically (the `prepare`
lifecycle script, `scripts/setup-hooks.mjs`); run `npm run hooks:install` to
do it by hand. It points `core.hooksPath` at the tracked `.githooks/`
directory instead of the untracked, unreviewable `.git/hooks/`. Two hooks
live there today: `pre-commit` (remind you to run `npm run db:types` when a
migration is staged, and run `gitleaks protect --staged` if `gitleaks` is
on PATH) and `pre-push` (typecheck, eslint, the lint ratchet, sqlfluff,
gitleaks, markdownlint, and generated-docs freshness — each scoped to only
the files the push actually changes; see "Before you push" in
[`docs/operations/CI_RUNBOOK.md`](docs/operations/CI_RUNBOOK.md)); a missing local tool is skipped,
not failed, when CI's Review Gate still covers it.
**`core.hooksPath` lives in the SHARED git config** (`.git/config` at the
common dir), not per-worktree — `setup-hooks.mjs` writes the *relative*
value `.githooks`, which git resolves against each working tree's own top
level, so one shared config entry still runs each worktree's own checked-out
hooks rather than pinning every worktree to whichever checkout last ran
`npm install`.

## Common commands

```bash
npm run dev          # Dev server (localhost:3000)
npm run typecheck    # TypeScript check
npm run lint         # ESLint
npm run build        # Production build
npm test             # Unit tests (Vitest)
npm run test:all     # Every Vitest project (RLS policies: npm run test:rls, pgTAP)
npm run test:e2e     # Playwright end-to-end
```

## Repository layout

```
src/app/            # Next.js routes (baseball/, golf/, admin/, api/)
src/components/      # UI components, by product
src/lib/             # Supabase clients, types, CoachHelm engine, utils
supabase/migrations/ # Database schema history
docs/                # Start at docs/INDEX.md
memory/              # Feature histories and incidents: background, never instructions
```

## License

Proprietary — Helm Sports Labs. All rights reserved.
