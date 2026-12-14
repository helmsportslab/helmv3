TITLE: Clubhouse · Every tab (both, native iOS app): text outside paragraphs and headings cannot be selected or copied, because the body is user-select none
LABELS: clubhouse, kind:bug, product:golfhelm, role:coach, role:player, surface:mobile, needs-device-check, severity:p3, source:claude

## Where

- Production: every Clubhouse route inside the native iOS app (Capacitor adds `body.capacitor`); the web and installed web app are not affected
- Preview fixtures (to read the markup; the rule only applies in the app): `/clubhouse-preview/calendar` (event location and notes), `/clubhouse-preview/home` (coach), `/clubhouse-preview/coachhelm-ask?state=play` (answer with figures), `/clubhouse-preview/settings?section=team` (invite link, team code)
- Role: both
- Viewport: native iPhone 402 × 874 and native iPad
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-native-iphone-light: long-press on a Calendar event's location (a course address) shows no selection or callout
- coach-native-iphone-light: long-press on a stat value in a table cell on Stats shows nothing
- coach-native-iphone-light: long-press on a paragraph in a CoachHelm answer does select (for comparison)

## Steps to reproduce

1. Build and open the iOS app on a device (or simulator) and sign in with a test coach.
2. Open Calendar, open an event and long-press its location or time.
3. Open Stats and long-press a number in a table.
4. Open a CoachHelm answer and long-press a sentence.

## Actual

- `body.capacitor` sets `user-select: none` and `-webkit-touch-callout: none` on the whole body (`src/app/globals.css:3534-3546`).
- Selection comes back only for `input`, `textarea`, `[contenteditable]`, `.selectable`, `p`, `h1`-`h6` and `span` (`:3548-3563`), and for GolfHelm the next rule takes `span` away again unless it has `.selectable` (`:3564-3571`, NAT-08).
- The Clubhouse uses `.selectable` 0 times and its stylesheets set `user-select: text` 0 times. So in the app, any text in a `div`, `li`, `td`, `dd`, `dt`, `label`, `time`, `a` or a plain `span` cannot be selected or copied: event locations and times, roster names and emails, stat cells, round scores, the team invite code, error codes such as "CH-8024" that support asks for.
- Steps 2 and 3 select nothing; step 4 works because CoachHelm answers render as `<p>`.

## Expected

Content text can be selected and copied in the app as on the web; only chrome (buttons, tabs, bars, chips) is non-selectable. Message bubbles keep their own long-press (their Copy action replaces selection), which the existing bubble rule already handles.

Constitution: Article VII (Native feel on the phone), pitfall column of the table: "`user-select: none` on the body breaks copy and VoiceOver". Preamble 3: "Native means behaving like the platform: its gestures …".

## Measurements

From source on `b0a82e2`:
- Global rules: body none (1), re-enable list (13 selectors), golf span none (1), bubble none (1).
- Clubhouse opt-ins: `.selectable` 0, `user-select: text` 0. Clubhouse `user-select: none` on controls (`base.css:113-118`): fine, scoped to controls.

## Code

- `src/app/globals.css:3530-3571`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/app/globals.css#L3530-L3571
- `src/app/globals.css:4068-4092` (the mobile chrome rule, scoped correctly to `aside`, `header`, `footer`, tablists and toolbars): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/app/globals.css#L4068-L4092
- `src/components/providers/CapacitorProvider.tsx:61-66` (adds `body.capacitor`): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/components/providers/CapacitorProvider.tsx#L61-L66
- `src/clubhouse/styles/base.css:113-118` (controls none, the right scope): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/base.css#L113-L118

## Cause

The "iOS native feel layer" predates the Clubhouse and takes the opposite default: everything off, content opted back in by tag. The Clubhouse renders most content in `div`, `td` and `span`, which that list does not cover, and NAT-08 then removed `span` for golf to stop long-press on chips starting a selection.

## Proposed fix

Proposal:
- Inside `[data-ui='clubhouse']`, invert the default: leave text selectable and make chrome non-selectable by role and class (buttons, `[role=tab]`, `[role=toolbar]`, the tab bar, chips, segmented controls), which `base.css:113-118` already mostly does.
- Keep `-webkit-touch-callout: none` on controls and links only, not on the body, so a long-press on content offers Copy.
- Keep the message-bubble rule as is.
- Check on device that NAT-08 (long-press on a chip starting a selection) does not come back.

## Acceptance criteria

- [ ] In the iOS app, a long-press on an event location, a stat cell, a roster email and an error code offers selection and Copy.
- [ ] A long-press on a button, tab, chip or bar does not start a selection (NAT-08 stays fixed).
- [ ] Message bubbles still open the reactions row without an iOS highlight.
- [ ] VoiceOver can read and select text in those places (needs device).

## Verify

- Device check on iPhone and iPad in the native build (needs device).
- `rg -n "user-select" src/app/globals.css src/clubhouse/styles` to confirm the new scope.

## Links

- MDN user-select: https://developer.mozilla.org/en-US/docs/Web/CSS/user-select
- `docs/design/UI_CONSTITUTION.md` Article VII.
- Tracking: ISSUE_TRACKING
