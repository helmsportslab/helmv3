---
name: ux-check
description: Four UI/UX workflows that use the newest parts of next-devtools, Chrome DevTools MCP 1.16 and Playwright together — while building a screen, reviewing it with Nick through DevTools comments, an accessibility pass and a speed pass. Use for "check the UI", "review this screen", "is it accessible", "why is it slow", or before opening a PR that changes what users see.
---

# UX check

New or redesigned UI starts at step 0. Then four workflows: pick the one that matches the ask; each ends with evidence that
names its tier (`.claude/rules/browsers.md`: **C** Chrome DevTools, the default
for building, debugging and speed; **W** Playwright WebKit at phone width, the
final check every UI change gets before it is done; **S** real Safari and **D**
real iPhone, third). `helm-tools` is the full tool reference; this file is the
order to use them in.

Start a dev server first (`npm run dev`; it reads staging and refuses
production, and `npm run dev:prod` is the deliberate way to real data).
next-devtools finds it on its own: `nextjs_index` lists the port and the runtime
tools, and every Next call below is `nextjs_call` with that port.

What a screen looks like **live**, without a server:
`npm run screens:find -- calendar player phone`. Every picture says who sees it,
live or not, the day and the commit. None of the live version yet:
`npm run screens:gallery -- --live` takes them. Never pass off a picture without
those labels as today's app.

## 0. Before you design: research, then a bar

The standard is Apple's own apps, not "clean and consistent". For a new screen, a redesign, or
anything that feels basic:

1. **Research.** Run the `design-researcher` agent with the screen, its users and the one question it
   answers. It studies real apps, then returns three directions, a recommendation and 8 to 12 checks.
   A native iOS surface then goes to `native-designer` for the spec.
2. **Nick picks the direction** when it changes an approved design. A small fix skips this step.
3. **Build** with workflow 1.
4. **Independent review.** `clubhouse-design-reviewer` (web) or `hig-critic` (iOS shots) grades every
   check pass or fail, with evidence. The agent that built it does not grade it. Fix, then review again.
5. **After it lands,** refresh what later PRs are compared with:
   `gh workflow run clubhouse-quality.yml --ref main -f baselines=true`.

These agents and the Playwright test agents carry their model in their own files
(`docs/agents/USAGE.md` says which work gets which). They start only when called,
so they cost nothing in other sessions. A typo or a one-token fix needs none of them.

## 1. While building a screen (minutes, no build)

1. **Does it compile?** `nextjs_call` → `compile_route` with `{"path": "/golf/dashboard/stats"}` (or the
   route you touched). About 3 s instead of a 12-minute `next build`. Before a PR, `get_compilation_issues`
   checks every route the same way. Both are Turbopack-only, which `npm run dev` is.
2. **Any errors?** Open the page once in a browser, then `get_errors`: build, runtime and browser errors
   with source-mapped stacks. `get_logs` gives the dev log path (browser console plus server output).
3. **Signed in as Nick (C):** Claude in Chrome uses his real Chrome session, so screens that need his
   account or real data are reachable without a minted state (production: look only, per
   `.claude/rules/browsers.md`).
4. **Look at it (C).** `chrome-devtools`: `new_page`, `take_snapshot`,
   `take_screenshot`; `emulate` with `viewport: "402x874x3,mobile,touch"` for a
   phone-sized look and `colorScheme: "dark"` for dark mode. This is the working
   view while you build; it is still Chromium.
5. **Find the code.** React Grab (`window.__REACT_GRAB__.getSource(el)`) names the component and
   file:line of anything on the page. `npm run dev:scan` adds React Scan outlines for re-renders.
6. **Why is it styled that way (C)?** `chrome-devtools` → `take_snapshot`, then `get_css_styles` with
   the element's uid: computed values, every matched rule, which `@layer`/`@media`/`@container` won,
   and the custom properties in play. Use it instead of guessing which token or rule is leaking.
7. **Why is the state wrong (C)?** `set_logpoints` at a source file and line (source-mapped, so
   `src/clubhouse/...tsx:42` works) with an expression such as `{ rows, selected }`, do the tap, then
   read the values with `list_console_messages`. No `console.log` edits, no pausing. Use `wait_for`
   with `visible: true` to wait for what the user would actually see.

8. **Before you call it done (W).** Every UI change gets a final pass in
   `playwright-webkit` at phone width (402 px): `browser_navigate`,
   `browser_snapshot` (its boxes show overflow and small targets),
   `browser_take_screenshot`, then `browser_emulate_media` with
   `colorScheme: "dark"` and screenshot again. The iOS app renders with WebKit,
   so a screen seen only in Chrome is not done. Then compare with production:
   `npm run clubhouse:live -- <path>…` builds the live commit and this checkout,
   puts the two side by side and lists what differs. Send Nick that pair, never
   a dev-server picture, and name what is not live yet.
9. **Lock it in once Nick approves (W).** Add a Playwright test with
   `expect(page).toMatchAriaSnapshot()` for the screen's structure (roles,
   names, order; 1.65 skips text the browser does not render) and
   `toHaveScreenshot()` for pixels (WebP since 1.64). Structure snapshots
   survive restyles; pixel snapshots catch them. The repo has two pixel specs
   and no aria snapshots yet.
10. **Tests for a whole flow:** the Playwright Test Agents.
    `playwright-test-planner` explores a flow and saves a plan to `specs/`,
    `playwright-test-generator` turns the plan into tests in `e2e/agents/`,
    `playwright-test-healer` fixes a failing one (locators only; a changed
    assertion goes to Nick). Setup and sign-in: the header of
    `playwright.agents.config.ts`.

## 2. Review with Nick in DevTools (comments)

