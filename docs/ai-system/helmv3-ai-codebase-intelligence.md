# Helmv3 AI-Native Codebase Intelligence System

> Policy: `AGENTS.md`. This file documents the knowledge-routing mechanics
> only (map-changed-files → registry → context pack → review). The golf
> reliability model is `memory/system/golfhelm-engineering-os.md`.

The registry routes feature context; hooks supply session context and a few
narrowly scoped destructive-command guards. No hook blocks the end of a turn.
Existing worktree count is advisory unless an explicit
HELM_MAX_MUTATION_WORKTREES cap is configured; disk reserve remains enforced.
Local push checks do not regenerate files or repeat CI.

Vercel upload exclusions are checked against `config/repo/manifest.yml`.
The local `.helm/` tree contains screenshots and runtime telemetry, never build
inputs; both the manifest and `.vercelignore` exclude it. Deployment preparation
can inspect the actual upload file set with the repo-local Vercel CLI's dry run
before publishing a preview.

Readers inherit available tools and stay read-only by task contract. Project
MCP configuration carries Playwright and project-scoped Supabase read/write
access into worktrees. Routine shell commands and task-authorized migrations
use service-level permissions; destructive operations retain targeted guards. Live tools outrank historical namespace tables. The Helm launcher selects
canonical settings, hooks, MCP definitions, agents and operating policy while
keeping the chosen source worktree; old branch deny lists are not merged into
that launch profile.

## Clubhouse tooling scope

Clubhouse-specific policy is in `src/clubhouse/AGENTS.md`; it overrides the
general Fairway design guidance only for Clubhouse surfaces. Its optional
Claude polish reviewer follows that authority. The premium profile maps every
Clubhouse manifest family. `docs/clubhouse/QUALITY_TOOLING.md` defines the
checks and evidence limits. Next and Chrome DevTools MCP are pinned in project MCP config;
`npm run clubhouse:tools:setup` creates the ignored repository Codex config
from a portable template without replacing unrelated MCP settings. React
DevTools includes its explicitly allowed Electron runtime. Chrome DevTools
uses an isolated temporary profile with usage statistics and CrUX lookups
disabled; it adds browser trace, network and rendering diagnostics alongside
Next's framework diagnostics. Client reload is required after local setup.

The development-only Clubhouse component playground is mapped to platform
agent tooling in the registry. It compares real components in isolated frames,
keeps tuning in memory and exports a CSS proposal for review. Its exact gallery
route permits same-origin framing only in development; production protection
remains unchanged. See QUALITY_TOOLING for the commands and evidence limits.

## Source Of Truth

Use `memory/` as the repo intelligence source. Do not create a parallel `/knowledge` tree unless the repo explicitly migrates there later.

| Need | Helmv3 Source |
| --- | --- |
| Feature inventory | `memory/registry.yml` → `memory/features/*` |
| Routes and actions | `memory/projects/golfhelm.md` |
| Tables and enums | `docs/generated/database/TABLES.md` |
| Full database columns | `docs/generated/database/COLUMNS.md` |
| CoachHelm AI behavior | `memory/context/coachhelm-ai.md` |
| Feature-to-code routing | `memory/registry.yml` |
| Reusable audit prompts | `memory/prompts/` |

## Tool Roles

| Tool | Role |
| --- | --- |
| Codex | Implements fixes, generates context packs, validates locally, updates docs |
| Review Gate and CodeQL | Required deterministic checks and security analysis |
| GitHub Actions | Fast PR gate: typecheck, lint, unit tests, build, Supabase lint and RLS |
| CircleCI | Heavy jobs: iOS compile, Lighthouse preview, Knip, Stryker, Squawk, Promptfoo |
| Playwright | Runtime/browser validation, especially mobile and authenticated flows |
| Supabase CLI | Local and linked schema validation, migration safety, RLS tests |
| Sentry Seer and Datadog | Production incident feedback for future `memory/incidents/` entries |
| Linear, Slack, n8n | Later orchestration layer for work intake, notification routing, docs PRs |

## Review Flow

```txt
Changed files
  -> scripts/knowledge/map-changed-files.mjs
  -> memory/registry.yml impacted features
  -> scripts/knowledge/generate-context-pack.mjs
  -> Codex/Claude product-aware review
  -> Review Gate and CodeQL
  -> Playwright/Supabase/CI validation
  -> docs or Linear follow-up if knowledge is stale
```

