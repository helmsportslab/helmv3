---
name: helm-tools
description: "Which tools this repo gives an agent and how to use each: browsers (Playwright WebKit, Chromium, Apple's Safari MCP, Simulator, the real iPhone), databases (which Supabase project every connector points at), Vercel, Sentry, phone scripts, audits. Read before opening a browser, running SQL, measuring motion or speed, or claiming anything about iPhone."
---

# Helm tools: what you have and how to use it

For the order to use these in when checking UI/UX (building, reviewing with Nick through DevTools
comments, accessibility, speed), use the `ux-check` skill.

Check, don't assume. Start every session that touches a browser, database or
phone with `npm run doctor -- --ui`: every UI tool (Playwright WebKit and
Chromium, Safari and its remote-automation setting, the Simulator, the cabled
iPhone, Appium, axe, Lighthouse, each MCP server and its sign-in, staging
sessions, where the env files point, disk) as AVAILABLE / MISSING / NOT
CONNECTED / NEEDS NICK with one fix each. Copy its NEEDS NICK lines into your
report before you measure.

To look at every screen of every product: `node scripts/screens/list.mjs`
lists them from the filesystem (GolfHelm, BaseballHelm, Lift Lab, admin, the
public site, every Clubhouse fixture state), and `node scripts/screens/sweep.mjs`
opens each in W phone and C desk, light and dark, into one filterable gallery
with probe and axe findings (`--base <url>` of a server you started, or
`--start-dev` in CI and with `HELM_LOCAL_BROWSER_SUITE=1`, for public pages and fixtures;
`--session golf:coach=<state.json>` for signed-in ones on local or staging data;
never production). In CI: dispatch `clubhouse-quality.yml` or
`clubhouse-journeys.yml` with `screens: true`. Authority
between connector namespaces: `docs/TOOL_AUTHORITY_MATRIX.md`. Why a tool is present in one
session and missing in the next: `docs/setup/CLAUDE_TOOLS_MAP.md`.

To point at UI precisely: on any page of a local dev server, React Grab is on (development only). Hover an
element and press ⌘C to copy it with its component stack and `file:line` (e.g. `SignInForm.tsx:381`); Nick can
paste that to you instead of describing the element. In a browser tool, `await window.__REACT_GRAB__.getSource(el)`
returns the same `{ filePath, lineNumber, componentName }`. `HELM_REACT_GRAB=0` turns it off.
`npm run dev:scan` adds React Scan (off by default): it outlines each component as it re-renders,
so a needless re-render is visible; its toolbar pauses scanning. Use it with React Grab to name the file.

## 1. Databases: which project each tool reaches

| Tool (MCP server) | Project | Mode | Use for |
| --- | --- | --- | --- |
| `claude_ai_Supabase` / `mcp__e139bbde…` (the one Supabase tool, account connector) | **STAGING** "PROSP DATA" `ybmwektreyrwjscxlogv` or **PRODUCTION** `qmnssrrolpinvwjjnufo`: the `project_id` argument decides | read/write, nothing denied; `apply_migration` asks Nick first | Everything: staging for what a page should show and for audits, production when the task is about production |
| Local Docker stack (`npx supabase start`) | local | read/write | Rehearsing migrations, `clubhouse:perf` |

Rules:

- Local env files (owner, 2026-12-09): `.env.local` is staging, built by
  `npm run env:staging` (it leaves out email, push, the production KV cache,
  Inngest, outside-service tokens and production accounts). The production set
  is `.env.dev-prod.local`, which Next never loads by itself; only
  `npm run dev:prod` passes it. `npm run dev` refuses to start against
  production, and worktrees never link an env file that names production.
  `npm run env:staging -- --check` shows what each file points at.
- Vercel Preview and local development read **staging**. Production reads
  **production**. A preview is safe to click through; it is not production.
- During an audit, the connector answers for staging only. The audit session
  (`HELM_AUDIT=1`) runs `.claude/hooks/no-prod-in-audit.mjs`, which refuses any
  Supabase call whose `project_id` is not staging and any MCP, Bash or WebFetch call that names
  `qmnssrrolpinvwjjnufo` or the production site (with or without a scheme). The
  audit browsers also start with `--blocked-origins` for the production site.
