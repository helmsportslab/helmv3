# Helm Sports Labs — App Store submission package (v2.0, build 9)

> **Build 11 (2026-12-13), updated 2026-12-16:** §7 (privacy), §8 (review
> accounts and notes) and §9 (age rating) below are current and match
> `RELEASE_CANDIDATE_2.0-11.md` §5 word for word. Read the RC file for the
> build state and §10 screenshots, and `APPSTORE-READINESS-2026-12-16.md`
> (repo root) for what still blocks submission.

> Build 9 (2026-08-26) supersedes build 8: iOS premium update — safe-area
> fixes in round chrome (web layer, deploy before archive), portrait-only
> lock, Dark/Tinted app icon variants, tab selection haptics. See
> `RELEASE_CANDIDATE_2.0-9.md` for the runbook and §88 report.

Everything you need to fill in App Store Connect and submit. The native build is
ready (version bumped, icon, splash, privacy strings, encryption flag, push
entitlement). What requires *you* is: archive + upload, paste this metadata,
upload screenshots, answer the privacy questionnaire, enter the review
accounts (§8; in App Store Connect only), and hit Submit.

> **This is a big one.** The store last saw this app at v1.7 (PR #298).
> **942 commits** have landed since. The entire dashboard was rebuilt on the
> Fairway design system, CoachHelm was rewritten, navigation was consolidated,
> and dark mode shipped. Reviewers will effectively be looking at a new app —
> which is why this is 2.0 and not 1.8.

---

## 0. READ FIRST — what changed in this submission beyond the app itself

| | |
|---|---|
| **Version** | `1.7 (7)` → **`2.0 (9)`**, Debug + Release, in `project.pbxproj` (build 9, 2026-08-26) |
| **Guideline 3.1.1 fix** | `DemoPricingNudge` is now hard-gated off native — see §11 |
| **Scope** | **Golf only.** BaseballHelm is live on the web but is deliberately NOT part of this submission — see §12 |

---

## 1. App information

| Field | Value |
|---|---|
| **Name** (max 30) | `Helm Sports Labs` |
| **Subtitle** (max 30) | `Team golf, run by the data` (26) |
| **Bundle ID** | `com.helmsportslabs.golfhelm` |
| **SKU** | `helmsportslabs-golf` |
| **Primary category** | Sports |
| **Secondary category** | Education |
| **Primary language** | English (U.S.) |
| **Price** | Free (no in-app purchases — the native app intentionally hides membership/marketing/pricing surfaces per Guideline 3.1.1) |

Subtitle alternatives (≤30 chars): `College golf team HQ` (20) · `Strokes gained, simplified` (26)

---

## 2. Privacy Policy / Support / Marketing URLs (all live)

- **Privacy Policy URL:** `https://www.helmsportslabs.com/privacy`
- **Support URL:** `https://www.helmsportslabs.com/support`
- **Marketing URL:** `https://www.helmsportslabs.com`

---

## 3. Promotional text (max 170 chars — editable without a new build)

> Rebuilt from the ground up: a faster, calmer interface, full dark mode, and a
> smarter CoachHelm that tells you what changed and what to do about it.

(159 chars.)

---

## 4. Description

> **Helm Sports Labs is the command center for college golf programs — every round, every stat, every player, in one place.**
>
> Built with coaches, for coaches and their players. Track rounds shot-by-shot and turn them into the numbers that actually move scores: strokes gained off the tee, approach, around the green, and putting — benchmarked against PGA Tour and LPGA Tour standards. See exactly where strokes leak with putting make-percentage and approach-proximity leak maps, and a true approach-putting metric: the average distance left to the hole after every putt.
>
> **For coaches**
> • Roster, lineups, and player profiles
> • Team calendar, travel itineraries, tasks, documents, and messaging
> • Qualifiers and lineup competitions
> • CoachHelm — a coaching intelligence layer that surfaces each player's biggest strengths and leaks, explains the cause behind them, and recommends focus areas
> • Recruiting — track prospects from first look to letter of intent, with per-recruit notes, schedules, and documents
> • Run a men's and a women's program from one login and switch between them instantly
>
> **For players**
> • Log rounds and shots fast
> • Your own strokes-gained dashboard, trends, and round reviews with shot-by-shot visuals
> • Focus areas, goals, and qualifier standings
> • Choose yards or meters
>
> **Designed for the way coaches actually work** — a calm, dense interface, full light and dark modes, and haptics on the moments that matter.
>
> Helm Sports Labs is a team product — you'll need an account from your program to sign in.

---

## 5. Keywords (max 100 chars, comma-separated, no spaces after commas)

```
golf,college golf,strokes gained,golf stats,team,coach,roster,recruiting,putting,handicap,qualifier
```

*(99 chars. Don't repeat the app name — it's already indexed.)*

---

## 6. What's New in This Version (v2.0)

```
A complete rebuild of the app you already use.

• A new interface: calmer, denser, and faster on every screen.
• A new launch: the Helm wheel turns and hands you straight to sign in.
• A new app icon.
• Full dark mode, with Light / Dark / System in Settings.
• CoachHelm rebuilt: it tells you what changed, why it changed, and what to do next.
• One section menu instead of tabs, so every part of the app is a tap away.
• Round review rebuilt with shot-by-shot visuals.
• Stats in one place, with team and player views.
• Focus areas and goals tracked over the goal window, not your all-time average.
• Haptics on the moments that matter: logging a shot, saving, choosing.
• Branded password reset and account emails.
• Hundreds of fixes to speed, accessibility, and reliability.
```

---

## 7. App Privacy (nutrition labels)

**Does this app collect data?** Yes. **Is it used to track you?** No: no ad
networks, no data brokers, no cross-company linking, and no App Tracking
Transparency prompt (`NSPrivacyTracking` false, no tracking domains).

One answer for App Store Connect, the same as `ios/App/App/PrivacyInfo.xcprivacy`.
Both follow the one list in `src/lib/legal/kept-data.ts`, which also draws the
privacy page; `kept-data.test.ts` fails when any of the three drifts. The Android
data safety form in the Play Console is filled in by hand: give it the same change. **Every type is
linked to the user, none is used for tracking.** Linked is the safe answer for
the two analytics types too: Sentry sets the user id, and Datadog's page
addresses carry user and player ids, so neither is anonymous enough to call
"not linked".

| App Store Connect type | Specifics | Purpose | Source |
| --- | --- | --- | --- |
| Contact Info > Name | Profile name | App Functionality | account |
| Contact Info > Email Address | Sign-in email | App Functionality | account |
| Contact Info > Phone Number | Players' and coaches' phone numbers, when given | App Functionality | account |
| Identifiers > User ID | Account id | App Functionality | Supabase auth |
| Identifiers > Device ID | Push token | App Functionality | APNs |
| User Content > Photos or Videos | Profile photo, message and document photos and videos | App Functionality | uploads |
| User Content > Audio Data | Sound in a video recorded for a team message | App Functionality | camera + microphone |
| User Content > Emails or Text Messages | Team, group and direct messages | App Functionality | team messages |
| User Content > Customer Support | What someone writes to us for help | App Functionality | support email |
| User Content > Other User Content | Announcements, notes, tasks, reports, CoachHelm questions | App Functionality | team content |
| Contacts > Contacts | Prospects a coach types in, with email and phone. The phone's address book is never read | App Functionality | recruiting |
| Location > Coarse Location | Once, when a coach sets the team's course from the device; rounded to about a kilometer before it is stored | App Functionality | Settings > course location |
| Diagnostics > Crash Data | Error reports | App Functionality | Sentry |
| Diagnostics > Performance Data | Traces, load times, web vitals | App Functionality, Analytics | Sentry, Datadog RUM, Vercel Speed Insights |
| Diagnostics > Other Diagnostic Data | Device type and network address kept with sign-ins and errors | App Functionality | server records |
| Usage Data > Product Interaction | Screens opened, taps | Analytics | Datadog RUM, PostHog, Vercel Analytics |
| Other Data | Golf rounds, shots, stats, grades and class times | App Functionality | rounds |

Not collected: Financial Info (nothing is sold in the app), Health and Fitness,
Browsing or Search History, Sensitive Info, Precise Location.
Third parties that receive data are named in the privacy policy
(`/privacy`): Anthropic (CoachHelm, only after the in-app consent), Sentry,
Datadog, PostHog, Vercel, Supabase, Resend, Apple Push Notification service.
Session Replay is off in the iOS app (Sentry and Datadog).

---

## 8. App Review information (CRITICAL — the app requires login)

**Sign-in required:** Yes. **Do not give Apple the shared demo login**
(`demo@golfhelmdemo.com`): its team is read-only for every account (database
trigger `golf_demo_write_guard`) and the login refuses deletion, so a reviewer
could not post, report, block or delete, and would reject under 2.1 or
5.1.1(v). Owner decision, 2026-12-16: dedicated review accounts.

| Account | Role | Use |
| --- | --- | --- |
| `appreview.coach@golfhelmdemo.com` | Head coach, Review University Golf | Main review login: can save, post, moderate |
| `appreview.player@golfhelmdemo.com` | Player, same team | The player side |
| `appreview.delete@golfhelmdemo.com` | Player, same team | For the reviewer to delete (Settings > Account > Delete account) |

Created by `scripts/seed/golf-review-team.ts` (not yet run on production: it
waits for Nick's yes). The script writes the passwords only to
`~/helm-audit-runs/<date>-app-review-accounts/`; paste them into App Store
Connect from there, never into this file. Re-run it before each submission so
the calendar has upcoming events. Before submitting, sign in to each account on
a phone, and delete the spare once yourself (then re-run the script to bring it
back).

- Do **not** use the shared demo account. It is the account prospects sign in
  to, it is read-only, and it cannot be deleted, so a reviewer could not try
  saving a change or deleting an account with it.
- Give Apple **dedicated, writable** review accounts on the demo team: one
  coach account and one player account, plus one **spare account the reviewer
  may delete**.
- Put the coach account in the sign-in fields and the player and spare
  accounts in the review notes, all entered in App Store Connect only.

```text
GolfHelm is the team app for college golf programs: coaches run the roster,
schedule, qualifiers and messages; players log rounds and see their stats.
Accounts come from the team, so please use the accounts provided. There is no
sign-up and nothing to buy in the app: programs are invoiced as organizations
(Guideline 3.1.3(c)); players are free.

Sign in as the coach first. The player account shows the player side.

Native behaviour to try:
1. Push notifications: an in-app explanation comes first, then the iOS
   prompt; a notification opens the screen it is about.
2. Haptics on scoring and segmented controls (Rounds > New round).
3. Swipe from the left edge to go back.
4. Universal links: helmsportslabs.com/golf links open in the app.
5. Dark mode, Bold Text and Reduce Transparency follow the iPhone's settings.
6. With no connection, the app shows its own offline screen.

Team messages: press and hold any message to Report it or Block its sender;
coaches can also Remove a message. Blocked people are listed in Settings.
Reports are reviewed within 24 hours.

CoachHelm (the AI coach) asks before it sends anything to its AI provider,
Anthropic, and works only after you agree.

Delete account: Settings > Account > Delete account. Use the third account
provided; it deletes completely.

The backend is production and stays up during review.
```

The Report and Block paragraph is true only once the Guideline 1.2 PR is
merged and deployed; do not paste it before then (and do not submit before
then: see `APPSTORE-READINESS-2026-12-16.md` B1).

**No sign-up in the app, ever (owner, 14 Dec 2026; App Review refused it
before).** Accounts are made on the web only. In the app:

- Sign in shows no "Create an account" and no "Have a team code?"; the pending
  coach screen shows no "Sign up with your team code".
- The proxy sends any app request for a sign-up, team-code join or
  staff-invite join page, or the demo lead form (`/golf/demo`), to sign in
  (`src/lib/native/account-creation-routes.ts`), so a link that universal
  links open in the app cannot reach sign-up or the lead form.

Before submitting, check on the TestFlight build: sign in shows only the
fields, "Forgot password?", Privacy and Terms.

**Contact:** Nick Rini — njrini99@gmail.com — **add a phone number** (App Review
will use it if they need to reach you, and a missing number slows escalation).

---

## 9. Age rating

Answer the current questionnaire (the 2025-2026 version with 4+, 9+, 13+,
16+ and 18+) as follows, then take the rating App Store Connect computes. Not
Made for Kids.

| Section | Question | Answer | Why |
| --- | --- | --- | --- |
| In-App Controls | Parental controls | No | none in the app |
| In-App Controls | Age assurance | No | accounts come from the team; no age check in the app |
| Capabilities | Unrestricted web access | No | the web view stays on helmsportslabs.com; links open in Safari View Controller |
| Capabilities | User-generated content | **Yes** | team messages, posts, photos and videos |
| Capabilities | Messaging and chat | **Yes** | team, group and one-to-one messages |
| Capabilities | Advertising | No | no ads |
| Mature Themes | Profanity or crude humor; horror or fear; alcohol, tobacco or drugs | None | none in the app's own content |
| Medical or Wellness | Medical or treatment information | No | none |
| Medical or Wellness | Health or wellness topics | No | CoachHelm advises on golf practice and stats, not fitness, diet or health. If you read its practice plans as fitness advice, answer Yes (9+) |
| Sexuality or Nudity | all | None | none |
| Violence | all | None | none |
| Chance-Based Activities | Gambling, simulated gambling, contests, loot boxes | No | qualifiers decide a team's lineup, not prizes |

The answers for user content and messaging are honest only with the 1.2
controls in place (report, block, moderation).

---

## 10. Screenshots

Apple needs **iPhone 6.7" (1290 × 2796)** at minimum — one set covers 6.7"/6.9".

> **These must be recaptured.** Any existing screenshots predate the Fairway
> rebuild and no longer resemble the app. Shipping stale screenshots is both a
> metadata-rejection risk and the single biggest conversion lever on the page.

Capture on the iOS Simulator (iPhone 16 Pro Max) for a real status bar and crisp
text. Recommended 5, in order — the first two are the thumbnail:

1. **Player Stats** — the strokes-gained dashboard (the "wow")
2. **Coach Dashboard / Triage**
3. **CoachHelm insight** (rebuilt in this version)
4. **Round review** with shot visuals
5. **Roster or Calendar**

Consider capturing 2–3 in **dark mode** — it's the headline feature of 2.0 and
it differentiates the listing.

---

## 11. Guideline 3.1.1 — what was fixed in this build

This app was **rejected once before** on 3.1.1 (`7933eb8be`, "strip membership
refs from iOS surfaces"). This build closes a live re-offense:

**`DemoPricingNudge`** (`src/components/golf/demo/DemoPricingNudge.tsx`) showed a
toast reading *"Interested in pricing? — Grab a quick 15-minute call for your
program"* with a **"Schedule a call"** action opening an external booking page.

Why it mattered:
- It fires **only for the shared demo coach account** — the exact account App
  Review signs in with.
- It arms on the **golf dashboard**, the screen the native app cold-starts onto.
- It triggers after **30 seconds or 8 taps**, both of which a reviewer exceeds.
- `proxy.ts` blocks marketing *routes* by user agent, but this is a toast mounted
  inside an allowed app route — so that guard never covered it.

It is now hard-gated behind `isNativeApp()`. Web demo behaviour is unchanged.

The rest of the surface was audited: the remaining external links in native-
reachable routes are functional (calendar sync, drill video, document preview,
import wizards), not purchasing mechanisms. The admin CRM is super-admin gated
and unreachable by a reviewer.

---

## 12. Scope note — BaseballHelm is NOT in this submission

BaseballHelm is live on the web, but this build ships **golf only**, by decision.

The native shell is hardcoded to golf in four places — `capacitor.config.ts`
(`server.url` → `/golf/dashboard`), `proxy.ts` (native marketing bounce →
`/golf/login`), `src/app/page.tsx`, and `NativeRedirect`. A baseball user who
downloaded this build would authenticate successfully and then land in the golf
dashboard with no route out.

**Do not add baseball to the metadata for this submission.** Describing a sport
the app cannot actually reach is itself a rejection risk (Guideline 2.3.1,
accurate metadata).

When baseball does ship natively, it needs: a sport-aware entry route, a
resolver keyed on golf/baseball team membership, a chooser for dual-sport
accounts, and updated metadata. Tracked separately.

---

## 13. What's already done (no action needed)

- ✅ **Version** → Marketing `2.0`, Build `8` (Debug + Release).
- ✅ **App icon** — brand cream (#EDE0C8) + green mark, fully opaque (no alpha).
  Build 9 adds Dark and Tinted appearance variants (same mark; compiled
  Assets.car verified to carry UIAppearanceDark + ISAppearanceTintable).
- ✅ **Orientation** — iPhone portrait-only as of build 9 (landscape was
  declared but unaudited; intentionally restricted per the premium audit).
- ✅ **Splash + launch screen** — on-brand cream; auto-hide wired in `CapacitorProvider`.
- ✅ **Status bar** — dark content for the light background.
- ✅ **Privacy usage strings** — descriptive Camera + Photo Library strings in `Info.plist`.
- ✅ **Encryption** — `ITSAppUsesNonExemptEncryption = false` (skips the per-build export prompt).
- ✅ **Push** — `aps-environment: production` entitlement present; permission is
  requested only behind an in-app soft-ask, never cold.
- ✅ **Universal Links** — `applinks:helmsportslabs.com` + AASA served, covering `/golf/*` only (`/baseball/*` removed 2026-12-16: the app is golf only, §12).
- ✅ **Category** — `public.app-category.sports`.
- ✅ **Sign in with Apple** — not required (email/password only, no third-party social login).
- ✅ **Guideline 3.1.1** — pricing nudge gated off native (§11).

---

## 14. Your steps

1. `npx cap sync ios`, then **Archive** (Xcode → Product → Archive, or Xcode
   Cloud) and **upload** build `2.0 (9)`.
2. App Store Connect → **+ Version 2.0** → paste §1, §3, §4, §5, §6; set URLs (§2).
3. **Recapture and upload screenshots** (§10) — do not reuse the 1.7 set.
4. **App Privacy** → §7. **Age rating** → §9.
5. **App Review Information** → the dedicated review accounts (entered in App
   Store Connect only) + notes (§8). **Verify every login first.**
6. Select the build (wait for "processing" to finish), set pricing **Free**, then
   **Add for Review → Submit**.

> Gotchas: the build must finish processing before it's selectable. If you ever
> add Google/social login, you'll then need Sign in with Apple (Guideline 4.8) —
> not now.
