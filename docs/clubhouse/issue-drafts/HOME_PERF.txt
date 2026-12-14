TITLE: Clubhouse · Home (both, phone and desk): measure first open with Server-Timing before changing the loader
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, surface:dashboard, needs-device-check, severity:p2, source:claude

This is a measure-first issue, not a claimed defect. The report is that Home feels slow on first open on iPhone. The cause is not known; the work is to measure where the time goes, then file the fix.

## Where

- Production route: `/golf/dashboard` (Home)
- Preview fixtures: `/clubhouse-preview/home` and `/clubhouse-preview/home-player` draw fixtures with no server reads, so they cannot measure this. Measure on staging or production with the demo team.
- Role: both
- Viewport: real iPhone (Capacitor app) first, then phone 402 × 874 WebKit and desk 1440 × 900 Chromium
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: the browser's network panel for `/golf/dashboard` showing the Server-Timing entries per read (after the measuring change)
- player-phone-light: the same from Safari Web Inspector attached to the iPhone app, if possible
Pictures of timings, not of data; use the demo team.

## Steps to reproduce

1. Open the iPhone app cold (force-quit first) on the demo team account and time from tap to Home's head painting.
2. Repeat warm.
3. With the measuring change in place, read the Server-Timing header for `/golf/dashboard`.

## Actual

The 2026-12-11 design review reports 2 to 7.5 s on a first open. Not measured for this issue.

## Expected

A measured breakdown: serverless cold start, the route's serial awaits, each loader read, and client JS/WebView time. Then a fix issue for the largest part.

## Measurements

From code on `b0a82e2` (counts, not times):
- Before any Home read, the route awaits up to 3 server calls in series: `getGolfSessionProfile` (`page.tsx:32`), `getGolfDashboardRole` (`:39`), then `resolveCoachActiveTeamForRequest` (`:48`, coach) or `resolveClubhouseTeam` (`:67`, player). Some are `React.cache`d from the layout.
- `loadPlayerHome` (`player-home.ts`, around `:144-207`) starts its independent reads together and ends in one `Promise.all`; dependent chains inside it are 2 to 3 reads deep (rounds → SG policy / holes / cache; team → coach and benchmarks; clock → week → changes).
- A keep-warm for the page function's cold start was added in #2781 (`38751f54c`).

## Code

- `src/app/golf/(dashboard)/dashboard/page.tsx:25-72`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/app/golf/%28dashboard%29/dashboard/page.tsx#L25-L72
- `src/clubhouse/data/player-home.ts:141-210`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/data/player-home.ts#L141-L210
- Coach loader: `src/clubhouse/data/home.ts`
- Existing tooling: `npm run clubhouse:perf` (`scripts/clubhouse/perf-measure.mjs`).

## Cause

Unknown. The loader is already parallel; the remaining candidates are the route's serial awaits, the serverless cold start, and the WebView's first JS load in the Capacitor app.

## Proposed fix

Proposal for the measuring step only:
- Add a `Server-Timing` header on `/golf/dashboard` with one entry per await in `page.tsx` and per read in the loaders (names only, no data).
- Record cold and warm timings on a real iPhone and in WebKit, five runs each, and post the medians here.
- Then file the fix as its own issue. Candidates to test: start the loader's team-independent reads in parallel with team resolution, pass the layout's resolved team through `dashboard-request-cache` for players as for coaches, and stream below-the-fold sections with Suspense.

## Acceptance criteria

- [ ] `/golf/dashboard` returns a `Server-Timing` header listing each route await and loader read, with no user data in names or descriptions.
- [ ] Cold and warm medians (5 runs each) on a real iPhone and in WebKit are posted in this issue, split into server time and client time.
- [ ] A follow-up issue names the largest part and a fix, or this issue is closed as "not reproducible" with the numbers.

## Verify

- `npm run clubhouse:perf`
- `curl -sI` against staging `/golf/dashboard` with a demo session to read `Server-Timing`
- Real iPhone, Safari Web Inspector.

## Links

- Not a 12-10 audit finding; from the 2026-12-11 design review, where a loader waterfall was refuted in code.
- 11-13 audit F-0010 and F-0013 (performance, mitigated but never re-measured on a device).
- Tracking: ISSUE_TRACKING
