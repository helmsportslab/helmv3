# How Helm's agent layer works

For Nick and for any agent that needs to change this layer. Day-to-day work only needs `AGENTS.md`.

## The design in one paragraph
A small set of instructions loads every session; everything else is fetched when a task needs it.
`AGENTS.md` (shared by Claude Code and Codex) holds the invariants, where things are, the commands and
what "done" means. Feature knowledge lives in short hubs under `docs/features/`, reached from
`docs/INDEX.md`. Procedures live in skills, which load only when invoked. Enforcement lives in code
(hooks, CI, permission rules), not in prose. Based on `HELM_AGENT_ARCHITECTURE_AND_WIRING.md`
(9 Dec 2026): small control plane, large on-demand knowledge.

## What loads, and when
| Layer | File | Loads |
| --- | --- | --- |
| Shared instructions | `AGENTS.md` | every session (Codex natively; Claude via `CLAUDE.md`) |
| Claude adapter | `CLAUDE.md` (`@AGENTS.md` plus a few Claude-only lines) | every Claude session |
| Clubhouse instructions | `src/clubhouse/AGENTS.md` | when working in that tree |
| Scoped rules | `.claude/rules/*.md`, each with `paths:` | only when a matching file is touched |
| Skills | `.agents/skills/<name>/SKILL.md` | name and description at start; body when invoked |
| Agents | `.claude/agents/*.md` | description at start; body when delegated to |
| Knowledge | `docs/INDEX.md` → `docs/features/<feature>/README.md` | on demand |
| Decisions | `docs/decisions/` | when a rule's reason matters |
| History | `memory/`, `docs/archive/`, dated plans and audits | only when asking why |

There are no always-on rules: every file in `.claude/rules/` is path-scoped.

Context budget. `/context` shows what loads; MCP tools are deferred (loaded when
searched), so the always-on cost is instructions, skill and agent descriptions.
`.claude/settings.json` turns off the `code-modernization` plugin here and lists
rarely used built-in skills as `name-only` (`skillOverrides`). On Nick's
machine, `.claude/settings.local.json` also sets `syncClaudeAiSkills` and
`syncClaudeAiPlugins` to `false`, so claude.ai's document and old UI skills stay
out of this repo. `REVIEW.md` is the checklist `/code-review` follows.

## Skills (one source each)
Canonical copies live in `.agents/skills/` (Codex reads it directly); `.claude/skills/<name>` is a
relative link to the same folder, so a skill is edited in one place.

| Skill | Use for |
| --- | --- |
| `helm-tools` | which browser, database connector or sign-in to use |
| `helm-supabase` | Supabase and Postgres traps in this repo |
| `supabase`, `supabase-postgres-best-practices` | Supabase products and general Postgres guidance (vendor) |
| `helm-sentry` | production error investigation (read-only) |
| `helm-safari-performance` | smoothness in Safari, the Simulator and the iPhone |
| `helm-claude-sdk` | how Helm calls Claude (CoachHelm chat, tools, evals) |
| `finish-task` | carrying a change through to verified completion |
| `ios-verify`, `ship-testflight` | check an iPhone build; upload one (`ios/CLAUDE.md`, `tools/ios/README.md`) |
| `ux-check` | build, review, a11y and speed passes |
| `clubhouse-component-discovery` | references before building a control |
| `capacitor-best-practices`, `debugging-capacitor` | the iOS shell |
| `app-store-screenshots`, `apple-appstore-reviewer` | App Store releases |
| `golfhelm-creative-engine` | marketing creatives |

Vendor skills installed with `npx skills` are tracked in `skills-lock.json`.

## Agents (independent judgment only)
| Agent | Use for |
| --- | --- |
| `code-reviewer` | fresh-context review of a non-trivial diff |
| `security-reviewer` | auth, RLS, PII, API routes, storage, secrets |
| `db-migration-reviewer` | schema, RLS, grants or migrations |
| `design-researcher` | before new or redesigned UI: real references, three directions, a checkable bar |
| `clubhouse-design-reviewer` | Clubhouse design review with browser evidence |
| `native-designer`, `hig-critic` | spec a native iOS surface; grade iOS screenshots against Apple's guidelines |
| `sim-qa`, `perf` | run and triage the iOS checks; explain dropped frames |
| `app-reviewer` | App Store rejection risk, before TestFlight or a submission |
| `verifier` | an independent check of a done claim |
| `helm-reader`, `helm-worker` | read-only investigation and bounded implementation; used by the workflows |
| `playwright-test-planner`, `-generator`, `-healer` | plan, write, repair e2e |

Generic research and planning use Claude's built-in Explore and Plan.

## Commands and workflows
`/gates` (pick and run checks), `/worktree` (isolated checkout), `/status` (repo health), `/held`
(held migrations), `/cleanup-db` (unused-object report), `/land`
(merge; who may: `AGENTS.md` "Invariants").
Multi-agent workflows in `.claude/workflows/`: `/helm-review` and `/helm-fix-ci`.

## Hooks (registered in `.claude/settings.json`)
| Event | Script | Does |
| --- | --- | --- |
| SessionStart | `session-context.sh`, `stamp-workspace.mjs`, `deps-hygiene.mjs` | short branch, release and workspace state; dependency health |
| PreToolUse | `no-prod-in-audit.mjs` | only with `HELM_AUDIT=1`: refuses production targets |
| SessionStart | `tools/ios/claude/hooks/session-doctor.sh` | iPhone tool check, only when the branch or changed files touch the iPhone app |
| PostToolUse | `deps-hygiene.mjs` | dependency health after Bash |
| PostToolUse | `tools/ios/claude/hooks/swift-lint-on-edit.sh` | Swift lint after an edit to a `.swift` file |
| WorktreeCreate/Remove | `worktree-create.mjs`, `worktree-remove.mjs` | worktree setup and cleanup |

