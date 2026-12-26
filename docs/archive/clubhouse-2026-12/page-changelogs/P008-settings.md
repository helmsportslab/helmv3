# P008 — Settings: changelog

## 2026-10-21 — Text boxes read the event before the state updater

```text
Design package: none (follow-up to the nightly WebKit finding)
PR/commit:      see git log (claude/clubhouse-eager-event-read)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

The name, team, season, state and golf boxes read the typed value in the
change handler and hand it to the draft setter. Before, the read sat inside
the state updater and could see the box after React had reset it, so a name
typed around hydration was lost. ESLint now bans the pattern in
`src/clubhouse`.

## 2026-10-21 — A coach's title in Account › Profile

```text
Design package: spec C (coach parity, section B)
PR/commit:      see git log (parity/roster-settings)
Contract IDs:   none new; CH-8001 text (name, a coach's title, or photo)
Actions:        none (saveProfile stays a client write under RLS)
Data impact:    reads and writes golf_coaches.title (own row,
                golf_coaches_update_own); no migration
Held items:     none
```

### Changed

- Desktop: a coach's Profile card pairs Full name with Title (placeholder
  "Assistant coach", 100 characters, `autoComplete="organization-title"`,
  help "With your name in Messages, on announcements and in Team settings.").
- Phone: the Profile sheet has a Title row under Full name, coaches only.
- `loadSettings` reads `full_name, avatar_url, title`; `ChProfileInput` gains
  `title` ('' for players); `saveProfile` writes `title: trimmed || null` for a
  coach. Players have no title and their write never names it.
- No "Coaching profile" section: bio and phone have no reader, and a phone
  would be readable by players in the same organization.

### Why

- The title is read with the coach's name in Messages, Hub announcements and
  Team › Coaching staff, but could only be set at onboarding.

### Verification

- `settings.test.tsx` (desktop Title, save payload, none for a player; phone
  sheet Title and save, none for a player), `settings-server.test.tsx` (the
  coach select pinned, the write trimmed and blank as null).
- Screenshots: see VERIFY.md Screenshots (1280 card, 390 sheet).

## 2026-10-21 — Settings boxes use the shared hydration guard

```text
Design package: none (follow-up to the nightly WebKit finding)
PR/commit:      see git log (claude/clubhouse-login-hydration)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `Field` and `FieldRow` take their read-only-until-hydrated props from
  `useHydrationGuard` (`lib/use-hydration-guard.ts`), shared with sign in.
  No change on screen.

## 2026-10-21 — Text typed before the page hydrates is no longer lost

```text
Design package: none (nightly journeys finding)
PR/commit:      see git log (claude/clubhouse-webkit-name-save)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- `Field` (desktop) and `FieldRow` (phone) are read-only until React has
  hydrated them (`useHydrated`, now in `lib/use-hydrated.ts`; CoachHelm
  re-exports it). `controls.css` keeps the box looking like any other while
  it waits (`data-ch-hydrating`).

### Why

- The nightly journeys failed in WebKit: "a player changes their name" left
  the first name at its saved value while the last name saved. Text typed
  into the server markup is wiped when the controlled value is applied at
  hydration, so the first box lost its text and the second, typed later,
  kept it. A person or a test now waits for the box instead of losing text.

### Verification

- `field-hydration.test.tsx`: read-only in the server markup, editable after
  `hydrateRoot`.

## 2026-10-19 — Settings on an iPad: every section in view

```text
Design package: none (complete-and-elevate plan, lane W4c)
PR/commit:      see git log (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Tablet tier (821 to 1180px, end block of `settings.css`): on a canvas under 861px the section strip wraps onto a second line instead of scrolling sideways with "Preferences" cut in half.

### Why

- The strip's scrollbar is hidden, so nothing said there was more; a tablet has the height.

### Verification

- WebKit, touch, 834 and 1024: the strip's scrollWidth equals its clientWidth at 834; one row at 1024; the side rail at 1180 is unchanged.

## 2026-10-19 — Settings saves one way, reads at a measure, and ends with its danger zone

```text
Design package: none (complete-and-elevate plan, lane L7: Settings that feel like the rest of the app)
PR/commit:      lane L7 commits on agent/clubhouse-complete
Contract IDs:   80303, 80901, 80902, CH-8405
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Desktop layout: the section navigator (208px, 10px radius, tighter rows, still sticky and `?section=` addressed) and a 640px column sit together at the centre of the canvas under the page head, instead of a 1000px column that put every switch far from its label.
- Saving, one pattern. A card that needs an explicit save (profile, email change, password, team details, scoring, reminders, golf details, asking to join) shows its save bar only while there is something to save: "Unsaved changes" with Discard and Save changes; the button is busy while the save is out; a landed save gives the success haptic and the bar says Saved for 1.8 seconds at the same height, then goes. The bar sits at the foot of the view while its card is taller than the view. Cmd or Ctrl+S saves the card; Enter still saves only the email change and the join request (82001). The disabled grey button is gone.
- Autosaving settings (every switch, segment and slider on Notifications and CoachHelm, quiet mode, the weekly email) say Saved in their own row for 1.8 seconds, inside the label's line so nothing moves. Sliders and the priority list say it in their card's head. The line "Changes save as you make them" over the CoachHelm title is gone on desktop (the phone keeps its line under the title). A failed save still puts the control back and toasts.
- The team code is one style: 28px tabular Instrument Sans, set in an inset well with Copy code, Copy link and Share beside it; Copy says Copied for 1.8 seconds. The phone's code card, the staff invite code and the desktop card share the same rule (the old tracked JetBrains Mono code is gone). The phone card gains Copy code.
- Hit areas: the priority reorder arrows (30px) and the setting segments (26px, such as alert sensitivity) now reach 44px, and the arrows sit 14px apart so their reaches do not overlap.
- Phone Account: the Profile group's one row is now "Name and photo" with the group's caption under it, so it no longer repeats its own heading or leaves an empty gap before Sign in.
- Danger zone: Account ends with Session (Sign out, plain) and then a Danger zone card holding Delete account alone, in red; a player's Team card is plain and Leave team sits in its own Danger zone card after it. The confirmations are unchanged.

### Why

- A coach edits a form here once or twice a season, so the page has to say plainly whether something is saved; the old pattern showed a disabled button, a status line far from what changed, and three code styles.

### Verification

- `settings-save-bar.test.tsx` (9 tests: the bar appears only when dirty, Discard, busy then Saved, invalid, Cmd+S, Enter, password, Danger zone last, row Saved, Copy code); `settings.test.tsx`, `settings-staff.test.tsx`, `settings-server.test.tsx`, `wiring-p008-settings.test.tsx` updated where they asserted the disabled button or the status line.
- WebKit captures, 1280 and 390, light and dark, of every section and a dirty form, before and after, in the lane scratch folder; looked at.

## 2026-10-19 — Sign out is not drawn red

```text
Design package: none (complete-and-elevate plan, lane L3: empty, first-run and failure states)
PR/commit:      lane L3 commits on agent/clubhouse-complete
Contract IDs:   81901
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- On the phone Settings list, Sign out uses the standard row ink. Red is kept for destructive actions, and signing out is not one.

### Why

- Red means under par, the pin or a destructive action; signing out ends a session and loses nothing.

### Verification

- `settings.test.tsx` (the button keeps no danger class); captured after only on `/clubhouse-preview/settings?state=player`, phone, light (the row reads in the standard ink); no before capture.

## 2026-10-18 — Wave 10: team code and what joining does

```text
Design package: none (wave-10 first-run review, row 5; A)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   CH-8012, CH-8013, CH-8206, CH-8302, CH-8502, CH-8503, CH-8705
Actions:        none
Data impact:    none
Held items:     whether code and link joins should need approval (owner)
```

### Changed (2026-10-18, wave-10 first run)

- "Invite code" is now "team code" on Team (desktop and phone), the toasts,
  the replace confirm and the player's Join a team field; "join link" is
  "invite link".
- Team's Invite players card no longer tells the coach they approve every
  player (decision A, copy only): "Players who sign up with your team code or
  open your invite link join right away. You can remove anyone from Roster."
  The phone card's line says the same in one sentence. Join a team (the
  Settings path, which does send a request) keeps its approval wording.
- Leave team: "To come back, you’ll need the team code or an invite link
  from your coach."

## 2026-10-18 — Wave 8: premium details

```text
Design package: none (wave-7 premium review, items 12, 16)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, wave-7 premium)

- A profile photo that doesn't load falls back to the initials (desktop
  Account, phone Account sheet and the phone Settings row); Replace and Remove
  still apply to the saved URL.
- Phone: the profile row's ringed coin is inset by its 4px ring, so the ring
  meets the column's 20px edge.

## 2026-10-18 — Wave 7: player Settings

```text
Design package: none (wave-7 player journey review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, Golf profile)

- Golf details say "Your coaches and teammates see your handicap and class
  on the roster."
- The phone's identity line shows the handicap the roster shows: the index
  when set, else the handicap.

## 2026-10-18 — Wave 6: Team settings

```text
Design package: none (wave-6 coach workflow review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, wave 6)

- Desktop Team opens on Invite players, then Team details.
- Phone Team: the timezone sentence moves from Scoring and format to Team
  details, where the timezone row is.
- Desktop Team details: a problem names its field (`ChProblem.field`), so
  Team name, School name and State are marked invalid with the problem as
  their help; the save bar keeps its line.

### Added (2026-10-18, wave 6)

- Declining an assistant coach request asks first (CH-8511): a dialog on
  desktop, an action sheet on the phone, with Keep request and Decline.

### Verification (2026-10-18, wave 6)

- WebKit (Playwright, dev preview, 1280): Team opens Invite players, Team
  details, Coaching staff; a cleared Team name is `aria-invalid` with "The team
  needs a name." under it and in the save bar; Decline asks "Decline Avery
  Lee?".

## 2026-10-18 — Wave 3 accessibility: card titles under the page title

```text
Design package: none (wave-3 accessibility review, items 14)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, a11y wave 3)

