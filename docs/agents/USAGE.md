<!-- markdownlint-disable MD013 -->

# Usage efficiency rules (helmv3 agents)

Every agent and subagent follows these. `AGENTS.md` carries the short version and links here, so the full text loads only when
someone asks how to spend less.

## Models and effort

This list is the one place that says which model does which work; the `model` line in each file of `.claude/agents/` carries it out. Do not pass a `model` when you call one of those agents: it would override the pin. Why: `docs/decisions/2026-12-22-models.md`.

- Main sessions: **Opus, effort high**. A helper with no file of its own (general-purpose, Explore, Plan): ask for **Sonnet, effort high**.
- Mechanical work (renames, imports, barrels, test stubs, lint/format fixes, regenerating types, reading logs): **Haiku** or Sonnet at **medium**. Never high.
- Reviews, triage, watches, status checks: **Sonnet** at **medium** (`code-reviewer`, `helm-reader`), `verifier` at high. The two risk reviewers, `db-migration-reviewer` and `security-reviewer`: **Opus, effort high**. `app-reviewer` pins nothing, so it runs on the session's model.
- Design research, design review and UI test agents: **Opus, effort high** (Nick, Dec 21), pinned in their files: `design-researcher`, `clubhouse-design-reviewer`, `hig-critic`, `native-designer`, `sim-qa`, `perf`, `playwright-test-*`.
- `helm-worker` (delegated implementation): **Opus, effort high** for now (Nick, Dec 21), pinned in its file.
- A helper runs on Opus or Fable otherwise only when Nick asks, or for a design or architecture call that has failed twice on Sonnet.

## Context hygiene (the biggest lever)

- One session = one job. When a job ships or changes, run `/clear` and start fresh with a 5-line handoff (goal, branch, files, what's done, next step).
- Run `/compact` at natural break points inside a long job, not at the limit.
- Never paste whole files, logs or JSON into chat. Use `rg`, `sed -n 'a,bp'`, `head`, `jq` filters, `tail -n 50`.
- Read only the files you will change, plus their direct imports. No "read the repo to get oriented".
- Don't re-read a file you just edited to check it. The edit result is enough.
- Long command output: pipe to a file and grep it (`> /tmp/out.log; rg -n "error|fail" /tmp/out.log | head -40`).

## Subagents (helm-worker etc.)

- Spawn one only for work that can truly run in parallel or would flood the main context. Never for a lookup you can do in 1-3 tool calls.
- Brief = goal, exact files/paths, what's ruled out, what to return. Return a summary of 15 lines or fewer, never file dumps.
- Set `model: haiku` (or sonnet + medium) in the frontmatter of mechanical-worker agents.
- Max 3 subagents at once unless Nick says otherwise. Don't spawn a subagent to review another subagent's output by default.

## Tests, builds, CI

- Run the narrowest check first: one test file, `tsc --noEmit -p` on the touched package, lint on changed files only.
- Full suite only before a push.
- Don't poll CI in a loop. Use one `gh run watch` (or `gh pr checks --watch`) in the background and wait for it.
- Screenshots: Playwright **WebKit**, one viewport per platform (iPhone 402 and desktop 1440) unless the bug is size-specific. No full device matrix.

## Tools and plugins

- Turn off plugins and MCP servers Helm doesn't use (sales, Zoom, Twilio, marketing, SEO, HR and the like). Their tool lists ride on every request.
- Keep: GitHub, Supabase, Vercel, Sentry, Playwright/Chrome DevTools, the design skills in use.
- Load a skill only when its task starts. Don't preload every UI/UX skill for a small fix.

## Background work

- No hourly agent jobs that wake a full session to find nothing. Watches run every 3 hours or more, post only on news, and pause themselves after 14 quiet days.
- PR reviews run once per PR when it opens or changes, not on a timer.

## Before you start any task, ask yourself

1. Can this be done in this session without a subagent?
2. What's the smallest set of files and checks that proves it works?
3. Is the session already long? If so, `/clear` and hand off first.