- Outside an audit, suites and scripts that sign in refuse production on their
  own (`scripts/lib/production-site-guard.mjs`): the root Playwright suite,
  `ui:auth` / `ui:screenshots`, `scripts/ui-intelligence/ui-smoke.mjs` and the baseball visual
  audit. `HELM_ALLOW_PRODUCTION=1` is the owner-approved override.
- Read `src/lib/types/database.ts` before writing SQL.
- `is_test` rounds exist on staging. Say whether a number includes them.

## 2. Browsers: which engine, for what

A page, browser or test run that hangs may be paused, not broken: the Mac's
memory guard stops them when memory is short (`docs/agents/README.md`, "The Mac's
memory guard"). Look for `~/.helm-gates/PAUSE` first and never clear it yourself.

The standard is `.claude/rules/browsers.md` (owner, 2026-12-09). In short:
**C** Chrome DevTools is the default for building, debugging and speed (numbers
labelled Chromium); **W** Playwright WebKit at phone width is the final check
every UI change gets before it is done, because the iOS app renders with WebKit;
**S** real Safari (Apple's Safari MCP, Simulator Safari) and **D** the real
iPhone (the only proof of smoothness) come third. Every finding names its tier.

| Tool | Tier | Engine | Signed in how | Step by step |
| --- | --- | --- | --- | --- |
| `playwright-webkit` MCP | W | Playwright WebKit, `iPhone 17 Pro` | Signed out in `.mcp.json`. The audit config (`.claude/audit.mcp.json`) loads `.auth/staging-player.json`, and `playwright-webkit-coach` loads `.auth/staging-coach.json` | 1. Mint the state (below). 2. `browser_navigate` to the staging URL. 3. `browser_snapshot` for structure, `browser_take_screenshot` for the look, `browser_evaluate` for probes. 4. Save files under the run folder, not the repo. |
| `playwright` MCP | C | Playwright's Chromium (the repo's build), isolated | Storage state, or signs in fresh | As above, desktop 1440×932. Label numbers "Chromium". |
| `playwright cli` (`npx --no-install playwright cli`) | W or C | Either (`--browser webkit`) | `state-load` | Long sessions: writes snapshots and screenshots to files and returns paths, so it uses fewer tokens than MCP. `-s <name>` keeps a session. Its skill ships with the installed Playwright: `node_modules/playwright-core/lib/tools/skills/playwright-cli/SKILL.md`. |
| `safari-native` MCP (`safaridriver --mcp`) | S | Real Safari 27 on the Mac | You sign in once by hand in its window | 1. Nick has turned on Safari > Settings > Developer > "Allow remote automation and external agents". 2. `navigate_to_url`, `set_viewport_size` 402×874. 3. `evaluate_javascript` for probes, INP and LCP. 4. `screenshot`. No frame timing. |
| Simulator Safari | S | iOS Safari (Mac GPU) | Session minted by the session script | Appium (`npm i -g appium`, `appium driver install xcuitest`), then a WebDriver session with `platformName: iOS`, `appium:automationName: XCUITest`, `browserName: Safari`, `appium:udid`. The first session builds WebDriverAgent (minutes; run it alone). Probes and LCP work through `execute/sync`. Real taps: W3C touch actions in the `NATIVE_APP` context, at the element's CSS point plus the content's top offset (49 pt under the status bar on a 390-wide phone; Safari's bar is at the bottom). They arrive as a trusted `click` with no touch or pointer events, so **no INP here**. INP should come from D (a real tap), but no input has yet given this probe a non-null INP: unverified. Screens: `xcrun simctl io <udid> screenshot`. Video: `recordVideo` (60 fps). |
| Real iPhone | D | iOS Safari | Nick signs in on the phone | `scripts/phone/` (README there): `wda-start.sh`, then `chunk.sh <plan>` for Animation Hitches mapped to steps. Web Inspector: Mac Safari > Develop > the iPhone > the page > Timelines > Frames. Needs the cable and an unlocked phone. |
| `chrome-devtools` MCP | C | Chrome, isolated profile | Not signed in (`--isolated`) | Traces (`performance_start_trace` / `stop` / `analyze_insight`; `ignoreCache` for a cold load), CPU and network throttling, `lighthouse_audit` (`mode: "snapshot"` audits the page as it stands, signed in; `device: "mobile"`; no performance category), memory (`--memoryDebugging`: heap snapshots, `compare_heapsnapshots`, retained-by-context), logpoints (`set_logpoints`), `get_css_styles` (computed and matched rules, inherited, pseudo-elements, `@keyframes`, `@position-try`: why a style wins). Closer to the phone: `emulate` with `viewport: "402x874x3,mobile,touch"` and an iPhone `userAgent` (still Chromium; no safe areas). Files save under `~/helm-audit-runs/` (`--workspace`). The audit config blocks production URLs. `--autoConnect` to your own Chrome only when Nick says so in that session. |
| `next-devtools` MCP | n/a | Next dev server | n/a | Runtime errors, routes, logs, compile issues and server-action lookups from a running `next dev` (Next 16 serves its MCP endpoint by default). Telemetry off. |
| `playwright-test` MCP | W or C | The repo's Playwright test runner (`playwright.agents.config.ts`) | Whatever the spec sets up | `test_list`, `test_run`, `test_debug` on e2e specs; `planner_*` and `generator_*` drive the `playwright-test-planner`, `-generator` and `-healer` agents (seed: `e2e/agents/seed.spec.ts`). Use it to write or repair an e2e spec, not for audits. |
| `claude-in-chrome` | C | Nick's own Chrome, through the extension | Nick's real sessions | Only when Nick asks for his browser: it acts as him. Load the tools in one `ToolSearch` call, start with `tabs_context_mcp`, open a new tab, never trigger `alert`/`confirm`. Never point it at production writes. |

Extra tools the Playwright servers carry (`--caps
vision,devtools,network,storage,testing --snapshot-boxes`, in both `.mcp.json`
and the audit config; `config/clubhouse/playwright-mcp.json` sets en-US and
America/New_York like the Clubhouse suite):

- `probe.js` and `safari-vitals.js` are preloaded into every page
  (`--init-script`). Call `window.__chAudit.*` and `window.__chVitals.read()`
  straight from `browser_evaluate`; do not paste the files again. Only
  `safari-native` (S) still pastes them through `evaluate_javascript`.

- Every `browser_snapshot` line has `[box=x,y,width,height]` in CSS pixels.

- Less used but available: Playwright `browser_pdf_save`, `browser_check`/`uncheck`,
  `browser_press_sequentially`, `browser_keydown`/`keyup`, `browser_drop` (files),
  `browser_webmcp_list`/`call` and `browser_get_config`; Chrome DevTools `click_at`
  (coordinates), `configure_webauthn` (passkeys), `get_os_app_state`, WebMCP
  (`list_webmcp_tools`, `execute_webmcp_tool`), extensions and PWA install/launch.
  Overlap, misalignment, overflow past the 402-wide screen and tap targets
  under 44 pt can be read from the snapshot, without a screenshot.
- Files: the server writes only inside `~/helm-audit-runs/mcp/` and the
  checkout. Save evidence to `~/helm-audit-runs/mcp/<date>-<task>/<name>`,
  then move that folder to `~/helm-audit-runs/<date>-<task>/` before you report
  its path. A bare name lands in the checkout.
- `browser_start_video` / `browser_video_chapter` / `browser_stop_video`
  record a video with a chapter per step. WebKit records at most 25 fps: it
  shows the sequence, not smoothness (smoothness is tier D).
- `browser_start_tracing` / `browser_stop_tracing` record a Playwright trace.
  Read it with `npx --no-install playwright trace` (skill:
  `node_modules/playwright-core/lib/tools/skills/playwright-trace/SKILL.md`).
- `browser_highlight` / `browser_annotate` mark an element on the page before
  a screenshot, so a finding points at the thing it means.
- `browser_mouse_*_xy` click, drag and scroll at coordinates, for canvas and
  gesture surfaces that have no ref.
- There is no tap tool: `browser_click` is a mouse click, which the motion
  probe rejects as phone evidence. For a touch, run
  `await page.getByRole(...).tap()` through `browser_run_code_unsafe`.
- `browser_route` / `browser_unroute` / `browser_network_state_set` answer a
  request with an empty list or an error, or take the page offline, in WebKit:
  empty, error and offline states on the phone engine, without touching data.
- `browser_emulate_media` with `contrast: "more"` stands in for iOS Increase
  Contrast; `colorScheme: "dark"` for dark mode.
- `browser_verify_*` assert an element, text or value, and
  `browser_cookie_*` / `browser_localstorage_*` read and set storage.

`chrome-devtools` also carries `mock_network` / `remove_network_mock`
(`--categoryNetworkMocks`), the same idea in Chromium.

`npm run lighthouse` (LHCI, public pages) writes its reports to
`~/helm-audit-runs/<date>-lighthouse/` and uploads nothing.

Probes (`scripts/clubhouse/audit/`, run through `browser_evaluate` /
`evaluate_javascript`): `probe.js` (layout, overflow, text, targets,
card-in-card, page edge; `__chAudit.inventory()` maps what paints: every type
size, colour, spacing, radius, border and shadow in use, marked token or
custom, as information rather than a rule), `contrast.mjs` (painted contrast against the real
background), `motion.mjs` (animation inventory and transition timing),
`safari-vitals.js` (INP and LCP from Safari's Event Timing and LCP APIs; INP
needs a real tap or native click, since a scripted click records no event). A
second accessibility engine finds what axe misses: install
`accessibility-checker-engine` (IBM Equal Access, 26 MB, no browser download)
outside the repo, inject its `ace-window.js` with `page.addScriptTag`, then `new
ace.Checker().check(document, ['IBM_Accessibility'])` (works in WebKit). On the
coach home, 13 Nov, it found a duplicate `id` and content outside a landmark;
axe found a label/name mismatch.

Signing in: no agent types a password, ever. `node
scripts/clubhouse/audit/session.mjs --role coach|player --base <preview or local
URL>` mints a staging-only session for a Demo University Golf demo account,
writes `.auth/staging-<role>.json`, and refuses any other project or account.
`--help` lists the rest. Previews sit behind Vercel's login: run `node
scripts/clubhouse/audit/preview-bypass.mjs --fetch` once (it copies the
project's existing Protection Bypass for Automation secret into `.auth/`, never
printed, nothing in Vercel changes; Nick's yes, 13 Nov 2026) and every minted
session carries Vercel's cookie. `--check --base <url>` shows whether it opens;
`--forget` at clean-up. One file per browser: Supabase rotates refresh tokens,
so two browsers on one file sign each other out. The audit servers read
`staging-player.json` (`playwright-webkit`), `staging-coach.json`
(`playwright-webkit-coach`) and `staging-coach-desktop.json` (`playwright`):
mint each with `--out` right before that server's first page, and again after a
`browser_close`.

Start an audit session: `HELM_AUDIT=1 claude --mcp-config
.claude/audit.mcp.json`. Not `--strict-mcp-config`: it drops the claude.ai
connectors, and the audit needs Sentry's real-user speed data. The audit
config's browsers win over `.mcp.json`'s; the `no-prod-in-audit` hook pins
Supabase to staging and keeps Sentry and Vercel read-only.

Or in one step, with nothing to mint by hand: `npm run clubhouse:signed-in`
starts `next dev` on `http://127.0.0.1:3200` against staging (env files
blanked; staging's URL, publishable key and admin key only, so no production,
email, push or AI key), mints the three session files, and opens Claude in audit mode with the
browsers signed in. `-- --smoke` instead opens every Clubhouse tab once per
role and writes screenshots and results to
`~/helm-audit-runs/<date>-signed-in-smoke/`. A tab that redirects instead of
rendering counts as failed. `next dev` needs a few GB of free memory.

To see what production shows, next to this checkout: `npm run clubhouse:live -- "/golf/dashboard/coachhelm?view=ask"
--role player` (`--size desk`, `--dark`, several paths at once; `--keep` leaves both servers up). It reads the served
commit from the live bundle, builds that commit and this checkout (edits included) against staging, signs one demo
user in to both, and writes the pair, the flags and packages that differ, and what is drawn differently to
`~/helm-audit-runs/<date>-live-compare/`. First run about 5 minutes (two builds), then seconds a screen until
production or the checkout changes. It never opens production signed in. A difference counts only if a second load
shows it too. It cannot see settings that exist only in Vercel.

## 3. Pages that write when you open them

Opening these writes rows, even on a read-only walk. On staging that is allowed;
log each one in the run's `writes.md`. List and file:line in
`docs/clubhouse/audit/WRITES-ON-OPEN.md`.

## 4. Scripts (read the file's `--help` first)

Every npm script, one line each by area: `docs/generated/NPM_SCRIPTS.md`
(`npm run knowledge:npm-scripts`). Machine tools (Homebrew CLIs, Node, Deno,
browsers, MCP packages): `npm run doctor` checks them and prints the fix;
`doctor -- --claude` checks Claude Code's own setup.

| Need | Command | Engine |
| --- | --- | --- |
| axe on every preview screen and state | `npm run clubhouse:a11y` | Chromium + WebKit |
| Tap targets, iOS zoom, sideways scroll at 390/430 | `node scripts/clubhouse/native.mjs` | WebKit |
| Presentation gate | `npm run clubhouse:quality` (`:full`) | Chromium + WebKit |
| Before/after screenshots | `npm run clubhouse:shots`, `node scripts/clubhouse/gallery.mjs`, `node scripts/clubhouse/side-by-side.mjs` | Both |
| Measured speed (prod build, local DB, ~12 min, heavy) | `npm run clubhouse:perf` | Chromium |
| Real-route shots, both roles | `npx playwright test e2e/clubhouse-route-shots.spec.ts` | WebKit |
| Motion gate: what animates on every phone gate screen, Reduce Motion on and off, against D-64 | `CH_QUALITY=1 npx playwright test -c playwright.clubhouse.config.ts --project motion-phone` | WebKit (W) |
| Browser suites on this laptop | The rows above that use `playwright.clubhouse*.config.ts` or `sweep --start-dev` do not start their own `next dev` locally (8-9 GB each): run them in CI (`gh workflow run clubhouse-quality.yml --ref <branch>`, `clubhouse-journeys.yml`), or against your own `npm run dev` with `CH_BASE=http://127.0.0.1:<port>`; `HELM_LOCAL_BROWSER_SUITE=1` overrides (`docs/operations/GATES.md`) | n/a |
| Pixel regression on the gate screens (baselines from a dispatched run on `main`) | `CH_QUALITY=1 CH_PIXELS=1 CH_VISUAL_BASELINES=<dir> npx playwright test -c playwright.clubhouse.config.ts --project pixels-phone --project pixels-desktop` | WebKit 390 + Chromium 1440 |
| The live site, logged out: five public pages, GET only, telemetry held, nothing written | `node scripts/clubhouse/audit/prod-public.mjs` (on demand: dispatch `clubhouse-prod-public.yml`) | WebKit (W) |

Never run `hairlines.mjs`, `pressed-hover.mjs` or `radius-steps.mjs` with
`--apply`, or `spacing-scale` / `type-roles` in write mode, during an audit:
they edit stylesheets.

## 5. Other services

- Vercel: account connector (`claude_ai_Vercel` / `mcp__fba2ada3…`). Reading is
  fine. Deploy, promote, rollback, rolling releases and alias changes are `ask`
  in settings; a preview deploy is a deploy too. Who may deploy, and what:
  `AGENTS.md` "Invariants". The CLI (`npm run vc -- …`) is read-only otherwise;
  on Nick's machine a user hook asks before any CLI deploy. Other connector
  writes (env vars, domains,
  firewall, project settings) are allowed by settings but are Nick's call too.
- Sentry: `claude_ai_Sentry` (org helm-xs), read-only investigation
  (`helm-sentry` skill). Write tools (`update_issue`, alert and monitor edits)
  are allowed by settings; use them only when Nick asks.
- `claude-artifacts`: publishes a private page on claude.ai (a report, a
  dashboard) that Nick can choose to share. Never put credentials, player data
  or production row dumps in one.
- PostHog: no MCP. Don't add events or change capture settings without Nick
  (players can be minors).