- Desktop: each settings card's title is an `h2` under the page's `h1`; it was
  an `h3`, a skipped level. Its look keys on `.ch-surface__title` and is
  unchanged.

### Verification (2026-10-18, a11y wave 3)

- `npm run test:file` on the settings tests (5 files).
- WebKit (Playwright, dev preview, axe-core, 1280, light and dark): Settings
  and Preferences heading-order findings 4 to 0.

## 2026-10-18 — Wave 3: the section rail's focus ring reads at night

```text
Design package: none (wave-3 accessibility review, items 1)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, accessibility: rail ring)

- The section rail's focus ring is solid `--ch-border-focus`; its night
  override to the 45% green rule is gone: dark 2.57:1 to 7.8:1 (light already
  drew the global ring, 7.23:1). The Preferences switches take the shared
  solid ring (P001).

### Verification (2026-10-18, accessibility: rail ring)

- WebKit (Playwright, dev preview): rail row and Preferences switch rings
  measured light and dark, close-ups checked.

## 2026-10-18 — Wave 3: Head coach, list-style hints, the shared line

```text
Design package: none (wave-3 design review, items 2, 5, 15)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, identity and page-head line)

- Desktop: the line under the title says "Head coach · Varsity" for a head
  coach, as the phone list and the sidebar do, where it said "Coach"
  (`viewerRoleLabel`, `model.ts`).
