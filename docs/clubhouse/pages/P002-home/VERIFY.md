# P002 — Home: verification

> The pictures this page names left the repo on December 22, 2026.
> On Nick's Mac: `~/helm-archive/design-screenshots/`, at the same path.
> In the repo's history: `git show fd5605c0a:<path>`.

<!-- clubhouse:release-audit:start -->
## 2026-10-06 — Smoothness repair

LatestRound passes the reduced preference through chSwap, eliminating the
retained fade when motion is disabled.

See [repair evidence](../../SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## Current release evidence — 2026-10-06

Coach/player Home, latest-round expansion, round sheet and partial-data cards.

Check loading-to-content geometry, long names, team-timezone day labels and
latest-round expansion under reduced motion.

Fresh WebKit 26.6: `/clubhouse-preview/home` at
375, 430 and 1280px; zero Axe A/AA violations and no horizontal document
overflow in these three fixture renders. The 430px full-page screenshot
was inspected and recorded below. This does not exercise every popup.
Clubhouse runtime suites: 117 files / 3,092 tests pass on this branch.
External action suites listed in WIRING are outside that count.

Additional WebKit base check: 320px also fits without horizontal overflow
and reports zero Axe violations. The state/opener inventory completes 10
cases for this page at applicable 1280/390px widths with zero Axe
violations or document overflow.

Current browser/test results: [all-page
audit](../../ALL_PAGE_AUDIT.md#p002-home). Current status remains partial.
Physical Safari/iPhone, VoiceOver and durable authenticated writes remain
separate acceptance checks. Earlier verification status and gap sections below
are historical observations; use the current audit for release scope.
<!-- clubhouse:release-audit:end -->

Only what was observed. Gates are in `docs/clubhouse/PROGRESS.md`; the per-gate
checklist is `docs/clubhouse/screens/home.md`.

## Historical verification status

```text
Status:     partial
Commit/PR:  codex/clubhouse-design-fidelity (repair pass)
Date:       2026-10-01
```

October 1 repair checks: player Home in WebKit at 390x664 has the restored
layered surfaces, compact mark and date-only all-day event card. Data
regressions cover timezone-stable all-day dates, inclusive multi-day overlap,
1,001-event pagination and neutral strokes-gained summaries. The data/read-depth
and Home suites pass (80 tests); player Home and auth/message tests are recorded
with the combined pass in PROGRESS.md. No real customer data fixture was
modified.

## Static checks

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run -s typecheck:fast` | exit 0 (2026-09-30, after the page docs, the timezone fix and the countdown fix) |
| Lint | `npx eslint` on the four files changed (`home.test.tsx`, `player-home.test.tsx`, `data/home.ts`, `screens/home/Countdown.tsx`) | exit 0 |
| Doctrine scan | `checkSource` from `scripts/clubhouse/check.mjs` on `data/home.ts` and `Countdown.tsx` | no findings |
| Contract check | `checkRegistry` from `scripts/clubhouse/registry.mjs`, with the 18 new Bridge IDs merged in memory | clean for P002 (CONTRACT.md lists every P002 ID under its category, all 25 categories answered, every action's Bridge value exists) |
| Clubhouse check | `npm run -s clubhouse:check` | not run by this pass (the merge pass runs it, with `registry.mjs sync`) |
| Build | `npm run build` | not run: no `'use server'` surface changed |

## Automated tests

| Test | Contract | Result |
| --- | --- | --- |
| `src/clubhouse/__tests__/home.test.tsx` (55 cases: the real dashboard page for both roles, Coach Home, the coach loader, the phone) | every catalog row of kinds 0 to 5 for Coach Home; 20101, 20103, 20301, 20618, 20801, 20802, 20806, 21402, 21703, 21901, 22101, 22301, 22401 | pass (90/90 with `player-home.test.tsx`, 2026-09-30) |
| `src/clubhouse/__tests__/player-home.test.tsx` (35 cases: Player Home desktop and phone, its loader, the countdown) | CH-2201, CH-2202, CH-2215 to CH-2217, CH-2301, CH-2309 to CH-2313; 20102, 20103, 20301, 20803 to 20806, 21703, 21807, 21901, 22101, 22301 | pass |
| `src/clubhouse/__tests__/logic.test.ts` | the derived copy (`model.ts`: the brief, agenda details, quiet days) | not run by this pass |
| `src/clubhouse/__tests__/shell.test.tsx` | the shell contracts this page inherits (10704 and the rest) | not run by this pass |

Mutation checks (2026-09-30): 57 breakages, one at a time, across 12 Home source
files and the test file (the route's role and flag branches, redirects, team
source, no-team reads, the swallowed membership error; the timezone fix and its
log; each loader's logging and flags; a roster read, another player's rounds and
named invitees in the player's loader; the creator and fallback of the coach
lookup and the `?user=` link; the other role's controls on each Home; each
haptic; the countdown's plural, hidden digits and interval; the phone's clock;
the phone and desktop switches; each breadcrumb and crash surface; each link).
Every one made the test that guards it fail, and each file was put back byte for
byte. Not mutation-checked: the shared `RefreshNotice`, `SectionBoundary` and
`InlineNotice` behind 21402 (another page's tests use them, so they were not
broken), the Bridge half of 22401 (it reads `bridge-contracts.json`, which this
pass does not edit; the same logic was run against the merged IDs), and the
Scoring window's tick (`Segmented`, shared).

## Visual verification

### Desktop

```text
Viewport:  924, 1280 and 1400px (preview) for Coach Home
Reference: design/handoff/screenshots/home-01-top and home-02-leaderboard (v1); Coach - Home.html (v2, same screen)
Result:    Coach Home matched, logged 2026-09-29 in PROGRESS.md (fidelity pass at 1280px). Player Home
           (Player - Home.html) has not been compared in a browser.
```

### Phone

```text
Viewport:     390 × 844 (preview)
Device/shell: not yet on a real iPhone (npm run ios:dev, owner)
Reference:    design/handoff/Coach - Home - Mobile.html; Player - Home - Mobile.html
Result:       both built to the approved specs and driven by tests at the phone width; not yet compared in a
              browser at 390 or 430, and the iPhone pass is open
```

## Forced states

| State | Contract | How forced | Observed result |
| --- | --- | --- | --- |
| Skeleton | 20201 | test (CH-2401), `/clubhouse-preview/home?state=loading` | busy, shaped like Coach Home |
| Empty | 20401 to 20413 | tests, `?state=empty` and `?state=noevents` | distinct from a failed read; the first-run page refuses while any section failed |
| Server failure | 20601 to 20618 | tests, `?state=failed` | a notice with Try again in the section, never an empty state; the rest of Home stays |
| Loader failure | 22101 | tests, every read failing at once, then the rounds, then the holes, the round cache, the benchmarks and the coaches | the page loads, each section flags itself, each read is logged |
| Offline | 10704 | test | Try again says so and asks nothing |
| Permission | 20801 to 20806 | tests on the real page and on each Home | the right Home for the role and flag; the session's team; no team reads nothing; a failed membership read throws; a player's payload holds no teammate name or id; the other role's controls absent |
| Retry | 21402 | tests | Try again calls `router.refresh`; a crashed section draws itself again without asking the server |
| Crash | 20605 to 20607, 20612 to 20614, 20617 | tests | contained in the section, reported at high severity under its surface |
| Bad timezone | 20618 | test (failed before the fix) | Eastern, logged, Home opens |

Validation, destructive, optimistic rollback and offline saves do not exist on
Home (CONTRACT.md 05, 11, 13, 09). Not forced against a live session: any of the
above. A state never observed is not verified
(08_CI_PROGRESS_AND_VERIFICATION.md).

## Accessibility

```text
Keyboard:       N opens a new event and not while typing (home.test 21801, 21702); Tab reach and the full walk
                at 1280 and 390 are open.
VoiceOver:      not tried on a device. The countdown is a timer with a name, digits hidden (player-home.test 21807).
Focus:          the phone scorecard is a named focusable region (CH-2806, preview and a11y scan only).
Reduced motion: paging fades instead of sliding (CH-2601, preview only, not tested); the press and the first-paint
                reveal are the shell's (P001).
Contrast:       clubhouse:a11y (axe) not run for this pass.
Text scaling:   not checked.
Known:          a leaderboard row is an anchor with role row (CH-2803), which keeps the table readable and hides that
                it is a link from a screen reader; not tried with one.
```

## Performance

```text
Layout shift:      not measured
Request waterfall: none from the browser (nothing under screens/home fetches). The server reads in waves: Coach Home
                   timezone, then roster, team chat and week together, then rounds, then holes; Player Home timezone,
                   then week, rounds, player and team together, then holes, round cache, benchmarks and coach together.
Large list:        the leaderboard draws the whole roster; not measured
Animation:         v2 tokens only
Notes:             first-load JS and LCP are open (CH-1954)
```

## Screenshots

Evidence log. The images stay in `.helm/screenshots/clubhouse/` (never
committed) and travel in the PR description; this table is the committed record
of them. One row per file; the label is the file's basename, named by `npm run
clubhouse:shots -- name` (convention: `.claude/rules/clubhouse.md`). Phase is
before, after, baseline or evidence.

| Label | Phase | Commit | What it shows |
| --- | --- | --- | --- |
| `P002__dashboard__coach__1440__default__after__4e01c43.png` | after | 4e01c43 | dashboard (coach), 1440px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__1440__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (coach), 1440px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__1440__default__before__f724065.png` | before | f724065 | dashboard (coach), 1440px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__375__default__after__4e01c43.png` | after | 4e01c43 | dashboard (coach), 375px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__375__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (coach), 375px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__375__default__before__f724065.png` | before | f724065 | dashboard (coach), 375px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__390__default__after__4e01c43.png` | after | 4e01c43 | dashboard (coach), 390px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__390__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (coach), 390px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__390__default__before__f724065.png` | before | f724065 | dashboard (coach), 390px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__430__default__after__4e01c43.png` | after | 4e01c43 | dashboard (coach), 430px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__430__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (coach), 430px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__430__default__before__f724065.png` | before | f724065 | dashboard (coach), 430px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__player__1440__default__after__4e01c43.png` | after | 4e01c43 | dashboard (player), 1440px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__1440__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (player), 1440px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__1440__default__before__f724065.png` | before | f724065 | dashboard (player), 1440px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__375__default__after__4e01c43.png` | after | 4e01c43 | dashboard (player), 375px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__375__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (player), 375px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__375__default__before__f724065.png` | before | f724065 | dashboard (player), 375px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__390__default__after__4e01c43.png` | after | 4e01c43 | dashboard (player), 390px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__390__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (player), 390px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__390__default__before__f724065.png` | before | f724065 | dashboard (player), 390px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__430__default__after__4e01c43.png` | after | 4e01c43 | dashboard (player), 430px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__430__default__baseline__ee5976d.png` | baseline | ee5976d | dashboard (player), 430px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__430__default__before__f724065.png` | before | f724065 | dashboard (player), 430px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__coach__1440__default__after__d4367ee.png` | after | d4367ee | dashboard (coach), 1440px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__1440__default__before__d3a6483.png` | before | d3a6483 | dashboard (coach), 1440px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__390__default__after__d4367ee.png` | after | d4367ee | dashboard (coach), 390px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__coach__390__default__before__d3a6483.png` | before | d3a6483 | dashboard (coach), 390px, default; /clubhouse-preview/home, synthetic preview fixture |
| `P002__dashboard__player__1440__default__after__d4367ee.png` | after | d4367ee | dashboard (player), 1440px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__1440__default__before__d3a6483.png` | before | d3a6483 | dashboard (player), 1440px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__390__default__after__d4367ee.png` | after | d4367ee | dashboard (player), 390px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__dashboard__player__390__default__before__d3a6483.png` | before | d3a6483 | dashboard (player), 390px, default; /clubhouse-preview/home-player, synthetic preview fixture |
| `P002__home__player__390x664__ready__before__cbc1c0d.png` | before | `cbc1c0d` | Before: tiny team wordmark and flat/darker surface treatment. |
| `P002__home__player__390x664__ready__after__cbc1c0d.png` | after | `cbc1c0d` | After: compact brand medallion, lit cards and roomier timed wells. |
| `P002__release-audit__coach__430x844__ready__evidence__8ee4060.png` | evidence | 8ee4060 | release-audit (coach), 430x844px, ready |
| `P002__latest-round__player__1280x844__reduced-motion__before__ee0bab8.png` | before | ee0bab8 | latest-round (player), 1280x844px, reduced-motion |
| `P002__latest-round__player__1280x844__reduced-motion__after__ee0bab8.png` | after | ee0bab8 | latest-round (player), 1280x844px, reduced-motion |
| `P002__cards__coach__390x844__popup-audit__after__43a146a.png` | after | 43a146a | cards (coach), 390x844px, popup-audit; local synthetic preview; 43a146a plus working-tree popup and depth repairs |
| `P002__cards__coach__390x844__popup-audit__before__43a146a.png` | before | 43a146a | cards (coach), 390x844px, popup-audit; local synthetic preview; 43a146a baseline |
| `P002__premium-audit__coach__1280__case-001-webkit-reduce__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 1280px, case-001-webkit-reduce; /clubhouse-preview/home; synthetic preview |
| `P002__premium-audit__coach__1280__case-005-chromium-normal__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 1280px, case-005-chromium-normal; /clubhouse-preview/home; synthetic preview |
| `P002__premium-audit__coach__390__case-001-webkit-reduce__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 390px, case-001-webkit-reduce; /clubhouse-preview/home; synthetic preview |
| `P002__premium-audit__coach__390__case-005-chromium-normal__evidence__648b8d9.png` | evidence | 648b8d9 | premium-audit (coach), 390px, case-005-chromium-normal; /clubhouse-preview/home; synthetic preview |
| `P002__page__coach__1280x948__default__after__77e553a.png` | after | 77e553a | page (coach), 1280x948px, default |
| `P002__page__coach__390x792__default__after__77e553a.png` | after | 77e553a | page (coach), 390x792px, default |
| `P002__page__player__1280x948__default__after__77e553a.png` | after | 77e553a | page (player), 1280x948px, default |
| `P002__page__player__390x792__default__after__77e553a.png` | after | 77e553a | page (player), 390x792px, default |
| `P002__team-form__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | team-form (coach), 1440px, default, before: team form change tones and words; /clubhouse-preview/home; synthetic preview, captured in the cloud container (Chromium) |
| `P002__team-form__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | team-form (coach), 1440px, default, after: team form change tones and words; /clubhouse-preview/home; synthetic preview, captured in the cloud container (Chromium) |
| `P002__leaderboard__coach__1440__default__before__2b3c6f5.png` | before | 2b3c6f5 | leaderboard (coach), 1440px, default, before: leaderboard form words and form lines; /clubhouse-preview/home; synthetic preview, captured in the cloud container (Chromium) |
| `P002__leaderboard__coach__1440__default__after__2b3c6f5.png` | after | 2b3c6f5 | leaderboard (coach), 1440px, default, after: leaderboard form words and form lines; /clubhouse-preview/home; synthetic preview, captured in the cloud container (Chromium) |
| `P002__team-form__coach__390__default__before__2b3c6f5.png` | before | 2b3c6f5 | team-form (coach), 390px, default, before: phone team form change tones and words; /clubhouse-preview/home; synthetic preview, captured in the cloud container (Chromium) |
| `P002__team-form__coach__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | team-form (coach), 390px, default, after: phone team form change tones and words; /clubhouse-preview/home; synthetic preview, captured in the cloud container (Chromium) |
| `P002__player-scoring__player__390__default__after__2b3c6f5.png` | after | 2b3c6f5 | player-scoring (player), 390px, default, after: player home scoring caption; /clubhouse-preview/home-player; synthetic preview, captured in the cloud container (Chromium) |
| `P002__your-game__player__1440__default__after__032778b.png` | after | 032778b | your-game (player), 1440px, default; synthetic-preview |
| `P002__your-game__player__1440__default__before__032778b.png` | before | 032778b | your-game (player), 1440px, default; synthetic-preview |
| `P002__your-game__player__402__default__after__032778b.png` | after | 032778b | your-game (player), 402px, default; synthetic-preview |
| `P002__your-game__player__402__default__before__032778b.png` | before | 032778b | your-game (player), 402px, default; synthetic-preview |

## Historical verification gaps

- The iPhone pass through `npm run ios:dev` (owner), and a browser pass at 1280,
  390 and 430 with a real coach and a real player account.
- Forced failures against a live session; `clubhouse:a11y` and a full keyboard
  walk; LCP and layout shift.
- Answered read-only on 2026-10-17 (`pg_policies` on the production project,
  matching `supabase/migrations/20260527000000_prod_public_baseline.sql:19070`):
  yes, a player can read other players' replies.
  `golf_event_attendance_select_team` allows SELECT on every row of an event
  whose team the reader coaches or plays on (`is_golf_team_coach(e.team_id) OR
  is_golf_team_player(e.team_id)`), with no `player_id` condition, so a player's
  own session can read each teammate's `player_id` and `status` on every team
  event, invited or not. Player Home draws only counts from those rows (going,
  "N of M confirmed") and no names (20804); the exposure is at the API, not on
  the page. Not changed here: a policy decision for the owner.
- Fixed since (source and tests, 2026-10-17): the day labels and a page left
  open past midnight. "Today", "Tomorrow" and the weekday compare both dates on
  the team's clock (`whenLabel`, since 2026-10-02; home-day-rollover.test
  20301), and both Homes read the page again when the team-local date turns
  (`useHomeDayRollover`: at the team's midnight, and on visibilitychange, focus
  and pageshow; home-day-rollover.test). The phone skeleton is phone-shaped and
  in the reader's role since 2026-10-08 (`SkeletonPhoneHero`); the desktop
  skeleton is still the coach's shape for both roles.
- Not fixed, found in this pass: the desktop Up next in the player's week and
  the pagers leave no breadcrumb. The coach lookup behind Message coach sets no
  order on `golf_coaches`, so when the team's creating coach has no account,
  which other coach is named is not fixed (rare: `created_by` matches on the
  live teams). The first-run Invite players button (primary) gives the light
  tap, which no contract lists by name; the rule is in CONTRACT.md 17 (only
  primary buttons tap).
- Fixed 2026-09-30: a stored team timezone that is not a real zone threw in
  `homeClock` and failed the whole page; it now reads as Eastern and is logged
  (20618, the test failed before the fix). The player's countdown was named
  "Starts in 1 days"; it now says "1 day" (21807, the expected string in the
  test changed on purpose).
- `npm run knowledge:map` maps none of Home's files to a feature, so no feature
  doc names this page.

## Repair verification — 2026-10-06

Shared motion and thread regressions pass within the 3,100-test Clubhouse/
appearance run; full typecheck and mapped travel checks pass. See the global
[repair acceptance](../../SMOOTHNESS_AUDIT.md#repair-acceptance--2026-10-06)
for timing, screenshots and the physical-device limits.

## Premium audit matrix — 2026-10-06

12 synthetic captures are recorded for this page family. The table above
keeps representative viewport/browser evidence; the complete state/opener
ledger and review limitations are in the
[premium audit](../../PREMIUM_AUDIT.md) and its machine evidence file.
Captured states are not all visually approved.
