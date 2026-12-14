TITLE: Clubhouse · Push notifications and the bell (both, phone lock screen and desk bell): a sender's email address becomes the title, and the other titles are Title Case with "Please" and hyphen minus signs
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, role:player, surface:mobile, needs-device-check, severity:p2, source:claude

## Where

- Production: every push sent to a GolfHelm user (iPhone lock screen and Notification Center in the native app), and the in-app bell row written by the same fan-out (`/golf/dashboard`, bell)
- Preview fixtures: none draw a push. The bell rows can be seen on `/clubhouse-preview/home` (bell open); the push itself needs the iOS Simulator (`xcrun simctl push`) or a real iPhone
- Role: both (messages reach coaches and players; task, RSVP and round pushes go to one or the other)
- Viewport: iPhone lock screen (native app); desk bell for the in-app copy
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-sim-lock-light: iOS Simulator lock screen with a "new_message" push whose payload has no coach or player name, so the title reads "Message from <test address>@example.test" (fake address only)
- player-sim-lock-light: a "task_reminder" and an "event_rsvp_reminder" push stacked, showing "Task Reminder" / "RSVP Reminder" and "Please RSVP for …"
- coach-sim-lock-light: a "round_submitted" push for a round under par, showing the hyphen in "(-2)"
- coach-desk-light: the bell (`/clubhouse-preview/home`) with a message row, to show the in-app title uses the same sender name

## Steps to reproduce

1. Read `generatePushPayload` in `src/lib/notifications/push.ts` and the sender-name fallback in `src/lib/notifications/golf-message-fanout.ts`.
2. In a test, call `generatePushPayload('new_message', { senderName: 'coach.test@example.test', preview: 'Hi' })` (the fan-out passes the sender's email as the name when the coach row has no `full_name` and the user is not a player).
3. Call it for `task_reminder`, `event_rsvp_reminder`, `round_submitted` (with `scoreToPar: -2`) and an unknown type.
4. Optional, on the Simulator: send the payloads with `xcrun simctl push` and look at the lock screen.

## Actual

- Message pushes and bell rows are titled "Message from coach.test@example.test" when the sender has no name on file: the fan-out falls back from the coach's `full_name` to the player's name, then to `users.email`, then to "Someone" (`golf-message-fanout.ts:102-105`), and both the bell title (`:211`) and the push title (`push.ts:129`) print it.
- Ten fixed titles are Title Case: "Team Announcement", "New Task Assigned", "Task Reminder", "RSVP Reminder", "New Qualifier Posted", "Round Submitted", "New CoachHelm Insight" (fallback), "Qualifier Updated" (fallback), "Task Completed" and "New Development Plan".
- The RSVP body is "Please RSVP for …" (`push.ts:155`). Task bodies wrap the title in straight quotes (`"…" is due soon`, `completed "…"`, `:149`, `:224`).
- A round under par prints a hyphen, "(-2)", because the number is printed raw (`push.ts:172`); an even round prints nothing, because `0` is falsy.
- An unknown type sends the app name as the title and "You have a new notification" as the body (`push.ts:243-244`).

## Expected

A push title says what happened in sentence case, with no app name; the body is a full sentence; numbers use a true minus and "E"; a person is named by what we know ("Your coach", "A teammate"), and an email address never reaches a lock screen.

Constitution: Article XVIII ("Notifications and email"): "Short informative titles with no app name and no niceties"; ("Names"): "Name what you know and never invent: "Your coach" or "A teammate" beats "Someone", and an email address or ID must never reach a lock screen"; ("Capitalisation"): one style per element type, and the in-app UI is sentence case (`DESIGN_LANGUAGE.md` §6); ("Glyphs and numbers"): "The true minus (−) for negatives". Article XV lists "Title Case or placeholder copy" in notifications as a feel defect.

## Measurements

From source on `b0a82e2`:
- 1 path that puts an email address in a title (message fan-out), feeding 2 surfaces (push and bell).
- 10 Title Case titles, 1 "Please", 2 straight-quote pairs, 1 hyphen-minus path, 1 app-name title.
- "Someone" fallbacks also in `src/lib/notifications/email.ts:500` and in Messages UI (`ConvPreview.tsx:67`, `TypingMini.tsx:25`, `TypingRows.tsx:27`); those never show an email but are the "Someone" the Constitution names.
- Not sent to a real device for this issue.

## Code

- `src/lib/notifications/golf-message-fanout.ts:102-105` (email fallback): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/lib/notifications/golf-message-fanout.ts#L102-L105
- `src/lib/notifications/golf-message-fanout.ts:211` (bell title): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/lib/notifications/golf-message-fanout.ts#L211
- `src/lib/notifications/push.ts:129-244` (`generatePushPayload` titles and bodies): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/lib/notifications/push.ts#L129-L244
- `src/lib/notifications/push.ts:172` (raw score to par): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/lib/notifications/push.ts#L172
- The UI's own formatter that already prints "−2" and "E": `src/clubhouse/lib/format.ts:6-29`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/lib/format.ts#L6-L29
- Tests that should catch it: `src/test/lib/notifications/push.test.ts`, `src/test/lib/notifications/golf-message-fanout.test.ts`.

## Cause

The push copy lives in `src/lib/notifications/`, outside the Clubhouse copy tests (`src/clubhouse/__tests__/error-copy.test.ts`, `copy-apostrophes.test.ts`), so it never went through the Clubhouse sentence-case and glyph rules. The fan-out picks any non-empty string as a name, email included.

## Proposed fix

Proposal:
- In the fan-out, never fall back to `users.email`. Use the coach's or player's name, else a role word from what is known ("Your coach", "A teammate", "Your team").
- Rewrite the ten titles in sentence case without "New" filler where the body names the thing ("Team announcement", "Task due soon", "RSVP needed", "Qualifier posted", "Round posted", "Task done", "Development plan"), drop "Please", use curly quotes, and print score to par through `formatToPar` (true minus, "E" for even).
- Replace the unknown-type fallback with a specific line or skip the push.
- A table test over every `NotificationType` asserting: no `@` in any title, no Title Case beyond the first word and proper nouns, no "Please", no hyphen before a digit.

## Acceptance criteria

- [ ] `generatePushPayload('new_message', …)` and the bell row never contain an email address, for a sender with no name on file.
- [ ] Every fixed push title is sentence case and none is the app name.
- [ ] "Please" and straight quotes are gone from push bodies.
- [ ] A round 2 under par prints "−2" (U+2212) and an even round prints "E".
- [ ] A table test covers every notification type with optional fields missing (Article XVIII "How to check").
- [ ] Checked once on the iOS Simulator lock screen with fake data.

## Verify

- `npm run test:file -- src/test/lib/notifications/push.test.ts`
- `npm run test:file -- src/test/lib/notifications/golf-message-fanout.test.ts`
- `xcrun simctl push booted <bundle id> <payload.json>` with a fake sender; real iPhone optional.

## Links

- Article XVIII and Article XV of `docs/design/UI_CONSTITUTION.md`; Appendix A row "Push and email rendering".
- Tracking: ISSUE_TRACKING