- The section rail's hints are lists: "Email, push", "Priorities, alerts",
  "Handicap, team", "Motion, haptics, units".
- On desktop the page head sits on the shared line: the main takes
  `--ch-page-gutter` (40px) at its sides and `--ch-page-head-top` (34px) above
  the head (tokens.css), and keeps its own max width, so at 1280 and below the
  title holds still between tabs. The head has no eyebrow, so the top adds its
  24px.

### Verification (2026-10-18, identity and page-head line)

- `npm run test:file` on `settings.test.tsx` (the line now expects "Head coach")
  and `wiring-p008-settings.test.tsx`.
- WebKit (Playwright, dev preview): every full-head tab title (Home, Hub, Stats,
  Calendar, Settings, Qualifiers, Rounds, Classes, CoachHelm) at y 156 (156.9 on
  Rounds) at 1280 and 1440, and at x 284 at 1280; at 1440 a page narrower than
  the canvas still centres (Home x 320, Settings 340, CoachHelm 290). Loading
  states keep the loaded head line. At 1024 the same line holds where a page's
  narrow layout does not take over (Settings keeps its 16px); at 390 every main
  keeps its phone padding.
- `clubhouse:check`, `typecheck:fast` and eslint pass. `clubhouse:css` exits 1
  on five `shell.css` findings (lines 3743 to 3822) from earlier work, none in
  this change.

## 2026-10-18 — Polish: the phone list says when nothing loaded

```text
Design package: none (wave-2 states review rows; no new pattern)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   CH-8214
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, states review)

- Phone: when every read fails, the list opens with "Settings didn’t load"
  and Try again above the identity row (CH-8214, `everyReadFailed`), where it
  stood silent over sections that each held only a notice. One or some
  failures leave the list as it is; each section says so in its place.

### Verification (2026-10-18, states review)

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` exits 1 on five
  `shell.css` findings from commit 3730926bb, none in this change.
- WebKit (Playwright, dev preview, 390px): `?state=failed` shows CH-8214
  with Try again above the identity row; `?state=partial` does not.

## 2026-10-17 — Polish: notification summaries in sentence case