## MCP servers (`.mcp.json`)
No Supabase server here: use the claude.ai Supabase connector (`project_id` picks production or staging).
Browsers: `playwright` (Chromium), `playwright-webkit` (iPhone),
`chrome-devtools`, `safari-native`. `next-devtools` talks to a running
`npm run dev`. `playwright-test` runs and debugs e2e specs
(`playwright.agents.config.ts`, seed `e2e/agents/seed.spec.ts`) for the three
playwright-test agents. Audit sessions (`HELM_AUDIT=1`) load
`.claude/audit.mcp.json` instead: the same browsers with production blocked,
plus `playwright-webkit-coach`. Account tools outside this file: the claude.ai
Supabase, Vercel and Sentry connectors, `claude-in-chrome` (your own Chrome)
and `claude-artifacts` (private pages). Details for all of them: the
`helm-tools` skill.

## What is actually enforced
The generated inventory `docs/CONTROL_PLANE_ENFORCEMENT.md` lists every hook, permission rule and CI
check and what each really blocks; when this page and that one differ, that one is right. Git and almost every
Bash command run unasked (one deny rule covers an iPhone release upload). One owner-set rule gates tools: Vercel connector deploy, promote,
rollback, rolling-release, alias, domain-purchase, pause and firewall tools ask first; on Nick's machine a
user-level hook (`~/.claude/hooks/vercel-deploy-ask.mjs`) also asks before any
Vercel CLI deploy. Every other Vercel and Sentry connector tool, writes
included, is allowed: the skills' "read-only" is a convention, not a rule. Supabase is the claude.ai connector with every tool available; nothing denies any of them, and `apply_migration`
asks first. No hook blocks you from finishing a
turn, and there is no edit-time context gate. No hook or permission rule blocks destructive SQL. Recursive `rm` is UNENFORCED.
In an audit session (`HELM_AUDIT=1`) one hook refuses production targets. CI on `main` requires
`CI aggregate`, `Review Gate aggregate`, CodeQL and `block-historical-edits`.

Worktree cleanup: `npm run worktrees:park` / `worktrees:retire`. STANDING OWNER AUTHORIZATION covers
checkouts the tool verdicts PARKABLE and branches it verdicts merged; `npm run pr:land -- <n>` runs `--retire`
itself after a merge. A checkout used in the last 6 hours whose
PR has not merged is never PARKABLE.

## The Mac's memory guard

The Mac pauses dev servers, test browsers and test runs when memory is short. A page or a check that hangs may be
paused, not broken: look for `~/.helm-gates/PAUSE` and in `~/Library/Logs/helm-memguard.log` before debugging it.
Never clear the pause file yourself.

## Handoffs

Every task has one folder, `~/helm-audit-runs/<YYYY-MM-DD>-<task>/`, for all its days. While the task runs, its
`HANDOFF.md` says what the next session needs: goal, state, next step, branch or PR, what not to touch. Its first line
says what the task is. Update it at each commit, not at the end: a power cut or a removed checkout comes without
warning. A finished task leaves a `REPORT.md`. `node scripts/handoffs.mjs` lists every folder in
`~/helm-audit-runs/INDEX.md`; `node scripts/handoffs.mjs --open` prints the newest unfinished ones.

## Drift between docs, settings and tools

`npm run check:tooling-drift` (a CI step) fails when a current doc states a
package version `package-lock.json` lacks, when `.mcp.json` or the audit config
has a server this page does not name, or when `.claude/settings.json` allows or
asks for an MCP tool missing from `config/mcp-tool-snapshot.json`. After a
connector or MCP package changes, run `npm run mcp:snapshot` (a signed-in
`claude` CLI) and review the diff. Scope: `config/tooling-drift.json`.

## Memory

- Native Claude memory is off here (`autoMemoryEnabled: false`).
- The repo's `memory/` folder holds feature histories, incidents and the registry CI reads. Read it to
  learn why, never as instructions.
- Nick's decisions: `docs/decisions/`, one short file each, written the day he makes it.
- Task state stays in the task's `HANDOFF.md` and the PR, not in instructions.

## Retrieval for a normal task
1. Name the feature and the risk. 2. Read the feature's row in `docs/INDEX.md` and its hub.
3. Read the code and tests the hub points to; search exact names with `rg`.
4. Widen to design, database or history only when the problem needs it.

## Changing this layer
Keep `AGENTS.md` under about 900 tokens and every rule path-scoped. Add knowledge to a hub, not to
instructions. After a change, run `npm run docs:check` and measure a fresh session
(`claude -p "Reply with the single word ok." --output-format json --model sonnet`) against the previous
number: 69,326 tokens before this layer, 56,004 after (9 Dec 2026). `/context`:
18.9k → 17.9k after the context-budget settings (skills 9.9k → 3.5k).

## What changed on 9 Dec 2026, and how to undo it
The previous `AGENTS.md`, `CLAUDE.md`, `src/clubhouse/AGENTS.md`, eleven rules, four agents, four skills and
`/context` are in `docs/archive/agent-layer-2026-12/`, unchanged. The twelfth rule, Clubhouse's design
rules, is product knowledge that code and tests cite, so it moved to `docs/clubhouse/DESIGN_RULES.md`
(read on demand). Undo by reverting the PR
that introduced this file.
