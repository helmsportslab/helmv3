# Clubhouse progress

The from-scratch GolfHelm UI. Code: `src/clubhouse/`. Spec: `design/handoff/`
(desktop, owner-approved). History of the October build: gates, decisions,
questions and data gaps. Clubhouse has served every team since 2026-11-15 and
has no flag (2026-12-12). Current state,
rollback and remaining work: [`STATUS.md`](STATUS.md). Rules:
`docs/clubhouse/DESIGN_RULES.md`. Adding a new design: `README.md`. Enforcement:
`npm run clubhouse:check`, which also validates this file. Audits and plans,
with their status and the pages they touch: [`AUDITS.md`](../../clubhouse/AUDITS.md).

Nothing in `src/clubhouse/` imports or styles through Fairway. Shared non-UI
plumbing (session, Supabase loaders, the Capacitor haptics bridge) is allowed.

## 2026-10-08 to 2026-10-12 — On by mistake, off again, ready-not-on

- **2026-10-08 to 2026-10-11:** #2180 turned `golf_clubhouse_ui` on in
  production by mistake; the flag was on in production for about three days
  (which teams `HELM_CLUBHOUSE_TEAMS` admitted then is not recorded here). The
  owner turned it off with #2188 (2026-10-11). Per the
  2026-10-12 release check, production serves `main` with the flag off.
- **Owner decisions (2026-10-11/12):**
  - End state is "ready, not on": agents make it ready, the owner flips it.
  - Rebuild the player status change and the round-type editor (done in
    #2189).
  - Retire course management, the printable scouting report, genome compare,
    and the Settings display density, date format and score display. Their
    current redirects stay (SWAP_AUDIT.md §3).
  - Fix Q-120 app-side (done in #2189); the server migration stays held.
  - Every held migration stays HELD (verified correct, not applied).
  - The owner does a real-iPhone pass before turn-on.
- **Draft PR #2189 (`agent/clubhouse-release`) is the single merge train.**
  Fairway fixes (the 30-second `staleTimes` removed; the attachment retry
  marker is opt-in), Q-120 app side, the #2157 port (neutral loading frame
  with an allowlist), player status and round-type editor, an honest offline
  banner, paused email switches, named route errors, a Clubhouse 404, one
  dashboard role resolver for the Clubhouse decision, alias redirects that
  keep the query (`?task`, `?player`, `view=chat` to Ask), task focus
  highlight, review skeleton, catalog regeneration, and the held-migration
  hardening (lock timeouts, VERIFY blocks, rollback captures, `20260928160000`
  OBSOLETE, apply order fixed in `HELD.md` and here).
- Turn-on steps, rollback, criteria, the ordered remaining work and the open
  owner decisions are in [STATUS.md](STATUS.md).

## 2026-10-06 — Popup and card-depth follow-up

The source audit inventories 117 popup/pushed-screen call sites in 59 files.
Repairs cover native-dialog nested menus, keyboard/viewport placement, long
sheet titles and descriptions, action reachability, loading-region semantics,
and Ask player-option accessibility. Reading titles retain accessible focus
without the unwanted green control outline. Shared card depth is quieter;
Settings form groups are flat and Home's broad/nested green shadows are removed.
Existing layout, motion preferences, dirty/busy guards and writes are preserved.

See [POPUP_AUDIT](../../clubhouse/POPUP_AUDIT.md), [DEPTH_AUDIT](../../clubhouse/history/DEPTH_AUDIT.md), and the
page VERIFY screenshot logs. Browser evidence covers 150 distinct popup cases,
25 primitive stress cases, three long-description cases and five emulated
keyboard/menu families. Physical Safari/iPhone, VoiceOver and authenticated
persistence remain open; six qualifier E2E cases skip without seeded auth.

Final local verification: 3,133 tests/120 files, full TypeScript, scoped ESLint
and the isolated production build pass. Clubhouse check (67 tooling tests),
screenshot conventions, generated inventories/knowledge and documentation drift
checks pass. No production flags, migrations or deployment changed.

## 2026-10-06 — Motion and streaming repairs

Settings replaces the sequential exit/entrance with immediate outgoing removal
and one 260ms incoming transition. OS reduced motion and Animations off use
zero-duration shared JavaScript transitions, including Home rounds, Roster
peek, Stats/segmented indicators, menus, team switch, offline notices, toasts
and Settings feedback. Approved normal-motion tokens and layouts are preserved.

CoachHelm schedules streaming follow-scroll once per browser frame, cancels
superseded work and respects the reader's position. It scrolls instantly while
streaming and when motion is disabled; sending otherwise retains smooth scroll.

Desktop WebKit fixture switches settled in 274–315ms normally (previously
550–562ms) and 45–48ms with OS reduced motion (previously 497–531ms), three
trials each. These include development overhead, not device FPS or production
INP. Before/after captures are logged on the affected page VERIFY records.

A paired Chromium 4x-CPU scroll probe covered Home, Stats, round Track, round
Setup and onboarding Account: 20 trials, 60 frames each, with filters enabled
and diagnostically disabled. Both had 16.7ms medians, 16.7–16.8ms p95 and zero
frames over 33ms. A pure buildTurns benchmark (200 messages, 100 trials) had
0.175ms median and 0.781ms p95. Neither supports a speculative glass removal
or parser cache. Physical Safari/iPhone traces, VoiceOver, keyboard and durable
writes remain release checks; the Mac is locked.

## October 6 all-page audit — before motion repairs

[ALL_PAGE_AUDIT.md](../../clubhouse/ALL_PAGE_AUDIT.md) records the current main-based source,
166 mapped actions, overlay/motion call sites, page test owners and fresh
fixture verification. All 15 families' six docs, catalogs, checklists and
phone specs link current evidence; old verification gaps are explicitly dated
as historical. Route documentation now describes the navigation crossfade.

Clubhouse suites pass 3,092 tests in 117 files. The full fixture inventory
completes 305 applicable state/opener cases at 1280/390px. WebKit completes
60 base renders across 320/375/430/1280px and 24 onboarding renders; all
report zero Axe violations and no horizontal document overflow. Three overlay
checks restore focus and scroll after Escape. Fifteen inspected screenshots
are filed and logged; this is preview evidence, not physical-device proof.

Settings settles in 550–562ms normally and 497–531ms with OS reduced motion
in three desktop fixture trials each. The retained fade violates CH-1608's
instant contract (SM-03). Other source/profiling findings and the reproduced
appearance-subscription repair are in SMOOTHNESS_AUDIT.md. The screenshot
log's gallery-directory bug is fixed with a failing-then-passing regression.

Safari control is blocked by the locked Mac. Physical iPhone keyboard,
VoiceOver, device frame pacing, authenticated durable writes and a current
production-build measurement remain open. This audit neither certifies the
release nor changes production flags, held migrations or deployment.

## October 2 whole-app smoothness follow-up

[UX_OPTIMIZATION.md](../../clubhouse/history/UX_OPTIMIZATION.md) records the custom overlay repairs,
narrow controls, task continuity, request feedback and measured performance.
The optimized a32c933e0 baseline completed 44 cases / 132 trials with 4x CPU
throttling at 390/1280px, without blank flashes or recorded runtime problems.
It exposed phone Stats period-change movement; the corrected source keeps
comparison/caption space and sample caveats inside the existing cards.
WebKit confirms stable period anchors at 320/375/390px and matched 390px team
loading geometry. The optimized e8a103c2a follow-up passed nine phone cases /
27 trials; worst raw period-change shift fell from 0.1116 to 0.0015. All nine
cases recorded zero median total blocking time. The full build passed in
282 seconds. Slow feedback now follows its request and team scope, with
21 focused regressions passing. Physical Safari remains unverified.
Messages scrolling and composer growth retained the reader's position with
200 of 254 disposable local messages rendered. The stress check does not
establish access to older history or physical iPhone keyboard/frame pacing.
Production remains unchanged; this is candidate verification.

## October 2 production preparation

[RELEASE_CANDIDATE.md](../../clubhouse/RELEASE_CANDIDATE.md) records PR #2121, the release
conditions and verified boundaries. A disposable local Supabase/WebKit flow
passed coach and player sign-in, the animated golf hole, dashboard, Messages,
quoted reply/photo, participant read-back and private photo download.
Fault injection lost two responses after an attachment committed; same-tab
reload and explicit Retry retained the original IDs, with exactly one message
and attachment. Messages now follows composer resizing only for a reader at
the newest messages. Partial attachment refusal preserves unsaved files without
duplicating delivered text. Forty-one screenshots are in the local store.

Production remains unchanged and both Clubhouse flags remain off. The routine
weekly deployment budget was 2/2 used when checked. Existing held database
work, rollout scope and physical iPhone acceptance remain owner release
conditions; this preparation does not discharge them. Final candidate build
and CI evidence is attached to the PR.

## October 2 installed-plugin repair pass

Frontend Design Premium, Shiro, Intuitive Software Design, Codebase Design and
Supabase were applied to the current owner feedback. The existing page designs
remain the reference; root DESIGN.md and UI_OWNERSHIP.md index the runtime
owners. The secondary flow evidence is registered in AUDITS.md.

The owner requested Apple Messages display and behavior with the existing
green/ivory palette. Phone threads group bubbles with terminal tails, keep
direct-chat width, use Return for a newline, and offer contextual actions,
swipe-right Reply and swipe-left timestamps. Quotes use the existing parent
field; loaded quotes jump to their real parent. Missing or deleted parents
remain labeled. Pending sends lock the reply selection; failure and Retry
preserve the original target. The backend reply suites pass 62 distinct tests.
Supabase read-only metadata confirms the nullable UUID parent field and its
foreign key in the existing project; no schema change is required.

The pass fixes duplicate Sign in, undersized round/stats controls, clipped
qualifier names, inconsistent profile spacing, Hub pending/concurrent/recovery
behavior and Home's partial-data/timezone claims. Local WebKit checks cover
375/390/430px and the reduced-motion camera. Native scrolling and forced-color
fallback were observed in WebKit. Thirty-eight screenshots are in the local
store; verification screenshots remain uncommitted. Auth suites pass 64 tests,
Home data/consumer suites 132, Hub 144 and Qualifiers 164.
Messages and its audit pass 82 tests; reduced-motion quote jumping also passes
its focused regression. Home/Hub accessibility
checks pass 13 phone states; a separate WebKit Axe scan passes Sign in with
keyboard/credential geometry checked. TypeScript, scoped ESLint, contracts,
knowledge/world-model checks and Markdown ratchet pass. WebKit follow-up
confirms task/event pending state survives tab remounts,
settles when both fixture writes answer and passes the Hub Axe scan. The final
production build passes with exit 0: compiled in 117 seconds, TypeScript in
13.3 seconds, all 181 static pages generated and the route table emitted.
This is a local build, not a production deployment.

The literal static plugin auditor has unresolved component/CSS detections;
manual adjudication is in UI_OWNERSHIP.md. It has no unresolved ownership
choice.
Physical Safari performance, intended-user research and live durable writes
remain outside the verified evidence. This pass does not enable the flag.

## October 1 Safari repair pass

`codex/clubhouse-design-fidelity` restores the supplied design's layered cards
and message bubbles, relieves cramped secondary phone layouts, frames the
welcome on the golf hole, and renders course artwork before the animation loads.
Home shows an event date for all-day starts, reads every event page, preserves
all-day calendar dates and includes ongoing multi-day events. A neutral
strokes-gained result no longer claims a loss. These repairs do not fill figures
that lack a real source, such as weather and season-week counts.

Local WebKit checks cover 375, 390 and 430px, short sign-in viewports, populated
secondary screens and their recorded empty/error states. Twenty-four screenshots
are indexed in the local gallery and page VERIFY logs. TypeScript, scoped ESLint
and the targeted component/data suites pass. Physical iPhone frame rate, a
real-account sign-in and the owner's deployed preview remain unverified. This
pass does not advance those gates or enable the flag. The production build exits
0 after compilation, TypeScript and all 181 static pages; the route table is
emitted.

## How a screen moves

A screen advances one gate at a time. Each gate is checked (`[x]`) only when its
evidence exists. The phone gates are separate from the desktop gates because
every screen gets its own native phone design, never a squeezed desktop.

| Gate | Done when |
| --- | --- |
| `spec` | The desktop reference is identified, the data sources are mapped, and gaps are logged below |
| `desktop` | Built pixel-accurate against the reference screenshots at 924px and 1280px |
| `wired` | Every figure comes from a real loader, and null, zero and early-read states render distinctly |
| `states` | Empty, loading and failed-read states are designed and built, and they are distinct from each other. Every action goes through `useAction`, so a failure tells the coach what failed and what to do next, fires an error haptic and is reported to Sentry. Route errors render the Clubhouse error view |
| `error-tracking` | Server reads log through `chLogServer`, client crashes through `chReport` (tagged `ui=clubhouse` and `surface`), intents leave breadcrumbs, nothing is swallowed, and every failure path was forced once |
| `phone-spec` | `docs/clubhouse/phone/<screen>.md` is approved: it maps the owner's mobile design in `design/handoff/mobile/`, or is a draft the owner approved (`MOBILE.md`) |
| `phone` | The phone design is built at 390px, with safe areas and the bottom tab bar, and checked on a real iPhone through `npm run ios:dev` |
| `motion` | Transitions, press, first-paint reveal, skeleton timing and haptics follow v2 (D-64 motion: press 110, quick 180, base 260, release 280, reveal 520ms; D-70 haptics), and reduced motion and Animations off remove them |
| `accessibility` | Keyboard path, landmarks and roles, chart text equivalents, announced status changes, AA contrast |
| `performance` | No server waterfall, client JS only on interactive islands, no layout shift after first paint |
| `verified` | typecheck, lint, tests and `clubhouse:check` are green, and a browser pass on desktop and phone is logged below |

Statuses are `todo`, `doing`, `blocked (reason)` and `done`.

Each screen past `spec` has a checklist at `docs/clubhouse/screens/<slug>.md`,
copied from `CHECKLIST_TEMPLATE.md`. It has one section per gate, and
`clubhouse:check` refuses a `done` gate while its section still has an unchecked
box. That checklist is the definition of pro quality for the screen.

## Page performance (2026-10-01)

The standard is `PAGE_PERFORMANCE.md`; the harness is `npm run clubhouse:perf`
(`e2e/README.md`). Each page group adds a subsection here: what changed, the
numbers, what was left and why. Numbers come from a production build of a
committed ref served against the local stack (nothing reaches production), a
seeded team of 8 players with 114 rounds and 5.8k shots, Playwright at 1280
and 390 wide, the CPU throttled 4x, three runs per case.

Read them this way. Reads, round-trip depth ("waves"), layout shift and
skeleton geometry are exact and repeat. Milliseconds do not: the laptop that
took them was shared with other sessions (load average 5 to 22, swap full), so
a timing is shown with the min and max of its three runs and only a change
larger than that spread is claimed. Before and after were measured one after
the other in the same session, a baseline build and the build under test
swapped on one port, not against numbers taken hours apart.

### Stats and home (P002, P004, P005)

Commits: the loaders `2b3e64862`, `09870b6d6` (Stats), `7dd8bb3d2` (Home),
`410727aea` then `169f17833` (long reads); the pages' geometry `26cf82b2c`,
`19a20054b`, `a5cc23b30`, `9000315b7`, `6e78c0dc3`; the harness `a41462993`,
`00c5232cb`, `d73eff01f`, `602d23534`, `ac07d1a5d`, `d79b3766c`, `3e4454ced`,
`082214d1d`, `8beeff241`, `815355edf`; the page changelogs `d4f1b8fc5`.

Measured: before is `23ca669f1`, the tip when the harness was written. After is
`082214d1d` for the timings (the loaders and geometry were final in it, except
the paging rule below) and `169f17833` for reads, waves, geometry and shifts
and for the team page's timings (rows marked `*`, three alternating passes).
Other sessions' commits fall between the two builds. The ones that reach a Stats
or Home page are the team switch (`8023e72f9`), the phone More sheet
(`9fdfe8e42`), Back and Forward (`e9b833761`) and the shared retry
(`0505d03e6`); the rest touch CoachHelm, Rounds, Qualifiers, Classes and
Calendar.

**What changed.**

- A page's reads start as soon as what they need is known. Home read in 4
  round trips (5 with replies to read), 3 for a player; it is 3 and 2. Team
  Stats, the coach's profile and the player's own profile read in 3, 3 and 2
  after the shell. The signed-in user was looked up up to six times per
  request; `getGolfAuthUser` is a `cache()` now, per request and so never
  across users, and two lookups remain (the proxy's and the render's).
- A read of more than 1000 rows (a team's putts, a player's holes and
  approach shots) asks for its first page, then the rest in batches of 2, 4
  and 8 pages together (`paging.ts`). Its first version asked for the row
  count with the first page; a same-session A/B found the count a second scan
  that made the Season switch 154 to 219 ms, so it was replaced (`169f17833`).
  The team page reads the window's putts only; the season's longest putt is
  one row per chunk of rounds.
- Every route skeleton's blocks land where the loaded page's do (the tops
  within 1 px on desktop; the table below, with the exceptions under it, says
  which heights still differ), a window or tab switch keeps the page on
  screen, dimmed, at its own height, and a tap on a row shows the page's
  hairline while it loads.

**Reads and round trips, exact** (the waves count overlapping requests and can
differ by one between passes; the reads do not). At 390 the cold and tap
reads are the same, within one wave.

| case | reads | waves |
| --- | --- | --- |
| cold coach 1280 home | 20 | 6 -> 4 |
| cold coach 1280 team | 21 -> 22 | 6 -> 5 |
| cold coach 1280 profile | 44 -> 38 | 5 -> 4 |
| cold player 1280 home | 19 | 6 -> 5 |
| cold player 1280 profile | 33 -> 28 | 5 |
| tap coach 1280 home>team | 13 -> 14 | 9 -> 8 |
| tap coach 1280 team>home | 12 | 9 -> 6 |
| tap player 1280 home>profile | 29 -> 24 | 7 -> 5 |
| tap player 1280 profile>home | 15 | 7 -> 5 |
| window coach 1280 team Season | 12 -> 14 | 8 |
| window coach 1280 profile Season | 36 -> 30 | 7 -> 5 |
| window player 1280 profile Season | 29 -> 24 | 7 -> 5 |

Team Season reads 2 more at the same depth: the season's longest putt is a
one-row read of its own and the window's putts come in batches. Team Stats
cold reads 22 for the same reason. Four of the coach profile's six fewer
reads are sign-in lookups (6 to 2).

**Time of the page request (server), ms: median (min-max of 3).** Taken at
load 5 to 8; `*` is the median of three alternating base/after passes at
load 6 to 14 (min-max of those three medians).

| case | before | after |
| --- | --- | --- |
| cold coach 1280 home | 172 (158-187) | 148 (122-150) |
| cold coach 1280 team * | 395 (379-415) | 305 (302-318) |
| cold coach 1280 profile | 272 (266-295) | 188 (168-215) |
| cold coach 390 home | 135 (125-143) | 113 (96-116) |
| cold coach 390 team * | 342 (340-453) | 294 (293-318) |
| cold coach 390 profile | 235 (232-250) | 162 (152-164) |
| cold player 1280 home | 129 (121-138) | 116 (111-137) |
| cold player 1280 profile | 221 (216-235) | 132 (131-135) |
| cold player 390 home | 118 (116-146) | 111 (100-126) |
| cold player 390 profile | 248 (226-249) | 136 (127-143) |
| nav coach 1280 home>team * | 425 (408-438) | 292 (285-296) |
| nav coach 1280 team>home * | 137 (130-140) | 121 (119-129) |
| nav coach 390 home>team * | 376 (369-484) | 269 (234-285) |
| nav coach 390 team>home * | 129 (122-150) | 120 (114-130) |
| nav player 1280 home>profile | 211 (182-237) | 128 (113-155) |
| nav player 1280 profile>home | 101 (98-106) | 95 (93-96) |
| nav player 390 home>profile | 213 (191-226) | 109 (104-125) |
| nav player 390 profile>home | 118 (94-130) | 87 (87-92) |
| switch coach 1280 team Season * | 180 (177-259) | 188 (183-192) |
| switch coach 1280 team Qualifiers * | 190 (173-230) | 119 (116-120) |
| switch coach 1280 team Last 10 * | 318 (273-423) | 211 (211-230) |
| switch coach 1280 profile Season | 186 (175-186) | 123 (115-126) |
| switch coach 1280 profile Qualifiers | 162 (161-164) | 101 (101-110) |
| switch coach 1280 profile Last 10 | 180 (175-190) | 118 (115-118) |
| switch coach 390 team Season * | 168 (167-178) | 193 (175-199) |
| switch coach 390 team Qualifiers * | 164 (158-172) | 117 (108-121) |
| switch coach 390 team Last 10 * | 267 (264-277) | 205 (203-231) |
| switch coach 390 profile Season | 176 (175-178) | 131 (129-133) |
| switch coach 390 profile Qualifiers | 161 (155-184) | 107 (106-108) |
| switch coach 390 profile Last 10 | 169 (167-183) | 121 (118-121) |
| switch player 1280 profile Season | 178 (172-180) | 125 (112-126) |
| switch player 1280 profile Qualifiers | 155 (153-155) | 98 (97-99) |
| switch player 1280 profile Last 10 | 166 (166-175) | 110 (106-124) |
| switch player 390 profile Season | 234 (219-252) | 108 (107-109) |
| switch player 390 profile Qualifiers | 191 (186-206) | 95 (88-109) |
| switch player 390 profile Last 10 | 210 (200-216) | 108 (108-111) |

Faster by more than the spread on 31 of 36 (the median is lower on 34).
Inside the spread: the player's cold Home at both widths and the coach's
team to Home at 390 (a request that was already 100 to 140 ms). Team
Season did not get faster: 1280 is inside the spread and 390 is about 25 ms
slower (content 228 to 253 ms). It reads the season's putts either way; the
cause is not isolated. A suspect, and a follow-up not built (it needs a
rebuild to measure): on the Season window the window's putts already are the
season's, so the separate longest-putt read is redundant there, and the longest
could come from the putts already loaded.

**Tap to the new content, ms: median (min-max of 3).**

| case | before | after |
| --- | --- | --- |
| nav coach 1280 home>team * | 480 (469-482) | 485 (465-487) |
| nav coach 1280 team>home * | 529 (528-538) | 476 (469-481) |
| nav coach 390 home>team * | 429 (416-510) | 426 (409-434) |
| nav coach 390 team>home * | 441 (441-443) | 440 (439-442) |
| nav player 1280 home>profile | 418 (417-435) | 431 (415-451) |
| nav player 1280 profile>home | 529 (504-564) | 472 (469-487) |
| nav player 390 home>profile | 799 (774-800) | 756 (513-784) |
| nav player 390 profile>home | 456 (455-485) | 454 (438-469) |
| switch coach 1280 team Season * | 261 (256-339) | 259 (256-260) |
| switch coach 1280 team Qualifiers * | 240 (232-288) | 171 (170-175) |
| switch coach 1280 team Last 10 * | 373 (328-482) | 266 (266-284) |
| switch coach 1280 profile Season | 253 (251-255) | 193 (189-199) |
| switch coach 1280 profile Qualifiers | 216 (215-218) | 161 (152-169) |
| switch coach 1280 profile Last 10 | 234 (234-247) | 168 (166-169) |
| switch coach 390 team Season * | 228 (228-242) | 253 (238-265) |
| switch coach 390 team Qualifiers * | 211 (204-222) | 165 (154-167) |
| switch coach 390 team Last 10 * | 313 (305-317) | 244 (242-275) |
| switch coach 390 profile Season | 253 (247-254) | 201 (200-204) |
| switch coach 390 profile Qualifiers | 215 (214-239) | 164 (161-168) |
| switch coach 390 profile Last 10 | 221 (220-237) | 176 (174-176) |
| switch player 1280 profile Season | 247 (241-249) | 194 (177-195) |
| switch player 1280 profile Qualifiers | 206 (205-207) | 151 (150-151) |
| switch player 1280 profile Last 10 | 214 (214-223) | 157 (156-172) |
| switch player 390 profile Season | 318 (300-335) | 184 (181-184) |
| switch player 390 profile Qualifiers | 256 (253-266) | 149 (144-167) |
| switch player 390 profile Last 10 | 272 (264-276) | 164 (163-166) |

A switch got 45 to 135 ms quicker to its content (not team Season, above).
A navigation did not: its content time barely moved although the taps into
Stats saw their server time fall 83 to 133 ms. A navigation that shows a
route skeleton cannot show the page before about 350 ms, and with the
crossfade not before 430 to 470. The evidence: with the crossfade off
(reduced motion, `rm-final2`, three runs of every tap) content came at 346
to 364 ms in 7 of 8 taps while the server took 118 to 221 ms, a constant
that no server time moves. React holds a Suspense reveal until 300 ms after
the fallback committed (`globalMostRecentFallbackTime + 300` in the react-dom
19.3.0-canary that Next 16.3.6 bundles, in its `react-dom-client.production.js`
under `next/dist/compiled`; `react-dom` 19.3.0 has the same
`FALLBACK_THROTTLE_MS`), and the skeleton commits at about 60 ms. The
crossfade adds another 70 to 120 ms. The 8th tap, the player's phone
profile, paints its skeleton at 225 ms rather than 60 and reads 403 ms (756
with the crossfade); not explained.

**Cold load.** Document 30 to 46 KB, JS 1.5 to 1.8 MB, as before (JS moved
by 5 to 180 KB between the builds on some pages; the shell commits of other
sessions fall in that interval, so it is not attributed). Server time fell
(table above); TBT moved by -30 to +19 ms (down on 7 of 10). LCP did not
improve, and a cold Home's LCP is the greeting at about 1.2 s on both
builds (a same-session check, 6 of 6 runs each): the shell's first paint is
at about 0.62 s and the page's heading follows 570 ms later. An earlier
baseline pass that read 0.67 s did not repeat. Not investigated.

**Layout geometry: the skeleton against the loaded page** (top/height of
each block in the skeleton frame subtracted from the loaded frame, px;
0/0 is the same place and size). A skeleton replaces nodes, so layout shift
cannot see it; this can.

| block | before | after |
| --- | --- | --- |
| coach 1280 team: cards | 0/34 | 0/0 |
| coach 1280 team: strokes gained | 79/106 | 0/1 |
| coach 1280 profile: hero | 34/69 | 0/0 |
| coach 1280 profile: tabs, filter | 103/0 | 0/0 |
| coach 1280 profile: panel top | 103 | 0 |
| player 1280 profile: hero | 0/34 | 0/0 |
| player 1280 profile: tabs, panel | 34/0 | 0/0 |
| coach 1280 home: head | 0/120 | 0/-1 |
| coach 1280 home: sheet | 120/214 | -1/0 |
| coach 1280 home: leaderboard top | 362 | -1 |
| player 1280 home: sheet | 120/342 | -1/128 |
| coach 390 team: head | 0/8 | 0/0 |
| coach 390 team: figure strip | 8/18 | 0/1 |
| coach 390 team: panel | 64/40 | 39/0 |
| coach 390 home: hero, body | 0/-22 | not changed |
| player 390 home: hero | 0/-36 | not changed |

Left on purpose: the phone Home skeleton is the lead's design and is 22 px
(coach) or 36 px (player) off; the player's desktop Home sheet is 128 px
taller than the skeleton's (one route skeleton serves both roles and draws
the coach's); the phone coach team panel is 39 px low, a caption that depends
on the window's coverage. The phone player profile's skeleton was not
compared: the harness found none of the loaded page's landmarks in it.
The profile's panels run below the first screen, so its skeleton draws 313
px of a panel that is 2647 px long.

**Layout shift on a switch, raw** (every shift counted, 0 by the spec in both
because the server answers inside the forgiven 500 ms; a slow phone's switch
would count each).

| case | before | after |
| --- | --- | --- |
| coach 1280 team Season, Qual., Last 10 | .026 .023 .026 | .001 .002 .003 |
| coach 1280 profile Season, Qual., L10 | .006 .010 .009 | .000 .008 .008 |
| player 1280 profile Season, Qual., L10 | .007 .013 .011 | .000 .012 .012 |
| coach 390 team Season, Qual., Last 10 | .042 .110 .128 | .042 .000 .042 |
| profile 390 (coach, player) S, Q, L10 | .036 .092 .083 | .036 .093 .083 |

What still shifts, from the saved shift sources: the phone profile moves
47 to 104 px of content when a window changes the height of its figure strip
(86, 98 or 133 px) and of its strokes gained card (208 to 312 px; swap audit
F-43 and F-54); the phone team page moves 54 px of panels when its last
panel is 56 or 110 px (the coverage caption comes or goes). These change
what a window shows, not how a page loads: whether to reserve the tallest
size (a gap in the short windows) or to move is the owner's call, and is with
the lead. On desktop, a 16 px text line in the figure cards moves 8 to 15 px
(0.0016 to 0.0027), the strokes gained "ends" button appears, and the
profile panel is 71 px shorter when a window has no rounds (an empty panel
is shorter than a full one).

**Not cached, on purpose.** No `unstable_cache`, `use cache`, route
`revalidate`, `staleTimes` or prefetch of other windows. A Stats or Home
figure must equal the database at the moment of the request (a round posted a
minute ago, an RSVP, a goal), it depends on the signed-in user, the team and
the window, and no writer (the apps, CoachHelm, an import) has an
invalidation hook that covers all of them, so a cache could show another
team's or an older number. The only sharing is per request: `cache()` of the
signed-in user and the stats action context, which cannot outlive a request
or cross users (`statsActionContext` is built from the session user and
`verifyPlayerAccess` for that player). A window switch re-reads: 100 to 250 ms
at the server, the old window staying on screen dimmed.

**Not done.** Streaming a page in parts (figure strip, chart, table): they
come from one loader result, a boundary per part adds a redraw per part, and
the 300 ms reveal throttle above would hide any gain on a tap. Splitting
client JS: not attempted; cold JS is 1.5 to 1.8 MB on Home and Stats alike,
so it is the shell's weight more than these pages'.

**For the owner, shell-level, not built.**

1. The 300 ms reveal throttle. A route that shows its skeleton cannot show
   its page earlier than about 350 ms (440 to 470 with the crossfade), with
   its data back at 120 ms. Skipping `loading.tsx` on Home and Stats and
   keeping the old page with the hairline (as a window switch does) would
   bring a tap to about its server time plus 100 ms of render and crossfade
   (an assumption; none of it measured, it needs a rebuild): about 220 ms
   for the coach's Home (server 121 ms, 476 today), 200 for the player's
   (95, 472), 230 for the player's profile (128, 431) and 390 for team
   Stats (292, 485), where it gains little. The costs: a slow connection
   shows the old page with a hairline, not a skeleton, for longer; and a
   direct open or a refresh no longer streams a skeleton first, so the
   document waits for the page's data before it paints (Home 113 to 148 ms,
   coach profile 162 to 188, team Stats 294 to 305, against the 160 ms at
   which the 390 skeleton paints today).
