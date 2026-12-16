# GolfHelm iOS: App Store readiness, 2026-12-16

Read-only audit of Helm Sports Labs 2.0 (11), the Capacitor shell around Clubhouse, against Apple's App Review
Guidelines ("Last Updated: October 16, 2026", read today) and current App Store Connect requirements. Code is
origin/main `27f3ed080`; production serves `7c25d6bd5` (2 commits behind main: #3016 and #3017, the auto-save retry
that fixes the one in-app Sentry error of the last 14 days). Evidence lives in
`~/helm-audit-runs/2026-12-16-appstore-readiness/`.

**Verdict: not ready to submit.** One hard blocker (1.2), one process blocker (review accounts), and 4.2 is the
likeliest rejection even after both are fixed. TestFlight external testing is fine now.

Labels: **verified** = I ran it or read it in code/data today; **inferred** = read from code, not exercised.

---

## Blockers

### B1. Guideline 1.2: team messages have no report, block or moderation (verified)

1.2 now reads: apps with user-generated content "must include: A method for filtering objectionable material… A
mechanism to report offensive content and timely responses… The ability to block abusive users… Published contact
information."

What exists today:

- **Surfaces with UGC seen by others:** Team Channel, group and 1:1 threads (`golf_conversations`,
  `golf_conversation_participants`, `golf_messages`), attachments/reactions/mentions/polls (`golf_message_*`),
  announcements and acknowledgements (`golf_announcements*`, coach-authored), documents, profile bio and avatar.
  All team-scoped (`src/app/actions/messages.ts:52` requires a team id). Players can start 1:1 and group threads with
  other players on their team (`createGolfConversation`, `messages.ts:818`; inferred: no rule found stopping it).
- **Report:** none. No table, action or UI. Every "report" hit in the code is analytics or round reports.
- **Block:** none. "Mute" is notification mute only (`20260907120000_golf_participants_mute_columns.sql`); "hide" is
  inbox-hide only (`20261008160000_golf_conversation_hidden_at.sql`).
- **Moderation:** a coach cannot delete a player's message. `deleteMessage` (`messages.ts:1322`) and the
  `golf_messages_delete` / `golf_messages_update_v2` policies require `sender_id = auth.uid()`.
