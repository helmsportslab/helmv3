# Where Claude's tools come from, and why they disappear

One page for the question "why do I have this tool in one session and not the
next?" For which browser to use for what, see `.claude/rules/browsers.md` and
the `helm-tools` skill. For what each connector is allowed to do, see
`docs/TOOL_AUTHORITY_MATRIX.md`.

## The five sources

Every tool in a session comes from one of these. Only the first is in Git.

| Source | Where it lives | Same in every checkout? | What it gives |
| --- | --- | --- | --- |
| Repo servers | `.mcp.json` (tracked) | Yes, per branch. Identical on every checkout as of 2026-12-01 | `playwright`, `playwright-webkit`, `chrome-devtools`, `safari-native`, `next-devtools`, `playwright-test` (no Supabase server: use the claude.ai connector) |
| User servers | `~/.claude.json` top-level `mcpServers` (`claude mcp add -s user`) | Yes | Mostly iPhone and Safari tools; `claude mcp list` names them |
| Local servers and per-project disables | `~/.claude.json` under `projects["<repo path>"]` (`claude mcp add -s local`, `/mcp` disable) | Yes: worktrees resolve to the canonical repo's entry (checked with `claude mcp list` in three checkouts) | `safari-devtools`, a duplicate `safari-native`, ~50 claude.ai connectors switched off for this repo |
| Plugins | `~/.claude/settings.json` `enabledPlugins` | Yes | Skills, agents and their own MCP servers. A plugin can also ship a `settings.json`; one with `"agent": "<name>"` replaces the main agent of every session |
| claude.ai connectors | Your claude.ai account | Yes | Vercel, Sentry, Google, NoMac, Resend, BrowserStack… Turning one off on claude.ai turns it off everywhere |

Approval of the repo servers comes from each checkout's untracked local
settings file (`settings.local.json` in `.claude`, key
`enableAllProjectMcpServers`). Checkouts without a copy still loaded every
repo server in the check above.

## Why a tool is there one day and gone the next

1. **The checkout's own `node_modules`.** The repo servers start with `npx
   --no-install`, so each checkout runs its own installed version. A worktree
   cut from an older `main` runs an older Playwright, which needs a different
   browser build (1.64.1 needs WebKit 2370, 1.65.1 needs 2388).
   `npx playwright install` can delete the browsers another version needs. If a
   Playwright tool says "Browser is not installed", run `npx --no-install
   playwright install webkit chromium` **in that checkout**.
2. **Servers keep what they started with.** An MCP server loads its packages
   once, at session start. If `node_modules` changes under it (a refresh, a
   hook, a new install), it can break until you reconnect it in `/mcp`.
3. **Sign-in.** A server listed as "Needs authentication" shows only
   `authenticate` until you sign in through `/mcp`. Today that includes
   claude.ai Supabase (the one Supabase tool), BrowserStack, Tailwind and
   about ten plugin servers.
4. **Plugins that take over or fail.** A plugin that sets `"agent"` changes who
   the main agent is, and that agent's `model` and `maxTurns` apply to the
   whole session (`ui-color-palette` did this until it was turned off on
   2026-12-01). Plugin servers with missing settings fail on every start and
   show up as "failed to connect".

Also normal: Claude Code defers most tools until a search loads them. "Not
loaded yet" is not "missing".

## Checks

    node scripts/claude-setup-check.mjs   # this checkout: main agent, browser builds, config drift, stray files
    npm run doctor -- --claude       # the same for every worktree, plus MCP status and removable worktrees
    claude mcp list                  # what this checkout gets, with status
    npm run doctor -- --ui           # browsers, Safari, Simulator, iPhone, sign-ins
    node scripts/worktree-lifecycle.mjs   # which old checkouts can go (report only)

The first check runs on its own, so problems show up before a tool fails:

- **Every Monday at 09:00**, from the launch agent
  `~/Library/LaunchAgents/com.helm.claude-setup-check.plist` (`--full`). It
  writes `~/helm-audit-runs/<date>-claude-setup/report.md` and posts a macOS
  notification only when something is wrong. Run it now with
  `launchctl kickstart gui/$(id -u)/com.helm.claude-setup-check`; turn it off
  with `launchctl bootout gui/$(id -u)/com.helm.claude-setup-check`.
- **After a Bash command** that installs packages or Playwright browsers,
  `deps-hygiene` names the MCP servers still running the old packages from
  that checkout (reconnect them in `/mcp`) and warns when Playwright's
  installer was run without `PLAYWRIGHT_SKIP_BROWSER_GC=1`.

All of it only reports. Nothing is changed, deleted or installed for you.

Keep worktrees close to `main` (or retire them) so their Playwright matches
canonical's; one version means one set of browsers.