## PR Workflow

`.github/workflows/feature-awareness.yml` runs on pull requests and uploads three artifacts:

- `feature-map.json` — changed files mapped to `memory/registry.yml` features.
- `summary.md` — human-readable impacted feature summary and suggested checks.
- `context-pack.md` — focused context pack for Codex, Claude, the external review bot, or manual review.

This workflow is intentionally advisory for now. Promote it to a required gate only after normal PR traffic shows low noise and registry coverage is strong.

## First High-Risk Feature Set

Start with these because they cross product behavior, UI, database, and trust contracts:

1. CoachHelm AI and insight generation.
2. Golf round save, submit, review, recap, and feedback lifecycle.
3. Team, coach, player, and RLS access control.

## Operating Rules

- Keep `AGENTS.md` short and directive; point to `memory/registry.yml` and existing `memory/context/*` docs.
- Use `memory/registry.yml` to route changed files to feature docs, business rules, UI contracts, tests, and incidents.
- Generate a context pack for PRs and larger local tasks instead of dumping the repo into an LLM.
- Mark unknown behavior explicitly. Do not turn guesses into source-of-truth docs.
- Add docs updates as reviewable changes, not silent generated churn.
- Use Playwright for real browser confidence; TypeScript and tests alone have missed Helmv3 runtime issues before.

## World Model — the dependency graph over feature ownership

`memory/registry.yml` and `src/lib/admin/feature-registry.ts` answer "who owns
this file". `scripts/knowledge/world-model.mjs` (2026-09-02) answers "what
does touching this feature put at risk" — a generated graph
(`docs/generated/WORLD_MODEL.json` + a readable `WORLD_MODEL.md` summary)
over features, routes, actions, RPCs, tables, jobs (Vercel crons,
the self-heal routines), named invariant registries
(`qualifier-invariants.ts`, `operational-rule-engine.ts`), and the runtime
`FeatureKey` (Sentry/`admin_events`) vocabulary.

Every semantic edge carries evidence — a registry glob, a migration's
`CREATE TABLE`/`CREATE FUNCTION`, a `.rpc(...)` call site, an
`observability.feature_keys` declaration, or an explicit cross-reference in
one feature's current-state doc to another. A bounded TypeScript import walk
adds a second class of edge that is ALWAYS labelled weak — matching this
system's own "not automatically a product dependency graph" rule
(`HELM_AUTONOMY_CONTROL_PLANE.md` §2) — and `--impact` never lets a
weak-only relation read as equal confidence to a doc-evidenced or
structural one.

When a registry glob and another feature's narrower glob legitimately
overlap (the `admin_platform` split into `admin_incidents` /
`admin_reliability_collector` / `admin_selfheal` is the first case of this),
the generator resolves each file's PRIMARY owner by most-specific-glob-wins,
and reports every other match as secondary — never silently drops the
overlap and never lets it blur which feature an edge should be attributed to.

```bash
npm run knowledge:world-model                          # write both files
npm run knowledge:world-model:check                     # verify, no write
node scripts/knowledge/world-model.mjs --impact <file|feature>   # blast radius
```

## Useful Commands

```bash
npm run knowledge:map -- --files src/lib/coachhelm/v3/llm/compose.ts
npm run knowledge:context -- --files src/lib/coachhelm/v3/llm/compose.ts --task "Review CoachHelm LLM composition"
npm run knowledge:check -- --files src/lib/coachhelm/v3/llm/compose.ts memory/context/coachhelm-ai.md
```

The context pack is written to a per-run file, `helmv3-context-<pid>.md` in the
system temp directory, and the command prints the path. Pass `--output <file>`
to choose one. (It was a fixed `/tmp/helmv3-context-pack.md` until 2026-10-07,
which two concurrent sessions overwrote.)

Worktrees share canonical ignored environment files, Claude local preferences,
and Vercel project identity through live links. The creator uses canonical MCP
definitions, and never fabricates an empty local-only environment. Source
branches remain independent; tool access and credentials are shared.

### Clubhouse premium review evidence

`clubhouse-design-reviewer` is read-only and uses the owner’s semantic depth
map, coach/player ergonomics and 15-category rubric. It keeps source, rendered
fixtures, physical devices and owner acceptance distinct. The complete
component catalog and material inventory are reproducible tooling, not blanket
visual approval. See `docs/clubhouse/PREMIUM_AUDIT.md`.
