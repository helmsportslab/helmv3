# Release candidate: Helm Sports Labs 2.0 (11)

> Prepared 2026-12-13. Metadata base: `SUBMISSION.md` (the 2.0 package written
> for build 9); this file lists what changed since and replaces its §7, §8, §9
> and §10 where they differ. Agents never archive, upload or submit: those
> steps are Nick's (`ios/CLAUDE.md`).

## 1. Where things stand

| Item | State |
| --- | --- |
| Version | Marketing 2.0. The project says build 10; the release command bumps it to 11 when it archives |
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
| 5.1.2(i) third-party AI | CoachHelm sends team and player data to Anthropic with no consent step; the privacy policy does not name Anthropic | One-time consent before first CoachHelm use, enforced by the server; policy names Anthropic and PostHog | PR in progress |
| 5.1.1(v) account deletion | Coaches who own goals, qualifier picks, travel expenses or box scores get a 409 "contact support"; the shared demo account can be deleted by anyone signed in to it | Migration so deletion always completes; the demo account refuses deletion | PR in progress |
| 2.1 completeness | Review needs accounts that work | Review coach and player accounts, plus one account the reviewer may delete (§5) | Nick |
| 2.1 crash | Take Video without a microphone string | `NSMicrophoneUsageDescription` | Done in this build |
| 4.2 minimum functionality | Every screen is the website; native extras are push, haptics, edge swipe, offline page, universal links, appearance sync | Honest review notes now (§5); a native tab bar or a Live Activity next | Notes done; native work not started |
| 1.2 user content | Team messages have no report or block | Report message and mute a member | Not started |

Guideline 4.2 is the likeliest rejection. The notes in §5 list only native
behaviour that exists; the build 9 notes claimed native tab-bar haptics, but
the tab bar is drawn by the page.

## 5. App Store Connect corrections to `SUBMISSION.md`

### App Privacy (replaces §7)

Linked to the user except Usage Data, none used for tracking:

| Data type | Specifics | Purpose |
| --- | --- | --- |
| Contact Info | Name, email address | App Functionality |
| Identifiers | User ID, device ID (push token) | App Functionality |
| User Content | Photos or videos; other user content (messages, posts, notes) | App Functionality |
| Location | Precise location, only when a coach sets the team's course from the device | App Functionality |
| Other Data | Golf rounds, shots and stats | App Functionality |
| Diagnostics | Crash data, performance data (Sentry sets the user id, so these are linked) | App Functionality, Analytics |
| Usage Data | Product interaction (PostHog, Datadog), **not linked** to the user | Analytics |

These match `ios/App/App/PrivacyInfo.xcprivacy` as of this build.

### App Review information (replaces the notes in §8)

Do not use the shared demo account for review: it is the account prospects
sign in to, and it cannot be deleted. Give Apple a dedicated coach account and
a dedicated player account on the demo team, plus one more account that the
reviewer may delete. Before submitting, sign in to each one on a phone, and
delete the spare account once yourself to check that the deletion succeeds.

```text
GolfHelm is the team app for college golf programs: coaches run the roster,
schedule, qualifiers and messages; players log rounds and see their stats.
Accounts come from the team (a team code or a coach's approval), so please
use the accounts provided.

Native behaviour to try:
1. Push notifications: an in-app explanation comes first, then the iOS
   prompt; a notification opens the screen it is about.
2. Haptics on scoring controls and segmented controls (Rounds > New round).
3. Swipe from the left edge to go back.
4. Universal links: helmsportslabs.com/golf links open in the app.
5. Dark mode, Bold Text and Reduce Transparency follow the iPhone's settings.
6. With no connection, the app shows its own offline screen.

CoachHelm (the AI coach) asks before it sends anything to its AI provider,
Anthropic, and works only after you agree.

Delete account: Settings > Account > Delete account. Use the spare account
provided; it deletes completely.

There is nothing to buy in the app: programs are invoiced; players are free.
Team messages are private to each team; coaches moderate them.
The backend is production and stays up during review.
```

### Age rating (replaces §9)

Answer the 2026 questionnaire yourself. Team messaging lets members message
each other, so answer the user-communication questions honestly rather than
"None".

## 6. Screenshots (replaces §10)

6.9-inch (iPhone 18 Pro Max, 1320 × 2868), light mode, default text size, with
the 9:41 status bar, player and coach, taken on staging from this branch:
`~/helm-audit-runs/2026-12-13-app-store/store-screenshots/`. They show the
redesign; production will look the same once main is deployed.