2. Two serial sign-in lookups per request, the proxy's then the render's: 47
   and 52 ms of a 230 ms request on the local stack, before any page read.
   Verifying the token locally (`getClaims`, asymmetric keys) or passing the
   proxy's verified user to the render would save about 50 ms per request.
   It is an auth change and wants the security review.
3. A cold Home's greeting paints 570 ms after the shell (above).

**Conditions.** Timings were taken on a shared laptop (load 5 to 8 for the
pass the tables come from, 6 to 14 for the alternating passes, 10 to 18 with
the swap full for a third pass whose timings are not reported, its reads,
waves, geometry and shifts are). INP of every tap was 24 to 104 ms in the
clean pass (budget 200); one tap read 208 ms in the loaded one. Nothing
reached production: a production build of a committed ref against the local
stack, a seeded team.

## Where we left off (2026-10-01 night: CI green push, audits, docs rule)

PR #2111 (`agent/swap-audit`) carries everything below; the flag stays off in
production and no migration was applied.

- **Aesthetic audit** done in Chromium at 375/390/430/1440
  (`AESTHETIC_AUDIT.md`): shot tracking's phone gutters, Messages unread rows
  and contrast, Home coins and scorecard spacing, Calendar title wrap, CoachHelm
  leading, an app-wide 4.5:1 contrast sweep. Owner: Q-147 built, Q-152 kept;
  Q-148 to Q-151 open.
- **Docs and screenshots rule** (`docs/clubhouse/DESIGN_RULES.md`): labeled
  screenshots in `.helm/screenshots/clubhouse/` (`npm run clubhouse:shots`,
  local galleries), VERIFY.md `## Screenshots` logs, generated Related blocks
  and `AUDITS.md`, a link check, and the changelog gate (page or cross-page
  CHANGELOG in the same change), which CI now runs in Static checks.
- **Q-146** built: the CoachHelm gate fails closed on any failed read.
- **CI fixes** for #2111 (lint ratchet, a layout test mock, Review Gate key
  read, CodeQL, markdown tables): `CHANGELOG.md` 2026-10-01.
- **Not done:** the first UI-audit pass was stopped; its unverified e2e specs
  (shot save/reload, axe on Messages) are parked on `agent/ui-audit-pass1-wip`,
  and round restore after a reload is still not tested end to end. No real
  iPhone, Safari or VoiceOver pass.

## Where we left off (2026-09-30 evening: swap audit and release train)

The owner's swap audit is in `SWAP_AUDIT.md` (baselines, scorecard, role × route
table, live notification destinations, F-01 to F-20). Fixed tonight: F-14, where
the Clubhouse shell never started the offline sync engine, and F-15 to F-20, the
13 `test:all` failures that draft CI never ran. Tonight's release candidate is
the merge train `agent/release-train`: #2108, #2104, #2109 and #2102, with the
flag off in production (Q-4, Q-106). The package is `RELEASE_2026-09-30.md`; no
migration is required. For after the audit: Q-103 (which not-rebuilt routes to
build, alias or retire), Q-104 (qualifier ties) and Q-105 (the player CoachHelm
views). F-02 (round recovery with the flag on) blocks a player flag flip, not
the deploy.

## Where we left off (2026-09-30 overnight, for the owner)

Branch `agent/clubhouse`, draft PR #2102. Nothing merged, deployed or migrated;
`golf_clubhouse_ui` untouched. All 13 pages have manifests, page docs and
contracts; `clubhouse:check` and `docs:check` clean; Clubhouse tests all green;
axe clean on every preview state it scans (Hub, Rounds, Classes and CoachHelm
added tonight).

Built tonight: CoachHelm (P013, coach and player), Classes (P012, players;
reviewed and fixed), Rounds setup and shot tracking (preview only until the
engine move), first-run pages for Messages, Calendar and Team stats, Accept and
Decline for a proposed focus area, toasts inside open sheets (CH-1812), and a
run of fixes (each in the verification log below).

