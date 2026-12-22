# P005 — Stats (player): verification

> The pictures this page names left the repo on December 22, 2026.
> On Nick's Mac: `~/helm-archive/design-screenshots/`, at the same path.
> In the repo's history: `git show fd5605c0a:<path>`.

## 2026-10-21 — Game detail CoachHelm count line (spec D build A)

The per-section "CoachHelm sees…" line, its CH-5215 failure line, and the coach
and player reads behind it. `game-detail-reads.test` (7),
`data/__tests__/stats-reads.test` (9), `data/__tests__/coachhelm-classify.test`
(3, the count agrees with the Game profile line), `stats-player.test` › CH-5215.
Vitest, `npm run test:file -- src/clubhouse`: 275 files, 5112 tests pass, 1
skipped (exit 0). `npm run typecheck:fast` exit 0; ESLint on the changed files
exit 0; `npm run clubhouse:check`, `npm run docs:check`, `npm run
markdown:ratchet` and `git diff --check` exit 0. Not run: `npm run build`, `npm
run test:rls` (no migration or policy), a live read against production.

Chromium (headless, dev server, placeholder Supabase env) on
`/clubhouse-preview/player`: Game detail at 1280 (coach reads, the player's own
reads, the failed line) and at 390 (Approach chosen). Shots are outside the
repo, in the coach-parity shots-bridges folder. Not checked: WebKit, dark mode,
a real coach session.

## 2026-10-19 — Scorecard pass (lane L6a)

Rounds table, putting rings, collapsed More detail, compact empty states, one number voice, the scoring form scrub, print.

