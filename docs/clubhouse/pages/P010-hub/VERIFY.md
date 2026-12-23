# P010 — Team Hub: verification

> 2026-12-23 (RD-003, PR 2): the tab well and Home are gone. Team Hub is a
> board of six tiles that each open a workspace. Where this page says "tab",
> read "workspace" (opened from its tile; `?tab=` still names it); Home, Waiting
> on, Your queue, Updates and the latest post card no longer exist. See
> [changes/2026-12-23-rd-003-pr2-tile-board.md](changes/2026-12-23-rd-003-pr2-tile-board.md)
> and [team-hub/MOTION.md](../../team-hub/MOTION.md) section 8.

<!-- clubhouse:release-audit:start -->
## Current release evidence — 2026-10-06

Hub tabs, compose, assignment, trip, document and confirmation sheets.

Check pending operations across tab remounts, partial data, audience pickers
and dialog-hosted Retry.

Fresh WebKit 26.6: `/clubhouse-preview/hub` at
375, 430 and 1280px; zero Axe A/AA violations and no horizontal document
overflow in these three fixture renders. The 430px full-page screenshot
was inspected and recorded below. This does not exercise every popup.
Clubhouse runtime suites: 117 files / 3,092 tests pass on this branch.
External action suites listed in WIRING are outside that count.

Additional WebKit base check: 320px also fits without horizontal overflow
and reports zero Axe violations. The state/opener inventory completes 16
cases for this page at applicable 1280/390px widths with zero Axe
violations or document overflow.