```text
Design package: none (polish review rows; no new pattern)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Phone: the Notifications row and each kind's summary read in sentence
  case, "Email, push" and "In app, push (some)", where the second channel was
  capitalized mid-list (`SettingsPhone.tsx`, `NotificationsPhone.tsx`).
- Tabular figures restored (review row 18): 8 rules in `settings.css` that set
  `font` on a figure (counts, codes, ranks, row values, the slider value) now
  set `font-variant-numeric: tabular-nums` after it.

### Verification

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `clubhouse:css`, `typecheck:fast` and eslint. The WebKit pass is the
  coordinator's.

## 2026-10-17 — Wiring checked against production: reminders off out of order, the request after Ask to join

```text
Design package: none (no new design; the two times stay on screen while out of order)
PR/commit:      uncommitted (Clubhouse wiring pass, P001–P015)
Contract IDs:   80511 and 80403 (behaviour clarified in CONTRACT.md)
Actions:        ACT-P008-SAVE-REMINDERS, ACT-P008-REQUEST-JOIN
Data impact:    none (same writes; one write that would fail is no longer sent)
Held items:     none
```

### Changed

- **Event reminders** (`Team.tsx` `RemindersCard`): the order of the two times
  is checked whether or not reminders are on, as the database CHECK and
  Fairway's panel do. Times left out of order and then switched off used to send
  and fail with a database error; now Save stays off with CH-8111, and the two
  times stay on screen so they can be fixed.
- **Join a team** (`hooks.ts` `useMembership`): after Ask to join, the page's
  fresh read replaces the form with the waiting request (CH-8303) at once, on
  desktop and the phone. The card held the requests it opened with, so the form
  stayed until the section was reopened.

### Why

- Wiring pass against production (`FairwaySettingsGeneral`,
  `FairwaySettingsCoachingIntelligence`, `JoinTeamSection`) and the live RLS
  policies (read-only). Every other control matched production's table, columns,
  filters, action and role check; WIRING.md "Production parity" lists what was
  checked.

### Verification

- `npx vitest run src/clubhouse/__tests__/wiring-p008-settings.test.tsx` (4
  tests; the two fix tests fail without their fix) and the existing Settings
  suites (settings, settings-server, settings-staff, settings-philosophy-save,
  settings-distance-units, course-location, logic): 323 passed. jsdom only; not
  seen in Safari or on an iPhone. No screenshots: the visible change is a Save
  that stays off and two sliders that stay drawn.

## 2026-10-17 — Back over the list, the priority order after a failed save, one read per table, warning ticks

Owner: "fix it don't tell me it's not fixed". The rest of the Settings list:
a Profile, Change email or Password sheet over the Settings list is a history
entry, so Back closes it, or asks first with edits, and Settings stays (checked
in WebKit at 390px); a failed CoachHelm save puts back only the fields nothing
has changed since, so a second priority move that lands is what the screen
keeps; the loader reads the philosophy and team rows once each; the four
desktop confirms for things that cannot be taken back give the warning tick.
Each fix has a test that fails without it; Settings tests pass (271).

## 2026-10-17 — A refused save says why; Back over an edit sheet asks first

Owner request: "fix whatever needs it". Two bugs from VERIFY (2026-10-02,
"Found and not fixed"), and two stale doc lines.

- **A refused save says why** (`saveFailureBody` and `refineSaveFailure` in
  `parts.tsx`; `useInstantSave`, `useSaveAction`, the CoachHelm autosave queue,
  the course location). The second line of the error toast is chosen by cause:
  only a save that got no answer (a throw, no reason, the browser's network
  wording) says "Check your connection and try again." A policy refusal,
  including one the database words as "violates row-level security", says
  "Your account doesn’t have access to do this."; an expired sign-in says the
  session ended; a short server sentence shows as written; any other technical
  refusal says "The server didn’t accept the change. The error has been
  reported." Same codes (CH-8005 to CH-8022); the catalog says how the line is
  chosen.
- **Back over an edit sheet asks first** (CH-8509; `SettingsPhone`,
  `HeldSheetsContext` in `phone/sheets.tsx`). On the phone, the browser's Back
  or the iOS edge swipe while an edit sheet holds edits over a section popped
  the section and dropped the edits without asking. Now the section stays and
  the sheet asks its discard question, as Cancel does; while a save is in
  flight Back does nothing. A clean sheet still goes with its section.
- **Docs**: DESIGN no longer lists the phone design as open (approved
  2026-09-30); CH-8320 no longer calls migration 20261008150000 held (applied
  2026-10-11, `supabase/migrations/HELD.md`).

Screenshots were not taken (the toast's second line and the question on Back are
the visible changes). Verification: `settings.test.tsx`, jsdom only. The refusal
cases and the held-Back cases fail without the fix; the network-path cases
("Load failed", a throw, "Failed to fetch") and the clean-sheet Back case guard
behaviour that did not change. Not yet seen in Safari, the Simulator or on an
iPhone. The Back over the list, the two-move priority order, the double reads
and the desktop confirms' warning tick were fixed the same day (next entry).

## 2026-10-16 — Push on this device in the iPhone app

Release blocker 12 (finding N2). Notifications › This device only knew web
push, which the app's WebView does not have, so in the app the row was hidden
and push could not be turned on. In the app it is now the app's own push
(`useNativePush`; docs/clubhouse/phone/push-opt-in.md): before iOS has asked, a
switch that shows iOS's prompt (CH-8902); after, what iOS says, On or Off, with
how to change it and Open iOS Settings, which opens GolfHelm's page in the
Settings app (CH-8903). Coming back from Settings reads iOS again, and push
turned on there registers with Apple at once. Send a test stays web only (its
route sends web push). The wide layout gets the same row. The browser's row is
unchanged. Not yet seen on a device (VERIFY).

## 2026-10-14 — Sign out ends in one request

Found on the local stack (Playwright WebKit, coach and player): Sign out cleared
the active team through a server action, and a server action that writes a
cookie re-renders the page it was called from, so the dashboard refreshed under
the jump to login (a skeleton frame, about a second of work, and a "TypeError:
Load failed" into the error boundary).

- **One sign-out request** (`POST /api/golf/auth/sign-out`, lib/sign-out.ts
  `chEndSession`): the session ends and the active team clears in one response,
  nothing re-renders; if it fails the browser signs itself out (global, then
  local). Same path after Delete account. Verified: route 200 in about 60ms, no
  errors, no session or team cookie left, /golf/dashboard sends you to login.
  Tests: route.test.ts, native.test.tsx, settings-server.test.tsx.

## 2026-10-14 — A new ?section= on an open Settings opens that section

Once Settings had been open, every `?section=` link (the bell's, a page's
settings key) showed Account on the phone and the first section on desktop: the
section was read from the address only on mount. It now follows the address.

## 2026-10-14 — Row labels keep whole words under larger page text

At Safari's larger page text the phone list broke its labels mid-word
("Notificati/ons"). A row's label now floors at its longest word and its
summary ellipsizes first.

## 2026-10-13 — Sheets rise and leave on the shared spring, over the shared backdrop

The phone's bottom sheets and action sheets rise on the smooth spring (462ms)
instead of the 260ms ease-out, leave
on it too, and sit on the shared `--ch-scrim` (0.36) instead of their own 0.42
and dark 0.55. Shared change:
docs/clubhouse/CHANGELOG.md (popups).

## 2026-10-12 — A section's push runs on the compositor

CH-8609's slide (a section in from the right over the list, and back) animates a
transform string rather than
framer's `x`, so it runs on the compositor and a section's first render can't
stall it. Same spring, same look.
Shared change: docs/clubhouse/CHANGELOG.md (motion audit).

## 2026-10-12 — A section root on the phone (no "‹ More")

The phone shell's section strip replaced the tab bar and the More sheet
(docs/clubhouse/phone/section-strip.md). Settings's phone top bar no longer
draws a "‹ More" back link: its title is a start title (`PhoneTop start`),
which the shell turns into the section switcher. The page's action, where it
has one, is unchanged. Shared change: docs/clubhouse/CHANGELOG.md.

## 2026-10-12 — phone Settings opens a linked section without a hydration error

`SettingsPhone` read `window.location` inside its first render to decide whether
`?section=` (or an old
`/settings/notifications` address) opens a section pushed. The server rendered
the list, the browser rendered
the section, and React threw "Hydration failed" and rebuilt the tree, which also
re-rendered the root layout's
inline scripts ("Encountered a script tag"). The route now decides on the server
(`opened`, passed through
`Settings` and `SettingsView`), so the first client render matches the HTML.
Verified in Safari at 402px on
`?section=notifications` and the bare page: no overlay issues. No visible change
otherwise.

## 2026-10-12 — Settings follows the dashboard layout's role

- The role (coach or player form, and the coach id the loader reads with) is
  the dashboard layout's (`getGolfDashboardRole`): a user with an onboarded
  player profile and a coach profile never finished gets the player form.
  The Coaching Intelligence link opens the CoachHelm section only for that
  role's coach.

## 2026-10-11 — Email switches say email is paused (CH-8901)

Customer email is off for everyone while `HELM_CUSTOMER_EMAIL_ENABLED` is not
`true` (`src/lib/email/outbound-gate.ts`), so the weekly team email and every
other email choice controlled nothing. `loadSettings` now returns `emailPaused`
(`!isCustomerEmailEnabled()`). While it is true, each email switch (each kind's
Email, Weekly team email, the player's CoachHelm Email column and Mute email)
keeps its saved choice but is disabled, and one line says "Email is paused for
everyone right now." (after the card caption on desktop, after the page lead
and in each kind's sheet note on the phone). Push and in app are unchanged.
No before/after screenshots were captured (no browser run in this session).

## 2026-10-08 — phone: the priority ranker on dnd-kit

The phone's priority ranker (`phone/Reorder.tsx`) runs on `@dnd-kit/sortable`
instead of a hand-rolled drag. What a coach feels is the same: touch and hold a
row 250ms (a finger that drifts 8px first is scrolling), drag it, a selection
tick for each place it passes, and one save when it is let go; a failed save
still puts it back (CH-8022). The rows now slide out of the lifted row's way
(base, the ease-out) instead of jumping, and each shows the rank it would take.
The lifted row is the drag overlay, the one elevated object (the overlay depth
token, rising over quick and falling away over release as it settles); the place
it left is a soft recess. With reduced motion or Animations off nothing lifts or
slides: the rows swap at once.

Keyboard and VoiceOver: the handle's up and down arrows still move a row one
place and save each move. New: space (or Enter) picks the row up, the arrows
carry it a place at a time with a tick and the place spoken in the ranker's own
live region, space puts it down (saved once) and Escape puts it back. A mouse or
pen holds the same way as a finger. Not verified on a device: the hold against
the page's scroll in WebKit, and the drop's settle.

## 2026-10-08 — premium pass: send a test push, feel it, text size (P008-C3, C1; findings #1, #2, #4)

- C3: once push is on for this device, "Send a test" sits beside Push on this
  device (desktop) or as a row under it (phone). It calls `POST
  /api/push-subscriptions/test` (D1-6), which sends a fixed "Test from
  Clubhouse" to the caller's own subscriptions only and removes dead ones,
  limited to 3 a minute. Done: "Test sent"; failures say why (CH-8029).
- C1, type: every Settings type size is in `--ch-type-k` steps, so Settings
  follows Dynamic Type and a larger root size (a 130% root measured 31px →
  40.3px on the title). It is pixel-identical at the default size.
- C1: Preferences gains "Feel it", which plays the haptic you chose, and a Text
  size row ("Automatic", native app only) saying that the phone's text size
  setting applies.
- #1: on the phone, the weekly team email is in an Email group, not under This
  device.
- #2: Quiet mode comes first on the phone, as on desktop.
- #4: the desktop matrix's Push column carries "Off on this device" while push
  is off here; the phone notes it under Email and push.

## 2026-10-08 — dark: Clubhouse at night

Settings follows GolfHelm's dark theme ("Clubhouse at night"), including the new
Appearance control. The rail's selection is a light-green wash with the light
text green; the team code and rank numbers lift off the ground; the phone's
portrait coin and pills keep a filled green with ivory type; the phone switch
uses the switch tokens (ivory thumb, never the dark ivory ramp); the action
sheet's card and scrim are dark. Light mode is unchanged.

## 2026-10-08 — phone: Mobile clubhouse pass

Phone Settings now follows the owner's "Mobile clubhouse pass" board, as phone
Coach Home does (no stacked white cards):

- the large title under the engraved double rule, in the 31px bold sans in
  forest ink; a section's brief (Notifications, CoachHelm's save status) sits
  10px under it;
- who you are is a flush row with the portrait set in the Ledger's ring;
- every group is a flush section under the double rule with a 19px heading,
  its rows on soft seams (58px, bold labels, engraved icon tiles) and its
  footnote flush to the edge; rows, the identity row and Sign out press with
  the Ledger's tint;
- Help and legal has a heading; Sign out, Delete account and Leave team are
  red rows at the section's edge, not white cards;
- Team's invite code is the screen's one green feature card, with Share in the
  chip's place and New code in its foot;
- a section that didn't load keeps its group heading, with the notice under it;
  the no-team empty sits on the parchment without a card;
- the loading list draws the title, who you are and the sections in the live
  list's classes, so nothing moves when it arrives.

A section now pushes (CH-8609): it slides in from the right over the list,
which fades under it, and Back slides it off the same way (260ms; instant with
reduced motion, and after an iOS back-swipe that already drew the pop). The
sheets and action sheets are unchanged.

## 2026-10-08 — One notice when a section's reads fail together; action rows read as actions

In Team, Notifications and Golf, with more than one read failed the section says
so once at its top, naming the parts, with one Try again that reads the page
again (the shell's CH-1209); each part keeps only its title under its heading.
One failed read keeps its own notice and Try again (states audit b6). On the
phone, action and link rows with no value or chevron (Create invite, Report a
problem, Privacy policy, Terms of service, Try again) take the green of a value
that opens something, so they no longer read as labels missing their control;
Sign out and Leave team stay red. Every line the page writes, its toasts
included, takes the curly apostrophe (b8, held by `copy-apostrophes.test.ts`).

## 2026-10-08 — A failed read keeps its heading; copy

On desktop a section whose read fails keeps its heading and caption with the
notice under it, instead of the notice replacing the whole section (Profile,
Email and push, CoachHelm updates, Team details, Invite players, Scoring and
format, Event reminders, Golf details, Team, CoachHelm). Notice and empty
titles drop their trailing period and take the curly apostrophe ("Your profile
didn’t load", "You aren’t on a team yet"); "Check maya@…" loses its period.

## 2026-10-08 — Server-action imports follow the golf.ts split

```text
PR/commit:      #2176, agent/phase-7
Design package: none
Contract IDs:   none changed
Data impact:    none
Held items:     none
```

The screen's imports and test mocks now point at the files that own the server
actions (team-management.ts) after `golf.ts`, `insights.ts` and `admin-data.ts`
were split by domain. No behavior change.

## 2026-10-07 — Sections press with a tint

A section in the rail and a link row now deepen their tint over the press beat
(`--ch-ledger-row-press`); buttons keep the shell's 6px press. CH-8607 says so
instead of claiming every control shrinks.

## 2026-10-07 — The Ledger: sections on the canvas

On desktop each settings card is now a section on the framed canvas, in the
shared Section's geometry: the title in the 19px heavy sans in forest ink over
an engraved rule, its caption under it, and the rows flush to the section's
edge on soft seams. The save bar is a flush row under a soft rule (status on
the left, Save on the right) instead of a darker footer. Sections sit 44px
apart and run to the page head's right edge. The notification table's labels
and switches align to the section edge: its header has no filled band, a row's
hover tint reaches 12px past the edge, and the seams are drawn inset to it.
Fields, switches, segments, sliders, notices and the section rail keep their
own material. The loading shape uses the same classes and flattens with the
page; the head holds its place on load (WebKit 1440 and 1000). Phone is
unchanged.

## 2026-10-07 — Phone large title in the serif

On the phone, the Settings large title and the section titles (Account,
Notifications and the rest) were a heavy 34px sans, while every other phone page
title is set in the display serif. They are now 38px Instrument Serif.

## 2026-10-07 — Serif title

The Settings title is set in the display serif, as on every Clubhouse page.

## 2026-10-06 — Smooth scroll and materials

Returning to the top on a section change lands instantly through the canvas
scroller, so the shared wheel easing never animates a page switch.

## 2026-10-06 — Premium interaction corrections

```text
PR/commit:      #2155, codex/clubhouse-smoothness-audit
Design package: existing Clubhouse focus and motion owners
Contract IDs:   existing keyboard and reduced-motion behavior
Data impact:    none
Held items:     physical iPhone and complete manual release acceptance
```

Keyboard Move up/down alternatives reveal in their own row on focus.
Ordinary assistive descriptions remain hidden; the visible reorder handle and
its arrow-key path remain available.

See [premium audit](../../../clubhouse/PREMIUM_AUDIT.md) for focused evidence and limits.

## 2026-10-06 — Phone popup sizing corrections

Form/list sheets initially focus their labelled heading. Reading destinations do
not draw a green control box; buttons retain keyboard focus indicators.

```text
PR/commit:      #2155, codex/clubhouse-smoothness-audit
Design package: approved phone bars and action-sheet layout
Contract IDs:   existing phone form/list/action-sheet contracts
Data impact:    none; CSS overflow and sizing only
Held items:     physical Safari/iPhone keyboard and VoiceOver acceptance
```

Form bars reserve Cancel/Save space and wrap long titles. List/picker titles
wrap within the panel. Tall action-sheet descriptions scroll on short screens
without compressing the actions. Dirty/busy guards and preference behavior are
preserved. See [popup evidence](../../../clubhouse/POPUP_AUDIT.md).

<!-- clubhouse:release-audit:start -->

## 2026-10-06 — Smoothness repair

Desktop and phone sections enter immediately without an outgoing wait,
using one normal 260ms entrance. Reduced motion and Animations off use zero
duration. Inline validation/save feedback follows the same preference.

See [repair evidence](../../../clubhouse/SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## 2026-10-06 — Whole-app release audit

Reconciled page purpose, design acceptance, contract status, wiring and
verification against the current flagged implementation. Indexed 29 mapped
actions and 33 overlay/control call sites in the [all-page
audit](../../../clubhouse/ALL_PAGE_AUDIT.md#p008-settings). Approved handoffs and contract
IDs are preserved; runtime gaps stay explicit.
<!-- clubhouse:release-audit:end -->

Newest first. Earlier history is in `docs/clubhouse/PROGRESS.md` (verification
log and decisions).

## 2026-10-06 — Motion import path moves to `motion/react`

```text
PR/commit:      #2153 (agent/deps-ui-upgrade)
Design package: none; no visual or behavior change
Contract IDs:   none
Data impact:    none
Held items:     none
```

Dependency upgrade only. `framer-motion` 13 is replaced by the `motion` 14
package, so this page's animation imports change from `framer-motion` to
`motion/react`. The animation API, durations, curves and reduced-motion gating
are unchanged; Motion 14 only removed internal compatibility APIs this tree
never used.

## 2026-10-02 — End obsolete autosave feedback

Instant settings and queued CoachHelm saves use the shared request-lifetime
notice helper. CH-1902 and its pending timer end on settlement, screen unmount,
or team-scope change. Stale A → B → A callbacks cannot revive old feedback;
old cleanup preserves new-scope notices. Feedback cancellation does not cancel
writes or queues and does not alter busy guards, rollback, Retry or quiet
success behavior. The 5-second threshold and default 4-second confirmations /
8-second errors are unchanged. Two focused Settings cases confirm cleanup
after independent notification and CoachHelm saves. The shared verification
set has 21 unique passing cases: 11 Toast and 10 page/action cases. No later
optimized-build or browser result is claimed by this entry.

## 2026-10-02 — Keep narrow desktop sections in view

```text
PR/commit:      codex/clubhouse-design-fidelity (pending)
Design package: existing horizontal desktop section rail
Contract IDs:   existing section navigation and responsive layout; none added
Data impact:    none; local scroll and keyboard focus only
Held items:     physical Safari and VoiceOver validation
```

Focused and selected sections now reveal themselves inside the horizontal rail
at narrow desktop widths, including after resize. The rail scrolls immediately
on its own horizontal axis, leaving the form and page scroll alone. A guarded
next-frame reveal handles WebKit's native focus alignment; rapid focus changes
and unmount cancel the old reveal. Two regression cases and fresh 821px WebKit
keyboard/reduced-motion checks passed; exact results are in VERIFY.md.

## 2026-10-02 — Phone sheet dismissal preserves the page and edit context

```text
PR/commit:      codex/clubhouse-design-fidelity (pending)
Design package: approved boards; bars and dismissal policy unchanged
Contract IDs:   CH-8509, CH-8806
Data impact:    none; client dialog/scroll/focus/gesture lifecycle only
Held items:     physical iPhone keyboard and gesture validation
```

Form, list and destructive action sheets now share the native dialog lifetime:
background lock and content remain until exit finishes, nested confirmation
releases only its own lock, and focus returns without scrolling. Dirty
confirmation and in-flight save guards remain in force.

Keyboard viewport sizing keeps the form header and Save above the keyboard; body
cards keep their row height and scroll instead of compressing. Nested action
sheets also stay above the keyboard and can scroll when space is short.

Targeted checks: 351 tests pass across the final focused runs; scoped ESLint and
diff check exit 0. Runtime evidence is recorded in this page's VERIFY entry.

## 2026-10-01 — Coaching staff in Settings → Team; distance unit in Preferences (swap audit §14 D1, D7)

```text
PR/commit:      agent/swap-audit (#2111): 322ca7cfd, b0864c387, 4e3b87d44, 667d9292d
Design package: none (desktop cards and phone groups in the approved grammar; phone sign-off Q-133)
Contract IDs:   CH-8026, CH-8027, CH-8028, CH-8213
Actions:        settings.staff (invite code, approve, decline), settings.distanceUnit
Data impact:    reuses createStaffInvite, list/approve/declinePendingAssistantCoach, listTeamCoachingStaff; the unit is the device preference golf_distance_unit_pref
Held items:     none
```

- **Issue.** A head coach with Clubhouse on could not mint a staff code or
  approve an assistant; the distance unit the shot screen reads could not be
  set.
- **Fix.** Coaching staff, Assistant coach requests and Staff invitations in
  Team (desktop and phone); Yards or Meters in Preferences. Hints read
  "Motion, haptics and units" (rail) and "Motion, units" (phone).
- **Checked.** `settings-staff`, `settings-distance-units`, `settings`,
  `settings-server` 240 tests.

## 2026-09-30 — The phone Settings, to the owner-approved design

```text
Design package: docs/clubhouse/phone/settings.md (approved by the owner 2026-09-30; mockups linked in its Status line)
PR/commit:      agent/clubhouse (this change, not committed when written)
Contract IDs:   81901 PHONE_LAYOUT reserved -> implemented; new catalog codes CH-8509 and CH-8510
Actions:        none new (every phone control calls an existing write)
Data impact:    none
Held items:     none
```

### Changed (2026-09-30)

- At 820px or less Settings is a different screen, not the page reflowed: a
  grouped list that pushes to each section (a history entry, the tab bar stays),
  edit cards as full-height sheets, choices as bottom sheets, destructive
  choices as iOS action sheets, the priorities with a hold-and-drag reorder
  handle, and a phone skeleton. `phone/` holds it; `SettingsView` picks it with
  `useChPhone`. Same data, writes, loaders and `useAction` paths.
- The behaviour a desktop card and a phone screen both need moved out of the
  cards into `hooks.ts` (`useDelivery`, `useRouting`, `useCoachHelmPower`,
  `useInvite`, `useMembership`, `usePushToggle`, `useAvatarUpload`,
  `useReportProblem`, `useSignOut`, `useDeleteAccount`, `useDevicePrefs`, and
  the `SAVE_COPY` toasts) and `usePhilosophy` is exported, so a save has one set
  of copy, numbers and rollback on both. No desktop behaviour changed (the 113
  desktop tests pass unchanged).
- New catalog rows: CH-8509 (the discard question when an edit sheet closes with
  changes) and CH-8510 (the typed follow-up sheet for Delete account); the "How"
  cells of the rows that differ on the phone; the phone paragraph at the top.
- Scoring choices on the phone save one at a time as they are picked. An edit
  sheet with changes reports as unsaved, so the page's guard (closing the tab, a
  link off the page) covers the phone too. The old addresses
  (`/settings/notifications`, `/settings/coaching-intelligence`) open their
  section pushed on the phone.

### Where it differs from the mockups

Real values for the placeholders; a coach's single Full name field; an Account
section that holds Email, Password and Delete; the quiet-mode footnote says what
the router does; the desktop controls the mockups do not draw are rows in the
same style; Mute push, Mute email, Reset and Copy code are not built. The full
list is in DESIGN.md.

### Why (2026-09-30)

The owner approved the phone design on 2026-09-30. The desktop page reflowed was
never the phone design (81901 said so while the design was a draft).

### Verification (2026-09-30)

- `settings.test.tsx` 169 cases (56 new, each titled 81901), with
  `settings-server.test.tsx` and `logic.test.ts` 251/251; typecheck:fast exit 0;
  eslint on the changed Settings files exit 0.
- 67 mutations of the code the new tests guard, all killed. Not viewed in a
  browser or on a device (VERIFY.md).

## 2026-09-30 — V2 page docs; every contract answered; ten fixes

```text
Design package: none (D-18: built from the design system)
PR/commit:      agent/clubhouse (this change, not committed when written)
Contract IDs:   80101 to 82401 (30 new behaviour contracts without a catalog code, on top of the 91 from the catalog)
Actions:        29 (ACT-P008-*)
Data impact:    none
Held items:     none
```

### Changed (2026-09-30, 2)

- The six page docs, the manifest's actions, and the behaviour contracts: the
  core view and deep links, no-team, offline refusal of a switch, the permission
  gates (sections by role, the two old links, no profile, the head-coach switch,
  the staff coach's team cards, writes scoped to the caller, the current
  password, an update the database hides the row from), success (a save, an
  instant save, a deleted account), warnings (push blocked, quiet mode), state
  preservation, rollback, retry, refresh, Discard, the phone layout, Enter, the
  loader, reporting and the tests.
- A second test file, `settings-server.test.tsx`: the loader, the route, the
  three addresses, the loading files and the live writes, which had no test.
  Four existing tests were retitled with a Bridge ID (CH-8005, CH-8020, CH-8022,
  and CH-8701 to CH-8703, which also checks that no toast shows).
- Catalog: the CH-8702 "How" cell (it still said `haptic('commit')`), the 86xx
  heading (it still carried the v1 timings), the CH-8401 row (also the old
  links' loading files) and the handicap messages (a true minus).

### Fixed

Each has a test that fails without the fix.

- A value saved in a section snapped back when the person left the section and
  returned, because a section remounts from the data the server rendered. Now
  the page keeps a copy of that data with each landed write applied (81204). The
  same bug made a coach's first CoachHelm save create its row a second time on
  the next save.
- A failed CoachHelm dashboards switch put back a switch flipped in the meantime
  (81302).
- Retry on a failed save's toast repeated the write but skipped what the button
  does after it lands: the card stayed unsaved, a new invite code still showed
  the old one, Delete account did not hand over, Leave team did not close or
  refresh (81402). That work now runs inside the action, and a card's draft is
  no longer reset on save: typing after the sent values, or before a Retry
  lands, stays as an unsaved edit (81205).
- A CoachHelm slider moved less than 600 ms before leaving the section was
  dropped (81206).
- `/settings/notifications` and `/settings/coaching-intelligence` showed the
  Fairway skeleton inside the Clubhouse frame (CH-8401).
- The loader failed the whole page when the team CoachHelm action threw, and did
  not log a missing profile or team row (82101).
- Discard, Discard changes and Discard and leave were silent; D-70 gives Discard
  the warning haptic (81708).
- The handicap messages wrote a hyphen for the minus sign.
- Profile, team details (school and team), golf details and the coaching
  settings said Saved when a policy hid the row from the update, because such an
  update returns no error and no row. They now count the rows they change and
  fail with "Your account doesn’t have access to do this", as leaving a team
  already did (80808). The database's answer is read from how PostgREST works,
  not observed on the live project.
- When the team CoachHelm head-coach check failed, the loader treated the coach
  as an assistant, so a head coach saw the switch disabled with "Only the head
  coach can change this." The failure is now logged and the switch is left out
  (80804).

### Why (2026-09-30, 2)

D-62: Messages is the gold standard and the other pages copy it. D-69: every
category answered, permission for real. Writing the contract from the code found
the fixes above.

### Verification (2026-09-30, 2)

- `npx vitest run src/clubhouse` 553/553; `settings.test.tsx` and
  `settings-server.test.tsx` 157/157; typecheck:fast exit 0; eslint on the
  changed files exit 0.
- 107 mutations of the guarded code, one at a time, in an isolated copy: all 107
  made a test fail.

## 2026-09-29 — v2 foundation carried onto Settings

- v2 motion (D-64) and haptics (D-70): a switch, segment or slider that saves on
  change, and the CoachHelm autosave, are silent when they land; writes that
  land through `useAction` fire success.

## 2026-09-29 — Catalog and desktop build

- 76 tests, each named by its catalog number; `clubhouse:check` enforces the
  catalog. Found and fixed on the way: every Clubhouse toast rendered outside
  the Clubhouse root and had no background; the browser's own email bubble
  covered ours; the photo coin lost its initials while the name was empty.
- Desktop built at 1280px from the design system (D-18): coach (account,
  notifications, team, CoachHelm, preferences), player (account, golf profile,
  notifications). Fixed a live bug found on the way: `push_announcements` was
  stripped on save and read as off.