Your decisions, oldest first (each has the reversible choice already made): Q-65
to Q-87 under "Open owner questions". The ones that block something: Q-75a
(Classes "Delete all"), Q-76 (rebuild the CoachHelm drills), Q-78 (the round
engine move, which makes #2102 touch the live Fairway round flow).

Not verified yet: no iPhone pass (`npm run ios:dev`), no real-account pass on
any page, and no complete `next build`. A local build compiled successfully
(webpack, 2.1 min) with tonight's route changes and the engine move, then was
stopped in its TypeScript pass when swap reached 8.5 GB on this 16 GB laptop;
`typecheck:fast` is clean. CI's build, `tsc` and full test suite skip on a draft
PR (the aggregates fail by design) and run only when #2102 is marked ready for
review, which is your call. Held migrations are unchanged
(`supabase/migrations/HELD.md`).

## Where we left off (2026-09-29)

All eight built pages (shell, Home, Roster, Stats team and player, Calendar,
Messages, Settings) carry the full state catalog, with tests, a11y scans and the
build green. PR #2102 is a draft, current with `main` and mergeable. CI runs in
full only when it is marked ready for review (an owner call: about 55
runner-minutes).

Starting the next session:

1. Work in `/Users/ricknini/worktrees/helmv3/clubhouse` on `agent/clubhouse`;
   `git status` should be clean.
2. New desktop designs: follow `README.md`. New mobile designs: follow
   `MOBILE.md`. Build the foundation (tab bar, top bar, sheets) before any
   page's phone version.
3. The screen-by-screen checklist is `SCREENS.md`. Waiting on designs:
   CoachHelm, Rounds, Practice, Lineups, Events, Scouting, the player app, the
   phone foundation (push prompt, pull to refresh), and each page's mobile
   design.
4. Nothing gets applied: no migrations, no deploys, the flag stays off (owner,
   2026-09-29). Work that needs a schema change is written as a migration and
   left unapplied. Open for the owner: marking #2102 ready for review, and the
   live pass on a Vercel preview (Q-4).
5. Team stats (coach) has cleared its whole contract apart from owner and phone
   items: every desktop gate, from spec to performance, is done. Open: the phone
   spec and phone build (no Stats mobile design; the draft awaits approval), the
   live pass with a real coach account (Q-4), and the owner's review. Deferred
   to the merge pass (D-27): the full `clubhouse:a11y` run, one `npm run build`,
   and the browser proof of the `domMax` switch slide and first-load JS. Next:
   the Stats player views, after the owner reviews Team stats.

Phone, on `agent/clubhouse-messages-mobile` (local, not yet merged):

- Foundation: `phone` doing. Built and checked at 390px: the top bar's variants,
  the ivory tab bar with each role's tabs (D-40), the More sheet (D-41), pushed
  screens that the edge swipe pops, 44px taps, sheets that drag shut (CH-1611)
  and the bell as a phone sheet (CH-1811). Pages build on `PhoneTop`,
  `PhoneBar`, `PhoneScreen`, `usePhoneStackHistory`, `useSheetDrag` and `Modal`.
  Open: the real-iPhone check (the owner).
- Messages: `phone` doing. The phone stack (Inbox, Thread, Details, New message,
  announcements) on the same container and hooks, plus
  `getGolfConversationFiles` (D-48). Open: the real-iPhone check and owner
  review (the owner); reduced motion and a keyboard walk in a browser (the next
  agent slot); the e2e run, full build, full suite and performance (the merge
  pass); forced send, edit, delete and leave failures against a live session
  (the merge pass). After Clubhouse: the queued attachment migration (Data
  gaps).

1. Roster phone (`agent/clubhouse-roster-mobile`, d9b1c81fc and this pass):
   phone-spec is done, and phone is doing. It is built on the foundation, and
   D-50 to D-59 are in code. It passed the browser check at 390 and
   `clubhouse:a11y roster`. Open for the phone gate:
   - 430px and toasts: the merge pass (D-27)
   - drag to dismiss: foundation, b4b1b6a6b, merged into `agent/clubhouse`
     2026-09-29
   - the iPhone pass: owner
   - pull to refresh: design

## Screens

<!-- clubhouse:screens:start -->
| Screen | Route | spec | desktop | wired | states | error-tracking | phone-spec | phone | motion | accessibility | performance | verified |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Foundation | (shell, tokens, primitives) | done | doing | doing | doing | doing | done | doing | doing | doing | doing | doing |
| Home | /golf/dashboard | done | doing | doing | doing | doing | done | doing | todo | doing | doing | todo |
| Roster | /golf/dashboard/roster | done | done | done | doing | doing | done | doing | doing | doing | doing | todo |
| Stats (team) | /golf/dashboard/stats | done | done | done | done | done | doing | todo | doing | done | done | doing |
| Stats (player) | /golf/dashboard/stats?player= (coach), /golf/dashboard/stats (player) | done | done | done | done | doing | doing | todo | doing | doing | doing | todo |
| Calendar | /golf/dashboard/calendar (coach and player) | done | done | done | done | doing | done | doing | doing | doing | doing | todo |
| Messages | /golf/dashboard/messages (coach and player) | done | done | done | doing | doing | done | doing | doing | doing | doing | doing |
| Settings | /golf/dashboard/settings (coach and player) | done | doing | doing | doing | doing | doing | todo | doing | doing | doing | todo |
| Qualifiers | /golf/dashboard/qualifiers with /new, /[id], /[id]/edit, /[id]/selection (coach; list and detail also player), /golf/dashboard/my-qualifiers (player) | done | done | done | done | done | done | doing | doing | done | done | doing |
| Team Hub | /golf/dashboard/team-hub (coach and player) | doing | doing | doing | doing | doing | doing | doing | doing | doing | doing | todo |
| CoachHelm | /golf/dashboard/coachhelm (coach and player; boards `Coach - CoachHelm.html`, `Player - CoachHelm.html`, phone) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Rounds | /golf/dashboard/rounds with /new, /[id], /[id]/review (player; review also coach; plan `ROUNDS_PLAN.md`, Q-72) | done | doing | doing | doing | doing | done | todo | todo | todo | todo | todo |
| Classes | /golf/dashboard/classes (player; boards `Player - Classes.html`, phone) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Live rounds | /golf/dashboard/live (coach; Home's Live now card for the coach, the own and Teammates cards for the player; plan P-6, no owner board) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Recruiting | /golf/dashboard/recruiting (coach; boards in the Clubhouse Recruiting canvas, Q-87) | done | doing | done | doing | doing | done | doing | doing | doing | doing | todo |
| Auth | /golf/login, /golf/welcome, /golf/signup, /golf/player (signed out; boards design/handoff/auth, Q-96; flag golf_clubhouse_front_door) | done | doing | done | doing | doing | done | doing | doing | doing | doing | todo |
| Tournaments | /golf/dashboard/tournaments with /new, /compare, /history, /links, /[id], /[id]/edit, /[id]/lineup, /[id]/live (coach; player list and event view; boards `Coach - Tournaments.html`, phone; plan 4.33, D-80 to D-101; HELD-DATA, routes not wired, preview only) | done | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Practice | /golf/dashboard/practice with /drills, /drills/[drillId], /groups, /templates, /format, /plan/[planId], /plan/[planId]/edit, /print/[planId] (coach and player; P017; design `design/refresh/practice-plan/redesign/coachhelm-practice.html`, no owner phone board; catalog rows are the "Practice:" rows of `catalog/coachhelm.md`, CH-13080 and up) | doing | doing | doing | doing | doing | doing | doing | doing | doing | todo | todo |
| Scouting (Lineups and Events now live inside Tournaments, D-80) | various | blocked (no design yet) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Player app (all screens) | /golf/dashboard (player role; built: Home, Stats, Calendar, Messages, Qualifiers, Team Hub, Settings; next: Rounds, CoachHelm, Classes) | doing | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
<!-- clubhouse:screens:end -->

## Release with the Clubhouse deploy (owner-run)

Noted by the owner 2026-09-29: these migrations go out with the deployment of
the new system. Nothing here is applied by an agent. Each file's status stays in
`supabase/migrations/HELD.md`, and the apply path is
`docs/operations/APPLY_PATH.md`.

1. **Held on `main` (CoachHelm deep audit, merged in #2101).** Apply in this
   order:
   1. `20260928130000_golf_insight_exposure_rank_factors.sql`
   2. `20260928140000_coachhelm_alert_type_enum_values.sql`
   3. `20260928230000_v3_attribution_control_interval.sql`
   4. `20260930150000_golf_sg_penalty_charged_to_earning_shot.sql`, then the
      strokes gained recompute in its header. It supersedes
      `20260928160000_golf_sg_shot_end_is_next_shot_start.sql`, which is
      OBSOLETE in `HELD.md` and must never be applied.
2. **Deploy.** Run the deploy command in AGENTS.md "Production" (agents deploy
   directly since 2026-10-07; the old deploy script is gone).
3. **After the deploy:** the cleanup SQL, the insight regeneration, and the
   review backfill (169 rounds).
4. **Flag:** turn on `coachhelm_chat_claim_gate`.
5. **Blocked until the owner decides OD-01.** The whole chain, in this order
   (each file's guard refuses to run out of order):
   `20260924120000` → `20260924140000` → `20260925120000` →
   `20260928120000` → `20260928150000`, then the player cache and Standing
   refreshes in the file headers.
6. **Written on Clubhouse branches, not applied, still to be reviewed:**
   - the Qualifiers database fixes (D-35, `agent/clubhouse-qualifiers`);
   - the message attachments fix, queued for after Clubhouse (Data gaps).
7. **`golf_clubhouse_ui`** stays off until the owner turns it on.

Owner, 2026-10-12: every held migration stays HELD (checked, not applied);
none is needed for Clubhouse to work. The release-relevant ones are
`20260929200000` (qualifier privacy) and `20261001000000` (Q-120 server
check). The turn-on steps and rollback are in [STATUS.md](STATUS.md).

## Decisions

- D-1 (2026-09-29): Parallel and flag-gated. Coaches and players both get
  Clubhouse where a screen is rebuilt for their role (Stats, Calendar and
  Messages have player versions with the permissions players already have);
  every other route shows the not-rebuilt notice with a link back.
- D-2 (2026-09-29): Light theme only. The handoff's chart colours are tuned for
  light paper, and dark mode is not designed. Superseded (owner, 2026-10-08):
  Clubhouse has a dark theme, "Clubhouse at night"
  (`src/clubhouse/styles/tokens.css`, the dark block), driven by GolfHelm's own
  Appearance setting.
- D-3 (2026-09-29): Phone navigation is a bottom tab bar in the ivory-pass
  style, with a selection haptic on tab change. Superseded by D-40 (2026-09-29):
  the tab bar is now the owner's ivory glass design, with role-specific tabs.
- D-4 (2026-09-29, revised the same day by the owner): Home has the screenshot's
  two actions as "Message team" (opens the team chat) and "New event" (opens the
  Calendar editor; N on Home). The README's "removed" note is superseded.
- D-5 (2026-09-29): Each screen gets a written phone design that the owner
  approves before it is built.
- D-6 (2026-09-29): Schema changes are written as migrations and never applied
  by an agent.
- D-8 (2026-09-29): Calendar state lives in the URL (`view`, `date`, `event`),
  not localStorage, so every view is linkable and the server renders the right
  window on first paint. Moving inside the loaded window is instant; moving past
  it loads the next window.
- D-9 (2026-09-29): Calendar overlaps are computed from the loaded events and
  classes (the same data the grid shows), not from the 14-day conflict inbox, so
  the panel, the grid badges and the editor always agree.
- D-10 (2026-09-29): Players never see a teammate's classes, not even as Busy.
  The handoff showed "Busy" blocks; the live privacy rule
  (`attributeClassEvents`) is stricter and wins.
- D-11 (2026-09-29): Calendar types are the database's (practice, qualifier,
  tournament, meeting, travel, other). The handoff's Workout type has no column
  value; workouts are practices until a migration adds one.
- D-12 (2026-09-29): Two calendar feeds (team and personal) instead of the
  handoff's three; the database has no competition-only feed. "Keep as is" on an
  overlap changes nothing and sends nothing, and says so.
- D-13 (2026-09-29): Messages keeps the existing realtime hooks and actions
  untouched; Clubhouse is a new view over them. The handoff's Announcement mode
  (urgent, acknowledge) has no backend and is not offered; coaches create named
  team groups instead.
- D-14 (2026-09-29): Reactions keep their stored values and render as icons
  (thumbs up, heart, laugh, party, surprised, thanks), because Clubhouse shows
  no emoji.
- D-15 (2026-09-29): Players start direct threads only, as in the current app.
  Group creation stays with coaches until the owner decides otherwise.
- D-16 (2026-09-29): Built the five follow-ups on existing backends. Event files
  (attach from Documents, remove with Undo); the coach's own busy time (add,
  view, remove; only they see it); message search through `searchGolfMessages`;
  per-conversation mute, which the message fan-out now honours (no email, push
  or bell while muted); announcements with acknowledgement and tasks, posted by
  coaches from New message.
- D-17 (2026-09-29): Fidelity pass against the handoff. The top-bar bell is the
  current app's notification feed (same actions, badge poll and read state) in
  Clubhouse styling. "Ready" is read as accepted RSVPs ("5 of 6 confirmed") on
  Home and in the sidebar card. Home's greeting subline states facts from the
  leaderboard (slipping form, no round in 7 days) and the week's next
  competition; it is absent when the rounds read failed. The latest round links
  to the player's stats, labelled as such, because no single-round recap is
  rebuilt.
- D-18 (2026-09-29): Settings is one page with a section rail (owner). The
  handoff has no Settings screen, so it is built strictly from the design
  system: Surface cards, Inset, PopoverPanel, FormField, Select, Switch,
  Segmented; the selected section is a flat green tint (owner). Both
  notification stores stay, shown as "Email and push" and "CoachHelm updates"
  (owner). Only preferences Clubhouse honours are shown: animations (now wired
  to every Clubhouse transition) and haptics; theme waits for the dark theme
  (owner). Since 2026-10-08 Appearance (light, dark, system) and distance units
  are shown too; display density, date format and score display are retired
  (owner, 2026-10-12). Coaching intelligence is the CoachHelm section (owner).
  Writes keep
  the current tables and actions; new: a typed "delete" to delete an account, a
  confirm before a new invite code, and blank organization fields can now be
  cleared.
- D-19 (2026-09-29): The bell and every menu use the design system's
  PopoverPanel (strong glass, 14px radius, 34px items).
- D-20 (2026-09-29): Every error, empty, loading, confirm, motion, haptic and
  accessibility state has a catalog number (`docs/clubhouse/catalog/`, CH- plus
  four digits: page, then kind). The number is on the element as `data-ch-code`,
  each enforced row is forced in a test named by it, and `clubhouse:check` fails
  when code, catalog and tests disagree. Not sent to Sentry or the Bridge yet
  (owner). Pages are catalogued one at a time, each reviewed before the next
  (owner: go slow).
- D-21 (2026-09-29): Pages after the first eight get two-digit catalog page
  numbers (`CH-09001`), in the order their catalogs are started, so existing
  numbers never change (owner). A catalog file without a page number fails
  `clubhouse:check`.
- D-22 (2026-09-29): Phone is iPhone only (portrait, light). The owner supplies
  mobile designs in `design/handoff/mobile/`; a page's design there is its
  approved phone spec and replaces the draft in `docs/clubhouse/phone/`. Pages
  without one keep their draft, which still needs approval. Device testing goes
  through `npm run ios:dev` (a dev-only `CAP_SERVER_URL`; the committed native
  config stays production, pinned by a test) (owner). Built before any design:
  the swipe-back guard in the Clubhouse shell, and push-token teardown on
  Clubhouse sign-out. The push soft ask and pull to refresh wait for the
  foundation design.
  Light only is superseded by the dark theme (owner, 2026-10-08; see D-2).
  Amended for the Calendar (owner, 2026-12-03, Calendar design options CAL-1, CAL-2, CAL-9): the phone says what
  needs you this week under the month, a player opens on List from today with Needs your reply first (a coach keeps
  Day; any address still wins), and all-day and multi-day items sit in a band above the day's times
  (`docs/clubhouse/phone/calendar.md`, "Owner amendments").
- D-23 (2026-09-29): The old Team stats address `/stats/team` renders the
  rebuilt Team stats in place, never a redirect (a `redirect()` from a
  conditional branch crashed `/stats` in production, #310), with the Clubhouse
  stats skeleton as its `loading.tsx`. It is a coach page: players are sent to
  their own stats, as before. The design project's `Stats.html` adds a
  Qualifiers item to the sidebar; Qualifiers is still in design, so the nav is
  unchanged (owner).
- D-7 (2026-09-29): Errors reuse the existing pipeline (`logError`,
  `logServerError`, chunk and stale-action recovery) with a Clubhouse view and
  voice. The messages coaches see say what failed and what to do next, and never
  show raw server text.
- D-24 (2026-09-29): Shell fix found on the Stats pass (lead-authorized), for
  every page: `SectionBoundary` wraps its section in a `Suspense` (fallback
  nothing). A section that throws during the server render is left out of the
  HTML and rendered again in the browser, where the boundary catches it. Before,
  one section's crash on first load returned a 500 for the whole page. No
  section suspends (none has async server children or `use()`), so first paint
  is unchanged.
- D-25 (2026-09-29): Shell change found on the Stats pass (lead-authorized), for
  every page: the Clubhouse `LazyMotion` loads its animation features through
  `@/lib/motion/load-features`, in their own chunk after first paint, instead of
  bundling `domAnimation` with the shell. The shell loads `loadMaxFeatures`
  (`domMax`), because `Segmented` and StatsPlayer slide with `layoutId`, which
  `domAnimation` can't run (the pill jumped instead of sliding); the larger
  chunk still loads after first paint (lead). Nothing animates on mount
  (first-paint motion uses `initial={false}`), so first paint is unchanged, and
  toasts still animate once the chunk lands.
- D-26 (2026-09-29, owner): Team stats keeps its four copy choices as built:
  "Countable rounds since August" (the season starts August 1); the Most
  improved caption "Scoring avg, first five rounds to latest five"; the grid
  subtitle's "needs three rounds"; putting bands below D1 in loss amber. The
  Stats (team) fidelity line in Data gaps (the Tour baseline and weekly average,
  "across the window", the D1 seed's putting bands, no Season best marker) is
  accepted under the same decision.
- D-27 (2026-09-29, owner): Until the branches merge into `agent/clubhouse`,
  each screen runs accessibility on its own preview states only, captures at one
  width per form factor, and runs no production build. The full `clubhouse:a11y`
  run and one `npm run build` happen at the merge. Only two agents run at once,
  each with at most one dev server, and only while capturing or scanning.
- D-40 (2026-09-29, owner; answers Q-40, Q-41, Q-42): Phone tab bar. Coaches get
  the design's five tabs, Home, Helm, Rounds, Stats and More, in the design's
  ivory glass style. This supersedes D-3. Messages, Roster and Calendar open
  from More, and the Messages unread badge rolls up onto More. Helm and Rounds
  show the not-rebuilt notice until those screens exist; Qualifiers opens from
  the Rounds tab once it has a phone build. Players keep today's tabs (Home,
  Calendar, Messages, My stats, More) in the new ivory style until a player tab
  design exists.
- D-41 (2026-09-29, owner; answers Q-43): More stays today's sheet (CH-1802),
  with Settings in it, until the owner designs a More screen. The "‹ More" back
  link on a page opened from More returns to wherever the user came from.
- D-42 (2026-09-29, owner; answers Q-46): Red means under par, the pin flag, or
  a destructive action (Leave group, Delete conversation and the danger
  buttons). `design/handoff/README-v1.md` (the v1 README) and
  `docs/clubhouse/DESIGN_RULES.md` both say so (the rules line applied by the lead
  on the owner's answer).
- D-43 (2026-09-29, owner; answers Q-44, Q-45, Q-47): The Safari bar is browser
  chrome and is dropped; the tab bar, composers and sheet footers pad by the
  safe-area insets. Phone avatars are one neutral coin (#E9E3D3 with #5A4E36
  initials), on the phone only, as `--ch-*` tokens; desktop keeps its five
  tones. Pull to refresh and the push soft ask wait for a design.
- D-44 (2026-09-29, owner; answers Q-48): Announcements stay on the phone: the
  section above Today in the Inbox, the announcement as a pushed screen, and an
  Announcement choice in a coach's New message.
- D-45 (2026-09-29, owner; answers Q-49, Q-50, Q-51): New groups. A coach names
  the group before it is created (CH-7104). Coaches can be added to a new group
  (the broadcast, then `addGolfGroupMember`). Quick groups are Whole team and
  Seniors; the travel squad is hidden.
- D-46 (2026-09-29, owner; answers Q-52): The Unread chip counts conversations,
  not messages.
- D-47 (2026-09-29, owner; answers Q-54, Q-56, Q-61, Q-62): Details controls
  with a backend. Schedule opens the Calendar editor (`?new=1`), for coaches
  only, without invitees. Mute lasts until it is turned off. Add member is wired
  for the group's creator, on desktop and phone. The creator still can't leave
  their group.
- D-48 (2026-09-29, owner; answers Q-53, Q-55, Q-57, Q-58, Q-59, Q-60, Q-63):
  Details controls without a backend. A new read-only action lists a
  conversation's files. Call, in-thread Search, Pinned, "Only coaches can post",
  Edit and Delete conversation are hidden until a backend exists.
- D-49 (2026-09-29, owner; answers Q-64): No event card in a thread; every group
  uses the people mark; the six stored reactions only; "Admin" marks the creator
  only; coaches keep View stats in a player's direct details; the drawn message
  icon on the other person in a direct thread's Details goes back to that
  thread.
- D-50 (2026-09-29, owner, Q-30): On the phone, Roster lives under More, per the
  foundation decision (D-40 onward): the design's five-tab ivory bar for
  coaches, and More stays a sheet.
- D-51 (2026-09-29, owner, Q-31): The Roster phone profile shows real fields
  only (hometown, high school, class of, jersey when set, member since). No
  migration is written for captain, major, bio or home course. Birthday is never
  collected.
- D-52 (2026-09-29, owner, Q-32): Plan 1:1 opens the Calendar new-event editor
  with that player invited, through a new Calendar seed
  `?new=1&with=<playerId>`.
- D-53 (2026-09-29, owner, Q-33): "All N" rounds opens the player's Stats on the
  Rounds tab for the season (`stats?player=<id>&window=season&tab=rounds`).
  StatsPlayer takes a `tab` URL parameter.
- D-54 (2026-09-29, owner, Q-34): The profile's ⋯ opens an action sheet (View
  stats, then Remove from team with the CH-3501 confirm). The top bar's invite
  button opens the existing Invite players sheet. There is still no invite by
  email.
- D-55 (2026-09-29, owner, Q-35): Approve all runs the existing approve action
  one request at a time, through `useAction`. It names every request that failed
  and says how many were added.
- D-56 (2026-09-29, owner, Q-36): On the phone, the profile keeps the coach's
  note after About and drops Development counts. Export, search, the status
  filter, the layout toggle, the Needs-a-look chips and the Handicap and Rounds
  sorts stay desktop only.
- D-57 (2026-09-29, owner, Q-37): A form sparkline shows from 3 rounds, the same
  threshold as desktop and every other page.
- D-58 (2026-09-29, owner, Q-38): The phone's Inactive section lists `status =
  inactive` members, with their form as the note, and the profile adds
  "Inactive" to its identity line.
- D-59 (2026-09-29, owner, Q-39): The phone's Name sort is by last name, as on
  desktop.
- D-30 (2026-09-29, Q-5, Q-6): Qualifiers is one page for both roles. Players
  get a read-only list and detail of their team's qualifiers, with their own
  entries first, their row marked on the leaderboard, and the confirmed squad
  once the coach has committed it. Players get no create, edit, close,
  round-by-round or pick reasoning. `/my-qualifiers` renders the same list
  filtered to their entries, in place. Enter round waits for Round entry to be
  rebuilt (owner).
- D-31 (2026-09-29, Q-7): Closed means closed. Close and Reopen call
  `updateQualifierStatus`. The closed notice says players can't enter or submit
  rounds until the coach reopens it (the live `submit_round_atomic` rule), and
  Reopen shows on every completed qualifier. No migration (owner).
- D-32 (2026-09-29, Q-10, Q-11): Edit qualifier is built as the create form,
  prefilled, plus new server actions for squad size and picks and for adding or
  removing entrants. The selection workspace is not built, so there is no "Open
  selection workspace" or "Manage selections" until it is designed. The
  Selections card shows who is auto-qualifying now, and the confirmed squad
  read-only once `selection_state = 'selected'` (owner). What the workspace
  does: it is where a coach turns the leaderboard into the travel squad, by
  keeping the top finishers, choosing the coach's-pick players with a written
  reason, and confirming the squad so players are told.
- D-33 (2026-09-29, Q-8, Q-9, Q-12 to Q-15, Q-17 to Q-20): The recommendations
  in those questions are accepted as written (owner):
  - one server ranking (to par, then total strokes, then more rounds), with
    "Qualifying" while live;
  - spots from `selection_slots_total`;
  - a course per round with no date, and the per-round course and tee picker
    kept in the forms;
  - par per round from the tee or the rounds, and one par only when every round
    agrees;
  - round-by-round, teammates' scorecards and pick reasoning coach-only;
  - Qualifiers under Program, and Lineups hidden;
  - a static Live dot;
  - raw colours mapped to tokens, with two new ones;
  - every column fits at 924 and up;
  - the phone form keeps every web field.

  Q-16 stays open with the phone foundation (answered since: D-34).
- D-34 (2026-09-29, Q-16): On the phone, Qualifiers opens from the Rounds tab,
  as the boards draw it. This follows the owner's foundation decision: the
  design's five-tab ivory bar, which `messages-mobile` is building on its
  branch. The Qualifiers phone build waits for that foundation to merge (owner).
- D-35 (2026-09-29): Once Qualifiers desktop is verified, one forward-only
  migration closes the older database gaps the security review found. It is
  written and reviewed (`db-migration-reviewer`, pgTAP, `npm run test:rls` once
  locally) but not applied; applying it is the owner's call. It covers:
  - `coach_reasoning` becomes coach-only: table-level SELECT is revoked and a
    column list without it is granted back, or it moves somewhere coach-gated
    (revoking the one column alone does nothing);
  - the entries insert check also requires a `golf_team_members` row for that
    player on the qualifier's team;
  - the remove-with-round trigger becomes `SECURITY DEFINER` with a fixed
    `search_path`, and covers draft rounds;
  - `anon` grants on the four qualifier tables are revoked, and the helpers'
    `search_path` gains `pg_temp`.

  Live counts (aggregates only): of 224 qualifier rounds, none has no team,
  another team or another status, so the trigger gap is latent. There are 6
  selection rows and none has reasoning written, so nothing has leaked (owner).
- D-36 (2026-09-29): A player seeing only their own scorecards is a screen
  choice, not a privacy rule. Players can read teammates' `golf_holes` through
  RLS, and that stays (owner).
- D-60 (2026-09-29, owner): The Foundation V2 plan
  (`docs/clubhouse/foundation-v2/`) is the process. Page IDs and Bridge
  namespaces follow the existing catalog page digits, so nothing is renumbered
  and D-21 stands: P001 Shell, P002 Home, P003 Roster, P004 Stats team, P005
  Stats player, P006 Calendar, P007 Messages, P008 Settings, P009 Qualifiers.
  Existing `CH-` codes stay on elements and in tests; each gets a Bridge
  contract with its V2 category (01 to 25). Pages not yet designed stay
  unallocated.
- D-61 (2026-09-29, owner): New capabilities built on 2026-09-29 are HELD. Each
  refuses on the server unless Clubhouse is on for the caller and has a held
  feature plan in `docs/clubhouse/held/`. Done: the conversation-files action
  (D-48); the Qualifiers squad-size and entrant actions (D-32), gated 2026-09-29
  with a test that fails without the gate
  (`docs/clubhouse/held/features/qualifier-squad-and-entrants.md`). D-45 and
  D-47 reuse existing live actions (EXISTING, not held). The D-35 migration
  carries the `WRITTEN — HOLD — NOT APPLIED` header and a held data plan
  (`docs/clubhouse/held/data/qualifier-db-hardening.md`), linked from its
  `HELD.md` row.
- D-62 (2026-09-29, owner): Rollout: merge the finished branches, build the V2
  registry and checks, make Messages (P007) the gold-standard page, then copy it
  to the other pages. New designs wait until the gold standard is done.
- D-63 (2026-09-29, owner): The v2 design (the full coach and player bundle,
  `design/handoff/VERSIONS.md`) is committed now, and D-62's order holds: finish
  D-61 for Qualifiers, build the V2 registry, make Messages the gold standard
  and copy it to the built pages, then build v2. v1 files stay where records
  cite them; where v1 and v2 disagree, v2 wins unless a decision says otherwise.
- D-64 (2026-09-29, owner): Motion follows v2 (`design/handoff/README.md`
  "Motion", `gh-polish.css`, `gh-core.js`): press 110ms ease-out with a
  width-scaled shrink and a 280ms spring release, quick 180ms, base 260ms, a
  520ms first-paint reveal (10px rise, 55ms stagger, at most 10 blocks), a 1.9s
  shared skeleton shimmer, and the ease-out, spring and in-out curves. Reduced
  motion removes rise, press and shimmer. Skeletons show after 150ms, stay at
  least 300ms and crossfade in 260ms; revisits show cached data. This supersedes
  the 90/150/220/360ms, single-curve, 0.985-press and no-stagger rule. The rules
  file, `--ch-*` motion tokens, the motion test and every built page change
  together in the foundation step, and the rule text changes in that same
  commit.
- D-65 (2026-09-29, owner): D-42 stands. Red means under par, the pin flag or a
  destructive action. The v2 README's "under par only" line is a leftover; the
  v2 phone boards still colour Leave group and Delete chat red.
- D-66 (2026-09-29, owner): Navigation follows v2 `gh-nav.js`. Coach sidebar:
  Home, CoachHelm, Calendar, Team Hub, Messages; Team: Roster, Stats,
  Qualifiers. Coach tabs: Home, CoachHelm, Calendar, Stats, More. Player
  sidebar: Home, CoachHelm, Team Hub; My game: Rounds; School: Classes. Player
  tabs: Home, CoachHelm, Rounds, Team Hub, More. The player's built Calendar,
  Messages, My stats and Qualifiers stay in the player sidebar and the More
  sheet until v2 designs them. A destination that isn't rebuilt yet shows the
  not-rebuilt notice, as today. This supersedes D-40's tab sets.
- D-68 (2026-09-29, owner): Bridge IDs are the page namespace, a two-digit V2
  category and a two-digit item, as one decimal integer: Messages' twelfth
  server-error contract is `70612`, Qualifiers' is `90612`. Items run 01 to 99
  per category per page, and the ID decodes from the right at any namespace
  width. Each Bridge record also carries its `CH-` code; the `CH-` codes stay on
  elements and in tests. The scaffold's one-digit item (4051) is not used.
  Owner, the same day: the Bridge itself is wired later. For now every state is
  recorded (its ID, category, name, meaning and CH- code in
  `config/clubhouse/bridge-contracts.json`, readable in
  `docs/clubhouse/generated/CLUBHOUSE_BRIDGE_MAP.md`), nothing is sent to the
  Bridge, and every page manifest says `bridge: reserved` until then.
  2026-11-24 (Bridge plan PR 1, #2611): the sending side is built. Shared
  components and the shell queue signals to `POST /api/ch/signal`, which
  resolves each one to its Bridge ID. It stays off until the owner applies
  migration 20261124090000 and turns `clubhouse_signals` on; the manifests
  stay `bridge: reserved` until both are done.
- D-69 (2026-09-29, owner): Every page's contract is complete, with nothing left
  out. All 25 categories are answered, and each answer is either defined or N/A
  with a reason. Every page has its empty states (first-run and filtered), error
  toasts, failed-load messages with Try again, validation, offline and
  permission states, each numbered, on its element and forced by a test.
  `clubhouse:check` fails a page with a silent category.
- D-70 (2026-09-29, owner): Haptics follow v2 (`design/handoff/README.md`
  "Haptics", `gh-core.js`). The kinds map one to one onto `haptics.ts`
  (selection is `select`, light is `press`, medium is `commit`); what changes is
  when they fire: selection for tabs, segmented controls, switches, pickers,
  RSVP choices and checkboxes; light for primary buttons (Next, Continue, New
  round); medium only for a sheet settling at a stop or a shot logged; success
  for Post, Save, Import, Publish, Send, Share, Assign, Start round and Got it;
  warning for Remove, Delete, Discard, Exit round and Dismiss; error when an
  import or sync fails. Every other tap is silent. Remapped on every built page
  after the motion sweep, before the Messages contract; the haptic catalog rows
  (kind 7) are reworded then.
- D-71 (2026-09-29, from the v2 design, `gh-states.jsx` and `gh-polish.css`): a
  state where the whole page body is empty uses the v2 page empty state,
  `EmptyState size="page"`: a medallion on faint rings, a title that names what
  belongs (no full stop), one or two sentences on how the space fills, one
  primary action and at most one secondary, and an optional progress count; its
  parts rise in once; on the phone the actions stack at 44px. Section empties
  inside a panel keep the compact form. Applied to CH-3301, CH-09301, CH-09306,
  CH-2307, CH-4309, CH-5306, CH-5307, CH-09309, CH-09310 and CH-09311, and the
  two no-team states that had no number, now CH-6307 (Calendar) and CH-7308
  (Messages). v2 also draws first-run page empties the built pages don't have
  yet: Home ("Your season starts here", Invite players and Add an event),
  Messages with no conversations at all, Calendar with nothing ever scheduled,
  and Stats with no rounds ever. Each is added in that page's contract pass
  (D-69), with its own number.
- D-64 as built (2026-09-29): tokens `--ch-dur-press|quick|base|release|reveal`,
  `--ch-reveal-*`, `--ch-dur-shimmer`, `--ch-skel-delay` and the three curves;
  `CH_DUR` press, quick, base, release, reveal; the old 90ms and 360ms steps and
  the 0.985 press are retired and refused by `clubhouse:check`. Old uses mapped
  by purpose: every 90ms use was a press `transform`, now quick; 360ms (sheets)
  is base. The press is `useChPress` (`lib/press.ts`, the `scale` property,
  mounted by `RouteFrame`), replacing 26 CSS `:active` rules. The reveal is CSS
  (`.ch-reveal` on the page frame; its sections rise), so nothing that is
  already painted hides after hydration. Gaps, named: (1) a skeleton's 300ms
  minimum can't be held while `loading.tsx` swaps the fallback out, so only the
  150ms delay and the fade are built; (2) iOS WebKit may ignore the shimmer's
  fixed background, so on the phone each block may sweep on its own; (3) the
  reveal steps through a page's top-level sections, so a page whose body is one
  wrapper rises as one block. The `motion` gates of Stats (team) and Qualifiers
  went back to `doing`: their evidence was against the old timings.
- D-64 extension (2026-10-08, a lead decision under the owner's full-auto brief,
  owner-confirmed): what moves and can be interrupted or thrown runs on real
  springs, Apple's duration-and-bounce model (WWDC23 "Animate with springs"), on
  D-64's durations. `smooth` (base, bounce 0) is for anchored parts, which never
  pass their mark from rest: sheets, pushed screens, the nav plate. Thrown at
  its mark, a part keeps its speed and may pass once, as a real one would: a
  sheet over its own floor. The drawer and the nav plate hold, passing by at
  most half a pixel (`chSpringCurve`'s `hold`). `settle` (base, bounce 0.1,
  about 0.15% past the mark) is for a free part arriving: the segmented pill, a
  swap's incoming copy. The bounce stays between 0 and 0.1 (Masters restraint).
  `CH_SPRINGS`, `chSpring` and `chSpringCurve` live in `lib/motion.ts`. framer
  gets each spring as stiffness and damping, converted with framer's own
  formula, so the curve is identical (motion-dom `spring.mjs`: ω = 2π / (1.2 ×
  duration), stiffness ω², damping 2ζω, ζ = 1 − bounce). The reason: framer 13.4
  sets a duration-and-bounce spring's velocity to 0, both on a retarget and when
  a velocity is passed in. A second tap or a thrown sheet would then restart
  from rest. `--ch-ease-spring-smooth` and `--ch-dur-spring-smooth` are for a
  one-shot CSS entry, behind `@supports`. With it, sheets rubber-band, spring
  back from the finger's speed and carry a throw into the close (CH-1611);
  toasts swipe away and wait while held (CH-1614); a slider scrub warms the
  Taptic Engine (CH-1708); a row's tint waits 50ms (CH-1606). Reduced motion and
  Animations off stay instant. The bezier curves, the press and the page
  crossfade are unchanged. A dialog sheet closed without a throw is unchanged
  too; More and the bell leave on the spring either way.
- D-67 (2026-09-29, owner): After the gold standard, the v2 order is: phone
  versions of the built screens (Home, Calendar, Stats, Qualifiers), then player
  Home, Team Hub (coach and player), CoachHelm (coach and player), Classes, then
  Rounds (list, course picker, add a course, setup and scorecard, shot tracking,
  hole complete, review).

- Decisions of 2026-10-19 (lead, under the owner's brief of 2026-10-18: "be
  creative, exceed expectations, take command, go full auto, complete every
  aspect of Clubhouse"). Each is cheap to reverse; production deploys,
  production migrations and the production flag stay with the owner. Plan:
  [COMPLETION_PLAN_2026-10-18.md](../../clubhouse/history/COMPLETION_PLAN_2026-10-18.md).
  - D-72: Empty sections draw the shape of what will fill them
    (`ui/EmptyShape.tsx`): the real layout's rules and alignment, no invented
    content, one sentence and one action. Supersedes D-71's medallion for page
    empties; first run, filtered empty, no permission and failure stay distinct
    states.
  - D-73: The live motion durations are the set (the 2026-10-12 "two duration
    sets" question): D-64's five steps, the fade-through 120/120/220 ms with a
    300 ms skeleton hold, the 462 ms smooth spring, loops 1.9 s/2.8 s/900 ms.
    The rules and the checklist say so and `motion-durations-pinned.test.ts`
    pins them.
  - D-74: The folding sidebar keeps its width spring (STATUS decision 6): it is
    the owner's 2026-10-16 design and how macOS sidebars move; `clubhouse:css`
    is clean against main. Frame cost is measured on a production build before
    turn-on.
  - D-75: Desktop is a keyboard tool: ⌘K palette (sections, people the role
    already sees, actions the role can take), G then a letter, `?` for the
    sheet, tooltips that carry shortcuts, right-click menus that mirror each
    row's own actions. Nothing fires while typing; nothing on the phone.
  - D-76: Clubhouse date and time fields replace browser inputs everywhere
    (values unchanged); times are 12-hour until Settings offers a 24-hour
    choice.
  - D-77: Every way in has a Clubhouse screen (reset password, join by code,
    staff invitation, new coach, waiting for approval, demo), calling the same
    actions; the front-door flag stays off in production.
  - D-78: The native launch colour stays Fairway's canvas while the app serves
    Fairway (Q-140); it changes in the native build that ships with Clubhouse
    on.
  - D-79: A finished round is a scorecard to keep: it settles in once after a
    submit, prints on one page and exports an image drawn on the device (player,
    course, Golfhelm foot). No share endpoint or public URL.

- Decisions of 2026-10-23 (P016 Tournaments, the handoff's section 4.33).
  Approved by
  the owner as written, 2026-10-23 (Nick: "yeah approve. whatever you think";
  OQ-65). The approval covers the product decisions only: applying migrations,
  flipping flags, merging and deploying stay with the owner, and every SQL
  block stays HOLD. Plan text: section 4.33, 0.1 (the table) and 0.2 (why).
  - D-80: Tournaments becomes Clubhouse page P016. Coach: sidebar Team group,
    right after Qualifiers, and a phone More row below Qualifiers. Player:
    sidebar Team group after Qualifiers, a phone More row, and the Home "Up
    next" card when the next event is a tournament. Lineups live inside
    Tournaments, not as their own nav entry. This supersedes the D-33 and Q-15
    hold on "Lineups" and "Events" for tournaments only, and inserts P016 into
    the D-67 v2 order, which needs the owner's word because D-62 and D-63 say
    new designs wait for the gold standard.
  - D-81: A tournament is a `golf_tournaments` row for one GolfHelm team (one
    gender). Each competition round is an ordinary `golf_events` row
    (`event_type = 'tournament'`) tied to it through `golf_tournament_rounds`,
    so the calendar shows one entry per round with no calendar schema change.
    `parent_event_id` is not used (it means a recurring series,
    `EventDetailModal.tsx:527,616`). Round titles name the event and round only,
    never the lineup, because every player can read tournament events. A
    combined men's and women's event is two tournaments joined by
    `event_group_id` (D-92).
  - D-82: Each player's score in a tournament round is one
    `golf_tournament_player_rounds` row, and `golf_rounds` is never updated, so
    the lifecycle guard stays untouched. Every row records where the score came
    from (`score_source`). Live hole scores go into an append-only ledger
    (`golf_tournament_hole_entries`, resolved into
    `golf_tournament_hole_scores`) keyed to that row. The player's own holes
    reach the ledger through an AFTER trigger on `golf_holes` that writes only
    to the ledger and never raises. Needs the owner: it adds a trigger to a hot
    existing table. When the card and the official total differ, the desk shows
    the difference and never picks one silently.
  - D-83: v1 has no API sync with Scoreboard by Clippd, Golfstat or BlueGolf.
    Field results and official totals, live or final, arrive by coach entry or
    by a paste of the official results text or CSV, parsed in the browser into a
    preview diff the coach confirms. The server never fetches a results URL.
    Each number keeps its source and time. A sync adapter is later and gated on
    a provider agreement.
  - D-84: Trust has three public states, per score, per round and per event:
    Live
    (provisional), Final (our cards are returned and our numbers are settled;
    the field can still move) and Official (the coach marked the host's
    published results, or an official paste marked "Published"). Inside Live,
    each player has a Card returned step that Final requires unless forced with
    a reason, and a coach-side Card check compares each card hole by hole before
    the player signs. Source (Card, Coach, Estimate, Pasted) is a separate,
    quieter label. Reopening a Final or Official round needs a reason and is
    logged.
  - D-85: What players see, and when. Players see the published lineup, tee
    times,
    the trip and their own scores at any time. They see teammates' scores for a
    round only once that round is Final and they are outside their own
    competition window (D-87). They never see the coach's lineup reasoning, the
    review, unshared debrief lines, other players' reflections or another
    player's private line. Enforced by loaders, by RLS on the new tournament
    tables and by tests. It is not a hard boundary over `golf_rounds` and
    `golf_holes`, which teammates can read under D-36; tightening that is a
    separate decision.
  - D-86: The comparison is asked with one question bar (a sentence with a pair
    of
    subjects, shared context and period, and per-side overrides) and answered by
    a rule-based, tiered verdict (D-101), never AI text. The design's
    side-by-side scope cards become the result's identity plates
    (`ComparePlates`), which the picker's tokens morph into on desktop. Each
    comparison pair (player vs player, player vs team, event vs event, this
    season vs last, fifth spot) has its own hero chart. The results screen after
    the pick is a premium visual screen, not a table (6.5). The design's
    timeline, divider, evidence drawer and presets stay. On phone, the paired
    A/B plates and the Edit comparison sheet stay, and the sheet closes over the
    result.
  - D-87: Record-only competition window. From 30 minutes before a player's
    first
    tee time of a competition day until they post that day's last round (or the
    round goes Final, or 12 hours after the first tee), the player app records
    but does not interpret. Players may enter their own hole scores (Rule 4.3a
    "recording"), with `app_scoring = 'record_only'` by default and a per-round
    coach switch to turn app scoring off for host rules. They see paper-card
    parity only: strokes per hole and nine totals, no to-par, score names,
    statistics, team or leaderboard. Analytics, comparisons, teammates' scores,
    CoachHelm (an advice source) and performance pushes are held. Group thread
    composers are locked until they post; one-to-one with an advice giver stays
    open. Server loaders enforce it, not only screens.
  - D-88: Who enters scores and which value wins. GolfHelm is never the official
    scorer. One append-only hole ledger takes three sources: the player's own
    GolfHelm round, coach entry (walking with a group, or keyed from the host's
    live page) and the official paste. For a hole, official beats coach and
    coach beats the player app. Two different values are a visible dispute,
    never resolved silently. When no hole scores exist, a coach quick score
    (thru and to par) shows as an Estimate until holes or a card arrive. Players
    link only their own rounds; coaches link, enter and correct for anyone on
    the team.
  - D-89: Notifications. Players: one push catalogue (5.11.9) behind a new
    `push_tournaments` preference (held migration 5). Lineup and selection
    pushes carry neutral lock-screen text, and performance pushes wait for a
    player's window to end. Coaches: nine opt-in live alert kinds (5L.6) with a
    per-coach rate limit (90 s spacing, 8 an hour, then a digest), collapse ids
    per player, silence while the live screen is open, and quiet hours
    overridden only for card risk, team at risk and suspensions. Time-sensitive
    delivery only for departure or a tee-time change within the hour. Adds a
    `tournament_live` notification type and a job kind on `/api/jobs/consume`.
  - D-90: The lineup reveal. Publishing tells every player on the roster at the
    same moment, or at a time the coach sets. Each player sees only their own
    status in the app. The team chat post names the travelling players in order
    and never lists who stays home. The coach may add one private line per
    player. The coach sees "Seen by 7 of 9".
  - D-91: Divisions and genders. The season path shows only the rules that apply
    to the team's division and gender that season. D1 gets the .500 line against
    D1 opponents, the 15-round minimum and 24 dates, with the men's three
    2026-27 checkpoints and the women's single check. Other divisions get the
    record, rounds and an entered ranking, with "Eligibility rules for your
    division aren't tracked yet" until each set is verified.
  - D-92: A and B squads, individuals and combined events. Entries carry a
    squad.
    Only the A squad feeds team stats, the season record and the .500 line; a B
    squad gets its own team score labelled "B team · not in the season record".
    Individuals never count in a team score. Combined events are two tournaments
    joined by `event_group_id`.
  - D-93: Honest estimates. Projected team totals are ranges, never one number.
    Count chance shows in bands on screen, with the exact figure only in the
    evidence drawer. Lineup and pre-event estimates need 6 eligible rounds;
    in-round projections need 3 countable rounds with holes, because they lean
    on the holes already played. The lineup builder never says who "should"
    play. No generated prose.
  - D-94: Review into practice. A debrief line becomes a focus area
    (`golf_player_focus_areas`, new `from_tournament_id`) only when the coach
    presses "Make it a focus". Lines are shared one by one, none by default. A
    player's reflection is read by coaches only, and the screen says so.
  - D-95: Live realtime is Broadcast from the database on private
    `tour:<round_event_id>` topics, with a `seq` per round, a snapshot and a
    backfill RPC, Presence for the two advice givers and an IndexedDB outbox for
    coach entries on bad signal. It adds the first policy on
    `realtime.messages`. Plan 11.5's publication additions and 12.4's
    `golf_holes` and `golf_rounds` subscriptions are withdrawn.
  - D-96: Live Activity later. One coach Live Activity per round once a native
    build ships `liveActivityV1`. Until then, collapse-id alert pushes plus the
    in-app dock.
  - D-97: One-way coach broadcasts. Coach messages to the team during a round go
    to a no-reply conversation, which needs a staff-only posting mode in team
    messaging if none exists.
  - D-98: Desktop shared-element morphs: ledger row to desk header, desk to
    event-scoped compare, and picker tokens to result plates, on the smooth
    spring inside the existing page crossfade. Phone keeps the push. New motion
    inside the owner's "crossfade, never a slide" rule (2026-10-01).
  - D-99: Comparison share cards (player vs player, player progress, event
    recap)
    with audience-based redaction for recruits and parents, as a PNG through the
    existing `BestCard` share path. No links and no server rendering.
  - D-100: No digit rolling anywhere in P016, live included (confirms the owner
    rule of 2026-10-21). A changed value takes its new value in place with a 520
    ms changed-wash. NumberFlow stays out of Clubhouse.
  - D-101: Comparison statistics. Verdict tiers Clear (|z| ≥ 2.5), Likely (2 to
    2.5), Leaning (1 to 2) and Level, where only Clear and Likely may enter the
    headline. Paired comparisons where rounds are shared, round-clustered
    standard errors for rates, and floors from `lib/stats-signal.ts`. A one-SE
    gate across about 24 metrics would report about 7 false differences between
    two identical players.

## Open owner questions

- Q-1 Roster status: decided 2026-09-29, add a separate availability field. The
  migration
  `supabase/migrations/20260929120000_golf_team_members_availability.sql` is
  written and stays unapplied: the owner is not applying migrations
  (2026-09-29). The Roster pill stays read-only.
- Q-2 Navigation: decided 2026-09-29, Practice and Events stay hidden until each
  has its own design.
- Q-3 Phone specs: decided 2026-09-29 (D-22). The owner's mobile designs in
  `design/handoff/mobile/` are the phone specs; the drafts in
  `docs/clubhouse/phone/` only matter for pages without one, and still need
  approval.
- Q-4 Rollout: decided 2026-09-29, the flag stays off in production; the owner
  does a live pass on a Vercel preview with real coach and player accounts
  first.
- Q-30 Roster phone, where Roster lives: answered 2026-09-29 (D-50). Roster
  lives under More, per the foundation decision (D-40 onward).
- Q-31 Roster phone, fields with no column: answered 2026-09-29 (D-51). Real
  fields only, no migration, and birthday is never collected.
- Q-32 Roster phone, Plan 1:1: answered 2026-09-29 (D-52). It opens the Calendar
  new-event editor with that player invited, via `?new=1&with=<playerId>`.
- Q-33 Roster phone, "All N" rounds: answered 2026-09-29 (D-53). It opens Stats
  on the Rounds tab for the season.
- Q-34 Roster phone, ⋯ and invite targets: answered 2026-09-29 (D-54). ⋯ opens
  an action sheet, and invite opens the existing Invite players sheet.
- Q-35 Roster phone, Approve all: answered 2026-09-29 (D-55). It loops the
  existing approve action, names every failure and counts the successes.
- Q-36 Roster phone, desktop-only features: answered 2026-09-29 (D-56). The
  coach's note stays on the phone, and the rest stays on desktop.
- Q-37 Roster phone, sparkline threshold: answered 2026-09-29 (D-57). 3 rounds.
- Q-38 Roster phone, Inactive: answered 2026-09-29 (D-58). Inactive is labelled
  on the phone.
- Q-39 Roster phone, name sort: answered 2026-09-29 (D-59). By last name.

From the owner's phone shell and Messages design (2026-09-29;
`phone/foundation.md`, `phone/messages.md`). All answered by the owner on
2026-09-29, each by accepting or refining the recommendation; the answer is the
decision named.

- Q-40 answered 2026-09-29 (D-40). Phone tab contents. The design has Home,
  Helm, Rounds, Stats and More, with no player set; D-3 as built has coach Home,
  Calendar, Messages, Roster, More and player Home, Calendar, Messages, My
  stats, More. Recommended: the design's five as the coach target, with Helm and
  Rounds each taking a rebuilt screen's place until they are rebuilt, and the
  player keeping today's set until the player app is designed. Trade-off: for a
  while the coach bar isn't the drawing. The alternative, the drawing now, puts
  two "not rebuilt" tabs in the bar.
- Q-41 answered 2026-09-29 (D-40). Tab bar style. The design is an ivory glass
  bar with the active tab in green and a green badge; D-3 is a green bar with
  the ivory pass. Recommended: the design, which supersedes D-3's style.
  Trade-off: the built `.ch-tabbar` is restyled, and the phone loses the green
  frame.
- Q-42 answered 2026-09-29 (D-40). Messages under More. Recommended: as drawn,
  with the unread badge rolled up onto More and shown on the Messages row.
  Trade-off: Messages, the screen players use most, is one tap deeper.
- Q-43 answered 2026-09-29 (D-41). More as a screen, and Settings. "‹ More"
  makes More a pushed stack, not today's sheet (CH-1802), but it isn't drawn
  (`m.css` has `.m-me` and `.m-more` only), and the phone top bar has no
  Settings gear. Recommended: ask for a More board; until then keep the sheet,
  and put Settings in it. Trade-off: the Inbox's "‹ More" back link has nothing
  to go back to until More exists.
- Q-44 answered 2026-09-29 (D-43). The Safari bar. Recommended: drop it (it is
  browser chrome) and pad the tab bar, composers and sheet footers by the
  home-indicator inset (capture 90). Trade-off: none in the app.
- Q-45 answered 2026-09-29 (D-43). Phone avatars. The design uses one neutral
  (#E9E3D3 on #5A4E36); Clubhouse coins have five tones. Recommended: the single
  neutral on the phone only, with the two colours added to the design system as
  tokens. Trade-off: a player's coin looks different on phone and desktop.
- Q-46 answered 2026-09-29 (D-42). Red for destructive actions. The design
  colours Leave group and Delete conversation `--ch-danger-600`, the under-par
  red. Recommended: allow red for destructive actions, as desktop's danger
  buttons already do, and write that exception into the doctrine. Trade-off: red
  is no longer exclusive to scoring.
- Q-47 answered 2026-09-29 (D-43). Pull to refresh and the push soft ask.
  Neither is drawn. Recommended: both keep waiting. Trade-off: none for
  Messages, whose list is realtime.
- Q-48 answered 2026-09-29 (D-44). Announcements (D-16) are not in the phone
  design: not in the Inbox and not in New message. Recommended: keep them.
  Announcements go above Today, the announcement pane opens as a pushed screen,
  and coaches get an Announcement choice in New message. Trade-off: the phone
  gains UI nobody drew. Dropping them leaves players unable to acknowledge on
  the phone.
- Q-49 answered 2026-09-29 (D-45). Naming a new group. The design says "You can
  name it after sending", but no rename action exists and broadcasts need a
  title. Recommended: ask for the name before creating (CH-7104) until a rename
  action exists. Trade-off: a field that isn't drawn.
- Q-50 answered 2026-09-29 (D-45). Coaches in a new group. The design lets a
  coach add the assistant coach, but `createGolfTeamBroadcast` adds players
  only. Recommended: create the group, then add the chosen coaches with
  `addGolfGroupMember`, in one flow using existing actions. Trade-off: two
  writes, and a new "group created, coach not added" state.
- Q-51 answered 2026-09-29 (D-45). Quick groups. Recommended: Whole team (all
  players, plus coaches if Q-50 says yes) and Seniors (from `graduation_year`);
  hide the travel squad until you choose its source (the next competition's
  invitees, or the itinerary's room list). Trade-off: one of the three drawn
  rows is missing.
- Q-52 answered 2026-09-29 (D-46). The unread chip's count. The design adds up
  messages (4); desktop counts conversations (2). Recommended: conversations,
  the thing the chip filters. Trade-off: the number differs from the drawing.
- Q-53 answered 2026-09-29 (D-48). Call. Recommended: hide it. Phone numbers
  aren't loaded, players' numbers are minors' PII, and a call means nothing in a
  group. Trade-off: a drawn tile is missing.
- Q-54 answered 2026-09-29 (D-47). Schedule. Recommended: for coaches, open the
  Calendar editor (`?new=1`) without invitees, since no prefill exists; hide it
  for players. Trade-off: the coach picks the people again.
- Q-55 answered 2026-09-29 (D-48). Search inside a thread. Recommended: hide it
  until `searchGolfMessages` takes a conversation (a change to the action; no
  migration). Trade-off: search stays team-wide, in the Inbox.
- Q-56 answered 2026-09-29 (D-47). Mute. The design has one switch; desktop
  offers 8 hours, a week, or until turned back on. Recommended: the switch and
  the tile mean "until I turn it back on". Trade-off: timed mutes are
  desktop-only.
- Q-57 answered 2026-09-29 (D-48). Pinned. Recommended: hide it until a pin
  action exists, plus a migration so coaches can pin other people's messages
  (the update policy is sender-only). Trade-off: a drawn panel is missing.
- Q-58 answered 2026-09-29 (D-48). Files list. Recommended: write a read-only
  action for a conversation's files (RLS already allows it; no migration), so
  Files ships with the phone. Trade-off: a new server surface to build and
  review. The alternative is to hide it.
- Q-59 answered 2026-09-29 (D-48). "Only coaches can post". Recommended: hide
  it, and write no migration unless you want the feature. Trade-off: a drawn
  switch is missing.
- Q-60 answered 2026-09-29 (D-48). Edit group. Recommended: hide it until what
  Edit covers is drawn and a rename action exists. Trade-off: a drawn button is
  missing.
- Q-61 answered 2026-09-29 (D-47). Add member. Recommended: wire the existing
  `getGolfGroupAddCandidates` and `addGolfGroupMember` for the group's creator,
  on desktop too, because the component is shared. Trade-off: desktop gains a
  control its handoff doesn't show.
- Q-62 answered 2026-09-29 (D-47). Leave group for the group's creator. The
  design shows it; desktop hides it. Recommended: keep the desktop rule, because
  nobody else could manage the group. Trade-off: differs from the drawing.
- Q-63 answered 2026-09-29 (D-48). Delete conversation. Recommended: hide it.
  There is no delete policy and no defined meaning (for you only, or for both).
  Trade-off: a drawn row is missing.
- Q-64 answered 2026-09-29 (D-49). Design details with no backend. Recommended:
  leave out the event card in a thread (no writer, and 0 such rows); show every
  group with the people mark (no group type); keep the six stored reactions (no
  check); mark only the creator as "Admin"; keep desktop's View stats for
  coaches in a player's direct details, which the design leaves out; keep the
  drawn message icon on the other person in a direct thread's Details, where a
  tap goes back to that thread. Trade-off: small differences from the drawing.
- Q-65 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Manage
  selections. **This goes past D-32**, which left Manage selections out until
  its screen was designed. The owner's 2026-09-30 instruction was to build any
  design button that leads nowhere, and the v2 phone detail (board 02) draws
  "Manage selections"; the screen behind it is still undrawn, so it is built
  from the existing workspace's four steps in Clubhouse's own design. Built:
  `/golf/dashboard/qualifiers/[id]/selection` (coach only; outside Clubhouse the
  address sends to the existing selection workspace), on the live selection
  actions (`src/app/golf/actions/v3/qualifying.ts`, EXISTING, so not held):
  Start selecting (open → closed, one step at a time; asks first, can't be
  undone), coach's picks with a required reason, Remove (asks first), Confirm
  squad (asks first, names who makes the trip, tells every entrant). The places
  on score come from the same loader the confirm uses, so what the coach sees is
  what is committed. The button shows on desktop and phone until the squad is
  confirmed. Recommended: keep. To undo, remove the two `Manage selections`
  buttons (QualifierDetail, QualifierDetailPhone); the route can stay.
  Trade-off: a coach can now confirm a squad from Clubhouse, which tells
  players; the flag is off in production, so nothing reaches players until the
  owner turns it on.
- Q-66 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Home phone
  gaps against the v2 board (`docs/clubhouse/phone/home.md`, "Differences"): no
  leaderboard on the phone (the board has none); the "Needs you" rail isn't
  built (defined in `m-home.jsx`, never drawn); the team is a label, not a
  switcher (one team per coach); Meeting in place of the Workout quick type (no
  such type); Player stats in place of Round recap (no round review is rebuilt);
  and the v2 first-run copy says "the leaderboard" where the board says
  "CoachHelm signals" (Home shows none yet). Recommended: keep all six until
  those pieces exist.
- Q-67 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Calendar
  phone against the v2 board (`docs/clubhouse/phone/calendar.md`,
  "Differences"): the coach's top bar is the tab root, not "‹ More" (D-66 made
  Calendar a coach tab); "Message invitees" isn't built (Messages can't start a
  group with chosen people from a link); New event is the full editor as a sheet
  rather than the board's compact form. Recommended: keep; a "message these
  invitees" link needs a Messages entry point first.
- Q-68 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Stats phone
  against the v2 board (`docs/clubhouse/phone/stats-team.md` and
  `stats-player.md`, "Differences"): player rows show no handicap (the team
  loader doesn't read it); Season bests and Export stay on desktop; the player
  page adds Rounds and Development under the board's content, since a phone has
  no tabs for them; the coach comparison table and previous/next player are
  desktop only. Recommended: keep; handicap in the row is a one-column loader
  change if wanted.
- Q-69 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Player Home
  against the v2 boards (`docs/clubhouse/phone/home-player.md`, "Differences"):
  Post a round, Start a round and Add classes aren't drawn until round entry and
  Classes are rebuilt for players; only Approach draws a D1 mark (the benchmark
  table has GIR only among the four stats); "the best on the team" is left out
  of the brief (it compares with teammates); "Week 7 of 12" has no source; Open
  recap is My stats until a round recap exists. Recommended: keep; round entry
  is the next player page to rebuild, since a Clubhouse player can't post a
  round until it is.
- Q-70 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Team Hub
  against the v2 boards (`docs/clubhouse/phone/team-hub.md`, "Gaps"): no Pin to
  the top (announcements have no pinned column; Home shows the newest post still
  waiting on the player, else the newest); no Schedule
  (`createEnrichedAnnouncement` takes no publish time); the push line isn't
  promised; the trip pass is typographic (the owner rejected imagery); no
  class-clash check in the trip builder; uploads go to the Team folder (no
  folder picker yet); a player's trip shows whether they're traveling only when
  `getPlayerHubSummaryData` returns the trip's event (it doesn't select
  `event_id` today). Recommended: keep; pin and schedule each need a small
  migration or action change the owner should approve.
- Q-71 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Team Hub's
  "Mandatory" tag never shows: `golf_events` has no mandatory column (live
  schema checked), and `get_player_hub_events` returns `is_mandatory` as a
  constant FALSE. The coach loader had selected the missing column, which would
  have failed every coach RSVP read in production; it was caught by
  `typecheck:fast` and fixed before any push. Recommended: keep it off; showing
  it needs a column (a migration) or a rule the owner picks, for example
  treating `requires_rsvp` as mandatory.
- Q-72 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built on the recommendation, reversible) Rounds
  (P011) against the v2 boards; the plan is `ROUNDS_PLAN.md`. (a) No course
  photos: none of the courses has `image_url`, and the handoff says there is no
  photography. The library cards, tee hero and review hero get a typographic
  band with the tee swatch, and "Add a course photo" is dropped. (b) "50+ stats
  tracked" becomes a plain list of what is tracked, with no number. (c) The hole
  map is a schematic of the shots (no hole geometry exists) and says so. (d) The
  submit overlay names the real shot count and doesn't fake step timing. Round
  entry reuses the hardened engine: its logic moves unchanged into
  `src/lib/golf/round-session/` and Clubhouse renders it, so there is one engine
  and two renderers until the flag flips. (e) A round's review lives at
  `/golf/dashboard/rounds/[id]` (the board's review is the legacy round page);
  the AI deep review at `/rounds/[id]/review` stays with CoachHelm. (f) The
  board's Coach notes card and the recap's Focus and Keep have no source a
  player can see yet: coach notes exist only as annotations on a CoachHelm
  review (none written), and all 295 stored reviews are unpublished drafts. The
  card shows the player's own posting notes instead (181 rounds have them), and
  Focus and Keep are left out. Recommended: keep all six; a coach round note
  needs a column or a small table the owner approves. (g, 2026-09-30, tracking)
  The hole hero has no handicap (the round's holes don't carry it); putt tags
  are the engine's four, not the board's eight; the board's "Next hole" is the
  round screen moving on by itself once a hole saves. (h, 2026-09-30, setup) A
  player's "Add a course" is the round's own course, not a library course (the
  library's add is coach-only); "Save this course for next time" is on by
  default (the legacy screen's opt-in was off). The picker's tee cards draw one
  length bar, not per-hole bars. Recommended: keep; turning the save off by
  default is a one-line change.
- Q-73 (answered 2026-09-30 by the owner: keep the recurring rules as they are)
  (open, 2026-09-30; built on the recommendation, reversible) Calendar (P006)
  behaviour found in the contract pass. (a) A player is no longer offered a Team
  schedule calendar link: the server refuses it ("Only coaches can create team
  feeds"), so the button failed every time; they keep My schedule. (b)
  Cancelling a recurring event for This and following or All in series calls
  `deleteRecurringEvent`, which deletes the events and their replies, while a
  single event is soft-cancelled and kept. The question now says the events are
  deleted, which is true; whether a series should be soft-cancelled like a
  single event is the owner's call (an action change). (c) Editing or cancelling
  a series by scope works only for the coach who created it ("Not authorized"
  for a second coach), yet the screen offers the scopes to any coach.
  Recommended: keep (a) and the honest wording in (b); decide (b) and (c)
  together, since both are the series actions' rules.
- Q-74 (approved 2026-09-30 by the owner: make deleting and uploading team
  documents coach-only; to build) (open, 2026-09-30; nothing changed) Team
  documents: `deleteGolfDocument` accepts any active team member
  (`verifyTeamAccess` is role ≠ none) and `uploadGolfDocument` checks only that
  the caller is signed in. No Clubhouse screen offers either to a player, and
  row-level security wasn't re-checked. Recommended: a security-reviewer pass on
  the two actions before the flag turns on; tightening them to coaches is a
  small action change the owner should approve.
- Q-75 (approved 2026-09-30 by the owner: add Delete all classes behind a
  confirm; to build) (open, 2026-09-30; built the reversible choice) Classes
  (P012): (a) Delete all: the Fairway page has it and the Clubhouse page does
  not; recommended to build it behind the same confirm and calendar-first order
  (not built yet). (b) Add class is a sheet (a bottom sheet on the phone)
  instead of the board's inline card: one form path for validation, the phone
  keyboard and Discard. (c) The coach-visibility copy follows the RLS policy (an
  active coach reads the whole class row), not the board's "busy time only",
  which would be untrue. (d) Grade, next deadline and "Share with coach" are not
  drawn: `golf_player_classes` has no columns for them; a schema change is the
  owner's call.
- Q-76 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built the reversible choice) CoachHelm's Fairway
  drills: /my-development, /my-game-profile, /my-standing and focus-area cards
  go to `coachhelm?view=development|profile|standing`. With the flag on, the
  Clubhouse branch drew the board for all of them, so those views were
  unreachable while looking reachable. Built: those three views show the shell's
  "not rebuilt yet" page (CH-1301), the same as any unbuilt route, and
  `?view=insights` stays the board. Falling through to the Fairway page was
  rejected: it would draw Fairway inside the Clubhouse frame. Recommended next:
  rebuild Development first (focus areas and goals), then Profile and Standing.
  Update 2026-10-01: the Game profile, Standing and Deep dive are built for the
  player (Q-105), and `?view=development` goes to Stats' Development, so none of
  these addresses says "not rebuilt yet" any more.
- Q-77 (approved 2026-09-30 by the owner: Accept and Decline on the CoachHelm
  screen too; to build) (open, 2026-09-30; built the recommended option, Accept
  and Decline in Stats Development; the CoachHelm board is still without them) A
  coach's Assign as focus creates a proposal the player accepts, but no
  Clubhouse screen offers Accept or Decline (`acceptFocusArea`,
  `declineFocusArea` are reached only from Fairway), and Clubhouse Stats shows
  "Proposed, waiting to be accepted" with no action. Recommended: build Accept
  and Decline on the player's side (Stats Development tab and the CoachHelm
  board) before coaches rely on Assign.
- Q-78 (decided by the owner 2026-09-30: split into its own PR, #2104) The round
  engine move (ROUNDS_PLAN step 4). With the flag on, a Clubhouse player can
  review and discard a round but cannot start or continue one: `/rounds/new` and
  `/rounds/continue/[id]` show "not rebuilt" until the new-round engine leaves
  `new-round-client.tsx` for a hook the Clubhouse screens can call. That move
  touches the live Fairway round flow, which is not behind the flag, so until
  now #2102 was prod-safe with the flag off apart from the shared shot hook.
  Being done as labelled, contiguous commits (extract the hook in place, move
  the file, add ports), each green on the full rounds baseline and the
  source-text tests, reviewed by a fresh code-reviewer, and not pushed until
  that review is clean, so they can be reverted or split into their own PR.
  Recommended: keep them in #2102 only if the review and a real-device round
  pass; otherwise split them.
- Q-79 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30) The coach phone Home's Latest rounds header has an
  "All" link on the board, but a coach has no rounds library. Built as a "Team
  stats" link to `/golf/dashboard/stats` (the nearest page that lists every
  round), shown only when there are rounds, so the label says where it goes.
  Recommended: keep it; the alternative is to drop the link, or build a coach
  rounds library and point "All" at it.
- Q-80 (decided by the owner 2026-09-30: keep) CoachHelm's Assign as focus on a
  strength. The board draws it on Theo's card; the build hid it and contract
  130806 (written from the build) said so. Built as a keep-doing focus the
  player accepts; 130806 reworded and renamed.
- Q-81 (answered 2026-09-30: stack #2102 on #2104; #2104 lands first) Round
  entry in Clubhouse. The owner asked for /rounds/new and /continue to be built;
  wiring them needs the engine, which Q-78 moved to #2104. Restoring it on #2102
  (revert of the reverts) was refused by the permission check as undoing that
  decision, so it was not done. Being built meanwhile: the engine seams and the
  continue engine on #2104, and the missing round-entry dialogs here.
  Recommended: stack #2102 on #2104 (#2104 lands first); otherwise land #2104,
  merge main, then wire.
- Q-82 (approved 2026-09-30 by the owner: the post says when its files did not
  attach; to build) (open, 2026-09-30) `createEnrichedAnnouncement` ignores an
  error from its `golf_announcement_documents` insert, so a post whose
  attachments fail says Posted with no files (Team Hub now attaches documents,
  gap 5). Not changed (a shared server action). Recommended: return the failure
  and let the post's toast say the files didn't attach.
- Q-83 (approved 2026-09-30 by the owner: only offer files players can open; to
  build) (open, 2026-09-30) Coach-only documents can be attached to an
  announcement, as in Fairway's composer; players then see an attachment they
  can't open. Kept as Fairway does. Recommended: offer only files players can
  open (needs `is_public` on `ChHubFile`).
- Q-84 (approved 2026-09-30 by the owner: warn about a traveler's class during a
  trip, reading only the chosen travelers' overlapping classes; to build) (open,
  2026-09-30) The board's trip builder warns when a traveler has a class during
  the trip ("Eli has CHEM 102 lab Mon 3:00–4:15"). Not built: Team Hub doesn't
  read class schedules, and a coach reading every traveler's classes on this
  page is a new read of student data. Recommended: add it, reading only the
  chosen travelers' classes that overlap the trip dates, as Calendar's overlaps
  already do for coaches.
- Q-85 (in progress 2026-09-30: draft PR #2105, not merged or deployed. Raw JSON
  errors fixed (`describeChatError`); the "failed" replies are grounding-audit
  rejections, historical (33 rejected vs 12 accepted real answers; last Sep 18;
  fixes already in production via #1975, #2001, #2014; the July 25-26 ones
  inferred from a credit outage); Confirm's server path proven by a new test,
  but production has never recorded a confirmed action; new bug found: a
  question asked under an unanswered Confirm card failed with "Tool result is
  missing for tool call" and the thread stayed stuck (production hit it Aug 26).
  Owner decided 2026-09-30: treat it as Cancel; fixed in #2105 (81683a155,
  `denyAbandonedApprovals`; the card reads "Cancelled. Nothing was created."),
  with tests that fail without it. Owner also kept "no Try again where a retry
  can't work". The small leftovers are done in #2105 (565795882): Start a new
  chat drops `?c=`; a plain calendar year or season span is no longer flagged by
  the grounding audit (a year beside a unit such as yards still is); and Try
  again that landed on an already-answered turn was a silent dead end (the
  answer only showed after a reload), now replayed as a normal stream. Still a
  draft; deploy is the owner's, after the screens and the audit) (open,
  2026-09-30; production, Fairway, found while inventorying Intelligence for a
  Clubhouse spec) CoachHelm chat: 33 of 73 assistant replies in the database are
  status 'failed' (read-only SQL, all time; 7 coaches), and on any non-2xx
  answer (rate limit, daily budget, lost conversation, auth) the coach sees the
  raw JSON body, e.g. {"error":"Too many requests. Please slow down."}, because
  the AI SDK puts the response body in error.message
  (CoachHelmChat.tsx:278-300). All 4 proposed chat actions stayed 'proposed'
  (none confirmed). Nothing changed. Recommended: a separate fix PR that maps
  the route's errors to sentences and investigates the failed replies (Sentry,
  the llm_calls table) before any Clubhouse chat is built on it.
- Q-86 (approved 2026-09-30 by the owner: fix both focus-area bugs; to build)
  (open, 2026-09-30; production, Fairway, from the Intelligence inventory) Focus
  areas in the coach's Players view: `deleteFocusArea` deletes with
  `.eq('coach_id', own)` and no select-back (development.ts:885-889), so a
  co-staff coach is told "Focus area deleted" while the row survives; and a
  focus area whose outcome was recorded without a source insight still shows
  "How did it go?" (the card reads the outcome only from the insight,
  intelligence/page.tsx:293). Nothing changed. Recommended: the same select-back
  guard updateFocusArea already has (development.ts:822-835), and read the
  area's own outcome_status first; a small fix PR with tests.
- Q-87 (answered 2026-09-30 by the owner: no Intelligence rebuild. Keep the
  CoachHelm screen as built and add the chat as a sub tab of it (Ask), from the
  approved chat mockups; Signals, Players and the Team view in the draft are not
  built, and the draft stays for reference only. Launch scope for screens
  without a board: only Recruiting is rebuilt (mockups approved 2026-09-30:
  <https://claude.ai/artifact/BuCcHSQ3ps3zJxcsmraTza>, including the pipeline
  timeline and every empty and failure state); Courses, the Team page, What's
  new and the player deep-dive (game, print, genome, genome compare) stay as
  they are. Also asked: check that player stats show every stat we gather,
  strokes gained above all. A Vercel preview deploy for the audit is approved
  for after the screens are done) (earlier: chat mockups approved at
  <https://claude.ai/artifact/QkmQKWRevxPRcHy2sxYCDv>; chat budget stays $3 per
  coach per day; all four chat writes behind Confirm once Confirm is proven; one
  shared focus-area sheet. The rest of the draft is still open) Intelligence has
  no board, so a draft spec is written for approval:
  docs/clubhouse/drafts/intelligence.md. Its recommendation: one Clubhouse
  screen at /golf/dashboard/intelligence with Signals (production's Lab), then
  Players (focus areas), then a lean Team view; Chat not built until Q-85 is
  fixed; Effectiveness dropped (production already hides it); no new sidebar
  item, one "All signals" link on the CoachHelm board. Ten questions for the
  owner are at the end of the draft, each with a recommended answer. Nothing is
  built until it is approved.
- Q-88 (answered 2026-09-30 by the owner: never a D1 benchmark, always Tour, for
  every stat in Clubhouse, not only strokes gained) Strokes gained baseline.
  Stored SG is measured against the Tour (Broadie; the women's curve is the
  men's scaled by 1.083) and the database has no D1, D2, D3 or scratch SG values
  (removed 2026-06-22), yet three Clubhouse spots said "vs D1". Built: every SG
  figure says "vs Tour" (women's teams "vs the women's Tour baseline"), bars are
  coloured gain or loss against zero. Against the Tour nearly every college
  player is negative on Approach (team about −2.7) and Putting (about −1.9), so
  the colour says little. Options for the owner: keep Tour; add a D1 or scratch
  SG benchmark (new data and a migration); or colour against the team average.
  Recommended: keep Tour as the number, add "vs team" as the comparison a coach
  reads first (built in the comparison table).
- Q-89 (owner 2026-09-30: applied when the PR is merged, after the owner reviews
  the logic and an online research note on how strokes gained is computed)
  (approved 2026-09-30 by the owner as recommended: one reviewed forward
  migration that charges a penalty to the shot that earned it and carries the
  held 20260928160000 fix, then recalculates stored strokes gained; the before
  and after numbers go to the owner before it is applied to production, and
  applying it is a separate go) (was: open, 2026-09-30; production data, nothing
  changed) Strokes gained math in the database. (a) A penalty is charged by the
  penalty row's own lie, so a tee shot into water mostly lands in Approach or
  Around the green instead of Off the tee: at least about 0.3 strokes a round
  moved (210 of 238 checked tee-shot penalties). (b) The held migration
  20260928160000 (HELD.md: 66 rounds move by more than a stroke) is still on
  HOLD and does not fix (a). Both change every stored SG number, in Clubhouse
  and in the current app. Recommended: one reviewed migration that fixes (a) and
  applies (b) together, then recalculates, with before and after numbers shown
  to the owner first. SG by lie and distance waits on this, since it must use
  the corrected engine.
- Q-99 (open, 2026-09-30; built the reversible choice) Sign up and onboarding
  (P015) choices past the boards: (1) the design's "Too many attempts" state at
  the code is not drawn, because the server reports a throttled code check the
  same as a wrong one on purpose (it must not say which kind of code it was); a
  throttled person sees "That code didn't match a team"; (2) before membership
  the code screen shows only the team's name and the kind of code, not the
  design's head coach, player count or roster faces (those are minors, and the
  gate deliberately exposes only the name); the "first on the roster" empty
  state is therefore not drawn; (3) the class year tiles are the six classes
  still to graduate less any year that would make the player under 13, with
  today's guardian-consent line kept on the account step; the year chosen is now
  saved (it was collected and dropped before); (4) the password rules drawn are
  the server's (upper and lower case added to the design's three); (5) photos
  are JPEG, PNG, GIF or WebP up to 2 MB, which is what the avatars bucket takes
  (the design said HEIC and 10 MB); (6) the member card fades with the pane at
  the hand-off instead of flying into the sidebar; (7) the staff path shows
  "Staff access granted" only when the server really granted it; otherwise it
  follows the server's redirect. Also found and routed, not built here: who an
  assistant is (every team in the program today by roster code, the invited team
  only by staff code), whether a staff code may carry the program-admin role,
  whether an assistant may delete the team (golf_teams_delete_coach allows any
  staff row), and how head coaches are provisioned now that nobody onboards as
  one (no tool exists; the old wizard is the only writer). Recommended: keep 1
  to 7; answer the four routed questions before the flag flips.
- Q-100 (open, 2026-09-30; built the reversible choice) CoachHelm compares with
  the Tour only (Q-88, "change it all to PGA"), on the stats-engine branch:
  every generator, the counterfactual and the measured impact now use the team's
  Tour (LPGA for a women's team) and never `level_avg`. This supersedes the
  2026-09-28 college-cohort anchor. What that changes, from read-only production
  counts: 381 of 986 standing rows (53 players, 22 metrics) sit between the
  college average and the Tour, so their verdict changes side and priorities
  rise across the feed. The pressure gap is back on the rule before the cohort
  anchor (over the Tour's 0.5 is high), which that decision said flagged 6 of 10
  college players HIGH. The margins were not retuned. Two related choices: (a) a
  women's team gets no approach green-hit card, because the LPGA publishes no
  green-hit-by-band value (the alternative is an LPGA proximity card); (b) goal
  targets still aim at the cohort (audit row 21: 2 of 768 Tour-anchored
  suggestions were accepted), and the goal card prints only the Tour.
  Recommended: keep the Tour anchor; retune the priority margins against the
  Tour after a week of feed; decide (a) and (b).
- Q-101 (open, 2026-09-30; nothing built) Strokes-gained conventions from the
  research note (`docs/operations/2026-09-30-sg-conventions-research.md` on the
  stats-engine branch): (1) the Tour publishes 15-20 ft (19.72%) and 20-25 ft
  (12.68%) separately, and our one 15-25 ft row reads about 3 points low and 4
  high against them; (2) the Tour publishes a sub-3 ft make rate (99.50%), and
  the stats screens drop that comparison today; (3) Around the Green is within
  50 yards of the hole for us, 30 yards from the green's edge on the Tour; (4) a
  penalty earned on the green is charged to Around the Green, while the Tour's
  Putting category is every shot on the green; (5) no public source was found
  for the LPGA 2024 baseline rows; (6) our SG is raw against the baseline, while
  the Tour's is field-adjusted, so the label should read "vs Tour baseline".
  Recommended: split 15-25 ft and add the 0-3 ft value (both cited), keep 50
  yards (it matches Data Golf), charge an on-green penalty to Putting, and label
  SG "vs Tour baseline".
- Q-102 (open, 2026-09-30; the owner applies) Held migration
  `20260930160000_golf_document_policy_scoping.sql` fixes two live policy bugs.
  The announcement-file insert/delete policy compares a team with itself, so any
  account with a coach row anywhere can attach or detach files on any team's
  announcement. Document versions are organization-wide rather than team-scoped.
  The server actions were fixed in PR #2108 (and here), which closes the app
  path; the migration closes the direct-API path. Live: 0 coaches lose access
  and 0 cross-team links exist. Recommended: review and apply after #2108
  merges.
- Q-103 (open, 2026-09-30; nothing built, the owner decides after the audit)
  Routes that show "not rebuilt" with Clubhouse on (`SWAP_AUDIT.md` §3): build,
  alias or retire each. Suggested: build /rounds/recover (P0, F-02); alias
  /intelligence and its old addresses to CoachHelm, /players/* and
  /coachhelm/genome/[id] to Stats, /team to Settings, a coach's /rounds to Team
  stats, a player's /coachhelm/chat to CoachHelm; retire /whats-new; decide
  /courses and /coachhelm/genome/compare.
- Q-104 (open, 2026-09-30) Qualifier ties (F-03): the leaderboard shares a
  position and orders ties by rounds played then name; Selection ranks them in
  array order. Recommended: both show a shared position, and a tie across the
  last automatic slot is never auto-picked (the coach chooses). Alternatives:
  countback (final round, best round), or keep the current order.
- Q-105 (answered 2026-10-01) Player CoachHelm views not rebuilt (F-04:
  development, game profile, standing, deep dive). The owner: "coachhelm for
  player you can build but be detailed." Built on `agent/swap-audit`: the Game
  profile (`28f83d3a8`), Standing (`a657a7d15`) and Deep dive (`438781162`),
  each the signed-in player's own and read only, with a sub-navigation; the
  development address goes to Stats' Development tab. Their phone layouts are a
  DRAFT (no owner board yet). Details: `pages/P013-coachhelm/` (DESIGN, WIRING,
  CHANGELOG, VERIFY).
- Q-106 (answered 2026-09-30) The owner: "You're going to audit, and then we'll
  rebuild the missing routes if I decide to." The flag stays off; routes wait
  for Q-103.
- Q-107 (answered 2026-09-30) CI gates on #2110: a one-time `markdown:ratchet
  --update` after the blank-line auto-fix (the ratchet still blocks growth), and
  an inline `nosemgrep` on held `20260930150000` (an `ALTER FUNCTION` was tried
  first and does not clear the rule).
- Q-108 (answered 2026-10-01) Creating an event notifies every active player
  (bell, email, push) whoever is invited (`golf.ts:3395-3500`), while the editor
  says "Attendees will be notified". Recommended: notify invitees only; an event
  with no invitees notifies nobody or asks first. Nothing changed. Owner
  2026-10-01: invitees only. Done: a new event notifies its invited players;
  none invited, no notice (`24b0b9542`).
- Q-109 (open, 2026-09-30; reversible default taken) Attendance: "Mark all
  present" overwrote saved Late/No-show marks and Retry resent saved marks.
  Taken: fill only unmarked players; retry only failed marks.
- Q-110 (open, 2026-09-30) A failed message send offers two recovery paths
  (restored draft and the bubble's Retry); with an unknown outcome a resend can
  duplicate. Recommended: the bubble's Retry only. Kept both for now.
- Q-111 (answered 2026-09-30 by the owner: Q-123) Rounds posted as a total only
  (no nines) never count anywhere (`isCountableRound`, Clubhouse and legacy):
  Demo's 14 qualifier rounds of Sep 25-26 are missing from Home, the leaderboard
  and Stats. Recommended: count them for scoring average and round counts, not
  for GIR, putts or scrambling (shared engine change). Built in Clubhouse only
  (Q-123); the shared rule and the legacy app are unchanged.
- Q-112 (answered 2026-10-01) Team "vs previous 10" compares different sets of
  players (Home and Stats). Recommended: compare only players present in both
  windows, or average each player's own change. Owner 2026-10-01: a fair
  comparison. Done: "vs previous 10" pairs the same players in both windows on
  Home and team Stats (`100f35007`, `a47eb7190`).
- Q-113 (open, 2026-09-30) On the phone the ivory moved one step darker at the
  owner's request (F-35); confirm the shade or ask for darker.
- Q-114 (answered 2026-10-01) Q-104 follow-up: the board, workspace and confirm
  now share one order (to par, strokes, rounds, then name), so a tie at the cut
  is decided by name everywhere. Recommended: level players at the cut show "Tie
  at cut" and confirm waits for the coach. Owner 2026-10-01: a tie at the cut
  waits for the coach. Done: board, selection and confirm show "Tie at cut"; the
  coach gives the places left; Fairway gets the same control (`2ea18e38c`).
- Q-115 (answered 2026-10-01) Can a coach pick a player who has no round? The
  server allows it; the Clubhouse pick sheet doesn't offer it. Recommended: no.
  Owner 2026-10-01: no. Done: a coach pick needs a scored round in the qualifier
  (`f6002eaab`).
- Q-116 (answered 2026-10-01) The confirm toast says "N players told" but
  notification is best effort. Recommended: "Squad confirmed · N players" plus a
  notice when notifying fails. Owner 2026-10-01: an honest toast. Done: "Squad
  confirmed · N players", and a failed notice says so (CH-09009, `f6002eaab`).
- Q-117 (open, 2026-09-30; default taken) The trip builder's event step now
  lists tournament, qualifier, travel and other (no practices, meetings or
  classes). Confirm 'travel' and 'other' belong.
- Q-118 (answered 2026-10-01) Round toast CH-11905 says "Continue it from Rounds
  to submit again", which is false when the round is gone and re-creating it
  also failed. Recommended: "It couldn't reach the server. It's kept on this
  phone; open Rounds when you're back online." Owner 2026-10-01: leave it. The
  F-02 recover screen (`4d5f3f565`) made the toast "Restore it on the next
  screen".
- Q-119 (answered 2026-10-01) A round discarded on one device can be re-created
  by another device still holding it. Stopping that needs a server-side discard
  marker (soft delete, schema). Recommended: soft delete with a refusal code
  clients never re-create from; nothing written yet. Owner 2026-10-01: leave it.
  Unchanged.
- Q-120 (open, 2026-09-30; held) Submit has no server-side version check, so a
  stale device can overwrite newer holes. Draft migration
  `20261001000000_submit_round_expected_updated_at.sql` is HELD for review.
  The app sends `expected_updated_at` since #2189, which production serves
  (re-checked 2026-10-17); the migration is not applied to production.
- Q-121 (open, 2026-09-30; deferred) The Demo write journeys (Calendar
  create/edit/cancel, round submit) push to the whole Demo roster, and the one
  device token on it is the owner's test player phone. Emails can be stopped
  (blank sender on the dev server); APNs pushes cannot. Taken: deferred until
  the owner is awake. Recommended: run them in the morning with senders blanked,
  or allow the overnight pushes to the owner's own test phone.
- Q-122 (owner, 2026-09-30; built) "Last 10" is the player's ten newest
  countable rounds in any season, the legacy app's rule (`applyPresetLimit` in
  `stats-data.ts`). Clubhouse capped it at the season start (1 Aug), so Demo's
  Cole, with 3 hole-by-hole rounds since 1 Aug and 13 tournament rounds before
  it, read "Last 10" as 3. "vs. previous 10" reaches back the same way. Season
  and Qualifiers stay this season. Built: the Last 10 read goes back a rolling
  12 months (`lastTenFloor`, so the team page never loads whole histories),
  `matchesFilter` has no season bound for Last 10, and Home's team form, which
  is Stats' Last 10, reads the same rounds (its leaderboard and latest rounds
  stay this season). Cole after: Last 10 is 10 rounds (was 3), Season 5 (was 3),
  Qualifiers 2 (was 0). Player Home reads the same way: its scoring card (Last
  5, 10, 20), leg figures and brief are the newest rounds in any season; its
  strokes gained stays the season's.
- Q-123 (owner, 2026-09-30; built; answers Q-111) A round posted as a total only
  (18 holes, no nines, no holes, completed, not a test round) counts in the
  score figures: scoring average, to par, the trend and by-day series, form, the
  Rounds list, the personal best score, the Home brief and the team's scoring.
  Hole-level figures (birdies, pars, doubles, greens, fairways, putts,
  scrambling, strokes gained, scoring by par, what an average round looks like,
  putting) read only rounds with their holes, and a card whose round count is
  fewer than the window's says how many it covers ("Hole stats from 3 of 5
  rounds"). Built as a Clubhouse notion on top of the shared rule
  (`round-scope.ts`: `isScoreCountable`, `total_only` on the loaded round);
  `round-countable.ts` is unchanged, so every other surface reads it as before.
  Kept out: test rounds, rounds in progress, implausible totals (the stroke
  floor) and nine-hole totals (the rule names 18-hole totals).
- Q-128 (answered 2026-10-01, owner: fix the files, owner applies. Done: OD-01
  amended in place (`dcc54baea`), guards regenerated, chain replayed on a
  scratch Postgres; pgTAP 85/85 on a local replay, `bdee0d705`) Held OD-01
  (`20260924120000`) would drop the 14 rounds posted as totals only (7 Demo
  players, all since 24 Sep) from the stats cache and standings, which Ask
  CoachHelm reads, while Stats counts them in scores (Q-123). It now counts a
  completed, plausible 18-hole total in the score figures (scoring average, to
  par, best and worst round, last 5/10, the Standing pressure gap) and in no
  hole figure, through a new `golf_round_is_score_countable`;
  `golf_round_is_countable` is unchanged. The md5 guards in `20260924140000` and
  `20260925120000` are regenerated (OD-01 round-metrics `a82c0849...`, NUM-24
  `e4472b58...`, floor-5 `a08c5d79...`), and `20260928150000` now guards both
  helpers: as written it would have left the score calls unguarded and still
  said it applied. Kept: all five files still HOLD; the owner applies. Decided:
  `rounds_played`, the season count and the first and last round dates stay on
  the hole rule (Standing ranks hole and SG metrics at `rounds_played >= 5`, and
  readers divide hole sums by it). Trade-off: a player whose only rounds are
  totals gets a scoring average with `rounds_played` 0; production has none
  today.
- Q-129 (answered 2026-10-01, owner: fix the files. Done: guard (97b49e304))
  Held `20260928160000` (SG shot end) is superseded by `20260930150000`. It now
  has a guard (97b49e304): it refuses to run once `20260930150000` is applied,
  so it cannot revert the penalty rule. Marked OBSOLETE in `HELD.md`
  (2026-10-12); it must never be applied.
- Q-130 (answered 2026-10-01, owner: build the team switcher, the player roster
  (read-only) and the player CoachHelm views; alias the rest (6daf50afc))
  Aliases with Clubhouse on: `/intelligence` opens CoachHelm (coach) and the old
  qualifying workspace opens that qualifier's selection (§14 D6, D8; part of
  Q-103). Still for you: the team switcher (one head coach staffs two teams;
  Clubhouse has none), recurring tasks, reminders and templates, travel
  expenses, budgets and CSV, and document versions (Fairway only today).
- Q-131 (answered 2026-10-01, owner: allowlist. Built: HELM_CLUBHOUSE_TEAMS
  (a49a75f6a)) Turning Clubhouse on reaches every coach and player at once, so
  there is no group to compare against if something breaks. Recommended: a team
  allowlist in `isClubhouseFor` for the first activation (Demo team, then one
  real team). Kept: no allowlist.
- Q-132 (answered 2026-10-01) The nightly integrity check
  (`completed_round_zero_scored_holes`) has read 14 every night since 28 Sep, so
  a new lost round reads 15 and raises the same standing alert. Recommended for
  the activation window: run it hourly, alert only on rounds created after the
  deploy, and add holes-short and total-mismatch checks. Kept: as is. Owner
  2026-10-01: fix the files, owner applies. Written: held `20261001120000`
  (`9a49d3bf9`).
- Q-133 (open, 2026-10-01; built, reversible) The §14 fixes needed phone UI that
  no board covers: Settings coaching staff (invite code, pending assistants,
  current staff), the distance unit picker row and the Team Hub trip menu (Edit,
  Delete). They reuse the approved phone grammar. Recommended: review on a phone
  and keep. Kept: built as described.
- Q-180 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should
  individuals (non-counting) appear in NeedsYou? Default, built to until the
  owner answers: Yes, with the bubble weight at zero.
- Q-179 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Expected time
  per hole for the quiet alert: a fixed 14 minutes, or the event's pace chart?
  Default, built to until the owner answers: 14 minutes, editable per event.
- Q-178 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should a
  coach
  be able to score for a player who **is** scoring in GolfHelm, or only correct
  finished holes? Default, built to until the owner answers: Allowed. A
  different value becomes a dispute.
- Q-177 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) A "course
  mode"
  with heavier numerals for sunlight, as a toggle, without new type sizes?
  Default, built to until the owner answers: No toggle. The live screen uses the
  heaviest existing weights and 7:1 targets.
- Q-176 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should the
  projection's count odds ("Counts 78%") show to coaches, or only the projected
  total? Default, built to until the owner answers: Show both, behind the
  3-round gate, labelled Projected.
- Q-175 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) May a player
  card go to a recruit with the counting line drawn from teammates' scores (as
  an aggregate)? Default, built to until the owner answers: Yes as an aggregate
  line, never with names; owner to confirm under D-99.
- Q-174 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Saved player
  groups ("Freshmen"): is there a table, or are class years enough? Default,
  built to until the owner answers: Class-year groups from the roster in v1.
- Q-173 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Does
  `golf_holes` carry putts and GIR per hole for putts per GIR? Default, built to
  until the owner answers: Drop putts per GIR from v1, and show putts per round
  and three-putts.
- Q-172 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should
  CoachHelm for players be locked during the window, or only its advice answers?
  Default, built to until the owner answers: Fully locked (simplest to prove).
- Q-171 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Does the
  coach
  want the team debrief view (meeting-room sequence) in v1? Default, built to
  until the owner answers: Yes, desktop only, team-level content only.
- Q-170 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Verify the
  .500
  tie treatment and the D2, D3, NAIA and NJCAA eligibility rules before showing
  any line for them. Default, built to until the owner answers: Ties count half;
  other divisions show "not tracked yet".
- Q-169 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Can coaches
  read a player's hole notes? Default, built to until the owner answers: No in
  v1. The player owns their book.
- Q-168 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) The itinerary
  RLS lets every team member read room assignments and the hotel confirmation.
  Tighten it? Default, built to until the owner answers: Screens show only the
  player's own room. The RLS change is the owner's call (a separate held
  migration).
- Q-167 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Show count
  chance as exact percentages to coaches? Default, built to until the owner
  answers: Bands on the screen, the exact figure in the evidence drawer.
- Q-166 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) May an advice
  giver's quick score show on the coach live board as an estimate? Default,
  built to until the owner answers: Yes, labelled Estimate, replaced by the card
  when posted.
- Q-165 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Combined
  men's
  and women's events: one shared trip and one desk view, or two separate
  tournaments only? Default, built to until the owner answers: Two tournaments
  linked by `event_group_id`, sharing one itinerary if the coach links it. A
  combined desk view comes later.
- Q-164 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should
  players
  who aren't travelling hear before the rest, or everyone at the same moment?
  Default, built to until the owner answers: Same moment, with an optional time.
- Q-163 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) On a 36-hole
  day, does the player's record-only window stay closed between rounds (lunch
  turnaround)? Default, built to until the owner answers: Yes. Closed until the
  day's last post (safest reading of the device rule).
- Q-162 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Match-play
  events: does the team want bracket entry in v1, or W/L/T only? Default, built
  to until the owner answers: W/L/T only in v1; bracket in v2.
- Q-161 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Weather on
  the
  event desk: which source, if any? Default, built to until the owner answers:
  None in v1.
- Q-160 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should player
  reflections be visible to teammates if the player chooses? Default, built to
  until the owner answers: No in v1; coach only.
- Q-159 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should "Top
  25
  benchmark" exist? It needs a benchmark table GolfHelm does not have. Default,
  built to until the owner answers: Hidden until a table exists.
- Q-158 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Division and
  conference: set once per team, or per season? Default, built to until the
  owner answers: Per season (`golf_team_seasons`).
- Q-157 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should the
  lineup publish post to team chat automatically or ask each time? Default,
  built to until the owner answers: Ask each time with the message previewed.
- Q-156 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Does the
  coach
  want a TV or "clubhouse screen" mode for the live board (auto-cycling, large
  type)? Default, built to until the owner answers: Out of v1; leave a route
  slot.
- Q-155 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should
  players
  be able to link their own tournament rounds, or only coaches? Default, built
  to until the owner answers: Both; the player link is limited by RLS to their
  own round.
- Q-154 (open, 2026-10-23; P016 Tournaments, plan 4.33 section 18) Should field
  results (other teams) ever sync from Scoreboard by Clippd, Golfstat or
  BlueGolf, or stay coach-entered? Default, built to until the owner answers:
  Coach-entered and pasted in v1 (D-83).
- Q-152 (answered 2026-10-02, owner: keep the built version, b359c0414) Past
  events fade to 0.45 to 0.55 opacity (the board: `m.css` `.m-ev.is-past` 0.55,
  `.m-ag.is-past` 0.5, `m-home.css` `.mh-tl__r.is-past` 0.45), so their text
  measures 2.3:1 to 3.6:1 on the phone Calendar (title 3.6, times and place
  2.3). The recession is deliberate and the row stays readable at a glance; the
  failure is the text. Recommended: keep the fade on the row's surface and rule,
  hold the text at 4.5:1 (secondary ink for the title, tertiary for the rest),
  and let the "now" line carry the split. Calendar, Home's timeline and the
  agenda share it.
- Q-151 (open, 2026-10-01; not built) The shot screen's hole strip draws 34px
  chips (the board, `rounds-track.css`), and the 96px phone map's shot numbers
  draw at 7.5px (an SVG scaled down). `MOBILE.md` asks for 44px targets and the
  phone floor is 12px. Neither fits without redrawing: a 40px chip shows 8 holes
  where 9 show now; a 12px number needs a larger marker. Recommended: 40px
  chips, and leave the map digits (they repeat the order the dotted line already
  shows). The audit fixed what the board did not intend (the strip's bleed,
  Q-147).
- Q-150 (open, 2026-10-01; not built) The Home and Calendar conflict marker is
  an icon-only triangle ("Overlaps another event" is its tooltip and
  screen-reader text); a tooltip does not show on a touch screen. Recommended: a
  visible word ("Overlaps") beside the triangle on the phone. Copy, so the
  owner's call.
- Q-149 (open, 2026-10-01; not built) The phone inbox draws a group as a solid
  green disc (the board, `m.css` `.m-grp`) and a person as a pale one, so the
  heaviest mark on the screen belongs to the groups, read or not, while the
  unread person has the faintest. Recommended: keep the board's disc for a group
  with unread messages only, and draw a read group as the desktop does
  (green-100, green-700 icon). Board decision, so not built.
- Q-148 (open, 2026-10-01; not built) Phone filter chips have three selected
  states: raised white (Messages, `qm-chip`), mint tint with a green ring
  (Qualifiers, `qf-pill`) and solid green (CoachHelm's views and players).
  Messages is the weakest: its selected and unselected fills are within 1.0 to
  1.07 in contrast, and a shadow carries the difference. Recommended: the mint
  tint everywhere (green-50 fill, green-600 ring, green-700 text at 600): clear
  without the weight of solid green. Each is the owner's board, so not built.
- Q-147 (open, 2026-10-01; built, reversible) The aesthetic audit
  (`AESTHETIC_AUDIT.md`) changed four shared things: the segmented control's
  unselected label (4.1:1 to 5.4:1, on every segmented control), the phone's
  secondary ink (`--ch-ink-600`
  #55524b to #46433d, so secondary and tertiary text are 3 contrast points apart
  again, 9.3 against 6.3, not 1.1, 7.4 against 6.3), search and input
  placeholders (ink-400, 2.5:1 on the field, to tertiary, 5.0:1) and the avatar
  initials floor (a 30px coin drew 10.2px initials; 12px now), plus visual and
  contrast fixes on Messages, Home, Rounds (shot screen), Calendar and
  CoachHelm. Recommended: review the before and after shots (the PR description)
  and keep. Each is one rule to revert.

- Q-146 (open, 2026-10-01; built, reversible: fail closed) The CoachHelm gate
  (`src/lib/coachhelm/v2/gate.ts`, shared with Fairway) fails open when the
  coach settings, staff, team memberships or team settings read errors (it
  predates the batching in 38a51b1a0; found by its security review). A
  transient error can turn CoachHelm on for a minor whose team disabled it.
  Choice made: every one of those reads fails closed (CoachHelm says it is
  unavailable for that request). Alternative: keep failing open, so an outage
  never blocks CoachHelm. Built: each failed read answers "CoachHelm settings
  lookup failed" and is logged; `gate-batching.test.ts` holds the serial
  version as the reference everywhere else and names the closed worlds.
- Q-145 (open, 2026-10-01; not built) Every request looks the signed-in user
  up twice in series (the proxy, then the render: about 50 ms of a 230 ms
  local request). Reading the proxy's verified claims (getClaims) would save
  one. It is an auth change and needs a security review. Kept: two lookups.
- Q-153 (answered 2026-10-21, three independent votes, 3 to 0 for A; the owner
  delegated open design calls to a vote) The motion pass found three
  first-paint draw-ins on the 520 ms reveal: Home's team-form wipe, Roster's
  and Qualifiers' spread dots gliding out from the team line, and Rounds'
staggered bars (plus
  the round review's line, fill, dots and shot arcs). Options: A instant, B a
  narrow chart exception, C keep only Home's wipe. All three voters chose A:
  Q-139 already retired the reveal ("crossfade only"), the rules say content
  is visible immediately, and the draw-ins hid values at frame 1 and replayed
  on every mount. Built: each graphic is drawn in place; the in-view hooks and
  the `:not(.is-in)` states are gone; Roster's coin and Rounds' bar keep their
  transition for a value that changes later. Pinned by
  `no-first-paint-draw-ins.test.ts`. Reversible by restoring `useInViewOnce`
  and the removed rules.
- Q-144 (open, 2026-10-01; not built) On a phone, the profile's figure strip
  and strokes-gained card and the team coverage caption change height with
  the window (47 to 104 px of shift) because a line is dropped when there is
  nothing to say (F-43, F-54: no empty band). Reserving the tallest height
  stops the shift but leaves a blank band. Recommended: reserve. Kept: as is.
- Q-143 (open, 2026-10-01; not built) A tap to a page with a route skeleton
  cannot show content before about 350 ms: React holds a Suspense reveal for
  300 ms after the skeleton commits (perf-stats-home, verified in Next's
  bundled react-dom). Dropping `loading.tsx` on Home and the player profile
  would keep the old page with the hairline and show the new one when ready
  (estimated 200 to 230 ms, not measured); a direct open or refresh would
  wait for the data with no skeleton. Recommended: yes for Home and the
  profile, no for team Stats. Kept: the skeletons.
- Q-142 (answered 2026-10-01, owner, component depth) "Everything is flat
  and looks basic": a full depth audit with fixes across the app, Messages as
  the example (`DEPTH_AUDIT.md`). Surfaces: the ivory ladder, never white (a
  lighter phone canvas #EDE8DC under #FBF9F4 cards). Messages keep the
  Clubhouse sans, message text 17px on a phone, no composer avatar (there was
  none: the reference's was the dev badge). Supersedes Q-139's "flatten
  content" (cards lift again, by role) and its tactile switch (now solid);
  glass stays on the bars with saturation 110%.
- Q-141 (open, 2026-10-01; built, reversible) The 390px phone audit found
  page text down to 9.8px (chart labels, figure labels, weekday letters,
  badges); Q-139 set phone captions at 13px but most page rules use literal
  sizes. Each page stylesheet now ends with a phone block raising its sizes
  under 12px to 12px (SVG chart text 12.5px); desktop unchanged. Kept at
  their size: tab labels (11.5px, Q-139) and the bell's count numeral.
  Alternatives: a 13px floor (denser rows would wrap; not measured), or
  none. Kept: the 12px floor; remove a block to undo it for that page.
- Q-140 (open, 2026-10-01; nothing changed natively) The native launch and
  WebView colour is #F2E6D2 (capacitor.config.ts, splash, LaunchScreen),
  Fairway's canvas; Clubhouse's phone page is #E2DCCD. A Clubhouse user sees
  a colour step at launch. Changing it needs a native build and should
  follow which UI is the default. Kept: native colours as they are; the web
  document under Clubhouse now takes Clubhouse's colour.
- Q-139 (answered 2026-10-01, owner, on the high-fidelity audit) Four calls,
  each the recommended one. Reveals: crossfade only; the staggered page
  reveal (D-64) is retired. Press: per component; buttons up to 240px
  compress, rows, links, tabs and cards do not. Materials: flatten content;
  cards are flat ivory with a hairline, glass only on the top bar and tab bar
  with an opaque fallback, tactile depth kept on real controls. Phone type:
  16 / 14 per text role through tokens below 820px.
- Q-138 (open, 2026-10-01; built, reversible) CoachHelm's Program pulse card
  now holds the height of three rows while it loads (CH-13405), so nothing
  below it moves on desktop. Cost: a pulse of one or two items leaves room in
  the card, and a phone pulse longer than three rows still grows it.
  Alternative: move the pulse card under the top card, which ends the shift
  for good but changes the board's order. Kept: the reserved slot, board
  order unchanged.
- Q-137 (open, 2026-10-01; built, reversible) Owner on the welcome gate: "Sign
  in on phone goes straight to dashboard but I want that smooth transition
  still." Read as: on a phone, no Continue tap, but keep the fold into the
  dashboard. Built: below 820px the welcome carries on by itself 3.6s after it
  arms, once the greeting and card have landed, and Continue still goes sooner.
  The desktop still waits. If "straight to dashboard" meant skipping the welcome
  screen entirely on a phone, that is the alternative; one constant and one
  effect turn this off (`WELCOME_PHONE_AUTO_MS`, `Welcome.tsx`).
- Q-136 (open, 2026-10-01; nothing written) The QA leftovers in production. The
  return feed's QA item is 8 notification rows titled "QA CRUD Announcement v3"
  (2 Sep, to 8 Demo University Golf players; their announcement is already
  deleted). Separately, the announcement "QA attach 05:24:09" (3 Aug, Demo team)
  has no notifications. The owner first chose "mark test, clear notices", then
  declined the write once its exact targets were shown. Kept: production
  unchanged. Recommended when the owner is back: delete those 8 notification
  rows (ids listed in this session's transcript) and set the announcement's
  `is_test`.
- Q-135 (answered 2026-10-01, owner: bubble only. Done: faffac8ab) A failed text
  send in Messages kept its failed bubble (Retry, same id) and also put the text
  back in the composer (MSG-26). A second Send from the box duplicated it under
  a new id. Now the bubble is the one copy; failed attachment sends still return
  to the box.
- Q-134 (answered 2026-10-01, owner: rewrite. Done: 30 entries rewritten, 0 of
  136 disagree; writer skips test rounds (2e6c15651)) Stored qualifier entry
  aggregates disagree with the rounds on 28 of 132 production entries (one live:
  2 rounds stored, 3 played). Selection now ranks from the rounds (`802bcfbad`),
  but other readers of the aggregate (the legacy leaderboard) still see it.
  Recommended: recompute every entry's aggregate from its rounds once (a
  production write). Cause (inferred): the stale round was submitted on 24 Aug
  with no error logged, while submit's qualifier identity was being reworked (22
  to 31 Aug, `2296c9466` and later); today's submit takes the qualifier from the
  persisted round and always rewrites the aggregate (`golf.ts:2060`, `:2855`).
  Kept: data as is.
- Q-127 (answered 2026-10-01, owner: mark as test. Done: 11 rounds set is_test)
  The Demo team carries QA leftovers that look real in Clubhouse: eleven
  unfinished rounds for the demo player not flagged as tests ("Progress Test
  Course", "QA Hell Enum 20260824-224418", Peek'n Peak drafts of 17-18 Sep
  reading "-7 through 6"), and a "QA attach" announcement. Rounds shows them as
  an In progress card and "10 more unfinished rounds". Recommended: mark them
  `is_test` (reversible; every surface already hides test rounds) rather than
  delete. Kept: as is.
- Q-124 (open, 2026-10-01; nothing applied) The §13 CoachHelm audit found the
  lifetime stats cache still counts test rounds, so cache-backed cards are wrong
  (Cole's 15-25 ft putting reads 19.2% and draws as a strength; the truth
  without his test round is 5.8%, below the Tour). The fix is the HELD OD-01
  chain, in this order: `20260924120000` → `20260924140000` →
  `20260925120000` → `20260928120000` → `20260928150000`, then the cache and
  Standing refreshes. Recommended: apply them in that order and refresh, after
  a db-migration-reviewer pass. Kept: held.
- Q-125 (answered 2026-10-01, owner: regenerate. Done: 114 rows rewritten for
  the 7 Demo players; regenerate again after Q-124) All 81 visible CoachHelm
  rows for the Demo team were written before production started serving
  `ef6e017a2`, so the test-round exclusions in #2101 are not reflected (Cole's
  tee card flips direction once regenerated). Recommended: one regeneration run
  for the team after Q-124 lands (a production write). Kept: not run.
- Q-126 (answered 2026-10-01) `tentative_promotion_enabled` is off for the Demo
  team, so Tyler's six tentative cards stay hidden and archive around 9 October
  while other players' similar cards show. Recommended: on for teams in the
  beta. Kept: off. Owner 2026-10-01: on. Done: `tentative_promotion_enabled` set
  for the Demo team (production settings row).
- Q-98 (open, 2026-09-30; built the reversible choice) Auth (P015) choices: (1)
  the new screens sit behind their own flag, golf_clubhouse_auth, off in
  production and on in preview and development; with it off, today's sign-in and
  welcome render untouched; (2) the welcome's "since" line reads users.last_seen
  (the previous visit, written by the dashboard heartbeat) because the sign-in
  that just happened overwrites the auth last-sign-in time, so the header says
  "Since your last visit" and a user with no last_seen gets "Your first time
  in"; (3) a wrong password shows the design's "Incorrect email or password.
  Please check your credentials and try again." with both fields marked, keeping
  the server's "N attempts remaining" line; today production shows the raw
  server text and marks no field. Recommended: keep all three.
- Q-97 (open, 2026-09-30; built the reversible choice) Stats round filter
  (0f18e76c9) details past the owner's brief: (1) when the chosen length has no
  rounds but nine-hole rounds exist, a hint says to choose 9 holes or Both
  (CH-4319, CH-5324); (2) season bests and "Rounds this season" stay 18-hole
  whatever the filter; (3) "Last 10" under Both is the ten newest rounds of
  either length; (4) the opening-hole floor counts raw holes; (5) a team with
  only nine-hole rounds no longer gets the first-run "No stats yet" page (D-71
  counts nine-hole rounds). A nine-hole round weighs half a round in every
  per-round figure. Recommended: keep all five.
- Q-96 (owner, 2026-09-30; for the sign up and onboarding redesign) Head coaches
  are always created manually by the owner and never onboard. Self-serve is:
  sign up → enter the team code → choose Player or Assistant coach → onboarding
  that differs by role. There is no email verification code step. An assistant
  coach joins at once, never pending ("auto sync"). Risk raised to the owner:
  whoever has the team's code can then become a coach and see every player's
  data; suggested guard that keeps it instant: a separate staff code that only
  the head coach shares, plus a notice to the head coach with one-tap Remove.
  Answered the same day, against the design handoff in design/handoff/auth/
  (built on lib/golf/signup-gate.ts): the head coach sign-up path and the
  program code are dropped (the owner creates head coaches); assistant coaches
  join with the separate staff code, instantly, with no pending screen and no
  role picker; the roster code is players only; Request access stays (it reaches
  the owner); handedness and GPA are not collected. The design's other screens,
  states, motion and haptics stand.
- Q-95 (owner 2026-09-30: film uploads allowed, as a file drop; the bucket takes
  video, which is a migration applied at merge. Items 1 to 5, 7 and 8 kept)
  (open, 2026-09-30; built the reversible choice) Recruiting (P014) choices the
  boards do not draw: (1) the upload dialog asks for a title and a category; (2)
  a document is removed with a trash button that asks first; (3) the no-team
  page follows Roster's; (4) a stage with nobody in it gets its own empty line;
  (5) Add on the phone is the edit sheet plus a Stage row, and a new prospect
  starts at Watched (the server default is Recruiting); (6) the documents bucket
  takes no video and caps files at 25 MB, so film has to be a link or a small
  file, although the boards show a .mov; (7) copy says "them" and "their", since
  the page cannot know a prospect's pronouns; (8) the stage filter and sort are
  remembered per browser, as on the current page. Also found: createRecruit has
  no idempotency key, so a Retry after a lost reply can add a prospect twice
  (server side, unchanged). Recommended: keep 1 to 5, 7 and 8; for 6, decide
  whether film uploads matter (a bucket and policy change).
- Q-94 (superseded 2026-09-30 by the owner: "make it 9 or 18", a Holes control
  in the Stats filter, 18 by default, per-round figures per 18) (open,
  2026-09-30; built the reversible choice) The player's Game detail counts only
  the window's 18-hole rounds for every figure, the same rounds its Rounds table
  lists (Q-90's 18-hole rule, extended from strokes gained to all stats and said
  under each section). Before, its shot figures used a date range that mixed in
  nine-hole rounds and a different set than the headline. Nine-hole rounds'
  shots are therefore out. Recommended: keep, so every number on the page comes
  from the same rounds; bringing nine-hole rounds back is a one-line change
  (`scopeIds` in stats-player.ts).
- Q-93 (decided 2026-09-30 by the owner: "change it all to PGA moving forward,
  and fix putting and scrambling") The Tour-only rule now covers the current app
  too, not only Clubhouse: production's putting benchmark sheet (D1 column and
  verdicts), the college benchmarks behind Priorities, the putting "costing N
  strokes" line and the Standing sentence, and the Approach matrix's college
  targets all move to Tour (the LPGA for women's teams, labelled as such), or
  are dropped where the Tour has no value. Putting and scrambling get one
  definition each in the shared stats code, used by the current app and
  Clubhouse alike: one make-rate path (distance before the putt, holed or marked
  made, test rounds out), one sand-save figure, one penalty count, test rounds
  excluded everywhere, the 100-round cap after the countable filter, honest band
  labels. Built as its own PR off main (not on #2102), with before and after
  numbers; nothing ships until it is deployed (AGENTS.md "Production").
- Q-92 (owner reviewed the list 2026-09-30 and asked for no change: kept as
  built) (open, 2026-09-30; built the reversible choice) Round entry wiring
  (56870a897, e05744909): (a) Recover sends to Rounds (CH-11905, CH-11512):
  there is no Clubhouse recover screen, and /rounds/recover stays Fairway
  (superseded 2026-10-01 by swap audit F-02: recover is Clubhouse's and the
  engines send a failed submit to it); (b) Continue leaves out Fairway's
  round-type editor; (c) QualifierRoundSheet was built with no board; (d) the
  submit overlay's Go back, its line after 15 s and its 2.5 s auto-open follow
  the engine, not a board; (e) the engine's warning shows in the error tone.
  Recommended: keep all five for launch and look at them in the audit on a
  phone.
- Q-91 (answered 2026-09-30 by the owner: players never see other players'
  stats, not even a team average; only coaches do. Kept as built. The one
  exception the owner kept: a qualifier's leaderboard, where players in it see
  everyone's qualifier scores and standing, D-30) A player's own Stats
  comparison shows their strokes gained with no team column: P005 says a player
  sees no teammate's numbers, so the player loader reads only their own rounds.
  A coach sees SG against the team's pooled mean. Option: show players the team
  average (a pooled mean, not any teammate's figure; RLS already allows the
  read, D-36) on the SG rows. Recommended: show it, since a player comparing
  themselves to the team is the point of the table; kept off until the owner
  says so.
- Q-90 (approved 2026-09-30 by the owner: strokes gained stays 18-hole only,
  said under the figure) Nine-hole rounds in strokes gained. Clubhouse counts
  only 18-hole rounds for SG (36 nine-hole rounds with SG left out); the current
  app mixes them into one per-round mean, which pulls its numbers toward zero.
  Recommended: keep 18-hole only, and say so under the figure.

Qualifiers (design `Qualifiers.html` and `Qualifiers Mobile.html`, dropped in
2026-09-29; map in `screens/qualifiers.md`). The owner answered every question
on 2026-09-29; Q-16 last, with the phone foundation (D-30 to D-33). Each still
shows the options as they were put.

- Q-5 (answered 2026-09-29, D-30) Player view (the design is coach-only):
  - Recommended: one page for both roles, like Calendar, built from the design
    system and reviewed by the owner, like Settings (D-18).
    - Players see the team's qualifiers, their own first, with their position,
      rounds and to-par.
    - The detail is read-only: facts, leaderboard with cut lines and their own
      row marked, course per round, scoring rules, and the confirmed squad once
      `selection_state = 'selected'`.
    - No Create, Edit, Close, selections, round-by-round or pick reasoning.
    - `/my-qualifiers` opens the same list filtered to their entries, rendered
      in place (D-23).
  - Trade-off: the player marks (the "You" row, their standing) are not drawn.
  - Alternative: coaches first, and players wait for a player design.
- Q-6 (answered 2026-09-29, D-30) The player's main action, entering a qualifier
  round (`/rounds/new?qualifier=`), isn't rebuilt, and `rebuiltHref` would hide
  it. With the flag on, `/rounds/new` already shows the not-rebuilt notice
  (`NotRebuilt`, CH-1301, a link back to Home), so today's flag-on players can't
  enter a round anywhere in Clubhouse.
  - Recommended: ship the read-only player view (Q-5) with the coach page, and
    add Enter round when Round entry is rebuilt.
  - Trade-off: players see their standing but enter rounds only with the flag
    off until then. That is no worse than the notice they get now.
  - Alternative: hold the player view until Round entry is rebuilt. Round entry
    has no design yet, so players would have no Qualifiers in Clubhouse until
    one is designed and built.
- Q-7 (answered 2026-09-29, D-31) Close and Reopen map to
  `updateQualifierStatus` (`completed`, `in_progress`). The design's closed
  notice says "Rounds already started can still be submitted". Live
  `submit_round_atomic` refuses every round linked to a completed qualifier,
  including a started one. The `golf.ts` comment says that refusal was removed
  on 2026-08-31; the feature doc says it stays.
  - Recommended: the copy follows the live rule: "Players can't enter or submit
    rounds until you reopen it."
  - Also recommended: Reopen shows on every completed qualifier. The design has
    it only right after a close; the feature doc requires a way back.
  - Trade-off: if started rounds should still submit after a close, that is a
    migration to write (unapplied) changing the RPC guard.
- Q-8 (answered 2026-09-29, D-33) Ranking, which disagrees in four places:
  - the design's code: rounds played, then to-par, then last round;
  - the design's caption: to-par, then fewer rounds pending;
  - `getQualifierLeaderboard`: to-par, then total strokes, then more rounds;
  - the workspace loader: entry aggregates; the RPC `get_qualifier_leaderboard`:
    gross total.
  - Recommended: one server ranking, the live action's. The leaderboard, cut
    lines, "Auto-qualifying now" and the workspace all use it, and the caption
    says exactly that. While a qualifier is live, "Locked" becomes "Qualifying",
    because nothing is locked before the last round. The "final-round scorecard
    playoff" stays rules text; it is not computed.
  - Trade-off: different from the drawn order and label.
- Q-9 (answered 2026-09-29, D-33) Spots: two columns hold it.
  `selection_slots_total` is what the create form writes and the workspace uses.
  Legacy `spots_available` is set on 8 of 18 live qualifiers and differs on 1.
  - Recommended: show `selection_slots_total` everywhere.
  - Trade-off: that one qualifier shows a different number from the old page.
- Q-10 (answered 2026-09-29, D-32) Selection workspace: "Open selection
  workspace" and "Manage selections" lead to an undrawn screen. Today it is the
  Fairway `/coachhelm/qualifying/[id]`, and its four actions exist (open →
  scoring → closed → selected, coach picks need reasoning).
  - Recommended: build it in Clubhouse from the design system, as the Selections
    card grown into a panel: advance state, pick, reasoning, confirm. It needs
    an owner review.
  - Trade-off: an undrawn surface.
  - Alternative: hide the button until a design exists. Coaches then can't
    commit a squad in Clubhouse.
- Q-11 (answered 2026-09-29, D-32) Edit qualifier is not drawn (the prototype
  only toasts).
  - Recommended: the create form, prefilled, at `/qualifiers/[id]/edit`, over
    `updateGolfQualifierDetails` and `setQualifierRoundCourses`.
  - Also recommended: new server actions to change squad size and picks, and to
    add or remove entrants. RLS already allows both; no migration is needed.
  - Trade-off: two new actions to write and review.
- Q-12 (answered 2026-09-29, D-33) Course and date per round: the detail draws a
  course and a date for each round. `golf_qualifier_round_courses` has course
  and tee but no date, and only 7 of 18 live qualifiers have rows. The design's
  create form has one free-text course.
  - Recommended: show a round's course when set, else the qualifier's, with no
    per-round date. The create and edit forms keep today's per-round course and
    tee picker, which gives the par and the round setup defaults.
  - Trade-off: a field the design doesn't draw.
  - Alternative: a migration adding a round date (written, unapplied).
- Q-13 (answered 2026-09-29, D-33) Par ("Par 72"): the qualifier has no par, and
  `course_id` is null on all 18.
  - Recommended: par per round from the assigned tee's `total_par` (all 22
    round-course rows have one), else from submitted rounds (`total_score −
    score_to_par`). Show one par only when every round agrees, else "—".
  - Trade-off: 7 live qualifiers mix pars and will show no single par.
- Q-14 (answered 2026-09-29, D-33) Player visibility: RLS lets active players
  read teammates' rounds and holes, and `coach_reasoning` once selected. Today's
  UI shows players neither round-by-round nor selections.
  - Recommended: keep round-by-round, teammates' scorecards and the pick
    reasoning coach-only (the stricter rule wins, as in D-10). Players see
    totals, their own scorecards and, per Q-5, the confirmed squad without
    reasoning.
  - Trade-off: tightening RLS to match would be a separate migration.
- Q-15 (answered 2026-09-29, D-33) Navigation: the design's sidebar has Lineups
  under Team and Qualifiers under Program (medal icon). Clubhouse today points
  Lineups at `/qualifiers`.
  - Recommended: add Qualifiers under Program once it's rebuilt, and hide
    Lineups until it has its own design (as Q-2).
  - Trade-off: coaches lose the Lineups label they use now.
  - Player navigation gets Qualifiers only with Q-5 and Q-6.
- Q-16 (answered 2026-09-29, D-34) Phone home for Qualifiers: the tab bar, top
  bar, More and sheets belong to the foundation spec (owned by
  `messages-mobile`, from the owner's `m-shell.jsx` and `m.css`);
  `qual-mobile.jsx` carries an older copy of that shell. The page-level question
  is which tab owns Qualifiers. The boards mark Rounds active.
  - Recommended: Qualifiers sits under the Rounds tab, as drawn, once the
    foundation's tab set is approved.
  - Trade-off: it depends on the foundation keeping a Rounds tab.
  - Alternative: Qualifiers is reached from More.
- Q-17 (answered 2026-09-29, D-33) Live pulse: `.qf-pulse` runs a 1.6s infinite
  pulse on "Live". The doctrine allows 90, 150, 220 and 360ms, and cause and
  effect only.
  - Recommended: a static dot.
  - Trade-off: a quieter live cue.
  - Alternative: one 360ms pulse when a realtime update lands.
- Q-18 (answered 2026-09-29, D-33) Raw colours need `--ch-*` tokens:
  - `#EDF4EF` (pressed pill, opened row) → `--ch-bg-selected` (#EEF5F0, one step
    off);
  - `#F5F9F6` (opened-row tray) → a new `--ch-green-25`;
  - `#EFE6D2` with its `rgb(110 84 36 / .14)` ring (one-round box) → a new
    `--ch-champagne-100`, or `--ch-warning-100`;
  - `rgb(21 90 57 / .28 and .4)` (pill ring, cut line) → green-600 alpha tokens;
  - `rgb(28 25 18 / .07)` → `--ch-border-hairline`.
  - Recommended: map to existing tokens where they are within a step, and add
    the two new ones through `design/handoff/design-system/`.
  - Trade-off: a design-system change.
- Q-19 (answered 2026-09-29, D-33) Fit at 1280 and 924: the drawn leaderboard
  (720px minimum) and round-by-round tables scroll inside their panels. That
  hides Status, the chevron, Total and To par at both widths, and the Dates fact
  truncates ("Sep 22 – Oc…").
  - Recommended: fit every column without horizontal scroll at 924 and up
    (narrower columns; Avg moves into the opened row) and let the Dates fact
    wrap.
  - Trade-off: the geometry departs from the drawn reference.
- Q-20 (answered 2026-09-29, D-33) Phone gaps:
  - The form has no scoring rules field, help text or error states, although the
    board says "Same fields as the web form".
  - The detail has no Close or Reopen, no round-by-round, and no confirmed squad
    or reasoning.
  - Recommended: the phone form keeps every web field and its inline errors.
    Close and Reopen sit behind Edit as a sheet action. Round-by-round stays
    desktop-only, because the player sheet covers per-round scores. The
    completed detail adds the confirmed squad above the leaderboard.
  - Trade-off: additions not drawn on the phone boards.

## Data gaps (shown honestly, never invented)

- Roster (v2 empty state): v2's "Invite players by email" has no source; invites
  are the team code and link with approval. CH-3301 says "Share your team code"
  instead (2026-09-29).

- Home: the prototype's weather and "Week 7 of 12" have no source (golf teams
  have no season start or end dates). They are omitted until one exists.
- Home: "Open recap" now opens the rebuilt round review for persisted round IDs.
  Preview-only rounds without persisted IDs open the player's stats. The old
  recap data gap is resolved; see `screens/home/player-links.ts`.
- Shell: the top-bar search (⌘K) needs its own spec. It is not rendered until
  then, so there is no dead control.
- Shell: Practice and Events are in the design's navigation but have no route.
  They are hidden until the owner decides what they point to.
- Roster: the design's Captain role, major, birthday, home course and "about"
  line have no columns. Real fields are shown instead: hometown, high school,
  class and jersey. A migration for captain, major and bio can be written once
  you decide which you want (birthdays are minors' PII).
- Roster: owner, 2026-09-29: cards show no jersey number (the handoff has none;
  Captain waits for a column); the layout toggle and the panel order follow the
  handoff (the panel sits after the cards when there is no room beside them).
- Roster: invite-by-email has no server action. The invite sheet offers the join
  code, a copy button and the native share sheet for the join link.
- Roster: "Schedule 1:1" and "View insights" wait for Calendar and CoachHelm.
  They are hidden until then.
- Roster (phone), 2026-09-29, owner design `Roster Mobile.html`. The owner
  answered Q-30 to Q-39 (D-50 to D-59).
  - The design's Captain chip, major, About prose, home course and birthday have
    no columns, and none is added (D-51). Birthday is minors' PII. The profile
    shows hometown, high school, class, jersey when set, and member since.
  - Live data: no member has a jersey number, 12 of 106 players have a high
    school, and 90 have a hometown.
  - The inactive row note ("Medical · wrist") needs the unapplied Q-1
    availability migration.
  - Plan 1:1: the Calendar editor couldn't be seeded with a single invitee, and
    a new event invited every player. It gains `with=<playerId>` (D-52).
  - "All N" rounds: the player's Stats Rounds tab couldn't be opened from the
    URL. StatsPlayer gains `tab=rounds`, and `window=season` matches Roster's
    count (D-53).
  - "Approve all" has no bulk action. It loops the existing one (D-55; live: 0
    pending requests on any team).
  - Invite by email still has no action. The ⋯ menu's contents aren't drawn.
  - The join code is drawn in tracked mono. It maps to the desktop treatment
    (Instrument Sans).
  - Sparkline threshold: 3 rounds, as on every page (D-57).

- Stats (player), 2026-09-29 fidelity: the strokes gained by leg chart is the
  design system's StrokesGainedRoute (it had been bars), the Rounds count is the
  design system's tab pill, and a coach reads "Stats › name" in the top bar. The
  scoring chart's "Season best" marker and "Par 72" meta wait for season-best
  and course-par data per window.
- Stats: the prototype's PredictionCard, "vs tour" figures and D1 benchmarks for
  fairways and putts per round have no source. They are omitted, and D1 shows
  only where `golf_pga_standards` has the metric.
- Calendar: "Print week" and "Duplicate" are not built. "Checked" in Sources is
  the time the server read the data.

- Settings: display density, date format and score display aren't shown in
  Clubhouse; the owner retired them on 2026-10-12. Appearance (light, dark,
  system) and distance units are shown and honoured (dark theme since
  2026-10-08). The current app's controls keep working with the flag off.
- Settings: the comparison weights stay hidden, as in the current app.
- Messages: quoted replies use the existing message parent field, with
  same-conversation validation and truthful unavailable/deleted parent previews.
  The shared-files list in details remains hidden; it has no loader.
- Messages: the thread header's search icon is not built; message search is
  team-wide (`searchGolfMessages` takes no conversation) and lives in the rail.
  The typing indicator shows an avatar in direct threads only, because the
  realtime hook reports that someone is typing, not who.
- Stats (team), 2026-09-29 fidelity: the strokes gained subtitle says "weekly
  average · dashed line is the Tour baseline", not the handoff's "vs. D1 ·
  rolling 3-round average", because the stored strokes gained is measured
  against a tour baseline and the chart is a weekly mean. The leg cards say
  "across the window", not "since August", because Last 10 isn't the season. The
  putting rings use the D1 seed's bands (0–3, 3–5, 5–10, 10–15, 15–25 ft), not
  the handoff's 3–6, 6–10, 10–20 and 20+; 25+ ft putts aren't drawn and aren't
  counted in the meta. The Scoring lens has no "Season best" marker, because the
  chart shows at most the last ten weeks. A player's row counts their rounds in
  the window, not the season. The figure cards show D1 only for greens: overall
  scrambling and birdies per round have no D1 metric either
  (`golf_pga_standards` has scrambling only by lie).
- Messages (phone design, 2026-09-29): checked against the code and production.
  Only SELECT statements were run, and only aggregates were read: no names and
  no message text. Every production message is `kind = 'text'` (215); none is
  pinned, none replies to another, and none has a payload. There are 13
  attachments and 0 poll or RSVP responses. The design's items without a backend
  are these, each waiting on the question named:
  - Call: phone numbers aren't loaded and are minors' PII (Q-53).
  - Pinned: the columns exist but nothing writes them, and the update policy is
    sender-only (Q-57).
  - The Files list: needs a conversation-level read (Q-58).
  - Search inside a thread: the action is team-wide and capped at 50 results
    (Q-55).
  - "Only coaches can post": no column or policy (Q-59).
  - Edit group, and naming a group after sending: no rename action (Q-60, Q-49).
  - Delete conversation: no delete policy on `golf_conversations` (Q-63).
  - The event card in a thread: no writer (Q-64).
  - A group icon by type: no column (Q-64).
  - The check reaction: not one of the six stored reactions (Q-64).
  - The travel squad: no membership source (Q-51).
  - Assistant coaches in a new group: broadcasts add players only (Q-50).
  - "Admin" on a coach who didn't create the group (Q-64).
  - Schedule: can't prefill invitees (Q-54).

  Add member has existing actions that desktop doesn't use yet (Q-61).
- Phone shell (2026-09-29): `m.css` styles a More screen (`.m-me`, `.m-more`)
  that no board draws (Q-43). The design has no player tab bar (Q-40). The
  top-bar glass `rgb(247 245 239 / .9)` and the phone avatar colours have no
  `--ch-*` token yet; they go into the design system first (Q-45).
- 2026-09-29 (owner): After Clubhouse: forward-only migration to revoke `anon`
  grants on `golf_message_attachments` and exclude deleted messages from the
  attachment SELECT policy (security review of D-48). Not applied; the owner
  decides on apply.

- Qualifiers (live counts, 2026-09-29):
  - No per-round date column exists (Q-12).
  - No qualifier par exists (Q-13).
  - Of 215 completed qualifier rounds, 19 aren't 18 holes. Proposed: Avg is
    shown only over 18-hole rounds, and says so when some are excluded.
  - 14 rounds have no hole rows and 33 have fewer than 18 scored. Proposed: the
    scorecard says there's no hole-by-hole card instead of drawing blanks.
  - The entry deadline is metadata and never enforced. Proposed: the form's help
    text ("When players must confirm in") becomes "Shown to players; entry stays
    open until you close it".
  - "Selection opens once the first round is submitted" is not automatic.
    `selection_state` moves only when the coach advances it (13 of 18 live
    qualifiers are still `open`).

## Verification log

<!-- Append: date, screen, gate, what ran, result. -->
- 2026-09-29 · Stats (team, player) · desktop, wired: typecheck 0, eslint 0
  errors, clubhouse:check clean, vitest 16/16. Preview at 924, 1280 and 1400px
  against stats-team-01..05 and stats-player-01..14; states empty, loading,
  early, self. No console errors.
- 2026-09-29 · Calendar · desktop, wired: typecheck 0, eslint 0 errors,
  clubhouse:check clean, vitest 21/21. Preview at 924, 1280 and 1400px against
  calendar-01..12 (week, day, month, agenda, event, overlap, attendance,
  editor); player view; states failed, partial, loading. No console errors.
- 2026-09-29 · Messages · desktop: typecheck 0, eslint 0 errors, clubhouse:check
  clean, vitest 21/21. Preview at 924, 1280 and 1400px against messages-01..04
  (team thread, direct, group details, new group validation); send, react, edit,
  delete and attachments driven through the preview; states empty, failed. No
  console errors.
- 2026-09-29 · Fidelity pass (Home, Stats team, Calendar, Messages, shell) ·
  desktop: rendered each handoff prototype and our preview side by side at
  1280px and fixed what differed. Home subline, Message team and New event,
  agenda invitee details, "First tee 8:42 · 5 of 6 confirmed", "No rounds 9
  days", the Full roster arrow and the stats link; the notifications bell; the
  sidebar readiness bar; team putting rings at the handoff's size; Longest putt
  made; Calendar "Checked"; the Messages typing avatar. typecheck 0, vitest
  logic 32/32, preview states bell empty, failed and filter. No console errors.
- 2026-09-29 · Settings · desktop: built from the design system at 1280px
  (coach: account, notifications, team, CoachHelm, preferences; player: account,
  golf profile, notifications); preview states player, noteam, failed, partial,
  assistant, failwrites, loading. Fixed a live bug found on the way:
  `push_announcements` was stripped on save and read as off (test added).
  typecheck 0.
- 2026-09-29 · Settings and shell · catalog: 76 Settings and 14 shell tests,
  each named by its number; clubhouse:check enforces the catalog. Found and
  fixed on the way: every Clubhouse toast rendered outside the Clubhouse root
  and so had no background; the browser's own email bubble covered ours; the
  photo coin lost its initials while the name was empty.
- 2026-09-29 · Roster · phone-spec, still `doing`: `phone/roster.md` rewritten
  from the owner's design. The three boards were rendered at 390 × 844, and 14
  states were captured (sorts, inactive, long names, sheet with two and five
  requests, profile top and About, captain, early read, inactive). The current
  preview was captured at 390px (default, player open, invite, list, empty,
  failed, partial, loading). The gate stays `doing` because Q-31 to Q-39 are
  open and the decided foundation (D-40 onward) isn't on this branch yet. Later
  the same day, the spec was updated with the owner's foundation answers: five
  coach tabs with Roster under More, More still a sheet, red for destructive
  actions, no Safari bar, neutral phone avatars, and pull to refresh waiting for
  a design.
- 2026-09-29 · Roster · phone-spec, done: the owner answered Q-30 to Q-39 (D-50
  to D-59), and the foundation is decided (D-40 onward). Every phone-spec box in
  `screens/roster.md` is checked. clubhouse:check is clean.
- 2026-09-29 · Roster · phone build, the parts that don't depend on the shell
  (the `phone` gate stays `todo` until the foundation lands and a device pass is
  done). Built: RosterPhone, RosterPhoneRow and RosterProfile (`useChPhone`,
  `?player=` in the URL), the phone skeleton, the Calendar 1:1 seed (D-52), the
  Stats `tab` parameter (D-53), and the Approve all loop (D-55, CH-3007).
  CH-3806 is catalogued. typecheck 0; eslint 0 on the changed files; `npx vitest
  run src/clubhouse` 295/295; clubhouse:check clean. `clubhouse:a11y` on :3106
  is clean for roster (14 pages at 1280 and 390, including the phone profile and
  its menu), calendar (20; the known 390px week target-size remains) and
  stats-player (14). Preview at 390 × 844 compared with the design captures:
  list, inactive, SG sort, profile, About, early read, inactive profile, loading
  and failed. No console errors.
- 2026-09-29 · Roster · phone build on the foundation, after merging
  `agent/clubhouse-messages-mobile`. The interim pieces are gone. What's built:
  PhoneTop (‹ More, invite action); the pushed profile as a PhoneScreen and
  PhoneBar with usePhoneStackHistory; the join requests banner and a Modal sheet
  (Approve all, CH-3403 catalogued); and the ⋯ action sheet on Modal (View
  stats, Remove from team behind CH-3501). Join requests gain structured class,
  year and age fields. Checks: typecheck:fast 0; eslint 0; test:file roster
  37/37; clubhouse:check clean. Browser and a11y are not run, waiting for a
  server slot.
- 2026-09-29 · Roster · phone, browser pass on :3106 (one server slot). The
  preview at 390 × 844 was captured and compared with the design boards: list,
  inactive, SG sort, requests sheet, profile, About, ⋯ sheet, early read,
  inactive profile, invite and loading. Back pops the pushed profile, and there
  are no console errors. `clubhouse:a11y roster` exit 0 (15 pages, 1280 and
  390). The phone gate is `doing`: 430px, drag to dismiss (not in `ui/Modal`),
  toasts over content, and the device pass are still open.
- 2026-09-29 · Roster · final tracker pass (docs only; no servers, builds or
  scans). Gate cells match the evidence: phone-spec done, phone doing. The
  desktop gates are unchanged. The phone boxes in `screens/roster.md` and the
  open list in `phone/roster.md` name each owner: 430px and toasts, merge pass;
  drag to dismiss, foundation (b4b1b6a6b, arrives on merge); iPhone pass, owner;
  pull to refresh, design. The catalog (CH-3007, CH-3403, CH-3806 used and
  tested) and `SCREENS.md` (Roster ticked for coaches) match. clubhouse:check
  clean.
- 2026-09-29 · Stats (team) · old link: `/stats/team` opens the rebuilt Team
  stats for coaches. Compared the design project's `Stats.html`, `stats.jsx`,
  `stats.css`, `cal.css`, `depth.css`, `sidebar.css` and the colour and
  elevation tokens with `design/handoff/`: identical apart from the Qualifiers
  nav item (not built, owner).
- 2026-09-29 · Stats (team) · fidelity, states, error-tracking, motion,
  accessibility, performance: the handoff prototype and our preview rendered and
  measured box by box at 924 and 1280px against stats-team-01..05. Fixed: the
  trend note and putting note margins (the base reset won), the players column
  (150px) and Team row, the leg cards' area fill and range, the putting rings
  (the design system's geometry, shaded by make rate, 360px, 12px labels, the
  page's depth), the grid subtitle's window, whole-stroke scores in the Scoring
  lens, heading colour. Built: the window switch offline (CH-4901) and slow
  (CH-4902); no benchmark for an unknown tour (CH-4210); one round-cache read
  instead of two, with id chunks in parallel; a Suspense inside each section,
  because a crash on the server render failed the whole page. typecheck 0,
  eslint 0 errors, vitest src/clubhouse 286/286, clubhouse:check 0,
  clubhouse:a11y 0 (105 pages), build 0. Then the route skeleton was sized to
  the loaded page: header, first card and trend card land in place at 924 to
  1600px; the trend card had dropped 40px at 1280. A server-render crash test
  was added. vitest 287/287, typecheck 0, eslint 0, clubhouse:check 0,
  clubhouse:a11y stats 26 pages 0. The design project was not compared
  (DesignSync unavailable in that session).
- 2026-09-29 · Shell (every page) · error-tracking, D-24: the Suspense moved
  into `SectionBoundary` and the local Stats wrapper was removed. Two
  server-render tests (the primitive, and Team stats with five crashing
  sections) fail without it. Every preview (home, roster, stats, player,
  calendar, calendar-player, messages, messages-player, settings) was rendered
  before and after at 1280px: pixel-identical apart from the Messages typing
  dots mid-animation, with no console errors or hydration warnings.
  `stats?state=crash` went from 500 to 200 with all five notices. vitest
  src/clubhouse 288/288, typecheck 0, eslint 0, clubhouse:a11y 0 (105 pages).
- 2026-09-29 · Stats (team) · performance, motion: `StatsTeam` split into server
  sections (figures, putting, bests) and client islands (`StatsTeamIslands`:
  switch, Export, Try again, trend, legs, grid); the shell's motion features
  load lazily (D-25). Team client code 17.7 → 11.8 KB minified (esbuild, shared
  modules external). The production build's route client chunks went 2963.8 →
  2958.6 KB (885.7 → 884.2 KB gzip). The Season bests copy and the putting rings
  are in no client chunk. The dev RSC payload for the preview grew 31 → 48 KB,
  because server sections are sent as markup, plus dev debug info; production
  can't be measured here (the preview 404s there). Parity: 26 Stats captures and
  10 page captures, pre-split vs split, pixel-identical apart from the shimmer
  and typing-dot phases. CH-4901/4902, keyboard path and crash state re-run the
  same. Reduced motion is honoured by the app-wide rule (globals.css:2664) plus
  the shell's `data-motion` for the Settings switch. vitest src/clubhouse
  288/288, typecheck 0, eslint 0, clubhouse:check 0, clubhouse:a11y 0 (105
  pages), build 0.
- 2026-09-29 · Stats (team) · spec: the lead compared the design project through
  DesignSync. `Stats.html` matches `design/handoff/` apart from the Qualifiers
  nav item (not built, D-23); `stats.jsx`, `stats-sg.jsx`, `stats.css`,
  `cal.css`, `depth.css`, `sidebar.css` and the colour, elevation, typography,
  spacing and base tokens match. Later the same day the lead compared the rest:
  `styles.css`, `tokens/fonts.css`, `components/components.css` and
  `_ds_bundle.js` are byte-identical, and `stats-game.jsx`, `stats-game.css` and
  `stats-sheet.jsx` (player views) match by distinctive-line checks. Not
  compared: `roster-data.js` and `msg.css` (not used by Stats).
- 2026-09-29 · Stats (team) · spec: the design project, compared by the lead via
  DesignSync (88af5e29), 2026-09-29. Byte-identical to `design/handoff/`:
  `_ds/.../styles.css`, `tokens/fonts.css`, `components/components.css` (and its
  `design-system/` copy), `_ds_bundle.js`. By distinctive lines:
  `stats-game.jsx`, `stats-game.css`, `stats-sheet.jsx`. Earlier: `Stats.html`
  (apart from the Qualifiers nav item), `stats.jsx`, `stats-sg.jsx`,
  `stats.css`, `cal.css`, `depth.css`, `sidebar.css`, `roster.css`, and the
  colour, elevation, typography, spacing and base tokens. Not compared:
  `msg.css` (Stats doesn't load it). The player views can treat `stats-game` and
  `stats-sheet` as current.
- 2026-09-29 · Stats (team) · tracker pass (docs only, no servers): the row
  matches the checklist: spec, desktop, wired, states, error-tracking, motion,
  accessibility and performance are done; phone-spec, phone and verified are
  open. Each open box names its owner: phone design, owner, or the merge pass.
  The motion and islands evidence now cite `domMax` (314b03055) and D-26/D-27
  (929e6681d). The catalog matches the code after the split, and `SCREENS.md`
  has Team stats and its old link ticked. clubhouse:check 0.
- 2026-09-29 · Foundation, Messages · phone-spec: the owner's `Messages
  Mobile.html` was served over http and every board and state was rendered at
  390 × 844 @2x (`messages-00..22`, plus `messages-90`, derived without the
  Safari bar). This was redone after ccbd33465 changed the avatars. The preview
  was captured at 390px for coach and player (`messages-preview-*`) on a dev
  server on :3104, stopped afterwards. No page errors. Wrote
  `phone/foundation.md` and `phone/messages.md` as approved specs. The gate
  stays `doing` until Q-40 to Q-64 are answered.
- 2026-09-29 · Foundation, Messages · phone-spec done: the owner answered Q-40
  to Q-64 (D-40 to D-49). The specs cite the decisions, each checklist's third
  box is ticked, and the doctrine now allows red for destructive actions (D-42).
  `clubhouse:check` exit 0.
- 2026-09-29 · Foundation, Messages · phone built (doing): the phone shell (D-40
  to D-43) and Messages as a pushed stack (D-44 to D-49), with
  `getGolfConversationFiles` (participant check, RLS client, metadata only;
  security review found no Critical or High issue; its finding in this change,
  deleted files taking slots under the cap, is fixed; two pre-existing ones stay
  open: `getGolfMessageAttachments` returns storage paths and signed URLs for
  files on deleted messages, and `anon` holds table grants on
  `golf_message_attachments`). typecheck 0, eslint 0 errors, `npx vitest run
  src/clubhouse` 295/295 exit 0, the files action test 5/5, `clubhouse:check` 0,
  `clubhouse:a11y` on :3104 exit 0 (111 pages, the two known Calendar findings),
  `npm run build` 0. Left open: sheets don't drag to dismiss yet (a `Modal` gap)
  and the Bell is a popover on the phone; not yet checked on a real iPhone
  through `npm run ios:dev`.
- 2026-09-29 · Foundation · phone: sheets follow the finger and drag shut
  (CH-1611, `useSheetDrag`; the More sheet's framer drag had never run under
  `domAnimation`), spring back in 360ms, and don't drag with reduced motion; the
  bell is a modal sheet on the phone (CH-1811, CH-1612). typecheck:fast 0,
  `test:file` shell 33/33, `clubhouse:check` 0, `clubhouse:a11y shell` 0 (5
  pages) and `shell messages` 0 (29 pages) on :3104, then stopped. Four of five
  phone boxes ticked; left: the check on a real iPhone through `npm run
  ios:dev`.
- 2026-09-29 · Foundation, Messages · tracker pass (docs only, no servers): the
  phone specs carry a build status, every open box names who owns it (the owner:
  the real-iPhone check and review; the merge pass: e2e, build, full suite,
  performance, live forced failures; the next agent slot: reduced motion and a
  keyboard walk), the phone-only states list their catalog numbers, and the
  shell catalog notes the bell sheet in the scan. Gate cells unchanged: both
  `phone` gates stay doing with one open box each. `clubhouse:check` exit 0.
- 2026-09-29 · Foundation, Messages · docs completed (no servers): the
  Foundation checklist went from 43 open boxes to 15, each tick citing a test, a
  catalog number, a file or a check, and each open box naming its owner (the
  owner: iPhone check, review, voice, mark-one-read failures; the merge pass:
  lazy motion, layout shift, live Sentry, a real-account browser pass; the next
  agent: desktop side by side, narrow-canvas measure, loader label test, section
  boundaries on the shell, press on the sheet Close coins, a keyboard walk).
  Messages: 8 open, each owned. `verified` moved to doing on both rows (the
  first box has its exit codes). `team-communications.md`: 20260907160000 is
  applied (read-only check of `schema_migrations`, `pg_proc` and `pg_policies`),
  `golf_user_on_conversation_team` left the drift exemption, and the D-45 and
  D-47 contracts, the files action and the queued attachment migration are
  recorded.
- 2026-09-29 · Messages · Foundation V2 classification (D-61): D-45 and D-47 are
  EXISTING (UI reuse of `createGolfTeamBroadcast`, `addGolfGroupMember` and
  `getGolfGroupAddCandidates`, unchanged since 79f6e1a07 and already used by
  Fairway; their policies are live). D-48 is HELD-FEATURE:
  `getGolfConversationFiles` returns "Not available" unless
  `isClubhouseFor(role)`, tested; plan `held/features/conversation-files.md`.
  The attachment fix is `held/data/message-attachments-hardening.md`, SQL NOT
  WRITTEN. typecheck:fast 0, `test:file` 54/54 (the files action 7, messages
  47), `clubhouse:check` 0; `npm run build` for the changed `'use server'` file
  belongs to the merge pass.
- 2026-09-29 · Qualifiers · spec (doing), phone-spec (doing).
  - Rendered `Qualifiers.html` headless at 1280 and 924: 21 states each (list,
    filters, no match, live, scorecard, closed, reopened, upcoming, completed,
    create, validation, created).
  - Rendered `Qualifiers Mobile.html` at 390 × 844: 11 states, plus the five
    boards as drawn.
  - The only console warning is a missing React key inside the bundle's
    `RoundStrip`. Captures are kept outside the repo.
  - Checked read-only against the live schema: columns, CHECK constraints, RLS
    on the four qualifier tables and on `golf_rounds` and `golf_holes`, and
    aggregate counts with no names.
  - The design system was not compared with the design project (no DesignSync
    access in this session).
- 2026-09-29 · Qualifiers · desktop, wired, states, error-tracking, motion,
  accessibility and performance done; verified doing (a real coach account and
  owner review left). Coach and player, list, detail, create and edit.
  - Gates: typecheck:fast 0; eslint on the 31 changed files 0 (one warning,
    already in the preview page); vitest `src/clubhouse` plus the setup actions
    342/342, exit 0; clubhouse:check 0; knowledge:check 0; `npm run build` 0
    (the later commits change only CSS and markup); `clubhouse:a11y` against my
    own server on :3102 clean, 156 pages, 53 of them Qualifiers.
  - Compared 38 states at 1280 and 924 with the prototype captures. Fixed on the
    way: the heading size, the section-head spacing, the squad readout running
    out of its box, the textarea height, and a two-line "No rounds submitted".
  - Differences left, all decisions:
    - standings rank by to par, then strokes (D-33), so a player at +8 after one
      round sits above one at +10 after two;
    - Avg moved into the scorecards tray, and a Status column was added;
    - Course per round shows the tee and par, not a date;
    - no selection workspace button (D-32), and Lineups is hidden in the nav
      (D-33);
    - players are listed by last name;
    - a long date range wraps instead of being cut off;
    - not reproduced: the empty help line the design system keeps under every
      field, and the pin icon in the Course field.
  - Browser checks:
    - the keyboard reaches every control, and Esc closes the Close dialog and
      the course picker, returning focus;
    - the close, save and course-lookup failures were forced in the preview and
      seen in the console, with outbound reports blocked;
    - layout shift was 0.0001 or less on seven states.
  - Security review of the new setup actions: RLS client only, no service role,
    and verifyTeamAccess before any write, all met. Fixed from the review:
    - the squad size can't change under a confirm that lands at the same moment;
    - a player with a round in any status stays entered;
    - players never fetch the pick reasoning;
    - refusals no longer file as faults.
  - Left for a migration (owner): players can read `coach_reasoning` in the
    database, the entry-insert policy doesn't check the player's team, and the
    stranding trigger runs as the caller. These are logged in
    `memory/features/qualifiers.md`.
- 2026-09-29 · Merged head · build: `NODE_OPTIONS=--max-old-space-size=8192 npm
  run build` exit 0 on 2c5cf01b6 (after the three branch merges, the v2 design
  and the D-61 Qualifiers gate). Compiled in 3.9 minutes. The first build on the
  merged branch; HANDOFF step "run it first" is done.
- 2026-09-29 · Qualifiers · D-61: `setQualifierSquadSize` and
  `setQualifierEntrants` refuse before any read unless `golf_clubhouse_ui` is
  on. `qualifier-setup.test.ts` 17/17, and its HELD-gate test fails with the
  gate removed (checked). Qualifiers vitest with the action tests 64/64;
  typecheck:fast 0; eslint 0; clubhouse:check and docs:check clean. Not run:
  `migration-ledger-drift` (needs database credentials) and `test:rls` for the
  D-35 pgTAP (needs local Supabase in Docker).
- 2026-09-29 · Foundation V2 · registry: nine page manifests (P001 to P009,
  D-60), 457 Bridge IDs recorded from the catalogs (D-68; 343 on an element or
  in code, 114 reserved), the category map with 37 named exceptions, and the
  checks in `scripts/clubhouse/registry.mjs` wired into `clubhouse:check` (page
  ids and namespaces, routes, semantic features, implementation and design
  paths, docs, PROGRESS compatibility, actions, held plans and migration
  headers, Bridge IDs and tombstones, catalog-to-Bridge one to one, contract
  categories, generated-doc drift). `node --test
  scripts/clubhouse/__tests__/registry.test.mjs` 12/12; clubhouse:check clean.
- 2026-09-29 · All pages · motion sweep (D-64): typecheck:fast 0; eslint 0 on
  the changed files; `npx vitest run src/clubhouse` 370/370 before the new
  `motion.test.tsx` (4/4: CH-1606 press scale, press and release durations on
  the `scale` property, disabled, `[data-ch-nopress]` and reduced motion
  skipped); clubhouse:check clean (28 script tests, including the v2 duration
  scale and the retired-token ban); 30 catalog motion rows reworded, no Bridge
  ID changed. Browser, `/clubhouse-preview/home` at 1280 on :3100: the sections
  carry `ch-reveal` 520ms at 40, 95 and 150ms and finish at opacity 1;
  `?state=loading` fades in after 150ms over 260ms, `.ch-skel` shimmers 1.9s on
  a fixed background, and the reveal skips the skeleton; with reduced motion the
  reveal, the skeleton fade and the shimmer are all `none`. No console errors.
  Not yet checked: the press by hand, the phone at 390, every page's reveal, and
  LCP (CH-1954), which go into each page's motion gate.
- 2026-09-29 · All pages · haptics (D-70): writes that land fire success (was
  commit) through `useAction`, Messages, Roster and Stats export, Calendar file
  removal and copies; switches, segments and sliders that save on change are
  silent when the save lands (their selection tick was the feedback), as is the
  CoachHelm autosave; a sheet dragged shut is the medium settle; icon actions,
  links, Retry and Add in Messages and the Roster phone are silent; primary
  buttons, the N shortcut and the message long press keep the light tap. Seven
  haptic catalog rows reworded, no Bridge ID changed. `npx vitest run
  src/clubhouse` 374/374, with nine haptic assertions moved to the v2 kinds; the
  Settings silence test fails when the old success tap is put back (checked).
  typecheck:fast 0; eslint 0.
- 2026-09-29 · Foundation · v2 page empty state (D-71): `EmptyState size="page"`
  (medallion, title, body, one primary and an optional secondary, optional
  progress; parts rise in once; phone actions stack at 44px) on CH-3301,
  CH-09301, CH-09306, CH-2307, CH-4309, CH-5306, CH-5307, CH-09309 to CH-09311,
  and the new CH-6307 and CH-7308 (no-team states that had no number, now each
  its own component with a test). While a page is empty its header primary steps
  aside, so the screen keeps one primary (tested on Roster and Qualifiers). `npx
  vitest run src/clubhouse` 376/376; typecheck:fast 0; eslint 0; clubhouse:check
  clean (459 Bridge IDs, 2 new). Browser on :3100 with Playwright:
  `/clubhouse-preview/roster?state=empty` and `/qualifiers?state=empty` at 1280
  and 390 render the page state with one primary and no console errors
  (screenshots in `.playwright-mcp/`, not committed).
- 2026-09-29 · Foundation · navigation (D-66): `nav.ts` follows v2 `gh-nav.js`.
  Coach sidebar Home, CoachHelm, Calendar, Team Hub, Messages; Team: Roster,
  Stats, Qualifiers (Rounds and Scouting are out). Player sidebar Home,
  CoachHelm, Calendar, Team Hub, Messages; My game: Rounds, My stats,
  Qualifiers; School: Classes. Phone tabs: coach Home, CoachHelm, Calendar,
  Stats, More; player Home, CoachHelm, Rounds, Team Hub, More. CoachHelm, Team
  Hub, Rounds and Classes open the not-rebuilt notice until built (coaches have
  no Team Hub route today; `/team-hub` is where the v2 one will live). Tests:
  CH-1808 moved to the D-66 tabs, and a new sidebar-order test for both roles.
  `npx vitest run src/clubhouse` 377/377.
- 2026-09-29 · Messages (P007) · gold standard (D-62): the six page docs in
  `docs/clubhouse/pages/P007-messages/` (PAGE, DESIGN, CONTRACT, WIRING, VERIFY,
  CHANGELOG); CONTRACT answers all 25 categories (24 DEFINED, 25 N/A until the
  Bridge is wired) and lists all 88 P007 contracts, 15 of them new behaviour
  contracts with no catalog code (core view, deep links, realtime, success,
  draft kept, optimistic send, retry, section Try again, phone stack, Enter to
  send, one load per thread, failures reported, the held gate, tests); the
  manifest has 18 actions, each mapped to its component, handler, server action,
  tables and contracts, and `status.contract` complete, `docs` current. Every
  claim was checked against the code; two were wrong and corrected before commit
  (reactions are not optimistic; mute's handler is `setMute`). Found and
  recorded: an unsent draft is lost on switching threads (category 12 gap).
  `clubhouse:check` now enforces this page's contract, and fails when a required
  category is marked N/A (checked).
- 2026-09-30 · Messages (P007) · gold standard hardened before copying it: (1) a
  contract with no catalog code is `implemented` only with a `tests` list whose
  files exist and name its Bridge ID (checked by `registry.mjs`); all 16 P007
  hand contracts now point at a test that names them: five new tests in
  messages.test (70101 auto-open without marking read, 70102 `?conversation=`,
  70901 and 72001 Enter sends with the success haptic and Shift+Enter adds a
  line, 71202 drafts, 72301 failures reported), and IDs added to the titles of
  the existing tests that already prove the rest (CH-7004 with an explicit
  draft-kept assertion, CH-7016, CH-7018, CH-7203, CH-7804, the
  conversation-files test, the catalog check test, and the hook tests for
  realtime, failed send and single load). (2) The CONTRACT.md generator is
  `renderContract` in `registry.mjs`: `sync` rewrites each started page's
  contract tables from the registry and keeps its notes (it reproduced P007's
  file exactly). (3) Fixed: an unsent draft was lost on switching threads;
  drafts are kept per conversation (71202), and the test fails with the fix
  removed (checked). VERIFY.md's keyboard and reduced-motion lines now claim
  only what tests show. `npx vitest run src/clubhouse` 382/382 plus the four
  hook and action test files (403 in all); registry tests 14/14.
- 2026-09-30 · Shell (P001) · V2 page docs: the six docs in `pages/P001-shell/`,
  25 categories (05, 10, 11, 12 and 15 N/A with reasons), 7 actions, and 11 hand
  contracts each named by a test: 10102 frame and 10802 role-scoped routes
  (new), 10301 bell re-reads on open (new), 10801 the gate (new `gate.test.ts`),
  10901 success toast and haptic (new), 11301 Mark all read rolls back (new),
  11401 route Try again (new), 11402 toast Retry (new), 11901 phone chrome
  (CH-1808 test), 12301 failures reported (new), 12401 the catalog check. 11301
  and 10102/10802 fail with their code broken (checked, restored). `useAction`'s
  doc comment corrected to the D-70 success haptic. Analytics (12201 to 12203)
  and web vitals (12101) come only from sampled Sentry, noted. shell and gate
  tests 42/42; typecheck:fast 0; eslint 0 (5 existing warnings); check.test
  30/30; clubhouse:check clean (486 IDs); docs:check 0.
- 2026-09-30 · Qualifiers (P009) · v2 phone built, and Manage selections (Q-65).
  Phone: the list is the desktop list with phone CSS and a "‹ More" top bar
  (D-66 superseded D-34's Rounds tab); the detail is `QualifierDetailPhone`
  (three facts, leaderboard cards, Edit's sheet with Edit details and Close or
  Reopen per Q-20, the confirmed squad above the leaderboard, no
  round-by-round); a row opens `PlayerRounds` (round chips, Out and In, Message
  and Stats; a player opens only their own); the form has Cancel and Create in
  the top bar and hides the tab bar (new `usePhoneTabsHidden`). Manage
  selections: `/qualifiers/[id]/selection`, coach only, on the live selection
  actions; new catalog rows CH-09005 to CH-09008, CH-09111, CH-09112, CH-09218,
  CH-09219, CH-09315, CH-09316, CH-09408, CH-09503 to CH-09505, CH-09703,
  CH-09903. Found and fixed on the way: four `:active` selector fragments left
  by the v2 motion clean-up had merged into the next rule (pressing the phone
  top bar's back button moved it to the centre); screen-reader names ran
  together ("RemoveEli Brandt", and the More sheet's "Messages3new"), fixed with
  a test each; `RefreshNotice` moved to `ui/`. qualifiers.test 65/65, shell.test
  43/43, home.test pass; mutation checks on the pick guard, Confirm's gate, the
  phone permission and the More sheet name all fail when broken. Not yet: a
  browser pass at 390 and 430, the iPhone, the registry sync (after the Roster
  and Settings contracts land).
- 2026-09-30 · Home (P002) · v2 phone built (`HomePhone`, spec `phone/home.md`
  from the owner's v2 board), and the v2 first-run page empty state on desktop
  and phone (CH-2308). The loader gains `phone`: the next event with replies,
  today's events with clashes, the team's form (`teamForm`: last ten 18-hole
  rounds against the ten before, a five-round moving line, GIR and putts), the
  week's next competition. Shell: `usePhoneHero` turns the phone top bar into
  the green hero's bar (team name and bell); `ui/Nine` is the shared phone
  scorecard nine (Qualifiers moved onto it). Calendar: `?new=1&type=` opens the
  editor on that type (the quick chips). New catalog rows CH-2211 to CH-2214,
  CH-2308, CH-2309. Gaps against the board logged as Q-66. home.test 31/31,
  calendar.test 30/30, qualifiers and shell pass (169 in the four files);
  mutation checks on the gain/loss colouring and the first-run error guard fail
  when broken (the first-run test was too weak at first and was tightened). Not
  yet: a browser pass at 390 and 430, the iPhone, the registry sync.
- 2026-09-30 · Calendar (P006) · v2 phone built (`CalendarPhone`, spec
  `phone/calendar.md` from the owner's v2 board): the month with Day, Month and
  List; Day is the week strip and the day's agenda with classes, the now line
  and overlap marks; an event opens the desktop detail panel in a sheet; Month
  is a compact grid; List is the desktop agenda; New event is the desktop editor
  as a sheet. Everything else (state, writes, notices, dialogs) stays in
  `Calendar`, shared. New catalog row CH-6308. Gaps logged as Q-67.
  calendar.test 36/36 (six phone tests). Not yet: a browser pass at 390 and 430,
  the iPhone.
- 2026-09-30 · Stats (P004, P005) · v2 phone built. Team (`StatsTeamPhone`,
  placed by the page frame so the window change is shared): four figures, the
  scoring line with its mean, strokes gained by leg (new loader field
  `legTotals`), players sorted by Avg or SG (new grid field `avg`) opening their
  stats, and team putting. Player (`StatsPlayerPhone`, inside `StatsPlayer`):
  Player stats with ‹ Team and Share (a coach) or My stats with ‹ More (a
  player), three figures, Game detail's five sections as chips one at a time
  (`GameDetail` phone mode), the scoring line, then Rounds (five, then all;
  `tab=rounds` opens all) and Development with Add focus area. `puttingNote`
  moved to `stats/notes.ts`; the scoring line is shared (`ScoreLine`). Desktop
  stays hidden at phone width until hydration. New catalog rows CH-4703,
  CH-4805, CH-5002, CH-5807. Gaps logged as Q-68. stats-team.test 30/30 (seven
  phone tests), stats-player.test 28/28 (nine phone tests), each
  mutation-checked. Not yet: a browser pass at 390 and 430, the iPhone.
- 2026-09-30 · Home (P002) · player Home built, desktop and phone (`PlayerHome`,
  `PlayerHomePhone`, `PlayerGame`, `Countdown`; loader `loadPlayerHome`; spec
  `phone/home-player.md` from the owner's `Player - Home.html` and `Player -
  Home - Mobile.html`). The player's own rounds only; the week through
  `loadHomeWeek`, now shared with Coach Home (with `homeClock` and
  `latestWithHoles`, extracted from `loadCoachHome`, which keeps its roster and
  week reads in parallel). Message coach opens the coach's thread through a new
  Messages deep link, `?user=`. `/golf/dashboard` is now rebuilt for players (it
  returned nothing before). The bell row's leftover press scale is removed (the
  shell's press covers it). New catalog rows CH-2215 to CH-2217, CH-2310 to
  CH-2313; CH-2309 and CH-7001 extended. Gaps logged as Q-69. player-home.test
  20/20 (mutation-checked), home.test 31/31, messages.test 54/54, logic.test
  38/38. Preview `/clubhouse-preview/home-player ?state=empty | noevents |
  failed | loading`. Not yet: a browser pass at 1280, 390 and 430, the iPhone.
- 2026-09-30 · Team Hub (P010, new page) · built for both roles, desktop and
  phone (`src/clubhouse/screens/hub/`: `TeamHub`, `parts`, `sheets`, `writes`;
  loader `loadTeamHub`; route `ClubhouseHubRoute`; spec `phone/team-hub.md`).
  Player: RSVPs (Calendar's `respondToEvent`), Got it
  (`acknowledgeAnnouncement`), tasks (`completeTask`), trips, files (signed
  links). Coach: New announcement (audience, acknowledge), Plan a trip, Assign a
  task (whole team by default), upload and delete files, read receipts, reply
  counts, task completion. The player's reads go through
  `getPlayerHubSummaryData`, the aggregate the player hub always used. Every
  write is optimistic where a failure can undo it, and keeps what was typed when
  it fails. `/golf/dashboard/team-hub` is rebuilt for both roles (the Fairway
  page is player-only). New catalog `catalog/hub.md` (page 10), manifest P010,
  checklist `screens/team-hub.md`. Gaps logged as Q-70. hub.test 26/26,
  mutation-checked. Preview `/clubhouse-preview/hub` and `hub-player`
  (`?state=empty | failed | failwrites`, `&tab=`). Not yet: a browser pass, the
  iPhone, the page docs and contracts.
- 2026-09-30 · Shell (P001) · the phone More sheet follows v2 `MoreM`: who you
  are (opens Settings), the next event under Calendar, then Settings, Help and
  Sign out. Sign out is shared with Settings (`lib/sign-out.ts`), and a failed
  sign-out gives toast CH-1002 with Retry. shell.test 45/45, mutation-checked
  (5/5 killed). Team Hub fix: the coach loader no longer selects
  `golf_events.is_mandatory`, which doesn't exist (Q-71).
- 2026-09-30 · Rounds (P011, new page) · the library, for players
  (`src/clubhouse/screens/rounds/`: `RoundsLibrary`, `parts`, `writes`,
  `RoundsSkeleton`; loader `loadRoundsLibrary` with pure steps in
  `data/rounds-shape.ts`; route `ClubhouseRoundsRoute`; spec `phone/rounds.md`).
  The round in progress (the hole strip from `golf_holes`, the next hole, ready
  to submit per legacy R8), every other unfinished round listed with Discard,
  the season (countable 18-hole rounds since August 1, the rule Home and Stats
  use), the ribbon, search, and grouping by month or course. Discard is
  `deleteInProgressRound` then `clearEmergencySave`, with a confirmation, and a
  Retry that finishes the job. New round, Continue and a round's review aren't
  drawn until those screens are rebuilt. Catalog `catalog/rounds.md` (page 11),
  manifest P011, checklist `screens/rounds.md`, `/golf/dashboard/rounds` rebuilt
  for players (coaches keep the Fairway page). rounds.test 38/38,
  mutation-checked (20 of 20 killed, after two added tests; one dead guard
  removed). Preview `/clubhouse-preview/rounds`
  (`?state=idle|many|empty|noseason|failed|unfinished-failed|failwrites`). Not
  yet: the browser pass, the iPhone, the page docs and contracts, Review, Setup
  and Tracking.
- 2026-09-30 · Agents' found-but-not-fixed (P002 Home, P009 Qualifiers), for the
  backlog: `dashboard/loading.tsx` shows players the coach skeleton; the phone's
  Today and Tomorrow labels compare the team's date with the device's; a page
  left open past midnight keeps its day; `coachFor` has no order; the
  leaderboard row is `<a role="row">`; `createGolfQualifier` isn't atomic (a
  failed entries insert leaves the qualifier, and Retry makes a second); the
  Confirm squad toast counts the squad, not everyone told; Manage selections has
  no `loading.tsx`; `loadQualifierSelection` reads `golf_qualifiers` twice;
  `selectionReason` turns a signed-out error into a coach-only message; the live
  standings don't refresh on an entry or pick change. The Retry bug class
  Qualifiers had (follow-up in the button, not the action) is being audited page
  by page.
- 2026-09-30 · Rounds (P011) · a round's review, at
  `/golf/dashboard/rounds/[id]`, for the player and a coach of their team
  (`RoundReview`, `ReviewLoadFailed`; loader `loadRoundReview` with pure steps
  in `data/round-review-shape.ts`; route `ClubhouseRoundReviewRoute`). The hero,
  the five figures, the card (tap a hole or step for its shots), the scoring
  distribution, the AI recap and the player's notes. Access matches the legacy
  page: the player who played it, or a coach whose team has the player; anyone
  else and a missing round get the same "This round isn't here" (CH-11307). A
  failed membership check says it didn't load rather than "not found". A round
  in progress goes to be continued. `nav.ts` gained role-scoped rebuilt patterns
  so a coach's review is rebuilt without their Rounds library. The library's
  rounds now open their review. round-review.test 29/29 and rounds.test 39/39,
  mutation-checked (21 of 21 killed on the review after three sharper tests).
  Preview `/clubhouse-preview/round`
  (`?state=coach|noshots|noholes|total|holebyhole`). Q-72e and f. Not yet:
  linking a coach's Stats rounds to the review (Stats is with an agent), the
  browser pass.
- 2026-09-30 · Browser pass (headless Chromium over the dev preview, 1280 and
  390; the Chrome extension wasn't connected) on Rounds, the round review, Team
  Hub and Player Home. Fixed: the Rounds hero stacked at a normal desktop width
  and its hole strip grew 100px cells (now stacks below 860px, cells cap at
  44px); an under-par score label on the ribbon sat on the dates; the phone
  ribbon's labels were about 5px (it now draws the last ten rounds on a narrower
  canvas); the review hero's course name was dark on dark green; Team Hub's
  Updates rows without a link laid out wrong (body right, time below); Player
  Home's scoring chart left dead space above the line, its season-low label ran
  into the figures column, and its mean label sat on a point label (the mean is
  now named in the caption). Not yet: CoachHelm, Classes, Setup and Tracking are
  not built; a real account pass and the iPhone.
- 2026-09-30 · Errors tonight, each found and repaired: (1) `npx tsc --noEmit`
  ran out of heap and read as green, so earlier commits went out with a Team Hub
  type error (the missing `is_mandatory` column, Q-71); typecheck is now always
  `typecheck:fast`, the repo's serialized script. (2) The Stats phone
  (5f11c335b) imported a value from the server-only Stats loader, which fails
  `next build`; it was pushed in 489b76a82 and fixed and pushed in 01f228b45,
  and `clubhouse:check` now refuses that import. (3) A stray `git revert
  --no-commit` ran in a compound command; it touched only the five files of the
  last commit, which were restored from HEAD before anything else happened (`git
  revert --quit`). No work was lost, and the agents' files were untouched.
- 2026-09-30 · Stats (team) P004 and Stats (player) P005 · page contracts to the
  P007 standard (a sonnet agent; the lead reviewed, merged its 32 Bridge IDs and
  committed). Fixed, each with a test that fails without it: a failed player or
  membership read showed "not on your team" (it now throws to the route error
  view); a pending or removed member opened as Active; a coach's Message opened
  the bare inbox (now the player's thread); the window switch wasn't refused
  offline (CH-5901, CH-5902); a junk `?player=` reached the database; a team row
  that failed to load graded a women's team against men's D1; the team CSV wrote
  a name starting with = + - @ as a formula. stats-team 42/42, stats-player
  53/53, mutation-checked (20 and 28, all caught). Found, not fixed:
  `createFocusArea` trusts the browser's coach id when the coach has no org or
  team (RLS still applies); the Fairway `/stats/team` page's conditional
  redirect (the #310 pattern); no profile-shaped skeleton; no arrow keys on
  profile tabs; the phone trend draws nothing under two points; Back to Team and
  previous/next have no offline check; the v2 whole-page "No stats yet" (D-71)
  isn't built.
- 2026-09-30 · Calendar P006 · page contract to the P007 standard (a sonnet
  agent; the lead merged its 30 Bridge IDs and committed). Fixed: seven writes
  had the Retry bug (publish or save, cancel, calendar link, busy time add and
  remove, attach a file, a player's reply; each follow-up now lives inside its
  action); the loader sent a player every invitee's id and answer (now only
  their own); the Team schedule link a player couldn't use (Q-73a); the series
  cancel wording (Q-73b); Undo swallowed a thrown error and sent while offline
  (CH-6009); `?date=2026-02-30` was accepted; busy time now loads alongside
  events. calendar 67/67, mutation-checked (37, all caught). Found, not fixed:
  toasts sit outside a native modal dialog, which the browser makes inert, so
  Retry and the error toast's announcement are probably unreachable while a
  dialog is open (a shell Toast and Modal issue, also hitting Qualifiers; not
  yet seen in a browser); a create whose answer is lost can duplicate on Retry
  (no idempotency key on `createGolfEvent`, `addCoachBlockedTime`,
  `createCalendarFeed`); the editor re-seeds its fields if the page re-reads
  while it is open (read in code); series scope for a second coach (Q-73c); any
  active player can read a whole event's attendance through
  `getAttendanceReport` and its policy (Clubhouse never asks for it for a
  player). Registry after the merge: 11 pages, 770 Bridge IDs, clubhouse:check
  clean; the three test files 162/162, typecheck:fast 0, eslint 0.
- 2026-09-30 · Shell (P001) · CH-1812: toasts raised while a dialog or sheet is
  open now render inside it. A modal dialog makes everything outside it inert
  and paints over it, so until now every error toast raised from a dialog (a
  failed save in an editor, a failed discard) was hidden and its Retry could not
  be tapped, on every page. Seen and then fixed in headless Chromium and WebKit
  (a popover outside the dialog is inert too). shell.test 46/46,
  mutation-checked (3/3 killed). Found by the Calendar contract agent.
- 2026-09-30 · Rounds (P011) · the shot screen (Tracking), Clubhouse's renderer,
  in `src/clubhouse/screens/rounds/track/`: the hole strip, the hole hero with
  its schematic map and shot log, the live entry (club, putt read, result, tee
  miss, the approach miss grid, putt tags, distance with quick picks, the
  one-thing-missing hint, the plausibility confirm and block, the 15-stroke
  limit, Undo with its question, Penalty), the holed-out review (saving, failed
  with Try again, change a shot, back to the next hole), and the sheets:
  penalty, change or delete a shot, leave a hole with a result unrecorded. The
  round's own sheets (Exit with a discard that asks again, Scorecard, Round
  complete, Submitting) are `round-sheets.tsx`, driven by props. All logic is
  the shared `useShotTracking` (the Fairway screen's, moved unchanged;
  fresh-context review found no must-fix) and `shot-entry-rules` (gained the
  confirm key, the putt-tag toggle and the edit derivation; `editedShotIssues`
  moved there). Where the board and the engine disagree the engine wins
  (phone/rounds.md "Tracking: board to engine"). Catalog: 33 new rows (CH-11002
  to 11006, the new 111xx validation section, 11207, 11308, 11402, 11502 to
  11509, 11602, 11603, 11705 to 11707, 11805 to 11808, 11901).
  round-tracking.test 21/21 driving the real hook, mutation-checked (20 of 21
  killed; the survivor, the quick pick's unit dispatch, is equivalent: the
  engine derives the stored unit). Preview `/clubhouse-preview/track`
(`?state=approach|putt|holed|checkpointfail|last|meters|exit|card|summary|submitting|posted|submitfail`),
  with a stand-in round screen; desktop and 390px checked headless. Not yet:
  Setup, wiring `/rounds/new` and `/continue` (the engine moves), the iOS
  numeric-pad Done bar, an iPhone pass.
- 2026-09-30 · Team Hub P010 · page contract to the P007 standard (a sonnet
  agent; the lead merged its 19 Bridge IDs and committed). Fixed, each with a
  test that fails without it: Retry skipped the follow-up on all nine writes (a
  landed Retry never showed the tick, opened the file, showed the upload or
  closed the sheet, so a second press posted twice); opening a file offline
  opened and closed a blank tab; a player was sent each post's read and
  recipient counts (teammates' receipts); a player was offered Going / Maybe /
  Can't on events they weren't invited to or that no longer take replies (now by
  `updateRSVP`'s rules; one extra chunked read); a failed Updates read showed
  "No team updates yet"; the route skeleton was Fairway's inside Clubhouse
  (CH-10405, `HubSkeleton`). hub.test 26 → 77, mutation-checked (66, all
  caught). Found, not fixed: a failed roster read leaves the coach's audience
  and assignee pickers empty with no notice; `deleteGolfDocument` lets any
  active team member through and `uploadGolfDocument` checks only sign-in (the
  Hub never draws either for a player; a security review is due, Q-74); a second
  tap while an action is pending is dropped silently (`useAction` has one busy
  flag); `createEnrichedAnnouncement` resolves the team separately from the
  page. Registry: 823 Bridge IDs, clean apart from Classes (in progress).
- 2026-09-30 · Rounds (P011) · a new round's setup, Clubhouse's renderer, in
  `src/clubhouse/screens/rounds/setup/`: the green band with its steps, the
  course card, the open qualifier, Round details (type, date, holes, which
  qualifier round), the scorecard (par and yardage per hole, edited holes
  marked, Front or Back 9), the dock with the one thing stopping Start, the
  course picker (recent, team and library courses, search, tees with length,
  par, rating and slope, draft tees shown but not playable) and Add a course
  (four steps; the round's own course, saved and offered to the library when
  asked). It draws against a neutral contract (`ChSetupPorts`: list courses,
  list tees, a tee's holes, start), so the engine move (ROUNDS_PLAN step 4) only
  supplies the ports. Every read has its loading and didn't-load state with Try
  again; Start goes through `useAction` with its follow-up inside, so Retry
  opens the round. Catalog: 20 new rows (CH-11007, 11107 to 11109, 11208 to
  11211, 11309 to 11312, 11403 to 11405, 11510, 11511). round-setup.test 19/19,
  mutation-checked (17 of 18 killed; the survivor, the tee list's stale-read
  guard, is unreachable by going back, which remounts the list). Preview
  `/clubhouse-preview/setup`. Q-72h.
- 2026-09-30 · First-run pages (D-71) · Messages with nothing at all (CH-7309,
  desktop and phone), a coach's calendar that has never had an event (CH-6309;
  the loader adds a head count of the team's events in the same round as the
  window, coach only), and Team stats with no countable round all season
  (CH-4310, desktop and phone; other windows keep CH-4301). Each is the page
  empty state with one action (New message, Create event, View roster). Stats
  (player) rounds now open their review (CH-5808). calendar 70/70, messages
  55/55, stats-team 43/43, stats-player 54/54.
- 2026-09-30 · Team Hub P010 · a coach's roster that didn't load looked like an
  empty team ("Whole team · 0"; the task sheet read "For 0 of 0" and answered
  Assign with "Choose at least one player"). The loader reports `playersError`;
  where players are chosen the sheets say the roster didn't load, with Try again
  (CH-10208), or that the team has nobody yet (CH-10310). A whole-team post
  still goes. The task sheet's picks now follow a roster that arrives later.
  hub.test 81/81, mutation-checked 8/8. Also: the Calendar first run was
  renumbered CH-6308 to CH-6309 (CH-6308 is the phone Day view's;
  `clubhouse:check` caught it catalogued twice). calendar.test 70/70.
- 2026-09-30 · Calendar P006 · the editor re-seeded whenever the page re-read
  while it was open (the team list arrives in a new array each read), wiping a
  typed title; reproduced in a test (fails before, passes after), now seeded
  once per opening. calendar.test 71/71. Also: `clubhouse:check` now fails when
  two page stylesheets anchor the same class
  (`scripts/clubhouse/css-owners.mjs`); run over history it flags both real
  collisions (`.ch-rs`, `.ch-ft`) and nothing today; mutation-checked 4/4 after
  removing two equivalent branches.
- 2026-09-30 · Stats player P005 and Team Hub P010 · the tab lists get the
  WAI-ARIA keyboard (`src/clubhouse/lib/tabs.ts`): one Tab stop, the arrows
  (wrapping), Home and End move and select, Tab goes on to the panel, as the
  Segmented control already did. This reverses 52001's "every tab a Tab stop"
  (the Stats pass had logged "no arrow keys on profile tabs" as found, not
  fixed); 52001 and 102001 now say so. Reversible: drop the `tabIndex` and the
  key handler. hub 81/81 and stats-player 55/55, mutation-checked 8/8.
- 2026-09-30 · Stats player P005 · the phone Scoring trend vanished with one
  round (the Stats pass logged it as found, not fixed); it now says "One round
  so far: N on date. The trend draws from the second." stats-player 56/56,
  mutation-checked 3/3.
- 2026-09-30 · Stats player P005 · a profile loaded behind the team board's
  skeleton (logged by the Stats pass as "no profile-shaped skeleton"). New
  CH-5403 `StatsProfileSkeleton`; `StatsRouteSkeleton` picks it for a player or
  a coach's `?player=`, from the shell's role (`ClubhouseMarker role`,
  `useClubhouseRole`) and the query. Tested through the real loading.tsx;
  mutation-checked 5/5. stats-player 57/57, clubhouse:check clean (13 pages, 925
  Bridge IDs).
- 2026-09-30 · Accessibility (axe) · `clubhouse:a11y` never scanned Team Hub,
  Rounds (library, review, setup, tracking) or Classes; 26 entries added. The
  first run failed 13 of them, all fixed: Hub's byline rule `.ch-hb-ann__h span`
  also coloured the avatar (4.24:1, now `> div span`); the Rounds season figures
  and the review's figures put a sub-line `<span>` straight in a `<dl>` (now a
  second `<dd>`, styled `dd + dd`); the review's hit/miss marks were `<i
  aria-label>` with no role (now `role="img"`); the tracking scorecard scrolls
  sideways without focus (now a focusable, labelled region). Re-run: hub and
  rounds 40/40 clean at 1280 and 390, classes 12/12 clean; the figures checked
  by eye at 1280. hub, review, library and tracking tests 171/171.
  `memory/registry.yml`: the classes route (legacy and Clubhouse) mapped under
  calendar_events. Other Clubhouse screens beyond Qualifiers are still unmapped
  there (noted, not changed).
- 2026-09-30 · CoachHelm P013 (new page) · built for coach and player, desktop
  and phone, by a sonnet agent (`src/clubhouse/screens/coachhelm/`, loaders
  `data/coachhelm.ts`, catalog `catalog/coachhelm.md` 13xxx, spec
  `phone/coachhelm.md` with the board-vs-data table). 111 tests, about 160
  mutations all caught after a second pass. The lead added: `?view=` drills show
  "not rebuilt yet" (Q-76, 3/3 mutations), axe entries (20/20 clean at 1280 and
  390), and a look at both boards at 1280 and 390. Found, not fixed: the
  generator's player-facing copy ("you're averaging") shows on the coach's
  board; legacy `formatValue` rounds count values (0.6 to 1) and
  `buildInsightUnit` says "over N days" for a lifetime window (neither used
  here); the insight readers return empty on failure (the loaders probe the
  table to tell a failure from a first run). Q-77 (Accept and Decline).
- 2026-09-30 · Stats player P005 · a player can now answer a coach's proposed
  focus area (Q-77): Accept and Decline under it in Development, desktop and
  phone (`ProposalAnswer`, CH-5003, CH-5004, CH-5404), through `acceptFocusArea`
  and `declineFocusArea`, with the page's re-read inside each action. A coach
  sees it waiting, with no buttons. stats-player 59/59, mutation-checked 6/6.
- 2026-09-30 · Classes P012 (new page) · built for players, desktop and phone,
  by a sonnet agent (`src/clubhouse/screens/classes/`, loader `data/classes.ts`,
  catalog `catalog/classes.md` 12xxx, spec `phone/classes.md`); coaches keep the
  legacy page (`LegacyClassesPage.tsx`, the old page byte for byte but its name,
  checked by diff). A fresh code review found one must-fix and six should-fix
  defects, all fixed by a second sonnet agent with a test each (106 tests, every
  fix mutation-checked): an import sent next Monday as every class's start, so a
  next-term class failed to sync and Retry repeated it (now each class's own
  term decides, and every Retry replays its stored start); the sheet stayed
  locked while the calendar sync ran; the import said classes were on the
  calendar when some had no days; a class with days but no time got phantom 8 to
  9 AM blocks (now taken off the calendar and flagged); re-import duplicated old
  rows with no term; duplicate and overlap checks compared other terms;
  CH-12002's row promised a toast the busy case never shows (the row now
  matches); a Retry after a lost response could insert a second row (the id is
  made per sheet, a duplicate key is treated as saved). Also: next meetings
  start at the term's start, a stored weekend day can be removed, and a coach's
  loading skeleton is Fairway's. The lead: axe 12/12 clean, a look at 1280 and
  390, typecheck and clubhouse:check clean. Found, not fixed: an import whose
  response is lost, then retried, says "Nothing new to import" and syncs
  nothing; an import in a term's last 21 days, or the first save of an imported
  class, puts the whole term on the calendar, past meetings included; the
  no-time flag has no catalog code of its own (described under CH-12303);
  `phone/classes.md` and `screens/classes.md` predate the fixes; the six P012
  and P013 page docs are not written. Owner questions: Q-75.
- 2026-09-30 · Page docs and hand contracts for Rounds P011, Classes P012 and
  CoachHelm P013 (two sonnet agents; the lead merged their sidecars). 101 new
  hand contracts (P011 44, P012 29, P013 28), all entered reserved; the 64 a
  test covers now carry their Bridge ID in that test's title and are implemented
  (P011 32, P012 14, P013 18); the rest stay reserved, each saying in
  CONTRACT.md what no test covers yet. Registry 1029 Bridge IDs, clubhouse:check
  clean, Clubhouse tests 1143/1143. Fixed from the docs pass, each with a test
  that fails without it (8 of 8 mutations caught): a coach whose CoachHelm gate
  lookup failed saw "Nothing is flagged in the pulse" over an unread pulse (the
  pulse now reads on that path too); `?view=deep-dive` drew the board (now "not
  rebuilt", with the other Fairway drills); Undo's "Undoing" had no CH-13403
  code; a class taken off the calendar whose row then failed to delete was said
  to be still on the calendar, with no flag (the toast now says it is off the
  calendar and the class is flagged). Found, not fixed: Rounds with the flag on
  can review and discard but not start or continue a round until the engine
  move; a failed team read fails the whole Rounds library though only "today"
  needs it; the review's loading and error files are Fairway's; ROUNDS_PLAN
  promises coach notes, mark as viewed and Hcp that the code lacks (Q-72);
  `phone/rounds.md` says the hero stacks below 640px, the CSS says 860px;
  `screens/rounds.md` covers only the library; two import rows with the same
  name and term are both inserted; the Classes and CoachHelm tracker rows still
  read todo.
- 2026-09-30 · Rounds P011 · two defects from the docs pass fixed, each with a
  test (4 of 4 mutations caught): a failed team-membership read took down the
  whole library, though the team only sets the clock for "today" (now logged,
  and the rounds still show); a round's review loaded behind Fairway's skeleton
  inside Clubhouse (new CH-11406 `RoundReviewSkeleton`). The docs pass's other
  claim, that the review's error files are Fairway's, is wrong:
  `RouteErrorBoundary` draws Clubhouse's own `RouteErrorView` inside the shell.
- 2026-09-30 · Classes P012 · a schedule that listed a class twice saved it
  twice (the import checked only stored classes); the batch now checks itself,
  and the repeat is named as skipped. classes.test 108/108, mutation caught.
  `phone/rounds.md` corrected: the hero stacks below 860px of page width, the
  book compacts below 640px.
- 2026-09-30 · Classes P012 · an import whose answer was lost after the rows
  were saved, then retried, skipped every row as "already on your schedule", so
  those classes never showed and never reached the calendar. `importRows` now
  returns the stored rows its skips matched; any the page has never seen join it
  and are synced, while a class the page already shows stays skipped.
  classes.test 109/109, 3 of 3 mutations caught. Still open: an import in a
  term's last 21 days, or the first save of an imported class, puts the whole
  term on the calendar, past meetings included.
- 2026-09-30 · Clickables · the v2 clickable inventory is `CLICKABLES.md` (a
  sonnet agent: 666 controls on 30 boards; works 404, decided 206, hidden until
  rebuilt 13, data gap 2, GAP 41 rows in 24 items, ranked). Built from it:
  Home's latest round opens the round's review ("Open recap", coach and player
  desktop; "Round recap" in the coach phone card; the player's phone card),
  falling back to the Stats link when the review isn't rebuilt for the viewer.
  D-17, Q-66 and Q-69 had kept the Stats link "until a round review exists"; it
  exists. home and player-home 94/94, 3 of 4 mutations caught (the fourth, the
  role passed to the review link, is equivalent today: the review is rebuilt for
  both roles).
- 2026-09-30 · Clickables gap 1 · the phone tab roots that draw their own title
  (CoachHelm for both roles, the player's Rounds and Team Hub) hid the bell, so
  a player had no bell on three of four tabs. A `PhoneTop start` with no action
  now puts the top bar in a `start` mode: the page's title and the bell. With an
  action or a back link it is still a page top. shell.test 47/47, 4 of 4
  mutations caught; seen at 390 on the CoachHelm preview (bell and its count at
  the top right).
- 2026-09-30 · Clickables gap 3 · a player's Team Hub (sidebar and phone tab)
  now carries the current app's Team Hub count: unread announcements, tasks and
  trips (`nav-registry.ts`'s sum), nothing when there are none. shell.test
  48/48, 3 of 3 mutations caught.
- 2026-09-30 · Clickables gap 4 · Schedule 1:1 on the coach's desktop Roster
  panel and Stats player hero opens Calendar's editor with only that player
  invited (`calendar?new=1&with=<id>`, D-52), as the phone's Plan 1:1. roster +
  stats-player 124/124, 2 of 2 mutations caught.
- 2026-09-30 · Clickables gap 6 · the coach phone Home's Latest rounds header
  links to Team stats (the board's "All"; a coach has no rounds library, Q-79),
  only when rounds are listed. home 58/58, 2 of 2 mutations caught.
- 2026-09-30 · Clickables gap 7 · a tap on a score in the round review's card
  picks that hole (with the select haptic), as the hole number does; pointer
  only, the hole number stays the keyboard and screen-reader control; the Tot
  cell picks nothing. round-review 31/31, the mutation caught.
- 2026-09-30 · Clickables gap 5 · New announcement (coach, desktop and phone)
  has Attach from Documents: the team's files, which already come with the page
  (no new read), are chosen from a list by folder and shown as chips that come
  off with a tap, and the post sends their ids as `documentIds` (it always sent
  `[]`). The list has no loading of its own: a failed read says so with Try
  again (CH-10209, never "No documents yet"), a team with none says where they
  are added (CH-10311), a file deleted meanwhile is not sent, and the files
  clear when the post lands and stay when it is refused. hub 95/95 (was 81), 9
  of 9 mutations caught; not seen in a browser.
- 2026-09-30 · Clickables gap 11 · a coach's post has Edit announcement in its
  More menu (Home and Announcements, desktop and phone): the New announcement
  sheet opened on the post, with headline, message and the acknowledgement
  switch, saved through `updateAnnouncement` (no audience or attachments: the
  action takes neither, so the sheet leaves them out). The post's urgency goes
  back as read (`ChHubAnnouncement.urgency`; Messages posts `urgent`). The card
  shows the change at once, the page reads again, a refusal keeps the words
  (CH-10010, Retry), and Saving is CH-10406; the sheet starts from the post once
  per opening and is its own instance, so a new post's draft survives. hub
  95/95, 16 of 16 mutations caught; not seen in a browser. A post with no
  message is refused by both server schemas (`body.min(1)`) though the field
  reads "Message (optional)": true of Post today, and of an edit that clears the
  message.
- 2026-09-30 · Clickables gap 10 · the desktop thread header's calendar icon is
  now Schedule (label and tooltip) and opens Calendar's New event editor
  (`calendar?new=1`); a direct thread with a player adds
  `&with=<golf_players.id>` so only that player is invited (D-52), a group or a
  coach thread invites nobody. The phone's Schedule tile still opens `?new=1`
  with no invite. messages 63/63 (was 55), 3 of 3 mutations caught.
- 2026-09-30 · Clickables gap 13 · desktop Details lists the conversation's
  shared files as the phone does: `getGolfConversationFiles` (D-48), a row opens
  the file, and the same loading, none-yet, didn't-load (Try again) and
  won't-open states (CH-7409, CH-7306, CH-7214, CH-7021). The phone and desktop
  rows share one read and open (`useConversationFiles`). messages 63/63, 3 of 3
  mutations caught.
- 2026-09-30 · Clickables gap 14 · New message on the phone has the thread
  composer's Attach (+): the picked files ride the first message, and the
  thread's composer sends them through `api.sendFiles` (the same 10-file cap,
  type and size check CH-7101, failure CH-7006); a file alone is a first
  message, and a refused file stays in the thread's box. messages 63/63, 5 of 5
  mutations caught.
- 2026-09-30 · Clickables gaps 9, 15, 21 · Calendar: Event actions › Duplicate
  (coach) opens New event seeded from the event (title, type, day, time, place,
  notes, and invitees the Calendar still lists) and publishes a new one; More ›
  Print week (Print day, month or agenda by view) prints the view, with the
  shell and tools dropped by print rules and the calendar's own buttons kept
  (the global print sheet hides buttons); the jump panel has its own Close.
  calendar 74/74, 5 of 5 mutations caught.
- 2026-09-30 · Clickables gap 12 · CoachHelm offers Assign as focus on a
  strength (a keep-doing focus), as the board draws it on Theo's card; contract
  130806 said the opposite (written from the implementation, not the board) and
  is reworded and renamed (ASSIGN_IS_OFFERED_ONLY_FOR_AN_INSIGHT_NOT_YET_MADE,
  Q-80). coachhelm 112/112; the old hide fails the reworded test.
- 2026-09-30 · Clickables gap 16 · Roster's row menu (desktop List view) starts
  with View insights, which opens CoachHelm on that player
  (`coachhelm?player=<id>`; an id not on the board opens the most pressing
  player). roster + coachhelm 178/178, 2 of 2 mutations caught.
- 2026-09-30 · Clickables gap 17 · a class's detail (coach) ends with Compare
  schedules, which opens New event on the class's day with only its player
  invited, so Find a time sets their schedule against the team's. calendar
  75/75, the mutation caught.
- 2026-09-30 · Clickables gap 20 · a coach's top-bar gear on CoachHelm and Team
  Hub reads CoachHelm settings / Team Hub settings and opens that Settings
  section (?section=coachhelm, ?section=team); elsewhere, and for a player, it
  stays Settings. shell 49/49, 2 of 2 mutations caught.
- 2026-09-30 · Clickables gap 24 · closing Add a course (Cancel) goes back to
  the course picker it was opened from, as on the board (preview-only until
  Q-78). round-setup 20/20, the mutation caught.
- 2026-09-30 · Team Hub · a New announcement or an edit without a message is
  stopped on the page (CH-10109, "Add a message."): the server refuses one
  (`body.min(1)`), and Clubhouse labelled the field optional, so such a post
  failed in production. Found by the hub agent; hub 95/95, the mutation caught.
- 2026-09-30 · Q-78 decided by the owner: split. The four engine commits are
  cherry-picked onto agent/round-engine (draft PR #2104; engine baseline
  469/469, typecheck clean there) and reverted here (550f3d0b4, 44887cb02,
  697b58175, 6f2c6c92e), so #2102 no longer touches Fairway round entry.
  Clubhouse /rounds/new and /continue wait for #2104. Gap 19 (repeat on edit)
  decided by the owner: left out. Q-80 kept by the owner.
- 2026-09-30 · Old addresses · with Clubhouse on, /tasks, /announcements,
  /documents and /travel go to their Team Hub tab (a player's /tasks to Team Hub
  Home), /roster/[id] to that player's Stats profile (coach), and
  /rounds/[id]/review to /rounds/[id], from each route's layout
  (`routes/alias.ts`, before the Fairway skeleton), so notifications and
  bookmarks no longer open Fairway pages inside Clubhouse. Only to a screen
  rebuilt for the role; flag off, nothing changes. alias 4/4, the mutation
  caught. Not run: a signed-in browser check.
- 2026-09-30 · Clickables gap 18 · a player's tick on a done task opens it again
  (an accidental tick), through the new `uncompleteTask` (their own completed
  assignment back to pending; the live RLS policy
  golf_task_assignments_player_update allows exactly that). Optimistic; a
  refusal leaves it done with CH-10011 and Retry. hub 96/96, 2 of 2 mutations
  caught; uncomplete-task 3/3.
- 2026-09-30 · Clickables gap 23 · on desktop a right click on a message opens
  its reaction bar, as the React button does (the phone keeps its long press to
  the actions sheet). messages 64/64, the mutation caught.
- 2026-09-30 · Clickables gaps 8 and 22 · Plan a trip is the board's four steps
  (Event, Travelers, Logistics, Itinerary) with Back and Next. The Event step
  lists the next four months of calendar events (a new read, with their invitees
  from the same attendance read) or none; the event fills the trip's name, place
  and day; its invitees are the travelers, chosen on the Travelers step and
  written with updateGolfEvent (explicit adds and removes, never the whole
  team). Publish saves the trip once (kept by id, so a Retry after a failed
  travelers write writes only the travelers) then who travels. New announcement
  offers the next trip's travelers as an audience ("`<trip>` travelers · N").
  New states CH-10210, CH-10211, CH-10312, CH-10313. Not built: the board's
  class-clash line on the Travelers step (Team Hub doesn't read class schedules;
  Q-84). hub 101/101, 6 of 6 mutations caught.
- 2026-09-30 · Rounds entry states (Q-81) · the four states the live round flow
  has and the /rounds boards don't draw, as Clubhouse components over props (the
  engine wiring waits on #2104), in the exit sheet's own pieces (the track
  sheet, `ch-rt-exitc` card, `rt-opt` rows, its discard question; banners as the
  hole review's note): RecoveryDialog (Restore / Discard saved shots, from
  `clearEmergencySave`), InProgressConflictDialog (same course and date: Resume
  / Start a new round / Discard), ReloadBanner and RoundErrorBanner,
  SaveAsPracticeSheet (only when a qualifier submit is refused as closed,
  `isQualifierClosedError`), and the Save for later / Discard failure toasts.
  Discard now asks first everywhere (legacy discarded on one tap). Codes
  CH-11008 to 11013, 11512 to 11517, 11708, 11709, 11902; preview
  /clubhouse-preview/entry. round-entry 38/38, 57 mutations killed. Not viewed
  in a browser.
- 2026-09-30 · Browser pass (clubhouse:a11y, axe in Chromium at 1280 and 390px,
  dev server) · clean on all 250 page states, after four fixes it found: the
  exit-sheet card's "of 18" was 4.3:1 on the green (0.72 ivory now; the new
  entry dialogs and the tracking exit sheet share it); the phone Home's CH-2201
  notice inside Up next was 1.02:1 (`.ch-hm-next p` also coloured the notice's
  paragraphs; narrowed to `> p`); the phone month's out-of-month days were 2.1:1
  and are tappable (tertiary ink now); and two steps in the check itself could
  never run on the phone (the Stats profile has no tabs there; the phone
  standings row's label starts with the name). The round-entry preview states
  were added to the check.
- 2026-09-30 · Settings (P008) · the owner approved the phone design
  (docs/clubhouse/phone/settings.md, mockups
  <https://claude.ai/artifact/CLN6ENqA9BEqJ2Vom6mev2>). Contract 81901
  PHONE_LAYOUT can move from reserved to built when the phone screens land.
- 2026-09-30 · Settings (P008) · phone screens built for coach and player from
  the approved mockups (a sonnet agent; the lead ran the sync and checks):
  grouped list and pushed sections, switch rows, bottom-sheet pickers, edit
  sheets with Cancel and Save and a discard question (CH-8509), the typed
  "delete" sheet (CH-8510), iOS action sheets, hold-and-drag reorder; shared
  behaviour moved to `screens/settings/hooks.ts` (desktop unchanged, 113 desktop
  tests untouched). Quiet mode's note now says what `routeNotification` does (it
  pauses in-app too). 81901 implemented. settings 251/251 (56 phone tests, 67
  mutations killed); all Clubhouse tests 1292/1292; clubhouse:check clean (1057
  Bridge IDs). Not yet: a browser pass at 390 and the iPhone.
- 2026-09-30 · Recruiting (P014) · built from the owner-approved boards, desktop
  and phone (a sonnet agent; the lead synced the registry, 1483ead9a): the
  pipeline timeline as a stage filter, search, three sorts, the prospect panel
  with Email and Call links, notes and private documents (upload, open, remove),
  optimistic stage change with rollback and Retry, delete that asks first, and
  every empty and failure state on the boards. Existing server actions, no
  schema change; Fairway unchanged with the flag off. Shared: phone menu rows
  are 44px tall and the search clear button has a 44px hit area. recruiting.test
  61/61, src/clubhouse 1531/1531, 32 of 32 mutation breaks caught,
  typecheck:fast 0, eslint 0, docs:check 0, a11y.mjs recruiting at 1280, 390 and
  430 (40 scans) 0, native.mjs recruiting 0. Not yet: a production build, a real
  coach session, the iPhone. Choices without a board: Q-95.
- 2026-09-30 · Phone feel (all pages) · new `scripts/clubhouse/native.mjs` (real
  hit testing at 390 and 430px, zoom-on-focus fields, sideways scroll;
  `a11y.mjs` takes `CH_WIDTHS`). Found and fixed: bottom sheets were covered by
  the keyboard (now lifted by `--keyboard-height`); controls under 44pt get
  invisible 44 x 44 hit areas (shared controls, Team Hub, Rounds, CoachHelm);
  `touch-action: manipulation` on controls. No page scrolls sideways; no field
  zooms on focus. Left: adjacent narrow segments and pills (a taller control is
  a design change, owner's call), the nine-across hole strip, preview-only state
  buttons. Every change is in the page changelogs and the new
  `docs/clubhouse/CHANGELOG.md`.

## Repair acceptance — 2026-10-06

All 3,100 tests in 118 Clubhouse/appearance files pass, along with 43 mapped
travel-action tests and the full TypeScript check (exit 0). Focused ESLint,
67 Clubhouse tooling tests and all 13 local Review Gate checks pass.

WebKit Settings acceptance covers desktop 1280px and phone 390px in normal,
OS reduced motion and stored Animations-off modes. After settling, exactly
one section remains, with no horizontal overflow. Rapid desktop Account →
Preferences selection leaves only Preferences. Phone pushes focus
ch-setm-title; its normal/reduced/off settled times were 290/32/28ms.
These are one trial per mode, with hydration warm-up; do not substitute them
for the separate three-trial before/after desktop range.

Twenty-nine initial/paired screenshots are recorded; seven repaired surface
captures were inspected for layout, spacing and clipping. The Roster capture
is the base roster, despite the helper's player-peek label; it does not prove
an open peek. Phone Notifications captures add section-state evidence below.

An overloaded overlapping typecheck/build/browser run was interrupted to reduce
memory pressure. An early raw-click probe did not switch sections in that run
and is excluded from acceptance. The final probe waits for a known hydrated
section before measuring. A transient outgoing desktop node exists until its
zero-duration exit is cleaned up; subsequent settled/rapid checks confirm only
one section.

## Post-repair browser matrix — 2026-10-06

The complete CH_A11Y_PAGES inventory passes all 305 applicable state/opener
cases again after the motion/scroll repairs at 1280/390px, with zero Axe
violations, no horizontal document overflow and no gaps (exit 0). No known-rule
exemptions were applied. This is fixture evidence, not physical-device proof.

The generated World Model was stale in CI on the earlier audit commit.
Regeneration includes the new appearance-store ownership and test surface;
knowledge:world-model:check now passes against the current sources (exit 0).

## Final build — 2026-10-06

The production Next build passes (exit 0), including compilation, TypeScript
and route generation. It ran in an isolated archived source snapshot with the
current source repairs copied in, dummy local service settings and external
credentials blanked. The preview server was stopped first to avoid competing
for memory or sharing its build directory.

The snapshot has no Git metadata: the postbuild tsconfig helper reports that
it cannot inspect HEAD and leaves the snapshot file alone. It exits 0; the
real worktree tsconfig is unchanged. Existing Sentry/Tailwind deprecation and
class-ambiguity warnings remain outside this repair. Build success is not
production navigation/frame profiling or physical-device certification.