- **Filter:** none.
- **Terms:** `src/app/(legal)/terms/page.tsx:66` has one line ("Do not upload unlawful, harmful, or infringing
  content"). No zero-tolerance clause, no reporting route, no response commitment. No accept step before seeing
  other users' content.
- **Contact:** `admin@helmsportslabs.com` on /terms and /support. Present.
- Not started anywhere: no branch, open PR or commit since 2026-11 (open PRs are #3018, #3011, #3009, #2826).

Smallest change that satisfies 1.2 here (one PR plus one migration):

1. Migration: `golf_content_reports` (reporter, message/announcement id, conversation, reported user, reason, status,
   timestamps; RLS: reporter inserts and reads own, admin reads all) and `golf_user_blocks` (blocker, blocked, unique;
   RLS: blocker only). Coach moderation: an RPC that soft-deletes a message when `is_golf_team_coach(team_id)`.
2. Server actions beside `messages.ts`: `reportGolfMessage`, `blockGolfUser`, `unblockGolfUser`,
   `moderateDeleteGolfMessage`. Report also notifies admin@ by email and hides the message for the reporter at once.
3. Block enforcement: blocked senders' messages hidden for the blocker (read path and
   `src/hooks/golf/use-golf-messages.ts`); `createGolfConversation` refuses a new DM between a blocked pair.
4. UI: Report and Block in the bubble long-press menu (`src/clubhouse/screens/messages/overlays/bubble-actions.tsx`)
   and the row menu (`inbox/row-menu.tsx`); "Delete for everyone" for coaches; Settings > Blocked people.
5. Filter: a server-side word list in `sendGolfMessage` (`messages.ts:804`) and announcement create. Apple accepts a
   simple one; it is the cheapest of the four to show.
6. Admin queue under `src/app/admin/` listing open reports, with delete and suspend; terms promise action within 24 h.
7. Terms: zero tolerance for objectionable content and abusive users, how to report, the 24 h commitment.
8. Review notes: one line saying where Report and Block are.

The migration follows the standing rule (staging ROLLBACK run, then apply after merge and review). Terms wording is
legal copy: Nick should read it before it merges.

### B2. Guideline 2.1 / 5.1.1(v): the review accounts, and the two submission docs disagree (verified)

- `ios/appstore/SUBMISSION.md` §8 (rewritten 13 Dec in #2997, "owner's choice") gives Apple the shared demo login.
  `ios/appstore/RELEASE_CANDIDATE_2.0-11.md` §5 (also 13 Dec, and the file SUBMISSION.md's own header says replaces
  §8) says "Do not use the shared demo account for review" and asks for dedicated coach, player and deletable
  accounts. Whoever pastes the notes will pick one at random.
- The shared demo is read-only (`src/lib/demo/golf-read-only.ts:41`, "changes aren't saved") and refuses deletion
  (`src/app/api/account/delete/route.ts`, 403). 2.1(a) asks that a demo account show "your app's full features";
  a reviewer who tries to post a message, test Report/Block (B1) or delete the account hits a refusal. That is the
  usual path to a 2.1 rejection or a round of "please provide an account that can…".
- Production data (read-only SQL today): `demo@golfhelmdemo.com` exists, confirmed, last sign-in today. Its team
  "Demo University Golf" has 8 members and 128 rounds, but **the last round is 2026-11-18, only 1 round in the last 30
  days, zero upcoming events, and the last event was 2026-10-03.** Calendar and Team Hub "Next up" are empty for a
  reviewer. The daily cron (`src/app/api/cron/golf-demo-refresh/route.ts`) only restores the login; the data
  regeneration flag was removed 2026-12-10, so the data ages every day.
- No dedicated review accounts exist on production (searched auth.users for demo/review addresses: only the shared
  demo and `bigred_players@golfhelmdemo.com`, last sign-in June).

Fix (Nick's decision on which way, then 20 minutes of work): keep RC §5's plan. Create on production a review coach
and a review player on the demo team that are not read-only, plus one spare deletable account; refresh the demo
team's schedule and rounds (`npm run golf:demo:refresh`, a production write, so Nick runs it or says so); delete
the losing §8 text so there is one set of notes. Sign in to each on a phone before submitting.

## Should fix (likely to draw a rejection or a "please fix" round)

### S1. Guideline 4.2: it still reads as the website (verified by the repo's own preflight)

`tools/ios/bin/helm-ios review` today: `warn guideline-4.2 remote server.url with 3 shipped native capabilities
(target >= 6)`. Native today: launch overlay, haptics (`HelmHapticsPlugin.swift`), push with soft-ask, edge-swipe back,
appearance/Bold Text/Reduce Transparency sync, share sheet, universal links, offline page, SFSafariViewController for
chat links. Absent: native tab bar or navigation chrome, widgets, Live Activities, App Intents. A reviewer's first five
minutes are a web sign-in form, a web dashboard and a web section menu.

Web tells found and what to do:

| Tell | Where | Fix |
| --- | --- | --- |
| Privacy and Terms left the app for Safari.app | `settings/phone/ui.tsx:104`, `settings/Account.tsx:255,261`, `shell/CoachHelmConsent.tsx:83` (`target="_blank"` → Capacitor `createWebViewWith` → `UIApplication.shared.open`) | **Fixed in this PR** (in-app browser) |
| Attachments and files leave for Safari.app | `messages/files.ts:49`, `messages/announcements.tsx:161`, `calendar/extras.tsx:360`, `hub/TeamHub.tsx:237`, `Attachments.tsx:19,41,170`: the Supabase storage host is off the allow-list, so the navigation is cancelled and handed to Safari (inferred from Capacitor's `WebViewDelegationHandler.swift:108-118`) | Route through `openExternalUrl` or QuickLook/Share; one helper, five call sites |
| Pinch zoom on every page | `src/app/layout.tsx:104-107` allows it (WCAG comment) | In the app only, lock page zoom; keep Dynamic Type as the accessibility path |
| `global-error.tsx` is a generic web error page | `src/app/global-error.tsx:27-65` (red triangle, "Critical Error", raw error id) | Restyle as Clubhouse's `GateError` |
| `SUBMISSION.md:221` claims "other links open in Safari View Controller" | only chat and calendar-sync links did | Correct the doc (true for legal links after this PR) |

The 4.2 case that wins is a native surface the reviewer touches in the first minute. In order of cost: a native
`UITabBar` driving the section menu, then a Live Activity for a live round, then App Intents ("Log a round"). The RC
already calls this "the likeliest rejection"; it is unchanged since. If submitting before any of these, the honest
RC §5 notes (list only the native behaviour that exists) are the best available defence, and 1.7 passed review on
less.

### S2. Real-iPhone performance: Home is slow (verified, Sentry, last 14 days, small sample)

In the app's WKWebView (`browser.name:"Mobile Safari UI/WKWebView"`):

| Route | n | LCP p50 | LCP p75 | LCP p95 | pageload p50 | INP p75 |
| --- | --- | --- | --- | --- | --- | --- |
| `/golf/dashboard` (Home) | 15 | 4.6 s | 5.9 s | 6.4 s | 9.6 s | 274 ms (n=25) |
| `/golf/login` | 205 | 1.3 s | 3.4 s | 13.1 s | 1.8 s | 72 ms |

Same Home route in Mobile Safari: LCP p50 0.94 s. So the cold app start (process launch, WebView, TLS, the server
render of Home with no warm cache) is where the time goes, not the page itself, and the 2-7.5 s range is unchanged.
INP 274 ms on Home is over the 200 ms "good" line. A reviewer opens the app cold, so this is the first impression.
Note the WKWebView bucket can include other apps' in-app browsers; the Sentry UA field did not carry the
`HelmSportsLabsApp` marker, so the app's own traffic can't be isolated yet (worth adding a `native: true` tag in
Sentry init). Next step: `helm-safari-performance` skill on the real iPhone, cold start to Home LCP, with a trace.

### S3. Privacy labels and manifest

What runs inside the app's WebView (it counts for the labels), verified in code:

| SDK | In the app | Linked to the user? |
| --- | --- | --- |
| Sentry (client) | errors, traces, web vitals; Session Replay **off** in the app (`src/lib/sentry-client-options.ts:264`, `src/instrumentation-client.ts:116`) | Yes: `Sentry.setUser({ id, segment })` (`src/hooks/use-auth.ts:81`); server actions add id **and email** (`src/lib/golf/with-golf-action.ts:439`) |
| Datadog RUM + Logs | 100% of sessions, user interactions and resources; replay **0** in the app (`src/lib/datadog/index.ts:57-80`, `datadogReplaySampleRate`) | No `setUser` found |
| PostHog | product events, manual pageviews, session recording disabled (`src/components/providers/PostHogProvider.tsx:22,52`) | No `identify` found; a device-level distinct id in localStorage |
| Vercel Analytics + Speed Insights | page views, web vitals (`src/components/providers/VercelAnalyticsProvider.tsx`) | No |
| Anthropic (CoachHelm) | team and player data, only after consent (#2988) | Server-side, per user |

**Settled (2026-12-16, fixed in #3019):** one set of answers in the manifest, `SUBMISSION.md` §7 and
`RELEASE_CANDIDATE_2.0-11.md` §5, word for word. Every type is linked to the user and none is used for tracking.
Two manifest changes: Product Interaction is now **linked** (Datadog's page addresses carry user and player ids, so
"not linked" was arguable at best), and **Audio Data** is added (the sound in a video recorded for a team message).
Before this the RC said "All linked" while the manifest said Product Interaction was not linked, and `SUBMISSION.md`
said Diagnostics were not linked.

Required-reason APIs: the app declares UserDefaults (CA92.1) and file timestamp (C617.1). Capacitor ships its own
manifest in `node_modules/@capacitor/ios/Sources/Capacitor/` (Capacitor is on Apple's listed-SDK list). The ten
Capacitor plugins ship no manifest and use no required-reason API (grep of their Swift/ObjC sources today), so none
is needed. The app's own Swift uses UserDefaults only (`GolfBridgeViewController.swift:169`,
`HelmHapticsPlugin.swift:554,580`); the FileTimestamp declaration is unused and harmless. No ATT, IDFA, ad SDK or
fingerprinting.

### S4. Naming: "Helm Sports Labs" on the store and Home Screen, "GolfHelm" inside (2.3.8) (verified)

Store name and `CFBundleDisplayName` are "Helm Sports Labs"; sign-in, launch, onboarding ("Welcome to GolfHelm"),
offline page ("GolfHelm needs an internet connection") and the RC review notes all say GolfHelm. 2.3.8 asks that the
name and icon be "similar to avoid creating confusion". "Helm Sports Labs" (16 characters) is also truncated under
the icon on the Home Screen. Nick's call: store name "GolfHelm: College Golf Teams" (28) and display name
"GolfHelm", or keep the company name and say so in the subtitle.

### S5. Age rating: answer the 2026 questionnaire, not the docs (agent-read, confirm in ASC)

`SUBMISSION.md` §9 says messaging and UGC usually give 13+. Under the current questionnaire, messaging and UGC are
capability answers rather than rating bumps; private team posts are not "social media". New questions the docs do not
cover: In-App Controls (parental controls, age assurance), Health or Wellness topics (CoachHelm gives practice
advice; answer honestly), Shared Location (No: course location is a team setting), Contests (qualifiers are not prize
contests). Take what the questionnaire gives.

### S6. Account deletion and AI consent: done and live; check two edges (verified merged and deployed)

- Deletion always completes (#2987, live): Settings > Account > Delete account. The shared demo refuses (403), which
  is why B2 needs a deletable account.
- CoachHelm asks before sending data to Anthropic (#2988, live); the privacy policy names Anthropic.
- Deletion migration `20261213140000_account_delete_attribution_set_null` is applied on production (verified in
  `supabase_migrations.schema_migrations` today).
- Check before submitting: that round recaps, round-review narratives and schedule-image import also go through the
  consent gate (tests suggest yes; not exercised).

### S6b. Found by the privacy pass after the first write-up (verified in code)

- **CoachHelm's Ask digest cron sent player data to Anthropic without the consent check** (5.1.2(i)).
  `/api/cron/coachhelm-ask-digest` words each tournament/qualifier digest through the Message Batches API
  (`src/lib/coachhelm/v3/ask-digest/batch.ts`), outside `compose()`, which is where every other CoachHelm path checks
  consent. Its table is live on production (migration `20261211150000` applied). **Fixed in #3019:** a digest goes to
  the model only when its coach and every player it names have said yes (the rule `composeSubjectConsented` applies);
  otherwise it keeps the template, which never leaves Helm. Fails closed if consent can't be read.
- **`Permissions-Policy: geolocation=()` blocked "use my location" for the course location.** Verified in Chromium
  today ("Geolocation has been disabled in this document by permissions policy"); Playwright's WebKit ignores the
  header, so the iPhone behaviour is unproven either way. **Fixed in #3019:** `geolocation=(self)` (`next.config.mjs`).
  Needs a device pass of Settings > course location in the app.
- **Account deletion leaves uploaded files behind.** `src/app/api/account/delete/route.ts:176-206` removes only
  `avatars/<uid>/`; the `documents`, `recruit-documents` and message-media objects stay, while the privacy policy says
  data is purged within 30 days. Should fix (not in any PR yet): purge the uploader's objects, or add the 30-day job.
- Player data under a coach's consent: a coach's yes covers team data that includes players who never said yes. It is
  disclosed in the consent sheet and the policy; keep the review note.

### S7. A signed-in user with no team can tap a dead button (inferred)

`src/clubhouse/screens/onboard/Steps.tsx:1033,1060` "Enter a team code" links to `/golf/join`, which the proxy sends
to `/golf/login` for the app's UA (`src/proxy.ts:96-101`, `src/lib/native/account-creation-routes.ts:15`). Reachable
only for an account made on the web that never joined a team, then opened in the app. Fix: on native, drop the button
and say "Ask your coach to add you" (team-code join is web-only by Nick's 14 Dec rule).

### S8. Universal links claim `/baseball/*` (inferred)

`public/.well-known/apple-app-site-association` routes `/baseball/*` into a golf-only app; a baseball email link would
open BaseballHelm's UI inside GolfHelm. Drop `/baseball/*` from the AASA until baseball ships natively
(SUBMISSION.md §12 already says the app is golf only).

## Polish

- **Support page** said "iPhone and iPad with iOS 13" and "Settings > Delete Account". **Fixed in this PR** (iPhone,
  iOS 16; Settings > Account > Delete account). App Review opens the Support URL.
- `Info.plist`: `UISupportedInterfaceOrientations~ipad` (four orientations) and `UIRequiresFullScreen` are dead keys on
  an iPhone-only build; `UIBackgroundModes remote-notification` is declared but nothing sends `content-available`
  pushes (2.5.4 asks apps to use declared background modes). Remove all three in the next native PR (pbxproj is
  untouched, so this is a plain plist edit).
- `AppIcon.icon` and `AppIcon.appiconset` share the name `AppIcon`; the build passes. Check the archive's Assets.car
  carries the iOS 16-18 fallback once before upload.
- `ios/App/App/public/` ships `helm-golf-logo.png alias` (a Finder alias), baseball images and a coach flyer HTML in the
  bundle. Harmless, but junk in the binary.
- Build number: `project.pbxproj` already says 11 (#2978), while RC §1-2 says "the project says 10; the release command
  bumps it to 11". `tools/ios/lib/release.sh:54-56` bumps from the current value, so a release run now produces 12.
  Fine, but fix the doc, and confirm whether build 11 was ever uploaded by Xcode Cloud.
- `SUBMISSION.md` §8: add the review contact's phone number (still missing).
- EU: DSA trader status must be set in App Store Connect to distribute in the EU.
- `offline.html` copy says GolfHelm with no mark; align with S4.

## What is already right (verified)

- Info.plist usage strings: camera, photos, microphone, location (when in use), all specific. No ATT and no tracking
  SDK; `NSPrivacyTracking false` is correct. No third-party login, so 4.8 Sign in with Apple is not required.
- `ITSAppUsesNonExemptEncryption = false` (HTTPS only): no export prompt per build.
- `aps-environment production`, associated domains (applinks, webcredentials), Universal Links AASA served.
- Version 2.0, build 11, iPhone only, iOS 16 target; Xcode 27.2 / iOS 27 SDK meets the "built with iOS 26 SDK or
  later" upload rule. Xcode Cloud green since the Node 24 pin (#3010).
- Launch screen: storyboard on `LaunchIvory` with `LaunchHills` and `LaunchMark`; icon via Icon Composer with dark and
  tinted variants.
- 3.1.1: `DemoPricingNudge` gated off native (`src/components/demo/DemoPricingNudge.tsx:118`); proxy redirects every
  marketing, pricing and sign-up route for the app's UA; no pricing, upgrade or checkout text in Clubhouse. The
  invoiced-to-programs model fits 3.1.3(c) (enterprise sold to organisations), which is worth one line in the notes.
- 2.1 placeholders: zero user-visible "coming soon", lorem, "under construction" or mock data in Clubhouse, golf routes
  or shared components (the 3 Dec list of 33 was mostly skeletons and failed-read states; at least 15 have change
  notes saying fixed; the code scan finds none left). Unknown routes get `NotRebuilt` with Back to Home.
- Offline: `ios/App/App/public/offline.html` is branded, light and dark, safe-area aware, and recovers.
- `tools/ios/bin/helm-ios verify --quick` on this branch: **PASS** (10 ok, 1 warn = the 4.2 signal, 0 fail), app built
  and launched on the iPhone 18 Pro simulator. Log: `~/helm-audit-runs/2026-12-16-appstore-readiness/verify-quick.log`.
- Sentry, last 14 days, in-app WebView: 2 error events, both the auto-save "Service temporarily unavailable" that
  #3017 fixes (on main, not yet deployed).

## Proposed fix order

1. **Decide the review accounts (Nick, B2).** Then create them on production, refresh the demo team's schedule and
   rounds, and delete the losing §8 notes. Smallest step, and it unblocks testing everything else.
2. **Build 1.2 (B1)**: migration + actions + bubble/row menu + Blocked people + coach delete + word filter + admin queue
   + terms clause. One PR, one migration. Nick reads the terms wording.
3. **Privacy labels (S3)**: make the manifest, RC §5 and the App Store Connect answers say the same thing.
4. **4.2 (S1)**: attachments through the in-app browser (small), pinch zoom off in the app (small), global-error restyle
   (small); then the native tab bar as the real answer.
5. **Home cold start (S2)**: measure on the real iPhone, then fix; 4-6 s to first content is what a reviewer sees first.
6. **Naming (S4) and age rating (S5)**: Nick's calls in App Store Connect; the display-name change rides with the next
   native build.
7. **S7, S8 and Polish**: one small PR.
8. Deploy main, `helm-ios verify` on the release commit, archive, TestFlight on a real iPhone, submit. (Agents do not
   deploy, archive, upload or submit.)

## Work in flight (2026-12-16, after Nick's go-ahead)

- #3019 (this PR, code and docs only): the fixes listed below plus the 4.2 polish branch (pinch zoom, files in the
  in-app browser, global error page, AASA without `/baseball/*`, the team-code dead end) once it lands.
- Guideline 1.2 PR: report, block, coach remove, word filter, admin queue, terms clause. Migration and merge wait for
  Nick's yes.
- Review accounts seed script PR: production run waits for Nick's yes.
- Home speed is the other session's.

## Fixed in this PR

- Privacy and Terms (Settings phone and desktop, CoachHelm consent sheet) open in the in-app browser on iPhone instead
  of Safari.app. `src/clubhouse/lib/in-app-browser.ts`, test in `src/clubhouse/lib/__tests__/in-app-browser.test.tsx`.
- Support page: correct device floor and delete path.
- Privacy labels: one set of answers (S3) in the manifest and both submission docs; review accounts and notes on the
  RC §5 plan in both docs; age-rating answers for the current questionnaire in both docs.
- Ask digest cron checks CoachHelm consent before anything goes to Anthropic (S6b).
- `Permissions-Policy` allows geolocation for the app's own origin (S6b).

Checks: `npm run check:changed` (eslint, typecheck, 454 related tests) exit 0; `helm-ios verify --quick` PASS. Not
run: a real-device pass of the in-app browser sheet, and a Playwright WebKit check (no visual change; the web path is
the unchanged new-tab link).
