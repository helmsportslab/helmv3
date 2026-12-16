# Release candidate: Helm Sports Labs 2.0 (11)

> Prepared 2026-12-13, updated 2026-12-16. Metadata base: `SUBMISSION.md`.
> Privacy (§5), review accounts and notes (§5) and age rating (§5) are now the
> same text in both files; this file replaces only `SUBMISSION.md` §10
> (screenshots). What still blocks submission: `APPSTORE-READINESS-2026-12-16.md`
> at the repo root. Agents never archive, upload or submit: those
> steps are Nick's (`ios/CLAUDE.md`).

## 1. Where things stand

| Item | State |
| --- | --- |
| Version | Marketing 2.0. `project.pbxproj` already says build 11 (#2978); `tools/ios/lib/release.sh` bumps from the current value, so the release command archives build 12. Check App Store Connect for the highest build already uploaded (Xcode Cloud) before archiving |
| Native fixes in this build | Edge swipe and scroll-edge fix (`GolfBridgeViewController`); microphone string (Take Video no longer risks a crash); synced Capacitor config; corrected privacy manifest |
| Web (Clubhouse) | The redesign (#2986), the design system (#2972) and the iPhone-pass fixes reach the app only when main is deployed to production: the shell loads `helmsportslabs.com` |
| CI | `ios-verify` on the free hosted Mac, PR #2978 |
| Review risk | See §4. App Store: not before the blockers in §4 land |

## 2. Order of operations

1. Merge #2978 (iOS kit, native fixes, the iPhone-pass Clubhouse fixes).
2. Merge the privacy and account-deletion PRs (§4), and apply the deletion
   migration after review.
3. Deploy main to production, so the app shows the redesign.
4. On a clean checkout of main: `tools/ios/bin/helm-ios verify` (it must pass
   for that exact commit, within 24 hours).
5. Archive and upload, either way:
   - Xcode: open `ios/App/App.xcodeproj`, set the build to 11, Product >
     Archive, then Distribute App > App Store Connect.
   - Or the kit: set `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_PATH` (an App
     Store Connect API key, Users and Access > Integrations), then run the
     release command from `tools/ios/README.md` yourself. It bumps the build
     number; commit that bump afterwards.
6. TestFlight: add the "What to Test" text (§3) and test on a real iPhone.
7. App Store Connect: the metadata in `SUBMISSION.md` with the corrections in
   §5, the new screenshots (§6), then Submit for Review.

## 3. TestFlight "What to Test"

```text
The redesigned Clubhouse: a new section menu, a one-at-a-time bell, and Team
Hub "Next up" in place of the old tabs.
- Switch sections from the menu; open Account from its last row.
- Open the bell and work through what is waiting.
- Team Hub: accept an event, acknowledge a post, tick a task.
- Try the largest Text Size and Bold Text: nothing should clip or overlap.
- Messages: attach a photo, and record a short video (allow the microphone).
- Swipe from the left edge to go back.
```

## 4. Review blockers and risks

From the `app-reviewer` pass of 2026-12-13 (guidelines fetched that day).

| Guideline | Problem | Fix | State |
| --- | --- | --- | --- |
| 5.1.2(i) third-party AI | CoachHelm sends team and player data to Anthropic with no consent step; the privacy policy does not name Anthropic | One-time consent before first CoachHelm use, enforced by the server; policy names Anthropic and PostHog | Done: #2988, live. The Ask digest cron was the one path without the check; fixed in #3019 |
| 5.1.1(v) account deletion | Coaches who own goals, qualifier picks, travel expenses or box scores get a 409 "contact support"; the shared demo account can be deleted by anyone signed in to it | Migration so deletion always completes; the demo account refuses deletion | Done: #2987 live, migration `20261213140000` applied on production |
| 2.1 completeness | Review needs accounts that work | Review coach and player accounts, plus one account the reviewer may delete (§5) | Seed script in a PR; production run waits for Nick's yes |
| 2.1 crash | Take Video without a microphone string | `NSMicrophoneUsageDescription` | Done in this build |
| 4.2 minimum functionality | Every screen is the website; native extras are push, haptics, edge swipe, offline page, universal links, appearance sync | Honest review notes now (§5); a native tab bar or a Live Activity next | Notes done; native work not started |
| 1.2 user content | Team messages have no report or block | Report, block, coach remove, word filter, admin queue, terms clause | PR open (2026-12-16); migration and merge wait for Nick's yes |

Guideline 4.2 is the likeliest rejection. The notes in §5 list only native
behaviour that exists; the build 9 notes claimed native tab-bar haptics, but
the tab bar is drawn by the page.

## 5. App Store Connect corrections to `SUBMISSION.md`

### App Privacy (same as SUBMISSION.md §7)

**Does this app collect data?** Yes. **Is it used to track you?** No: no ad
networks, no data brokers, no cross-company linking, and no App Tracking
Transparency prompt (`NSPrivacyTracking` false, no tracking domains).

One answer for App Store Connect, the same as `ios/App/App/PrivacyInfo.xcprivacy`
(settled 2026-12-16, `APPSTORE-READINESS-2026-12-16.md` S3). **Every type is
linked to the user, none is used for tracking.** Linked is the safe answer for
the two analytics types too: Sentry sets the user id, and Datadog's page
addresses carry user and player ids, so neither is anonymous enough to call
"not linked".

| App Store Connect type | Specifics | Purpose | Source |
| --- | --- | --- | --- |
| Contact Info > Name | Profile name | App Functionality | account |
| Contact Info > Email Address | Sign-in email | App Functionality | account |
| Identifiers > User ID | Account id | App Functionality | Supabase auth |
| Identifiers > Device ID | Push token | App Functionality | APNs |
| User Content > Photos or Videos | Profile photo, message and document photos and videos | App Functionality | uploads |
| User Content > Audio Data | Sound in a video recorded for a team message | App Functionality | camera + microphone |
| User Content > Other User Content | Messages, posts, replies, notes | App Functionality | team messages |
| Location > Precise Location | Once, when a coach sets the team's course from the device | App Functionality | Settings > course location |
| Diagnostics > Crash Data | Error reports | App Functionality | Sentry |
| Diagnostics > Performance Data | Traces, load times, web vitals | App Functionality, Analytics | Sentry, Datadog RUM, Vercel Speed Insights |
| Usage Data > Product Interaction | Screens opened, taps | Analytics | Datadog RUM, PostHog, Vercel Analytics |
| Other Data | Golf rounds, shots, stats | App Functionality | rounds |

Not collected: Financial Info (nothing is sold in the app), Health and Fitness,
Contacts, Browsing or Search History, Sensitive Info, Coarse Location.
Third parties that receive data are named in the privacy policy
(`/privacy`): Anthropic (CoachHelm, only after the in-app consent), Sentry,
Datadog, PostHog, Vercel, Supabase, Resend, Apple Push Notification service.
Session Replay is off in the iOS app (Sentry and Datadog).

### App Review information (same as SUBMISSION.md §8)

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

**Review notes (paste this):**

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

### Age rating (same as SUBMISSION.md §9)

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

## 6. Screenshots (replaces §10)

6.9-inch (iPhone 18 Pro Max, 1320 × 2868), light mode, default text size, with
the 9:41 status bar, player and coach, taken on staging from this branch:
`~/helm-audit-runs/2026-12-13-app-store/store-screenshots/`. They show the
redesign; production will look the same once main is deployed.