Current browser/test results: [all-page
audit](../../ALL_PAGE_AUDIT.md#p010-hub). Current status remains partial.
Physical Safari/iPhone, VoiceOver and durable authenticated writes remain
separate acceptance checks. Earlier verification status and gap sections below
are historical observations; use the current audit for release scope.
<!-- clubhouse:release-audit:end -->

Only what was observed. Gates are in `docs/clubhouse/PROGRESS.md`; the per-gate
checklist is `docs/clubhouse/screens/team-hub.md`.

## Historical verification status

```text
Status:     partial
Commit/PR:  agent/clubhouse (local, uncommitted at the time of writing)
Date:       2026-09-30
```

## Static checks

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run -s typecheck:fast` | exit 0 after the page's code changes; the last run, after another writer added `classes.test.tsx`, was exit 1 on 8 errors all in that file (Classes, not this page) and none in this page's files |
| Lint | `npx eslint` on the changed files | exit 0 on `TeamHub.tsx`, `sheets.tsx`, `HubSkeleton.tsx`, `data/hub.ts`, `hub.test.tsx` and `team-hub/loading.tsx` |
| Clubhouse check | `npm run -s clubhouse:check` | not run in this pass (the merge pass runs it, after `registry.mjs sync`) |
| Registry and contract check | a read-only simulation of `checkRegistry` with the hand contracts merged into the registry (CH-10405 is already minted as 100205) | 0 violations, and CONTRACT.md is exactly what `sync` writes (a throwaway script; the real run is the merge pass's) |
| Knowledge check | `npm run -s docs:check` | not run |
| Build | `npm run build` | not run: no `'use server'` file changed (the loader and screens are server-only and client modules) |

## Automated tests

| Test | Contract | Result |
| --- | --- | --- |
| `src/clubhouse/__tests__/hub.test.tsx` (95 cases) | every catalog row of kinds 0 to 5 (CH-10001 to CH-10406), and the hand contracts 100101, 100102, 100410, 100701, 100801 to 100803, 100901, 101201, 101301, 101401, 101402, 101501, 101901, 102001, 102101, 102301 and 102401 | pass: `npx vitest run src/clubhouse/__tests__/hub.test.tsx` exit 0, 95/95; 66 mutations of the page's code, each failing the suite as expected (the whole fix taken out, and single lines), and 25 more for Attach from Documents and Edit an announcement (Clickables gaps 5 and 11), each caught |

| `src/clubhouse/__tests__/hub.test.tsx` (Q-82, Q-83, Q-84 additions, 129/129 cases in the file) | CH-10012, CH-10110, CH-10212, CH-10314, CH-10315, CH-10407 | pass: `npm run test:file -- src/clubhouse/__tests__/hub.test.tsx` exit 0; 45 of 45 mutations of the new code caught (the equivalent survivors are named in the report) |
| `src/test/golf/actions/announcement-attachments.test.ts`, `src/test/golf/actions/travel-class-conflicts.test.ts` | the actions behind Q-82 and Q-84: scope (coach staffed on the team, travelers on its roster, only the chosen asked about), the window in the team's zone, what leaves the server | pass: `npm run test:file -- src/test/golf/actions/announcement-attachments.test.ts src/test/golf/actions/travel-class-conflicts.test.ts` exit 0, 2/2 and 16/16; 3 of 3 and 12 of 13 mutations caught (the survivor is equivalent) |

What the suite forces, beyond the catalog: for each of the ten writes (twelve
cases: a post, a task and a
file each delete separately) it presses the control once and lands, presses it
again with a refusal and
then Retry, and presses it offline; it throws from a reply's write; it loads a
player's and a coach's data
through the loader with a fake database and checks what a player is sent; and it
checks the loading route
inside and outside the shell.

## Visual verification

### Desktop

```text
Viewport:  1280px (preview, /clubhouse-preview/hub and hub-player), logged 2026-09-30 in PROGRESS.md
Reference: design/handoff/Coach - Team Hub.html and Player - Team Hub.html
Result:    matched in the 2026-09-30 browser pass (Updates rows without a link were fixed). Not re-checked after
           this pass's changes, which do not touch layout except the loading skeleton (CH-10405), never seen
           in a browser.
```

### Phone

```text
Viewport:     390px (preview, headless Chromium, the 2026-09-30 pass logged in PROGRESS.md)
Device/shell: not yet on a real iPhone (npm run ios:dev, owner)
Reference:    design/handoff/Coach and Player - Team Hub - Mobile.html
Result:       built to the approved spec and seen at 390 in that pass; the iPhone pass is open
```

## Forced states

| State | Contract | How forced | Observed result |
| --- | --- | --- | --- |
| P010__reply__player__390__failed__evidence__cca081c.png | evidence | cca081c (working-tree evidence) | WebKit iPhone 13; Failurefixture restoredpriorreply; unitandbrowserverify Retry even thoughthiscapturefocusesRSVPlist |
| P010__reply__player__390__pending__after__cca081c.png | after | cca081c (working-tree after) | WebKit iPhone 13; Localfixtureclock heldpending: event-specific Sendingreply feedback, lockedchoices and independentrow available |
| P010__home__coach__390__populated__before__cbc1c0d.png | before | cbc1c0d (working-tree before) | WebKit iPhone 13; Baseline phone Team Hub before page spacing and material repairs |
| P010__home__coach__390__populated__after__cbc1c0d.png | after | cbc1c0d (working-tree after) | WebKit iPhone 13; Layered RSVP cards,16px phone gutters and no duplicate heading before hydration |
| Skeleton | CH-10405 | test (loading route inside and outside the shell) | the Clubhouse skeleton in the shell, Fairway's outside it |
| Empty | CH-10301 to CH-10311, 100410 | tests, `?state=empty` | distinct from a failed read; Updates count |
| Validation | CH-10101 to CH-10108 | tests | message under the field, nothing sent |
| Server failure | CH-10001 to CH-10010, CH-10201 to CH-10209 | tests, `?state=failed`, `?state=failwrites` | toast or notice with its code; text kept |
| Retry | 101401 | tests, twelve cases | the same write again; the tick, tab, sheet, refresh and row follow |
| Offline | 10703, 100701 | tests, one per write | nothing sent; the shell's toast; no blank tab |
| Permission | 100801 to 100803 | tests | no cross-role controls; nothing of a teammate's in a player's data; only invited, still open events offered |
| Server refusal | 100804 | read, not run | reserved: no test forces a refusal |
| Destructive | CH-10501 to CH-10503 | tests | confirm first, warning haptic; the row leaves only when the server has deleted it |
| Optimistic rollback | 101301 | tests, including a write that throws | the tick goes back to the last confirmed answer |

## Accessibility

```text
Keyboard:       the tabs are one stop, moved by the arrows, Home and End; Enter or Space presses a reply (hub.test 102001); Esc
                closes a sheet and focus returns to its opener (hub.test 102001, on the sheet's cancel event).
                (hub.test 102001 presses ArrowRight, End, ArrowLeft and Home). A full keyboard walk at 1280 and 390 is open.
VoiceOver:      not tried on a device.
Focus:          validation does not move focus to the first invalid field (the checklist's rule is not met).
Reduced motion: the shell's; nothing of this page's own.
Contrast:       clubhouse:a11y (axe) has not run for Team Hub; CH-10802 is reserved. It needs the dev server.
Text scaling:   not checked.
```

## Performance

```text
Layout shift:      not measured
Request waterfall: none on the client; the server loader reads in rounds (102101); a player's path is several rounds
Large list:        not measured (announcements read up to the server actions' own limits; Updates shows six)
Animation:         the shell's tokens only
Notes:             first-load JS and LCP (CH-1954) are open
```

## Screenshots

Evidence log. The images stay in `.helm/screenshots/clubhouse/` (never
committed) and travel in the PR description; this table is the committed record
of them. One row per file; the label is the file's basename, named by `npm run
clubhouse:shots -- name` (convention: `.claude/rules/clubhouse.md`). Phase is
before, after, baseline or evidence.

| Label | Phase | Commit | What it shows |
| --- | --- | --- | --- |
| `P010__release-audit__coach__430x844__ready__evidence__8ee4060.png` | evidence | 8ee4060 | release-audit (coach), 430x844px, ready |
| `P010__premium-audit__coach__1280__case-015-webkit-reduce__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 1280px, case-015-webkit-reduce; /clubhouse-preview/hub; synthetic preview |
| `P010__premium-audit__coach__1280__case-109-chromium-normal__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 1280px, case-109-chromium-normal; /clubhouse-preview/hub; synthetic preview |
| `P010__premium-audit__coach__390__case-015-webkit-reduce__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 390px, case-015-webkit-reduce; /clubhouse-preview/hub; synthetic preview |
| `P010__premium-audit__coach__390__case-109-chromium-normal__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 390px, case-109-chromium-normal; /clubhouse-preview/hub; synthetic preview |
| `P010__page__coach__1280x948__default__after__77e553a.png` | after | 77e553a | page (coach), 1280x948px, default |
| `P010__page__coach__390x792__default__after__77e553a.png` | after | 77e553a | page (coach), 390x792px, default |
| `P010__page__player__1280x948__default__after__77e553a.png` | after | 77e553a | page (player), 1280x948px, default |
| `P010__page__player__390x792__default__after__77e553a.png` | after | 77e553a | page (player), 390x792px, default |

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

- Hub test file: **144/144 passed**, one unit-dom worker. Deferred writes cover
  per-event/per-task pending state, independent rows, blocked duplicate/opposite
  actions, refusal rollback, acknowledgment Retry/continuation and a task loaded
  completed then reopened before a refused completion. Five follow-up
  regressions cover pending task/reply tab return, acknowledgment shared across
  Home and Announcements, a retained Retry silently blocked by the remounted
  event gate, and stale acknowledgment Retry refusal after a later success.
  Final run: exit 0, 37.46 s. Scoped ESLint for the two Hub components and test
  file passed; full type/build verification is recorded by the integrating
  agent.
- WebKit fixture clock held the pending reply for capture: its group was busy
  with all three choices disabled, another event remained enabled, two
  independent pending writes coexisted, and both settled with zero pending
  indicators. The failure fixture restored the prior reply, enabled its choices
  and exposed Retry; document overflow remained zero.
- Fixture actions do not touch production. These checks do not establish
  intended-user discoverability, physical iPhone performance or durable
  live-data outcomes.

## Historical verification gaps

- The iPhone pass through `npm run ios:dev`, and a browser pass with a real
  coach and a real player account
  (owner or merge pass).
- `clubhouse:a11y` for Team Hub and its states, at 1280 and 390.
- Every write and every failure against a live session; the loading skeleton in
  a browser.
- The toast's Retry inside a real modal dialog: the tests run the shell's
  dialog-hosted toast (CH-1812)
  in jsdom, which has no top layer.
- Found and not fixed (see the report to the parent): a second reply tapped
  while the first is saving is ignored without a message (`useAction` keeps one
  busy flag per action); validation does not move focus.
- Fixed since (source and tests, 2026-10-17): a failed roster read is told on
  the page for a coach (CH-10208, "The team list didn’t load", with Try again;
  named in the page notice when another read failed too), and each picker shows
  the same notice instead of an empty list; a trip's travelers read as unknown,
  not "0", and Plan a trip never says "0 of 0" (hub.test › CH-10208). Upload and
  delete do check for a coach: `uploadGolfDocument` at
  `src/app/golf/actions/documents.ts:1270-1272`, `deleteGolfDocument` through
  `deleteDocumentImpl` at `documents.ts:631-632` (100804 stays reserved: no test
  forces a refusal from Team Hub). The tablist has arrow keys, Home and End
  (102001).
- Q-70 and Q-71 are open owner questions; the page is built on their
  recommendations.

WebKit follow-up holds two fixture writes unresolved, switches the task through
Announcements/Home and the event through Travel/Home, then verifies both keep
pending feedback and disabled controls. Releasing both writes settles the
pending states; document overflow remains zero at 390px. The initial local
row-gate implementation reproduced loss of pending state on return; the
Hub-lifetime gate fixes it. This does not establish cross-route idempotency.

## Premium audit matrix — 2026-10-06

20 synthetic captures are recorded for this page family. The table above
keeps representative viewport/browser evidence; the complete state/opener
ledger and review limitations are in the
[premium audit](../../PREMIUM_AUDIT.md) and its machine evidence file.
Captured states are not all visually approved.

## Redesign — 2026-10-21

Chromium (headless) against the dev preview (`/clubhouse-preview/hub` and
`hub-player`, every `?tab=`) at 1440, 1100 and 390, light and dark: the strip,
the Home band, the dark lead post, the dark travel pass, the task board and
the player's Tasks tab were looked at after the change. Contrast was measured
with a script (ivory on the green 11.0:1, muted on-green 6.2:1, amber on the
workspace 5.2:1, strong rule 1.82:1). The loading
skeleton was compared with the loaded page (head height and where the tabs
start) at 1440, 1100 and 390 for both roles: within 1px. WebKit is the
nightly's; this pass did not run it. The screenshots are attached to the pull
request thread.

## Home widgets — 2026-10-21

Chromium (headless) against the dev preview at 1440, 1100 and 390, light and
dark, populated, empty and failed, both roles: the trip tile and its pager, the
week (day picked by press and by arrow keys), Waiting on (sorted, a row
opened), the post discs, the tasks tile, the queue and files. WebKit was not
run in this pass. Screenshots are in the pull request thread.