Vitest, `npx vitest run src/clubhouse/__tests__/stats- src/clubhouse/lib/__tests__/format-number.test.ts`: 20 files, 432 tests pass (exit 0),
including `stats-scrub` (snapping, arrow keys, the live region), `stats-print` and `stats-tape`. ESLint on `screens/stats` is clean.
`npm run typecheck` reports no error in these files (it fails on other lanes' files).

WebKit 26, headless, against the dev server, reduced motion: `/clubhouse-preview/player` Rounds tab at 1024, 1100, 1280 and 1440px
has no horizontal overflow (scrollWidth equals clientWidth in the table); the scrub was driven by pointer and by ArrowLeft, light and dark;
the putting rings were looked at light and dark. Print was checked as a Letter PDF from headless Chromium (WebKit cannot make a PDF):
white page, no controls, the head line, no section split across sheets, light tokens even when the page was dark.
Not checked: a real Safari print dialog, the phone widths for the rounds table and the scrub (the phone view has its own markup),
and the compact empty states in Game detail panels (no fixture reaches them).

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

StatsPlayer and the shared segmented indicator use zero-duration motion
when disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current release evidence — 2026-10-06

Player Stats periods, development proposals and filters.

Check player context, chart resizing, proposal responses, keyboard filters and
loading geometry.

Fresh WebKit 26.6: `/clubhouse-preview/player` at
375, 430 and 1280px; zero Axe A/AA violations and no horizontal document
overflow in these three fixture renders. The 430px full-page screenshot
was inspected and recorded below. This does not exercise every popup.
Clubhouse runtime suites: 117 files / 3,092 tests pass on this branch.
External action suites listed in WIRING are outside that count.

Additional WebKit base check: 320px also fits without horizontal overflow
and reports zero Axe violations. The state/opener inventory completes 26
cases for this page at applicable 1280/390px widths with zero Axe
violations or document overflow.

Current browser/test results: [all-page
audit](../../ALL_PAGE_AUDIT.md#p005-stats-player). Current status remains
partial. Physical Safari/iPhone, VoiceOver and durable authenticated writes
remain separate acceptance checks. Earlier verification status and gap
sections below are historical observations; use the current audit for release
scope.
<!-- clubhouse:release-audit:end -->

Only what was observed. Gates are in `docs/clubhouse/PROGRESS.md`; the per-gate
checklist is `docs/clubhouse/screens/stats-player.md`.

## 2026-10-02 — SG comparison test follows the overview footer

CI at `ca530ff4f` exposed a stale selector that still looked for the change
inside the SG figure. The focused test reproduced that failure with exit 1.
The assertion now requires the figures and metadata footer to be direct
children of the same overview card, with the footer immediately below the
figures. It checks exact `−1.3` and `vs. previous 10` within that footer's
change chip. Both round SG values and their gain/loss classes remain checked.

The full strokes-gained suite passed 67/67 with one worker in 6.30s.
Scoped ESLint, `npm run typecheck:fast` and `git diff --check` exited 0.
Only the test and this note changed; runtime source was untouched. The test
path remains unmapped by the semantic feature registry, reported to the lead.

## 2026-10-02 — Period-switch geometry and truthful metadata

The optimized `a32c933e0` baseline recorded three 390px, 4x-CPU trials per
switch. Raw shift scores were 0.0379 for Season, 0.1116 for Qualifiers and
0.0956 for returning Last 10. Standard CLS excluded the recent-input shifts;
the sources were the overview, SG panel and game section, with no blank flash.

Read-only WebKit inspection of the same seeded build confirmed the cause.
Last 10's overview was 142.17px tall; Season was 94.98px because its SG
comparison disappeared. Qualifiers added an 84.89px early-read banner and a
16px gap above the overview. Its empty SG panel was 250px tall, against a
265.36px populated panel. The repair puts sample caveats/comparisons in the
overview's shared footer and keeps caption and SG footprints stable, with
natural growth for longer text. Warning text, scopes and thresholds remain.

The affected player suite passed 71/71 with one worker in 8.08s. A new test
checks the exact global early caveat beside all figures, its removal when
evidence is sufficient, the exact no-shots count and caveat, and a failed-read
state that hides the overview. Scoped TSX/test ESLint and diff checks passed.

Baseline captures are local in `/tmp/helm-clubhouse-stats-stability/` as
`player-{Last-10,Season,Qualifiers}-before.png`; the browser used a coach
reading the disposable local player and made no writes. The inspection
session closed before the separate Messages benchmark. Optimized post-change
measurement, physical Safari and live customer reads remain pending; no
improvement score is claimed from source or unit tests. The unmapped phone/CSS
paths were reported to the parent without expanding the registry.

### Final source WebKit check

Read-only seeded local WebKit checked Last 10, Season and Qualifiers at
320, 375 and 390px. The overview remains three figures across, including at
320px; only the four-figure team strip uses the narrow two-column layout.
All labels remain one 16.187px line with 12px type. Captions hold 33.594px
without hiding their text. Document width equaled viewport in all states.

At 375/390px, every period had overview height 184.672px and SG origin
y394.672. At 320px, the metadata footer reserves four readable lines for
the longer caveat: every period had overview height 204.969px and SG origin
y414.969. The SG panel remained 266px tall. Exact early-read copy stayed
visible alongside the real figures; unavailable SG still displayed a dash.
The no-shots caveat is covered by the functional suite; that specific seeded
browser state was not available in this bounded check.

The phone skeleton now uses the same overview/footer and responsive figure
classes, including the smaller Trend value. Its labels and shapes remain
decorative and its loading label/code are unchanged. The focused geometry
suite passed 11/11 in 1.57s; scoped skeleton/test ESLint and diff checks
passed. A held player-RSC handoff was not measured after bounded attempts;
shared structure coverage does not establish browser handoff parity.

Nine period/width frames and `player-after-geometry.json` are local in
`/tmp/helm-clubhouse-stats-stability/`. Fresh direct-navigation 320px normal
and early frames (`player-320-{last10,qualifiers}-settled.png`) have no
lingering local slow-request toast. Earlier chained switches could retain
a prior request's toast; its lifetime was not measured. Both browser
sessions closed. Optimized measurement and physical Safari remain separate.

## Historical verification status

```text
Status:     partial
Commit/PR:  agent/clubhouse (local; the contract pass of 2026-09-30 is not committed yet)
Date:       2026-09-30
```

## Static checks

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run -s typecheck:fast` | exit 0 (2026-09-30, after the contract pass) |
| Lint | `npx eslint` on the changed Stats files and both Stats test files | exit 0 |
| Registry and contract check | `registry.mjs` `checkRegistry` run in memory with the new Bridge IDs merged (and the two new catalog rows minted), and this CONTRACT.md compared with what `registry.mjs sync` writes | no violations for P005 |
| Pure checks | `checkServerOnlyImports`, `checkCatalog` and `checkSource` from `scripts/clubhouse/check.mjs`, run in memory on `src/clubhouse` and the catalogs | no violations in any Stats file (0 server-only imports, 0 catalog violations) |
| Clubhouse check | `npm run -s clubhouse:check` | not run in this pass (it follows the registry sync) |
| Knowledge check | `npm run -s docs:check` | not run in this pass |
| Build | `NODE_OPTIONS=--max-old-space-size=8192 npm run build` | not run in this pass; last recorded exit 0 on 2026-09-29, before the phone build |

## Automated tests

| Test | Contract | Result |
| --- | --- | --- |
| `src/clubhouse/__tests__/stats-player.test.tsx` (53 cases, each named by the codes it forces) | every catalog row that names it (CH-4309, 5001 to 5307, 5401, 5402, 5701, 5801 to 5803, 5807, 5901, 5902) and all 19 hand contracts | pass (`npx vitest run src/clubhouse/__tests__/stats-player.test.tsx`, 53/53, 2026-09-30) |
| `src/clubhouse/__tests__/stats-team.test.tsx` | the routes' team side (40801, 40802) and the shared charts | pass (42/42, 2026-09-30) |

The route and the loader are tested directly: `ClubhouseStatsRoute` is called
with the session and the team
mocked and the loaders' call arguments are read, and `loadPlayerProfile` runs
for real on a fake Supabase
client with the shot-level read faked. Each test added in this pass was
mutation-checked: the code it guards
was broken, the test failed, and the code was restored. Checked: 50803
(`?player=` trusted for a player, the
viewer changed, the roster read for a player), 50804 (the status filter, the
shape check), 50611 (the throw),
CH-5208 (the tour guess), 50805 (the empty detail read as zeros; the wrong id),
50103 (the wrap), 52101 (an
extra read), 50104 (the bare Message link), CH-5901 and CH-5902 (the offline
guard, the slow timer, the
breadcrumb, the phone's switch), CH-1903 (a write that skips `useAction`),
CH-5402 (never busy), 50901 (the
status, the refresh), 51202 (a tab reset), 50101 and 50102 (the hero figure, the
window parse), 52001 (the form's
submit, a roving tab), 50806 (the coach flag) and 52401 (a catalog row no test
names). 28 checks.

## Visual verification

### Desktop

```text
Viewport:  924, 1280 and 1400px (preview)
Reference: design/handoff/screenshots/stats-player-01..14 (v1); Coach - Stats.html (v2, same screen)
Result:    matched, logged 2026-09-29 in PROGRESS.md (every tab and state: early, self, failed). Not
           re-checked after the v2 motion and navigation changes, or after this pass (whose visible changes
           are the Message link's address and the offline and slow notices).
```

### Phone

```text
Viewport:     built to the approved spec (docs/clubhouse/phone/stats-player.md); no browser capture is
              recorded yet
Device/shell: not yet on a real iPhone (npm run ios:dev, owner)
Reference:    design/handoff/Coach - Stats - Mobile.html, board "Player · approach"
Result:       built to the approved spec; the browser pass at 390 and 430 and the iPhone pass are open
```

## Forced states

| State | Contract | How forced | Observed result |
| --- | --- | --- | --- |
| P005__filter__coach__390__populated__after__cca081c.png | after | cca081c (working-tree after) | WebKit iPhone 13; Phoneplayerstatsfilter44×44px target withremainingcontrolsvisible |
| P005__overview__coach__390__populated__before__cbc1c0d.png | before | cbc1c0d (working-tree before) | WebKit iPhone 13; Baseline phone player stats before page spacing and material repairs |
| P005__overview__coach__390__populated__after__cbc1c0d.png | after | cbc1c0d (working-tree after) | WebKit iPhone 13; Layered overview and strokes gained panels,16px rhythm and readable captions |
| Skeleton | CH-4401 | the route's loading.tsx, profile-aware (`StatsRouteSkeleton.tsx`: a player or a coach's `?player=` draws the profile's shape; corrected 2026-10-17) | busy skeleton |
| Empty | 50401 to 50405 | `?state=early` (preview), tests | each tab or section says what is missing; an early read names what will move |
| Validation | 50501 | test | message under the field, the field focused, the warning tick, nothing sent |
| Server failure | 50601 to 50611 | tests (each read forced with its logged name, four tab crashes, the save, the share); preview `?state=failed` | toast or notice with its code; the text is kept |
| Offline | CH-5901, 10703 | tests | the switch is refused with nothing requested; a focus area is refused and the text is kept |
| Slow | CH-5902 | test | one notice after 5 seconds, naming both windows |
| Permission | 50801 to 50806 | tests | see below |
| Destructive | none | N/A: nothing is deleted | |
| Optimistic rollback | none | N/A: nothing is optimistic | |

Permission, as observed in tests: a player's address with `?player=` of someone
else, of nobody, or of junk
loads the player's own id in the player view and never the team; a coach's
`?player=` loads against the
session's team; another team's player, a junk id, and a pending or removed
member give "That player isn't on
your team" (the junk id without any read); a player with no team gives "You
aren't on a team yet"; a failed
player or membership read raises the route error view; a refused shot-level read
shows "didn't load".

Not forced against a live session: every state above was forced against a fake
Supabase client and rendered
in jsdom, or in the preview, never against a live session (Q-4, the owner's live
pass).

Not tested: the server action `createFocusArea` refusing a caller who is not a
coach (read from the action;
it is shared and has its own tests elsewhere).

## Accessibility

```text
Keyboard:       the window switch moves with the arrow keys; Enter in the focus-area field proposes; each
                section tab is one Tab stop chosen with Enter or Space (stats-player.test 52001). Not built:
                arrow-key movement between tabs. Esc closes the sheet (the shell's Modal, shell.test).
VoiceOver:      the coach's Message and Share have names; not tried on a device.
Focus:          the focus-area field takes focus when its name is missing (CH-5101).
Reduced motion: the motion gate is open: the earlier evidence was against the old timings, so every box
                starts again (checklist, motion). The tab underline slide is off when motion is reduced.
Contrast:       clubhouse:a11y (axe, WCAG 2.2 AA) recorded 0 violations on every tab and state at 1280
                and 390 on 2026-09-29 (14 pages); rerun open after the phone build.
Text scaling:   not checked.
```

## Performance

```text
Layout shift:      not measured for the profile; the route skeleton is profile-shaped
                   (`StatsRouteSkeleton.tsx`, corrected 2026-10-17)
Request waterfall: a test now holds the shape (52101): the team, player and membership together, then the
                   rounds, shot detail, benchmarks, focus areas and goals together, then the round figures once
Large list:        not measured
Animation:         v2 tokens only
Notes:             first-load JS and LCP after the v2 reveal are open (D-27, CH-1954)
```

## Strokes gained pass (2026-09-30)

| Check | Command | Result |
| --- | --- | --- |
| Tests | `npx vitest run src/clubhouse/__tests__/strokes-gained.test.tsx src/clubhouse/__tests__/stats-player.test.tsx` | 57 + 60 cases pass; 25 mutations of the new behaviour, 25 caught |
| Clubhouse | `npm run -s clubhouse:check` | clean |
| Native-feel | `CH_BASE=http://localhost:3107 node scripts/clubhouse/native.mjs stats-player` | no new findings; the five Game detail chips at 36px were already reported |
| Axe | `node scripts/clubhouse/a11y.mjs stats-player` | clean (1280 and 390px) |
| Look | the preview at 1280 and 390px, read by eye | hero chip, phone panel and round rows draw as built |

## Parity pass (2026-09-30)

| Check | Command | Result |
| --- | --- | --- |
| Tests | `npx vitest run src/clubhouse` (once) | 30 files, 1531 tests pass (exit 0). stats-parity.test has 44 cases; the stats-player, strokes-gained and player-home tests were updated where the contract moved (the window's round ids go to `getDetailedStats`; the nine-band curve; the grouped table) |
| Mutations | `scratchpad/sg-build/mutate.py muts_parity.py` | 33 mutations of the new behaviour (figures, floors, edges, the window's ids, the Tour basis, states, colours, the phone), 32 caught; the survivor is a second guard behind a first (a player's team pool is cut by `teamWin` and by `teamRate`) |
| Types | `npm run -s typecheck:fast` | exit 0 |
| Lint | `npx eslint` on the changed data, screen, fixture and test files | exit 0 |
| Clubhouse | `npm run -s clubhouse:check` | no source, test or catalog-use violation; the registry is out of date with the thirteen new catalog rows and P014's (the lead's sync) |
| Native-feel | `CH_BASE=http://localhost:3107 node scripts/clubhouse/native.mjs stats-player` (390 and 430px) | exit 0, clean. First run found the Game detail chips' hit area clipped to 36px by the nav padding; `.ch-gd__nav` padding is now `4px 14px 6px` and the shell's 44px `.ch-pill::after` reaches |
| Axe | `node scripts/clubhouse/a11y.mjs stats-player` (1280 and 390px) | exit 0, 16 pages clean; the phone runs open each section's More detail (`a11y.mjs` has five new entries) |

## Round filter pass (2026-09-30, with Holes)

| Check | Command | Result |
| --- | --- | --- |
| Tests | `npx vitest run src/clubhouse/__tests__/stats-filter.test.ts stats-filter-data.test.tsx stats-filter-ui.test.tsx stats-weight.test.ts` | 135 pass (exit 0): the address and the order rounds are selected in (35), what both loaders read and count under a filter, for 9 holes and Both too, with strokes gained per 18 and a player's read never reaching other players' rounds (33), the screens, desktop and phone (56), the weights and the calculator's restated counts (11) |
| Tests | the same four plus `stats-team`, `stats-player`, `stats-parity`, `strokes-gained`, `logic` | 9 files, 389 tests pass (exit 0). The contract moved in the last five (the loaders take a filter, the window summary carries whole-round counts); setup only, no expectation weakened |
| Tests | `npx vitest run src/clubhouse` (once) | 34 files: 1702 pass, 10 fail, all in `classes`, `coachhelm` and `recruiting` tests, which other sessions' uncommitted work in this checkout changes; none in Stats |
| Mutations | `scratchpad/sg-build/mutate.py muts_filter.py`, `muts_holes.py`, `muts_holes2.py` | 72 mutations of the filter (67 caught, the 5 survivors fixed with tests), then 86 of the Holes behaviour (76 caught; 9 survivors fixed with tests and re-run, all caught) and 9 more for the review fixes, all caught. The one mutant left is equivalent: a player's team pool is already the player alone |
| Types | `npm run -s typecheck:fast` | exit 0 on this work; the last run (exit 1) reports one error, in `hub.test.tsx`, which another session is changing |
| Lint | `eslint` on the 33 changed files | exit 0 (one existing warning in the preview page, `role` on a Messages preview) |
| Clubhouse | `npm run -s clubhouse:check` | exit 1 for registry drift only: the new catalog rows have no Bridge ID and the generated files and CONTRACT.md are stale (the lead's sync), and other pages' own gaps. No Stats source, test or catalog-use violation |
| Axe | `node scripts/clubhouse/a11y.mjs stats-team stats-player` | exit 0, 50 pages clean (1280 and 390px), including the filtered, no-match, early-read and nine-hole states and the filter sheet open |
| Native-feel | `CH_BASE=http://localhost:3107 node scripts/clubhouse/native.mjs stats-team stats-player` (390 and 430px) | clean on the second run. The first run had one `page.tap` timeout opening a Game detail chip at 430px while other sessions' tests were running; the chips and the filter's chips and Clear were within 44 x 44 in both. Nothing here sets a height on `.ch-seg__b` or `.ch-pill` |
| Look | not done | no browser or iPhone pass (owner) |

## Screenshots

Evidence log. The images stay in `.helm/screenshots/clubhouse/` (never
committed) and travel in the PR description; this table is the committed record
of them. One row per file; the label is the file's basename, named by `npm run
clubhouse:shots -- name` (convention: `.claude/rules/clubhouse.md`). Phase is
before, after, baseline or evidence.

| Label | Phase | Commit | What it shows |
| --- | --- | --- | --- |
| `P005__release-audit__coach__430x844__ready__evidence__8ee4060.png` | evidence | 8ee4060 | release-audit (coach), 430x844px, ready |
| `P005__stats__coach__390x844__reduced-motion__before__ee0bab8.png` | before | ee0bab8 | stats (coach), 390x844px, reduced-motion |
| `P005__stats__coach__390x844__reduced-motion__after__ee0bab8.png` | after | ee0bab8 | stats (coach), 390x844px, reduced-motion |
| `P005__premium-audit__player__1280__case-004-webkit-reduce__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (player), 1280px, case-004-webkit-reduce; /clubhouse-preview/player; synthetic preview |
| `P005__premium-audit__player__1280__case-031-chromium-normal__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (player), 1280px, case-031-chromium-normal; /clubhouse-preview/player; synthetic preview |
| `P005__premium-audit__player__390__case-004-webkit-reduce__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (player), 390px, case-004-webkit-reduce; /clubhouse-preview/player; synthetic preview |
| `P005__premium-audit__player__390__case-031-chromium-normal__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (player), 390px, case-031-chromium-normal; /clubhouse-preview/player; synthetic preview |
| `P005__page__coach__1280x948__default__after__77e553a.png` | after | 77e553a | page (coach), 1280x948px, default |
| `P005__page__coach__390x792__default__after__77e553a.png` | after | 77e553a | page (coach), 390x792px, default |
| `P005__score-trend__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | score-trend (coach), 1440px, default; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__score-trend__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | score-trend (coach), 1440px, default; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__sg-trend__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | sg-trend (coach), 1440px, default; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__score-trend__coach__390__default__before__2b3c6f5.png` | before | 2b3c6f5 | score-trend (coach), 390px, default; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__score-trend__coach__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | score-trend (coach), 390px, default; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__score-trend__coach__390__round-pinned__after__2b3c6f5.png` | after | 2b3c6f5 | score-trend (coach), 390px, round-pinned; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__sg-trend__coach__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | sg-trend (coach), 390px, default; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__strokes-gained-legs__coach__1440__default__before__6f8be23.png` | before | 6f8be23 | strokes-gained-legs (coach), 1440px, default, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__strokes-gained-legs__coach__1440__default__after__6f8be23.png` | after | 6f8be23 | strokes-gained-legs (coach), 1440px, default, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__strokes-gained-legs__coach__1440__leg-pinned__after__6f8be23.png` | after | 6f8be23 | strokes-gained-legs (coach), 1440px, Putting pinned, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__strokes-gained-legs__coach__390__default__before__6f8be23.png` | before | 6f8be23 | strokes-gained-legs (coach), 390px, default, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__strokes-gained-legs__coach__390__default__after__6f8be23.png` | after | 6f8be23 | strokes-gained-legs (coach), 390px, default, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__strokes-gained-legs__coach__390__leg-pinned__after__6f8be23.png` | after | 6f8be23 | strokes-gained-legs (coach), 390px, Approach pinned, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__hero-figures__coach__1440__sg-chip__before__2b3c6f5.png` | before | 2b3c6f5 | hero-figures (coach), 1440px, sg-chip, before: hero figures and the strokes gained change chip; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__hero-figures__coach__1440__sg-chip__after__2b3c6f5.png` | after | 2b3c6f5 | hero-figures (coach), 1440px, sg-chip, after: hero figures and the strokes gained change chip; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-sg-zone__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | overview-sg-zone (coach), 1440px, default, before: Overview strokes gained zone: change line and the data-scaled track; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-sg-zone__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | overview-sg-zone (coach), 1440px, default, after: Overview strokes gained zone: change line and the data-scaled track; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-figures__coach__390__default__before__2b3c6f5.png` | before | 2b3c6f5 | overview-figures (coach), 390px, default, before: phone Overview figures, scoring trend and the SG chip; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-figures__coach__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | overview-figures (coach), 390px, default, after: phone Overview figures, scoring trend and the SG chip; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-putting__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | Overview zone 6, make rate by distance: the old nine-band line against the Tour, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__game-detail-putting__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | Game detail, Make rate by distance (desktop): the old nine-band curve, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__game-detail-putting__coach__390__default__before__2b3c6f5.png` | before | 2b3c6f5 | Game detail, Putting (phone): the old nine bars with Tour ticks, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-putting__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | Overview zone 6: PuttBands, six evenly spaced bands, dots, Wilson whiskers, the Tour line from 3 feet, made/tried under each, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__game-detail-putting__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | Game detail, Make rate by distance (desktop): PuttBands with the new note, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__game-detail-putting__coach__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | Game detail, Putting (phone): the same PuttBands sized for 390, bands 44px or wider, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-putting__coach__1440__band-pinned__after__2b3c6f5.png` | after | 2b3c6f5 | Overview zone 6 with 5–10 ft pinned: readout "20 of 51 made, 39% · likely range 27% to 53% · Tour 62%", after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__game-detail-putting__coach__390__band-pinned__after__2b3c6f5.png` | after | 2b3c6f5 | Game detail, Putting (phone) with 5–10 ft tapped and pinned, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__overview-putting__coach__1440__thin-bands__after__2b3c6f5.png` | after | 2b3c6f5 | Overview zone 6 with thin bands (temporary local fixture override, not committed: 10–15 ft 4/18 hollow early read, 25+ ft 1/7 "Needs 10 putts in the band", pinned), after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__game-detail-putting__coach__390__thin-bands__after__2b3c6f5.png` | after | 2b3c6f5 | Game detail, Putting (phone) with the same thin bands (temporary local fixture override, not committed), 10–15 ft pinned, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-overview__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | Overview zone 2 scoring mix, 1440px, before (ch-zmix, counts on segments); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-overview__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | Overview zone 2 scoring mix, 1440px, after (ScoreMixBar, shares on segments, key with shares and rate a round); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-overview__coach__1440__birdie-pinned__after__2b3c6f5.png` | after | 2b3c6f5 | Overview scoring mix, 1440px, Birdie pinned (readout: 19 of 180 holes); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-overview__coach__1440__dark__after__2b3c6f5.png` | after | 2b3c6f5 | Overview scoring mix, 1440px, dark theme, after; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-game-detail__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | Game detail Scoring section, 1440px, before (ScoreMix); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-game-detail__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | Game detail Scoring section, 1440px, after (ScoreMixBar); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-game-detail__coach__390__default__before__2b3c6f5.png` | before | 2b3c6f5 | Phone Game detail scoring mix, 390px, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-game-detail__coach__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | Phone Game detail scoring mix, 390px, after (key as a table); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-game-detail__coach__390__double-pinned__after__2b3c6f5.png` | after | 2b3c6f5 | Phone scoring mix, 390px, Double or worse pinned from the key (3 triple or worse); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-by-par__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | Game detail More detail, Outcomes by par, 1440px, before; /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-by-par__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | Outcomes by par, 1440px, after (compact ScoreMixBar, eagle split from birdie); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__scoring-mix-by-par__coach__1440__eagle-pinned__after__2b3c6f5.png` | after | 2b3c6f5 | Outcomes by par, 1440px, Par 5s eagle pinned (1 of 34 holes); /clubhouse-preview/player; synthetic preview, captured in the cloud container (Chromium) |
| `P005__player-stats__coach__1440x932__default__after__8c9eb23.png` | after | 8c9eb23 | player-stats (coach), 1440x932px, default; /clubhouse-preview/player |
| `P005__player-stats__coach__1440x932__default__before__c882964.png` | before | c882964 | player-stats (coach), 1440x932px, default; /clubhouse-preview/player |
| `P005__player-stats__coach__402__default__after__8c9eb23.png` | after | 8c9eb23 | player-stats (coach), 402px, default; /clubhouse-preview/player |
| `P005__player-stats__coach__402__default__before__c882964.png` | before | c882964 | player-stats (coach), 402px, default; /clubhouse-preview/player |
| `P005__player-stats-game__coach__1440x932__default__after__8c9eb23.png` | after | 8c9eb23 | player-stats-game (coach), 1440x932px, default; /clubhouse-preview/player?tab=game |
| `P005__player-stats-game__coach__1440x932__default__before__c882964.png` | before | c882964 | player-stats-game (coach), 1440x932px, default; /clubhouse-preview/player?tab=game |
| `P005__player-stats-game__coach__402__default__after__8c9eb23.png` | after | 8c9eb23 | player-stats-game (coach), 402px, default; /clubhouse-preview/player?tab=game |
| `P005__player-stats-game__coach__402__default__before__c882964.png` | before | c882964 | player-stats-game (coach), 402px, default; /clubhouse-preview/player?tab=game |
| `P005__player-stats-rounds__coach__1440x932__default__after__8c9eb23.png` | after | 8c9eb23 | player-stats-rounds (coach), 1440x932px, default; /clubhouse-preview/player?tab=rounds |
| `P005__player-stats-rounds__coach__1440x932__default__before__c882964.png` | before | c882964 | player-stats-rounds (coach), 1440x932px, default; /clubhouse-preview/player?tab=rounds |
| `P005__player-stats-rounds__coach__402__default__after__8c9eb23.png` | after | 8c9eb23 | player-stats-rounds (coach), 402px, default; /clubhouse-preview/player?tab=rounds |
| `P005__player-stats-rounds__coach__402__default__before__c882964.png` | before | c882964 | player-stats-rounds (coach), 402px, default; /clubhouse-preview/player?tab=rounds |

## 2026-10-02 — Mobile design fidelity verification

- WebKit iPhone 13 previews at 375, 390 and 430 CSS pixels: populated page has
  no horizontal document overflow; roster status notes and stats figure labels
  remain inside their columns.
- Before/after captures at 390 show the shared sheet gradient, inset highlight
  and layered shadow. The captures use deterministic preview fixtures, not a
  live customer session.
- At 390, empty and failed coach states retain their explanatory copy and
  controls. Roster player populated/empty, Team Hub player populated and Player
  Stats early-read states were checked where applicable.
- Physical iPhone Safari performance and real account data remain unverified.
  Failed fixtures also logged AdminLoggerClient event-send failures in the local
  development browser; no production data was changed.

## 2026-10-02 — Intuitive improvement verification

- WebKit measured the coach player-profile filter at 44×44px at 390 and captured
  the retained figure/window layout.
- Fixture actions do not touch production. These checks do not establish
  intended-user discoverability, physical iPhone performance or durable
  live-data outcomes.

## Historical verification gaps

- The iPhone pass through `npm run ios:dev` (owner), and a browser pass at 390
  and 430.
- A browser pass with a real coach account and a real player account (owner,
  Q-4).
- `clubhouse:a11y` rerun for the phone profile and every state.
- Forced states against a live session; the shot-level refusal against a real
  other-team coach.
- Layout shift for the profile (the loading state is profile-shaped now,
  `StatsRouteSkeleton.tsx`).
- Found and fixed 2026-09-30: a failed player or membership read showed "That
  player isn't on your team"; a
  pending or removed member opened as Active; the Message button opened the bare
  inbox; the window switch
  was not refused offline; a junk `?player=` reached the database; an unknown
  tour graded a women's team
  against the men's D1. Each has a test that fails with the fix taken out
  (checked).
- v2 draws Stats with no rounds ever as a whole-page empty, "No stats yet"
  (D-71); not built, owner decision.

## 2026-10-02 — Settled WebKit filter-sheet targets

- Scoped phone date-field repair: From/To measure 44px at 375, 390 and 430px,
  with 16px text. Desktop 1440px remains 38px/14px. Document width equals
  viewport in all four captures.
- Close, pills and window segments have shared 44px pseudo targets; WebKit
  `elementFromPoint` verifies the expanded area above/below each visible
  control. Adjacent expanded targets retain 2.08–4px horizontal gaps.
- Scrolling the sheet body exposes Pick rounds; Exclude these remains reachable
  through its expanded target and Clear/Done stay visible in the footer.
- Before/after date-field evidence is logged in P004's screenshot table; both
  Stats pages use this shared sheet CSS. Runtime geometry:
  `/tmp/helm-clubhouse-visual-secondary/stats-targets.json`.
- The semantic feature mapper reports stats.css as unmapped; the existing
  P004/P005 page manifests govern it. No behavior or data contract changed.
- Local fixture WebKit only; physical Safari chrome and native date picker were
  not exercised. No production writes.

## Repair verification — 2026-10-06

Shared motion and thread regressions pass within the 3,100-test Clubhouse/
appearance run; full typecheck and mapped travel checks pass. See the global
[repair acceptance](../../SMOOTHNESS_AUDIT.md#repair-acceptance--2026-10-06)
for timing, screenshots and the physical-device limits.

## Premium audit matrix — 2026-10-06

28 synthetic captures are recorded for this page family. The table above
keeps representative viewport/browser evidence; the complete state/opener
ledger and review limitations are in the
[premium audit](../../PREMIUM_AUDIT.md) and its machine evidence file.
Captured states are not all visually approved.