Chrome DevTools MCP carries DevTools comments: Nick clicks an element in
DevTools, writes what is wrong, and the agent reads, fixes and replies in the
same thread. The four tools (`open_devtools`, `reveal_in_devtools`,
`get_devtools_comments`, `resolve_devtools_comment`) are on by default since
chrome-devtools-mcp 1.16.0; `--no-devtools-comments` turns them off. On 1.15
they sat behind the hidden `--devtoolsComments` flag, which is no longer in
`.mcp.json` or the Codex template.
Needs Chrome 159+; the server runs Canary for this (`--channel canary`; stable
is 158). Headed only. If a tool is missing or fails, say so and fall back to
screenshots.

1. `new_page` to the screen, then `open_devtools`.
2. `reveal_in_devtools` with the uid of what changed (`panelName: "elements"`), so Nick lands on it.
3. Tell Nick it is open, then watch: `get_devtools_comments` waits for the next comment (call it again
   to keep waiting; with sub-agents, run the watcher in the background as the package's
   `inspect-in-devtools` skill describes).
4. For each comment: read the element (`take_snapshot` with `verbose: true`, `get_css_styles`), fix the
   code, let HMR reload, then `resolve_devtools_comment` with what changed.
5. Show a sequence instead of describing it: `screencast_start`, do the interaction, `screencast_stop`.

The package ships its own playbooks in `node_modules/chrome-devtools-mcp/skills/`
(`inspect-in-devtools`, `a11y-debugging`, `debug-optimize-lcp`, `memory-leak-debugging`). Read the one
that matches before improvising.

## 3. Accessibility pass

1. **Every screen and state (W + C):** `npm run clubhouse:a11y` (axe on all preview screens).
2. **Tap targets, iOS zoom, sideways scroll at 390/430 (W):** `node scripts/clubhouse/native.mjs`.
3. **One page, the reasons (C):** `chrome-devtools` → `lighthouse_audit` with `device: "mobile"`. It
   returns accessibility, best-practices, SEO and "agentic browsing" scores, the failing audits and the
   DOM nodes they flag (full report saved to `~/helm-audit-runs`). On `next dev` a navigation audit can
   fail with NO_FCP while the route compiles: load the page first and use `mode: "snapshot"`, or audit
   the production build from the perf harness (`npm run clubhouse:perf -- build` then `serve`, port 3200).
4. **Settings people actually use (C):** one `emulate` call per state, since each call replaces the
   last: `colorScheme: "dark"`, then `forcedColors: "active"` (Windows High Contrast), then a 200%
   viewport. On W, `browser_emulate_media` covers `reducedMotion: "reduce"` and `contrast: "more"`
   (iOS Increase Contrast).
5. Follow `node_modules/chrome-devtools-mcp/skills/a11y-debugging/SKILL.md` for focus order and labels.

## 4. Speed pass

1. **Server side, no browser needed:** load the route, then `nextjs_call` → `get_request_insights`.
   It shows each request's render timeline, server fetches and cache hits (dev only;
   `experimental.requestInsights` is on in `next.config.mjs` for `next dev`). Slow server spans here
   are the first suspect for slow content.
2. **Client side (C):** `emulate` with `cpuThrottlingRate: 4` and `networkConditions: "Slow 4G"` in one
   call, then `performance_start_trace` with `reload: true` and `ignoreCache: true` (a first visit, nothing
   cached) and `performance_stop_trace`. Open the
   insights it names (LCP breakdown, INP breakdown, CLS culprits, render-blocking, third parties) with
   `performance_analyze_insight`. Label every number "Chromium".
3. **Re-render waste:** `npm run dev:scan`, then do the tap that feels slow and see what lights up.
4. **Before and after a change:** the perf harness (`npm run clubhouse:perf`, see its header) measures
   both roles, phone and desktop, on a production build with the CPU slowed 4×.
5. **Real users:** Sentry has INP and LCP from production (the `Helm P2` speed-budget monitors report
   in the daily digest). "Smooth" or "60 fps" still needs D (`helm-safari-performance`).

## Evidence for a PR

- **Video receipt (W):** Playwright's `page.screencast` (1.59+) records a walkthrough with action
  annotations and a chapter per step. Attach it to the PR instead of a list of screenshots. WebKit
  video tops out at 25 fps, so it shows sequence, not smoothness.
- **A CI test failed:** `npx playwright trace <trace.zip>` lets you read the trace from the terminal
  (actions, aria snapshots, console, network), and `npx playwright test --debug=cli` attaches to a
  failing test step by step. Read the trace before re-running.

## By hand, for Nick (Chrome DevTools)

Point Nick at these when he is clicking around himself; none need setup.

- **Performance panel, before recording:** live LCP, CLS and INP for the page, plus an
  **Interactions** tab (every tap with its timing and phases) and a **Layout shifts** tab (each shift
  and the element that moved). Recording a trace adds React's **Scheduler** and **Components** tracks
  (React 19.2+, dev builds): which components rendered for that tap and how long each took.
- **Elements:** hover for size, contrast, role and accessible name; the Accessibility pane shows what a
  screen reader gets; hovering a positioned popover or sheet outlines the box it is placed against.
- **CSS Overview panel:** every colour, font and size on the page in one report, with low-contrast
  text listed and a fix suggested. The quick "too many greys" check.
- **Rendering drawer:** dark mode, reduced motion, forced colours, `prefers-contrast` and colour-blind
  simulation. The colour-blind simulation is not in the MCP tools, so it is a by-hand check.

## Report

One list, worst first: what is wrong, where (file:line from React Grab or the snapshot), the tier
that showed it, and the screenshot or report path. Say which checks you did not run.
