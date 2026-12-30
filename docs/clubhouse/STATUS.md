# Clubhouse status: the single source of truth

Updated 2026-12-30 ("Current state" only) against `main` `136aa236c` and
GitHub's record of production deployments. Read this page first. If
another Clubhouse doc disagrees with
it on current state, this page wins. The orientation map (timeline, code map,
design system, audits, known issues by tab) is
[ORIENTATION.md](ORIENTATION.md). What is left, and who has it:
[QUEUE.md](QUEUE.md) and the GitHub issues labelled `clubhouse`. `PROGRESS.md`
keeps the October build history.

## Current state (2026-12-30)

- **Clubhouse is the only coach and player UI for every team** and has been
  since 2026-11-15. Fairway was deleted in #2527; the tag
  `archive/fairway-2026-11-15` (`0d73e96a65`) keeps every deleted file.
- **Production** serves `main` `374272ae` (#3299), built 2026-12-23 23:08
  Eastern (2026-12-24 04:08 UTC), as Vercel's deployment list shows it. GitHub's
  own deployment record stops at an earlier build, so read Vercel. The live site
  itself was not opened for this update.
- **`main` `136aa236c` is 15 commits ahead of production**, among them posted
  hole correction (#3213, #3303), the Practice fixes (#3285), the Roster,
  Recruiting and Messages polish (#3231) and the TestFlight fixes to Ask
  (#3219). None of it is deployed.
- **No Clubhouse flags remain.** `golf_clubhouse_ui`, the front door flag and
  the `HELM_CLUBHOUSE_TEAMS` allowlist went with #2527; the CoachHelm v2 flags
  went on 2026-12-10 (#2831, #2834). Rollback is promoting the previous
  production deployment (`docs/setup/DEPLOY.md`) or reverting the change.
- **Design direction (2026-12-30):** finish the redesign on
  `agent/golfhelm-premium-ui`: forest green and brass, a premium collegiate
  clubhouse, with desktop designed for desktop. It is not merged. The design
  guide below applies to it too: colors stay the same on every screen. Earlier
  directions are history where they conflict. The owner's 2026-12-09
  "readable first" direction (text on surfaces and cards, 7:1 phone body text)
  shipped in #2827 on 2026-12-10, with the overnight audit
  [CLUBHOUSE_AUDIT_2026-12-10.md](CLUBHOUSE_AUDIT_2026-12-10.md). The
  owner-approved Option F (2026-11-21) keeps green card heads on CoachHelm.
- **Design guide** (2026-12-30): [DESIGN_GUIDE.md](../design/DESIGN_GUIDE.md)
  replaces the design laws and banned list. How the code behaves is in
  [BUILD_NOTES.md](BUILD_NOTES.md).
- **Open pull requests touching Clubhouse:** listed by screen in
  [QUEUE.md](QUEUE.md).
- **Not built:** N-10 Documents, four Tournaments review screens (their engines
  are not written), Lift.
- **Never checked on a real iPhone:** no audit since October has closed the
  device tier, and the 2026-12-10 audit did not read Sentry.
- **Known open problems** are filed as GitHub issues under the tracking issue
  linked from ORIENTATION.md "Known issues", one issue per problem, in the
  format of `docs/operations/ISSUE_STANDARD.md`.

## Go-live state (2026-11-14): Clubhouse is the only UI

History: kept as written on 2026-11-15. The retirement change it mentions
landed (#2527) and the flags it names are gone.

- The owner decided on 2026-11-14: "No allowlist, complete replacement of
  fairway". Clubhouse is the only coach and player UI, for every team.
- **Production is live on Clubhouse for every team.** Since 2026-11-15 01:44Z
  deployment `dpl_zR7tzunviRbdW5WBTzD2BUMPbqPA` serves `main` `5d1f73de8d`
  (#2522 and #2524), verified with `npm run release:status -- --strict`.
  `HELM_CLUBHOUSE_TEAMS` is `*` in Vercel Production, so every team gets
  Clubhouse, and the front door is on. 24 held migrations were applied to
  production before that deploy; `supabase/migrations/HELD.md` (#2526) records
  them.
- **The retirement change** (`agent/retire-fairway`, below) lands after that
  deploy has been watched; it deletes Fairway and the switches.
- **Rollback until the retirement change lands:** turn `golf_clubhouse_ui`
  off for production in `config/feature-flags.yml`, run
  `npm run flags:generate` and deploy, or set `HELM_CLUBHOUSE_TEAMS` to an
  unused team id and deploy. Promoting
  `dpl_CeADrBdMKv2MkZMhfJRxRv6CBYAc` (2026-10-21, `d0f467a73`) is no longer
  clean: the team-channel migrations (`20261110090200` to `20261110090500`)
  were applied on 2026-11-15.
- Fairway's coach and player screens are deleted: `FairwayDashboardShell`,
  `src/components/fairway/pages/**`, the Fairway-only `src/components/golf/**`
  (BaseballHelm's calendar and document previews stay) and the Fairway branch
  of every dashboard page, layout and loading boundary. The old entrance pages
  are deleted too; `/golf/forgot-password` stays for a signed-in visitor
  (CH-15920).
- `golf_clubhouse_ui`, `golf_clubhouse_front_door` and the
  `HELM_CLUBHOUSE_TEAMS` allowlist (with its `check-required-env` rule) are
  removed. `isClubhouseFor` is a role check that still tags `ui:clubhouse`, so
  the monitoring below keeps working. The `HELM_CLUBHOUSE_TEAMS` value in the
  Vercel environment is no longer read and can be deleted.
- Old addresses: tasks, announcements, documents and travel go to their Team
  Hub tabs, `my-qualifiers` to Qualifiers and `rounds/[id]/review` to the
  round, all as `next.config.mjs` redirects. Addresses whose target depends on
  the role keep their layout redirect (`src/clubhouse/routes/alias.ts`).
- The service worker (`public/sw.js`) is registered from the Clubhouse session
  (`shell/OfflineSync.tsx`), and its Background Sync message runs a sync pass.
  Only Fairway's offline provider registered it before.
- Nine Fairway-only features are retired; see "Retired by the owner
  (2026-11-14)" below.
- Rollback after the retirement change lands: there is no flag. Promote the
  production deployment before it (`docs/setup/DEPLOY.md`) or revert the change
  and deploy.
- **Fairway is archived, not lost:** the tag `archive/fairway-2026-11-15`
  points at `0d73e96a65`, the `main` this change starts from, and holds every
  file it deletes. `git show archive/fairway-2026-11-15:<path>` reads one;
  `git checkout archive/fairway-2026-11-15 -- <path>` brings one back.
- **Season Standing is live (2026-11-18):** `20261118030000` (the countable-round
  helpers alone) and `20261024151000` were applied on the owner's yes, and the
  season table was filled. The 5-minute standings cron now refreshes it; the
  rest of the OD-01 chain stays held.
- **Attendance privacy is done:** `20261017102000` was applied in production
  on 2026-11-15, and #2526 removed `attendance-counts-rpc` and its Sentry
  ignore.

The "turn it on", "turn-on criteria" and allowlist rollback sections below are
history.

## Retired by the owner (2026-11-14)

These Fairway-only features are not in Clubhouse and are not coming back. The
data stays in the tables and the screens are gone. Production usage was
verified by SQL on 2026-11-14: zero rows from any real team; the only rows are
"Guilford College Men's Golf (Test Copy)" and Demo University.

| Retired feature | What happens to the data |
| --- | --- |
| Travel expenses, budgets and receipts | Kept in its tables; no screen |
| Document version history | Kept in its tables; no screen |
| Task templates and reminders | Kept in its tables; no screen |
| Adding a second team | Kept in its tables; no screen |
| The stored round-review narrative and annotations | Kept in its tables; no screen |
| The calendar conflict center and scheduling | Kept in its tables; no screen |
| Per-player attendance notes and bulk check-in | Kept in its tables; no screen |
| Logging a focus-area practice session, and rating or acknowledging an insight | Kept in its tables; no screen |
| Signal triage | Kept in its tables; no screen |

## Earlier state (2026-11-07)

- The 13 redesign flags are retired (the redesign is the only version); the
  eight CoachHelm and
  practice flags too ([change note](changes/2026-11-07-coachhelm-flags.md)).
- `golf_clubhouse_ui` is gated by `HELM_CLUBHOUSE_TEAMS`; the front door
  (`golf_clubhouse_front_door`) is on.
- Tournaments stays as `main` has it (owner hold).
- Production still serves the Oct 21 code (`d0f467a73`); nothing here is deployed.
- Vercel Preview and Development read the second Supabase project (refreshed
  from production on 2026-11-07).

The sections below are history unless they say otherwise.

## Release plan: owner decisions (2026-10-28)

The owner settled the open release calls on 2026-10-28 ("Go with your
calls"). Plan only: nothing is deployed, no migration is applied and no flag
is flipped until the owner says so. This section replaces the cut and order
calls in the 2026-10-23 plan below.

- **Where things stand.** Production serves `d0f467a73` (Vercel
  `dpl_CeADrBdMKv2MkZMhfJRxRv6CBYAc`, 2026-10-21), flag off. `main`
  (`fced1c07e`, after the must-fixes #2381 to #2386, the visual pass #2389
  to #2396 and the polish pass #2388) is 100 commits ahead. The production
  ledger's newest row is `20261025080000` (21 Clubhouse migrations applied
  2026-10-25/26 by #2375 and #2376; the Oct 21 app never calls them). The
  two flag-gated bugs found in the #2368 review (Seen by kept the last
  chat's read marks; the qualifier's crossed-out time was ivory on paper)
  are fixed on `main`.
- **1. First deploy: all of `main`, Clubhouse off.** It becomes the
  rollback point; the Oct 21 deployment stays a rollback candidate too.
  Before it goes out, `main` must be green on CI and Ask's two whole-team
  tools go behind `golf_clubhouse_ui` (owner decision; today they are not
  behind any flag). Changes every team gets with the flag off: shot-chain
  relinking after round edits (#2346), the calendar feed's change lines
  (fixed in #2386), the `error_logs` retention query (#2349), the
  release-status check (#2360), the 5-minute `standing-refresh-dirty` cron
  (#2368), and preview links that write to the production database (from
  the 2026-10-27 wiring review). Watch round edits and the calendar feeds
  for a day after it ships.
- **2. Canary allowlist.** `HELM_CLUBHOUSE_TEAMS` holds Demo University
  Golf's id alone (`6ecdd1a6-63fe-4beb-b094-00118f334163`, no trailing
  comma: a value with no id means every team) for the owner's iPhone and
  Mac pass. Then the owner's real team for a full weekday, then everyone.
  The real team's id is the owner's to give on the day.
- **3. Held migrations, one at a time, after the first deploy.** First
  `20261027100000` (tournament rename and round course change pass the
  round guard; the bug is in functions already applied and goes live with
  this deploy). Then `20261001000000` (Q-120), then `20261017102000`
  (attendance privacy, with its app change; done: applied in production
  2026-11-15, the shim and its Sentry ignore removed in #2526), then
  `20261023130000` (anon surface grants). The rest of HELD.md's Tier 1
  follows in its order. On a separate day after the flip, the ones that move
  numbers: `20261017110000` (null putts), `20260930150000` and
  `20261023170000` (strokes gained), the OD-01 chain
  (`20261024151000`, Standing by season, was applied on its own on
  2026-11-18). `20261025060000` (course page index) and `20261025070400`
  (pg_cron variant) were retired as OBSOLETE on 2026-11-27: the course read
  measured about 5 ms, and the Vercel cron is the scheduler. HELD.md stays the authority for prerequisites.
- **Scoring and data rules (owner, 2026-10-28).** A provisional DQ is
  dropped from the team score as well as the desk. The server decides
  qualifier tie order once, so both apps and Confirm agree. Settings shows
  Handicap index only, matching Home. Players see practice reviews a coach
  marks visible to them. The 20 old round titles are not backfilled (the
  next rename fixes each). CoachHelm keeps its strict evidence rule. The
  course page's phone hole map is three rows of six with 56 px taps.
- **Then the flip.** Refresh #2343 onto `main` on the day and merge it
  only on the owner's word.

## Production polish pass (2026-10-27)

A page-by-page pass over all 16 pages, phone (390, 375 where it mattered) and
desktop (1280), light and dark, in WebKit: about 470 preview states, the
front door's 22 states, and the signed-in routes on the local stack. Fixes and
evidence are in each page's `changes/2026-10-27-*.md` (branch
`agent/clubhouse-polish`). State on 2026-10-27:

- **Production** serves `d0f467a73` (2026-10-21); `origin/main` has moved on
  since (`npm run release:status` gives the current gap). Nothing was deployed
  by this pass.
- **Visual pass.** The visual pass (#2389 to #2396, 2026-10-28) landed first.
  Where both touched the same spot, its version stands and this pass's copy
  was dropped.
- **Migrations:** the integration pass's "all held" is out of date. #2375 and
  #2376 applied 21 Clubhouse migrations to production on 2026-10-25/26; the
  ledger's newest row is `20261025080000`. About 25 repo migrations are still
  unapplied (`supabase/migrations/HELD.md` is the list), among them
  `20261001000000` (Q-120), `20261017102000` (attendance), `20261023152000`
  (round save) and `20261024151000` (standing); #2381 adds one more. The code
  reads around each missing one.
- **Flags:** `golf_clubhouse_ui` is off in production. Turning Clubhouse on
  is the owner's call. Tournaments was turned on in production and its
  `golf_tournaments_v1` flag was removed 2026-12-10: it is always on.
- **Found, not changed (follow-up):** `.ch-root p` and `.ch-root h1..h3`
  (`styles/base.css`) outrank every one-class rule, so about 100 page rules
  that give a `p` or a heading a margin never apply. Pages were reviewed as
  they render today; turning those margins on is its own change with its own
  before and after shots.

## Integration pass (2026-10-25)

The integration branch batches Tournaments (#2369), calendar tournaments
(#2370), live rounds (#2372), class awareness (#2371), round-save performance
(#2347), prediction columns (#2348), unused admin telemetry (#2352), SG lie
pricing (#2353), release notes (#2342), and the unmerged Phase 3 page push,
streaming reads and native Reduce Transparency bridge.

It preserves the newer A+ work already on main. The two release bugs listed
below are fixed here: changing conversations drops the previous chat’s read
receipts immediately and rejects its late channel events; the qualifier’s
crossed-out old time uses ink on its paper surface. Live rounds’ See all
catalog code is CH-16606, distinct from Tournaments’ CH-16601 motion code.

All migrations remain held. Production flags remain off. This is a merge
pass, not a production release. The canary PR #2343 stays held for the
owner’s release sequence. Device, native build, production migration and
release evidence remains separate from local and CI verification.

## Release plan (2026-10-23, refreshed 2026-10-25; superseded 2026-10-28)

Read-only check on 2026-10-23, refreshed after the 10-23 overnight merges
and again on 2026-10-25 after the 10-24/25 merges. Nothing below has been
deployed or applied by this plan; the owner said prepare only.

- **Production** is still Vercel `dpl_CeADrBdMKv2MkZMhfJRxRv6CBYAc`
  (2026-10-21 10:35 UTC, release `d0f467a73`), flag off (checked
  2026-10-25). `main` (`a1e117397`) is 80 commits ahead and has not been
  built for production. The production ledger's newest row is still
  `20261022090000`.
- **Held list corrected.** Applied since this page last listed them (ledger
  read 2026-10-23): `20260929120000`, `20260929200000`, `20260930140000`,
  `20261008160000`, `20261016220000`, `20261017100000`, `20261017101000`,
  `20261021110000`. Still unapplied: `20261001000000` (Q-120),
  `20261017102000` (attendance privacy), `20261017110000` (null putts),
  `20260930150000` (SG), the OD-01 chain (`20260924120000` → `140000` →
  `20260925120000` → `20260928120000` → `20260928150000`), `20261017005000`
  (after the deploy that carries #2276), `20261007100000`, `20261005120000`
  and `20261007102000` (last), plus `20261023130000` (anon surface grants,
  from #2344, independent of the others). `20260928160000` stays OBSOLETE.
  Added on `main` 10-24/25, all held and none applied: Standing
  `20261024150000` (Tier 1, any time) and `20261024151000` (right after the
  OD-01 chain); polls `20261024090000` (a no-op on production),
  `20261025020000`, `20261025020050`, and `20261025020100` plus
  `20261025020200` (only if OQ-68 is yes); Seen by `20261025010000` (owner
  call OC-2); drag and drop `20261025030000`, then change marks
  `20261025080000` after it (course page index `20261025060000` retired
  2026-11-27, measured fast). The app works before and after each one.
  HELD.md's apply queue is the authority for order and prerequisites.
- **The production calendar error** (Sentry `JAVASCRIPT-NEXTJS-1D3`) is the
  Oct 21 build calling `golf_event_attendance_counts` before
  `20261017102000` exists; the app falls back. #2340 (landed) ignores it
  until the apply. Done: applied in production 2026-11-15; #2526 removed the
  ignore and the shim and ran `db:types`.
- **Order.** Overnight on 10-23 the owner merged #2330, #2340, #2332,
  #2339 and #2337 as planned, and also #2328, #2333, #2334 and #2338
  (Next.js 16.4.2), which this plan had held until after the rollout; #2327
  is closed. On 10-24/25 `main` also took #2355 (journeys fix), #2356 (A+
  honest numbers, with the type-scale fix; #2357 closed), #2361 (A+ Phase
  2 systems), #2351, #2346 (shot chain), #2349, #2360 and #2368 (the A+
  feature train: Standing, Polls, Seen by, drag and drop, course page). So
  the flag-off deploy of `main` now carries all of that, and that deploy
  is the rollback target (owner call: keep that cut, or pick another).
  `main` is green for it: journeys 18 of 18 on `21211bf39` (run
  40163136985). Deploy `main` with the flag off and record it as the
  rollback target.
- **First deploy cut (owner call, laid out 2026-10-25).** (A) All of `main`
  at `a1e117397`: green on CI, the exact code the canary will run. Beyond
  the flag it changes, for every team, shot-chain relinking after round
  edits (#2346), the `error_logs` retention query (#2349), the
  release-status check (#2360) and a new 5-minute cron,
  `standing-refresh-dirty`, which does nothing until `20261024150000` is
  applied. (B) `2eeee2601` (through #2361, the last green commit before
  the feature train): the same Clubhouse base and Next 16.4.2 without
  those four, but the feature train then needs a second flag-off deploy
  before the canary, so its risk moves rather than goes away. The commits
  between the 10-23 cut and B (`21211bf39`, `d394a36b5`) are red on CI.
  Neither cut needs a migration to deploy; both fall back. Recommended:
  (A), watching round edits for a day after it goes out.
- **Must fix before the flag flips (review of #2368, read on `main`
  2026-10-25):** Seen by keeps the last chat's read marks after switching
  chats until the new read returns (`useGolfMessages` holds `readMarks`
  across a `conversationId` change), so a group can show another group's
  counts; and on a qualifier event in light mode the crossed-out old time
  (`.ch-ev--qualifier .ch-was`) is drawn in the on-green ivory ink on paper
  and is nearly invisible. Both are behind the flag. Apply Q-120 and attendance
privacy,
  then on a separate day the null-putts, SG and OD-01 corrections. Then turn
  the flag on for one team, then a second, then everyone.
- **Canary order (owner, 2026-10-22):** Demo University Golf
  (`6ecdd1a6-63fe-4beb-b094-00118f334163`) with the owner's iPhone pass,
  then one real team the owner picks, for a full weekday, then every team.
- **Baseline:** 0 of 110 rounds completed in the 14 days to 2026-10-23 have
  no hole rows.
- **Wiring check (2026-10-23, read only against production, plus a local
  stack built from `main`):**
  - Ledger: the repo files missing from production since 2026-09-20 were
    exactly the 13 held above plus OBSOLETE `20260928160000` (before #2344
    added `20261023130000`).
  - Catalog: 1,150 of 1,153 table columns Clubhouse's code reaches exist in
    production; the three missing are `baseball_messages` columns on the
    baseball branch of a shared helper (missing on `main`'s schema too). 36
    of the 37 RPCs exist with matching argument names; the 37th,
    `golf_event_attendance_counts`, is held and the code falls back. The 14
    that `authenticated` cannot execute are each called through
    `createAdminClient()` (traced to the call site, including the cron
    routes and the flight recorder).
    Buckets `avatars` (public), `course-images`, `documents`,
    `golf-attachments`, `recruit-documents` exist; the 7 realtime tables are
    in `supabase_realtime`.
  - RLS (read-only transaction as real users of the canary team): a player
    and a head coach see 0 rows from any other team; the player sees no
    one else's insights, goals, focus areas, reviews, coach notes or private
    documents, and sees teammates' attendance until `20261017102000`. Anon is
    refused. pgTAP on the local stack: 112 of 112 files, 1,920 assertions.
  - Gate: every page and alias goes through `isClubhouseFor`; preview pages
    404 when `NODE_ENV=production`. Run on a local production build: flag off
    gives Fairway on every route for a coach and a player; flag on with
    `HELM_CLUBHOUSE_TEAMS` set to another team gives Fairway; set to the
    team gives Clubhouse. 25 coach and 19 player routes answer with no error,
    medians 144 to 501 ms against the local stack.
  - Journeys (on GitHub): 10-25, run 40163136985 on `main` after #2355
    passed every journey. 10-23: main's run 39886557860 failed only on the
    player acknowledgement test, left stale by the Team Hub redesign
    (#2287); #2355's run on its head passed 18 of 18. The 10-23 nightly on
    `f30a6d509` failed the same way, with the 8 journeys before it passing
    and the accessibility scan clean (610 of 610). Earlier failures: 10-21
    a WebKit hydration bug fixed by #2274, 10-22 the build out of memory,
    fixed by #2336. `clubhouse:perf` has not run (no browser here).
  - Unit tests: main's shard 1 failed at `look-feel-pass-css.test.ts:59`
    from #2328 (two 12.5 sizes off the type scale) until #2356 fixed it
    on 10-25.
  - Watch: a `HELM_CLUBHOUSE_TEAMS` value with no id (for example `,`) passes
    `check-required-env` but means every team; confirm the exact value
    before the canary deploy.

## Since the 2026-10-17 audit (2026-10-19)

- **Production** serves `1e8a9fad8` (#2201, checked with `npm run
  release:status` on 2026-10-19), flag off. `main` is at `b37f647fd`, three
  commits ahead and not deployed: #2204 (password reset email and page),
  #2205 (players see only meetings they are invited to; held
  `20261018120000`), #2209 (qualifier reason written separately so held
  `20260929200000` can be applied).
- **Open release work:** PR #2202 (`agent/fairway-fixes-polish`): Fairway
  live-bug fixes plus the Clubhouse completion pass (#2210, merged into it
  2026-10-19): designed empty states (D-72), the live motion set pinned (D-73),
  the folding sidebar spring kept (D-74), desktop keyboard layer with Cmd+K,
  G-then-letter, `?` and right-click menus (D-75), Clubhouse date and time
  fields (D-76), every way in has a Clubhouse screen (D-77), native launch
  colour (D-78), the round as a scorecard to keep, with share and print (D-79),
  plus the iPad tier (821 to 1180px), Dynamic Type, 44px touch and the iOS
  offline cold-start fix. Not deployed.
- **Contracts:** P011 Rounds has 1 reserved contract (was 11: only 111809, the
  axe scan, is left); P013 CoachHelm has 8 (was 17). 110804 (Discard refuses a
  teammate's round) is implemented on #2202.
- **Verified locally on #2210's head:** typecheck, lint, `clubhouse:check`,
  `clubhouse:css`, full vitest; `clubhouse:a11y` 303 of 305 states (the two
  left are the preview harness); the premium sweep, 383 cases with no overflow
  (Chromium and WebKit, 390 and 1280); all 18 journeys on a production build
  against a local Supabase (Chromium and WebKit, with #2208 and #2209).
- **Still open:** the round E2E runs in no CI workflow until draft #2208
  lands (owner's call: runner minutes); `clubhouse:perf` needs a production
  build; no real-iPhone, VoiceOver or real-account write pass; the front door
  stays off (P015 checklist unticked); every held migration below is still
  unapplied, `20261016220000` included (ledger checked 2026-10-19).

## Where it stands (2026-10-17)

- **Production: off.** `golf_clubhouse_ui` is `production: false` in
  `config/feature-flags.yml` and the front door (`golf_clubhouse_front_door`)
  is off. Fairway serves coaches and players. Production serves `87bd60345`
  (#2189, merged 2026-10-14). `main` is at `22e542657`, six commits ahead and
  not deployed: #2194, #2195 (the Safari audit, F1 to F24), #2196, #2197,
  #2198, #2199; four of them are Clubhouse fixes.
- **Preview and development: on.** Every Vercel preview and `npm run dev`
  render Clubhouse.
- **History:** on in production by mistake 2026-10-08 to 2026-10-11 (#2180),
  turned off with #2188. The owner's end state is "ready, not on": agents make
  it ready; the owner flips it.
- **Open release work:** none here: #2201 merged 2026-10-18 (see above).
- **Database (wiring audit 2026-10-17, every page P001–P015 against the live
  catalog):** every table, view, bucket and RPC Clubhouse calls exists in
  production except five, each held with a fallback (2026-10-23: all five
  are now in production; see the wiring check below): `hidden_at` (P007 delete
  hidden), `golf_qualifier_selection_reasons` (P009 reads the column instead),
  `golf_set_course_image` (P011: coaches fall back, a player's photo is refused
  and the upload is now discarded), the batch trace writer (falls back per
  step), and recruit film (P014: if Storage refuses video, CH-14107/8 says so).
  `database.ts` matches production apart from the two functions this branch
  adds. The audit's write fixes are in code (group-chat reuse, second-team
  approval, task status sync, assistant travel brief, tee rollback, document
  re-attach, orphaned photos). Three new held migrations cover the rest:
  `20261017100000` (Settings switches the users trigger drops),
  `20261017101000` (announcement recipient/task policies), `20261017102000`
  (players read only their own RSVP rows; counts come from a definer function,
  with a fallback until applied). Coach organization repointing is PR #2200.
- **Production data check:** zero rounds completed with zero holes in the last
  seven days (read-only SQL, 2026-10-17).

## How far from production

Every screen is built and every coach and player route lands somewhere in
Clubhouse. What is left is mostly verification only the owner or a production
build can do, three owner decisions, and a handful of fixes. Measured as work:
one fix pass (a day), the owner's device pass (about an hour), then a one-team
canary watched for a full weekday.

### Page readiness (2026-10-17)

Manifests: every page is design approved (P008 Settings: draft), implementation
in progress, contract complete (P015 Auth: partial), verification partial. The
shared evidence is the 2026-10-06 WebKit audit (320 to 1280px, zero Axe
violations, no overflow) on synthetic fixtures. No page has a real-iPhone,
VoiceOver, dark-mode scan or real-account write pass.

| Page | Verdict | What blocks or caveats it |
| --- | --- | --- |
| P001 Shell | Ready with caveats | No device or VoiceOver pass for the frame every page sits in; the 10-16 brand and team-heading work is on #2201 |
| P002 Home | Ready with caveats | `golf_event_attendance` RLS lets a player read every teammate's replies through the API (Home shows counts only; decision 5); day labels and the midnight rollover fixed 2026-10-17 |
| P003 Roster | Ready with caveats | Status-change write never watched in a real session; availability column applied 2026-10-21 (`20260929120000`); the write path is still unwatched. Fixed 2026-10-17: a `?player=` link on the phone could open the list instead of the profile. Fixed since: `roster?tab=requests` from the join-request notification opens the phone's requests sheet (#2201) and, 2026-10-20, focuses the desktop requests card |
| P004 Stats (team) | Ready with caveats | No phone browser capture. Fixed 2026-10-17: whoever the dashboard draws as a player now goes to their Stats instead of "not rebuilt" |
| P005 Stats (player) | Ready with caveats | Focus-area write untested in a real session; strokes-gained figures wait on the held fix (data quality, not a blocker) |
| P006 Calendar | Ready with caveats | No device pass. Retry after a lost reply is safe for events and series (C-17) and busy time (fixed 2026-10-17) |
| P007 Messages | Ready with caveats | Conversation files is a HELD feature that turns on with the flag (decision 1); its migrations are in (`20261001130000` applied 2026-10-03, `20261008160000` applied 2026-10-21); the Messages E2E signs in to production and waits for the owner |
| P008 Settings | Ready with caveats | Desktop built from the system with no handoff screen, never owner-reviewed (decision 3). Fixed 2026-10-17: a refused save says why; Back over any edit sheet with edits asks first and keeps Settings; the priority order after a failed save; one read per table; warning ticks on destructive confirms |
| P009 Qualifiers | Not ready | Squad-size and entrant edits are HELD and turn on with the flag (decision 1); `20260929200000` (coach reasoning coach-only, D-35) was applied 2026-10-21 and the app reads it coach-only. Fixed 2026-10-17: a coach on `/my-qualifiers` goes to Qualifiers |
| P010 Team Hub | Ready with caveats | No device pass. Fixed 2026-10-17: a failed roster read says so with Try again (CH-10208); the dark scan passes |
| P011 Rounds | Not ready | Q-120 decision (decision 2); the owner's device pass (airplane mode, kill the app, Recover); 1 contract without a test (111809, was 11 on 10-17); the round E2E runs only against a local stack, in CI only once draft #2208 lands |
| P012 Classes | Ready with caveats | Import and calendar writes never run live. The retried import after a lost answer and the duplicate rows in one import were already fixed in code and tested (#2148, 2026-10-06; the audit read a stale VERIFY note, corrected 2026-10-20); two imports in flight at once are closed by a locked database function (`20261021110000`, applied 2026-10-22; the read-then-insert fallback is now unused) |
| P013 CoachHelm | Ready with caveats | Q-124 (the stats cache counts test rounds; fix is the held stats chain); 8 contracts without a test (was 17 on 10-17); Player Ask decision open |
| P014 Recruiting | Ready with caveats | Film uploads on (`20260930140000` applied 2026-10-21; `RECRUIT_FILM_ENABLED` is the off switch). Fixed 2026-10-20: after a lost reply, an Add with a corrected field (not the name) created the prospect twice; Retry and a repeated Save were already safe (CH-14915) |
| P015 Auth (front door) | Not ready, stays off | Since #2210 (D-77) reset-password, demo, coach onboarding, `coach/pending`, `join`, `join/[code]` and `staff/join/[token]` have Clubhouse screens; crash containment, route error, not-found, error tracking and the device checks are still unticked in `screens/auth.md`. Off at turn-on (step 5) |

Added 2026-11-17: this table is the 2026-10-17 audit's and stops at P015. P016
Tournaments and P017 Practice were registered later and have no row here; their
state is in `pages/P016-tournaments/VERIFY.md`, `pages/P017-practice/VERIFY.md`
and the generated `generated/CLUBHOUSE_STATUS.md`. "All 15 pages" and "54
dashboard pages" in this section are the audit's counts on its date, not
today's (17 registered pages).

### Cross-cutting findings

- **Routes (54 dashboard pages):** 24 Clubhouse screens, 18 alias redirects
  (15 layouts), 10 `next.config.mjs` redirects, 2 dev and catch-all; none
  renders Fairway inside Clubhouse.
  - Fixed 2026-10-17: a coach on `/rounds` or `/my-qualifiers` and a player on
    `/stats/team` stood on "not rebuilt" (each page's plain `redirect()` never
    ran, because the frame drops a page not rebuilt for the role). They redirect
    through `redirectToClubhouse` and are on the frame's aliased list; the
    player cases checked in Chrome, the coach cases by `alias-frame.test.ts`.
- **Role checks:** all nine sites use the dashboard role rule (the five pages,
  round-partial, round-submit, qualifier-setup; message-attachments through
  `pickGolfDashboardRole`).
- **Held features open with the flag (D-61):** conversation files
  (`message-attachments.ts:481`) and qualifier squad-size and entrant edits
  (`qualifier-setup.ts:54`) refuse unless Clubhouse is on for the caller, so
  turning the flag on releases them. Their plans
  (`docs/clubhouse/held/features/`) say they wait for the owner's explicit
  release.
- **Held migrations Clubhouse needs (apply order as written 2026-10-19;
  `20261008160000` and `20260929200000` were applied 2026-10-21, see HELD.md;
  the 2026-10-23 release plan above lists what is still unapplied):**
  `20261016220000` (after #2201), `20261007100000`,
  `20261017100000`–`20261017102000` (with the app change),
  `20261001000000` (Q-120), `20260930140000` (check the project Storage limit
  is at least 100 MB first), `20260930150000`, then the OD-01
  chain in one session (`20260924120000` → `140000` → `20260925120000` →
  `20260928120000` → `20260928150000`). `20260929120000` waits for a writer;
  `20261007102000` goes last with a fresh rollback snapshot.
  `20260928160000` is OBSOLETE and must never be applied.
- **Sentry (last seven days):** production has nothing from Clubhouse (flag
  off). Preview: -1A0 above, -158 (fixed in #2197), N+1 queries on Stats, Home,
  Roster and Calendar. The development-tagged issues are local only.
- **Tests:** 171 unit test files under `src/clubhouse`. Six Clubhouse E2E specs
  (32 tests) all skip without their environment; CI runs only quality and
  playground. The round, team-switch, phone-audit and materials specs run in no
  workflow: the biggest test gap for round safety.
- **Tooling:** the first dark-mode a11y scan ran 2026-10-17 (Chromium, reduced
  motion, 1280 and 390px): 304 screens and states, zero violations, after a
  Roster fix it found and one stale opener in the scan. `clubhouse:perf` has
  Stats and Home from 2026-10-01; CoachHelm and any re-measure since #2189 are
  missing (it needs a production build). `clubhouse-quality` is not a required
  check and runs only on some paths.
- **iOS (native, owner's call):** the offline cold-start reload loop is fixed
  on #2202 (`GolfBridgeViewController.isBundledPage`: the bundled
  `offline.html` no longer counts as leaving `/golf/`). Not run in the
  Simulator yet (2026-10-19: the local CoreSimulator service hung on every
  `simctl` call). It reaches users only with a new native build. The launch
  colour stays Fairway's canvas while the app serves Fairway (D-78).

## Owner decisions before turn-on

1. **Held features that the flag releases:** release conversation files (P007)
   and qualifier squad-size and entrant edits (P009), or give them their own
   switch so the flag does not release them. **Decided 2026-10-22 (owner):**
   the flag releases them; the canary watches them.
2. **Q-120:** apply `20261001000000` (server-side version check on submit) or
   keep holding with the app-side check. **Decided 2026-10-22 (owner):** apply
   it, before the canary (not applied yet).
3. **Settings desktop:** review the screen built from the design system.
4. **Builds:** the turn-on criteria and `clubhouse:perf` need one production
   build; the owner said no builds on 2026-10-17. Decide when one is allowed.
5. **Attendance privacy:** `golf_event_attendance`'s select policy lets a player
   read every teammate's reply on every team event through the API (Home shows
   counts only). Narrow it to the player's own rows, or accept it.
   **Decided 2026-10-22 (owner):** narrow it: apply `20261017102000` before the
   canary (not applied yet), accepting that a Fairway player's event People list
   then shows only their own reply.
6. **Folding sidebar motion:** the fold animates the sidebar's width (and the
   brand's margin, padding and word track) on the smooth spring, so the canvas
   reflows each frame. `clubhouse:css` flags it as new layout motion, which
   keeps the `presentation` check red (not required for merge). Keep it as the
   reviewed exception, or move to a transform-only fold (the sidebar draws over
   the canvas and the canvas reflows once, at the start or the end). Frame
   cost in Safari is NOT VERIFIED: timing needs a production build (item 4).
   Recommendation: keep the spring; measure on the first allowed build.
7. Decided 2026-10-21 (owner, via the coordinator): keep white cards and
   Instrument Sans in Clubhouse; the brand doc follows the product
   (`memory/brand/clubhouse-ui.md`). Also open: making `clubhouse-quality`
   required; held migration timing for the stats chain, the strokes-gained fix
and Messages
   delete; roster availability; Player CoachHelm Ask; the iOS items; open PRs
   #2096, #2091, #2073, #2048, #2105, #2177, #2193, #2200.

## Shortest path to turn-on, in order

1. Done: #2201 landed and is in production (`1e8a9fad8`). Apply
   `20261016220000` with the owner's OK (applied 2026-10-21, ledger read
2026-10-23).
2. Agent fix passes: done 2026-10-17 (route dead ends, busy-time retry,
   Settings' refused-save message and Back with edits, Team Hub's
   failed-roster notice, Home's midnight rollover, the Roster `?player=` link,
   the dark-mode scan, the stale docs) and 2026-10-19 (the completion pass,
   #2210 in #2202). Left: CI for the round E2E against a local stack (draft
   #2208; it adds runner minutes, owner's call).
3. Land #2202, then deploy `main` with the flag still off (owner's word), and
   confirm with `npm run release:status -- --strict`.
4. Owner decisions 1 and 2 above.
5. Owner real-iPhone pass: coach 20 minutes; player 30 minutes including
   airplane mode mid-round, killing the app and Recover; VoiceOver, large text
   and dark mode 10 minutes.
6. Name the rollback deployment below, set `HELM_CLUBHOUSE_TEAMS` to one canary
   team, turn the flag on, deploy, watch a full weekday (criteria below).
7. Widen the allowlist and deploy again.

## Retired by the owner (2026-10-12)

These are not coming back. The current redirects stay, and nothing is built:

| Was | Today with Clubhouse on |
| --- | --- |
| Course management (`/courses`) | redirects to Home |
| Printable scouting report (`/players/[id]/game/print`) | the `players/[id]` alias, to `stats?player=` |
| Genome compare (`/coachhelm/genome/compare`) | redirects to `stats/team` |
| Settings display density, date format, score display | not shown in Clubhouse Settings |

## How to turn it on (canary first)

The flag is compiled into the bundle and the allowlist is read at request time
from a server environment variable, but both changes reach users only through
a new production deploy.

1. Every box in "Turn-on criteria" below is ticked.
2. Set `HELM_CLUBHOUSE_TEAMS` in the Vercel production environment to the
   canary team UUIDs (`golf_teams.id`, comma-separated). `*` or an empty value
   means every team, so never leave it unset or empty for a canary, and the
   same holds when the list shrinks later.
   `scripts/checks/check-required-env.mjs` refuses a production build with a
   Clubhouse flag on and the variable unset.
3. In `config/feature-flags.yml`, set `golf_clubhouse_ui`
   `environment.production: true`, then run `npm run flags:generate` and
   commit `src/lib/flags/registry.generated.ts` with it. The prebuild step
   fails when the generated registry is stale.
4. Merge, deploy with the command in AGENTS.md "Production", and confirm with
   `npm run release:status -- --strict`.
5. Leave `golf_clubhouse_front_door` off. It is global (a signed-out visitor
   has no team). Its screens exist since #2210 (D-77), but the P015 checklist
   (`screens/auth.md`) is not ticked and no owner review has happened.
6. Watch the canary for a full weekday (criteria below), then widen the
   allowlist and deploy again.

## Rollback

- **One team:** remove its UUID from `HELM_CLUBHOUSE_TEAMS` and deploy. If it
  is the last team on the list, do the flag-off commit below instead: an empty
  or unset value means every team (`clubhouseTeamAllowlist` in
  `src/clubhouse/gate.ts`), so emptying the list would turn Clubhouse on for
  everyone.
- **Everyone:** a flag-off commit (`production: false`, `npm run
  flags:generate`) and a deploy.
- **No schema to undo.** Both UIs share the round engine and the device's
  offline stores, so a round queued under Clubhouse replays under Fairway. An
  open tab keeps Clubhouse until it reloads; auto-reload waits while a round
  is unsaved.
- **Before turn-on, name the rollback deployment.** Record the current
  flag-off production deployment id here so a promote back to it is one step.
  Read from Vercel 2026-10-21 (release `d0f467a73`, deployed by the owner that
  morning): production is `dpl_CeADrBdMKv2MkZMhfJRxRv6CBYAc`; the one before
  it, `dpl_6Enpeka5udJctZo5MC5VHnVQ7o7R`, is the promote-back target while
  that stays current. Both are READY rollback candidates. Merges since then are
  not live, so the next production deploy replaces this: re-read it from
  `npm run release:status` (or Vercel) the day of turn-on and update this line
  in the same change.
- **Never promote `dpl_DowNH8VfxSXvSp5ggp2ZMkHMZpCb` (`ef6e017a2`).** It was
  the 2026-09-30 train's rollback target. Promoting it now would undo #2170
  and everything after it.

## Turn-on criteria

- [ ] `main` with #2202 builds and a browser check of it is clean. #2210's
      head built with `next build` on 2026-10-19 (local, `VERCEL_ENV=preview`)
      and passed all 18 journeys; `main` after #2202 has not been built.
- [ ] Owner decisions 1 and 2 are made (held features, Q-120).
- [ ] The owner's real-iPhone pass is clean.
- [ ] The rollback deployment is named above.
- [ ] After the canary deploy: no new Sentry issue families on Clubhouse
      routes for a full weekday (the `ui:clubhouse` search in Monitoring,
      against its baseline).
- [ ] After the canary deploy: zero rounds completed with zero holes
      (the read-only SQL in Monitoring; zero in the seven days to 2026-10-17
      with the flag off).

## Monitoring

Every Clubhouse error is tagged `ui:clubhouse`: the browser tags the session
when the shell mounts (`chTagSession`, `src/clubhouse/lib/track.ts`), and the
server tags the request's isolation scope when `isClubhouseFor` decides
Clubhouse (`src/clubhouse/gate.ts`, tested in
`src/clubhouse/__tests__/gate-sentry-tag.test.ts`). Fairway events carry no `ui`
tag. The server tag reaches production only with the deploy that carries it, so
take the canary from a build that includes it.

**The search to save** (Sentry org `helm-xs`, project `javascript-nextjs`):

    environment:production ui:clubhouse

It was not saved through the tools (the Sentry tools here can create alerts and
metric monitors, not saved searches, and an alert notifies people, so it waits
for the owner). Steps, before the canary deploy:

1. Sentry → Issues, project `javascript-nextjs`, environment `production`.
2. Search `ui:clubhouse is:unresolved`, then Save search as
   "Clubhouse canary (production)", visible to the organization.
3. Optional alert: Alerts → Create alert → Issues, project
   `javascript-nextjs`, environment `production`, when "A new issue is created"
   and the filter "The event's tags match `ui` equals `clubhouse`", notify the
   owner. Leave it active for the canary weekday.
4. Discover query for counts, to compare with the baseline below:
   dataset Errors, `environment:production ui:clubhouse`, fields `count()`,
   `count_unique(user)`, `count_unique(issue)`, period 14d.

**Baseline, recorded 2026-10-16 (read only).**

- Sentry, production, the 14 days to about 2026-10-16 21:35 UTC, error events
  whose transaction is under `/golf/dashboard` (`transaction:*golf/dashboard*`
  or `*golf/(dashboard)*`, which covers server GET and POST, browser routes and
  server components): **386 events, 28 issues, 26 users**. The largest:
  JAVASCRIPT-NEXTJS-Z0 statement timeout (86 events), -XP worst-hole read
  timeouts (79 events, 15 users), -YX AbortError (78), -196 the held-migration
  trace probe (73; its noise is dropped by #2197, not yet deployed) and -15A the
  round recap style trace (32 events, 17 users). `ui:clubhouse` in the same 14
  days: 0 events.
- Production database, `golf_rounds` with `status = 'completed'` and no
  `golf_holes` row: **18 of 774 completed rounds** (14 not `is_test`), the
  newest created 2026-09-28; **0 of the 64 completed in the last 14 days**.
  The turn-on criterion is that this stays 0 for rounds completed after the
  canary deploy. `golf_rounds` has no completion time, so `updated_at` (which
  the submit sets) stands in, a superset:

      SELECT count(*) FROM golf_rounds r
      WHERE r.status = 'completed' AND r.updated_at >= '<canary deploy time>'
        AND NOT EXISTS (SELECT 1 FROM golf_holes h WHERE h.round_id = r.id);

## Stale docs found by the 2026-10-17 audit (history)

Fixed in the fix pass the same day, except the PROGRESS gate rows (a gate moves
only with evidence) and two manifest `held` entries that link plan docs
already marked RELEASED:

- `SWAP_AUDIT.md` §3: no row for the `coachhelm/qualifying/[id]` alias; says
  `team` is not rebuilt (it is aliased); says the tasks alias drops `?task`
  (it keeps it).
- `supabase/migrations/HELD.md` and `PROGRESS.md`: Q-120's app side is "not in
  the build production serves"; it is (#2189).
- P002 CONTRACT:70 and VERIFY:227-229: the phone skeleton is role-aware since
  10-08.
- P004 and P005 VERIFY: D-71 "No stats yet" and the profile loading gap are
  built and fixed.
- P006 VERIFY:231: the first-run state exists (`CalendarFirstRun.tsx`).
- P007 manifest: `message-attachments-hardening` is released (HELD.md:74).
- P008 DESIGN:252: the phone was approved 2026-09-30; catalog CH-8320: migration
  `20261008150000` was applied 2026-10-11.
- P010 VERIFY:114 and :116 contradict on arrow keys; :205-207 document upload
  and delete now check the coach; manifest `document-policy-scoping` released
  2026-10-03.
- P011 WIRING:33,46,65 and VERIFY:470-478: error pages show the Clubhouse error
  view, not Fairway.
- PROGRESS.md gate rows for CoachHelm and Classes (:672, :674) read all "todo".
- P015 manifest `routes` lists only login and welcome; signup and
  `/golf/player` are wired too.

## Where things live

| What | Where |
| --- | --- |
| Open problems | GitHub issues labelled `clubhouse`; the tracking issue is linked from [ORIENTATION.md](ORIENTATION.md) |
| What production serves | "Current state" above; `npm run release:status` |
| Held migrations, reasons and apply order | `supabase/migrations/HELD.md`; the Clubhouse order is in [PROGRESS.md](PROGRESS.md) "Release with the Clubhouse deploy" |
| Held features (D-61) | `docs/clubhouse/held/features/` |
| Gates, decisions (D-n), questions (Q-n), data gaps | [PROGRESS.md](PROGRESS.md) |
| Every state and outcome (CH- codes) | `catalog/` and `config/clubhouse/bridge-contracts.json` |
| Page manifests | `config/clubhouse/pages/` |
| Role check (no flag) | `src/clubhouse/gate.ts` (`isClubhouseFor`) |
| Route aliases | `src/clubhouse/routes/alias.ts` and the route `layout.tsx` files; the table is [SWAP_AUDIT.md](SWAP_AUDIT.md) §3 |
| Audits and plans | [AUDITS.md](AUDITS.md) |
| How to build a page | [README.md](README.md); phone: [MOBILE.md](MOBILE.md) |
| Deploy and release check | AGENTS.md "Production", `docs/setup/DEPLOY.md`, `npm run release:status` |
