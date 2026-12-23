# Release candidate: Helm Sports Labs 2.0 (11)

> The build runbook, prepared 2026-12-13. Everything App Store Connect asks for
> (name, description, privacy answers, review notes, age form, pictures) is on
> one page: `SUBMISSION.md`. What still blocks submission:
> `APPSTORE-READINESS-2026-12-16.md` at the repo root. Agents never archive,
> upload or submit: those steps are Nick's (`ios/CLAUDE.md`).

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
7. App Store Connect: everything in `SUBMISSION.md`, pictures included (its
   §10), then Submit for Review.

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
| 2.1 completeness | Review needs accounts that work | Review coach and player accounts, plus one account the reviewer may delete (`SUBMISSION.md` §8) | Seed script in a PR; production run waits for Nick's yes |
| 2.1 crash | Take Video without a microphone string | `NSMicrophoneUsageDescription` | Done in this build |
| 4.2 minimum functionality | Every screen is the website; native extras are push, haptics, edge swipe, offline page, universal links, appearance sync | Honest review notes now (`SUBMISSION.md` §8); a native tab bar or a Live Activity next | Notes done; native work not started |
| 1.2 user content | Team messages have no report or block | Report, block, coach remove, word filter, admin queue, terms clause | PR open (2026-12-16); migration and merge wait for Nick's yes |

Guideline 4.2 is the likeliest rejection. The notes in `SUBMISSION.md` §8 list only native
behaviour that exists; the build 9 notes claimed native tab-bar haptics, but
the tab bar is drawn by the page.

## 5. What to enter in App Store Connect

All of it is in `SUBMISSION.md`. This file held a second copy until 23 Dec 2026,
and the two had started to differ.

- Privacy answers: `SUBMISSION.md` §7
- Review sign-ins and notes: `SUBMISSION.md` §8
- Age form: `SUBMISSION.md` §9

## 6. The 13 Dec pictures (the list to take is `SUBMISSION.md` §10)

6.9-inch (iPhone 18 Pro Max, 1320 × 2868), light mode, default text size, with
the 9:41 status bar, player and coach, taken on staging from this branch:
`~/helm-audit-runs/2026-12-13-app-store/store-screenshots/`. They show the
redesign; production will look the same once main is deployed.
