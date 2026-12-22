# P001 — Shell: changelog

## 2026-10-21 — A coach's Team Hub item carries a badge

```text
Design package: none (owner request via the Team Hub redesign, audit par-24)
PR/commit:      draft PR from claude/project-thread-ya6ije (frozen: no merge)
Contract IDs:   none
Actions:        none
Data impact:    reads only: one head count on golf_tasks with an inner embed
Held items:     none
```

The coach's Team Hub nav item is `badge: 'hub'`. `loadClubhouseShell` reads
`overdueTasks` for a coach, in the same parallel round as the shell's other
reads (it waits only for the small team-zone read), and `badgeCount` shows it.
It is not polled, so it is as fresh as the last load or refresh; a failed read
hides the badge and is logged.

## 2026-10-21 — A coach's What's new in the palette

```text
Design package: none (P013's What's new)
PR/commit:      claude/project-thread-eitv8h
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

`shell/nav.ts`: `/golf/dashboard/whats-new` is a rebuilt coach route and moves
from the alias list to the "rebuilt for one role, moved for the other" one (a
player's address still opens Home). `command/commands.ts`: the coach's palette
offers "What’s new" (under CoachHelm), as the old page was reached from the
palette. Logged on P013.

## 2026-10-21 — A coach's Rounds in the sidebar

```text
Design package: none (P011's Team rounds)
PR/commit:      claude/project-thread-eitv8h
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

`shell/nav.ts`: the coach's nav has Rounds (Team section, after Stats, shortcut
G then O as the player's), and `/golf/dashboard/rounds` is a rebuilt coach route
instead of an alias to Team stats. The coach's Round review still goes back to
Stats unless it was opened from Team rounds. Logged on P011.

## 2026-10-21 — The shell marks `.ch-root` hydrated for the a11y scan

```text
Design package: none (test tooling; no visible change)
PR/commit:      uncommitted (claude/project-thread-qv3gtg)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

`.ch-root` carries an empty `data-hydrated` attribute from the frame's
existing mount effect. The accessibility scan (`scripts/clubhouse/a11y.mjs`)
waits for it before it taps a page's opener, so a tap made before hydration
no longer shows up as "could not tap". No styles read it.

## 2026-10-20 — In the app, a pushed screen's swipe back is the in-page one

```text
Design package: none (no owner board); phone/shell-gestures.md, section 1
PR/commit:      claude/clubhouse-edge-swipe
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     Swift compiles (Simulator SDK, unsigned) but the gesture is not
                device-checked yet; needs an App Store build to reach phones
```

### Changed

- `shell/edge-swipe.ts` `claimWebSwipe`, bound in `shell/use-edge-swipe.ts`:
  while a `PhoneScreen` with a chevron Back is the top screen, the page posts
  `{ webSwipe: true }` to the iOS shell's `helmNav` handler, and
  `{ webSwipe: false }` once no screen holds it. Claims are counted and posted
  after the commit, so a push over a push is one message. Nothing is posted
  without the bridge (Mobile Safari, the desktop), for a covered screen or for a
  form's "Cancel". The `{ overlayOpen }` message is unchanged.
- `ios/App/App/GolfBridgeViewController.swift`: the shell turns its WKWebView
  swipe off while the page holds it
  (`!(onTrackingRoute || overlayOpen || webHandlesSwipe)`) and publishes the
  effective value as `window.__helmNativeSwipe`, now and, through a
  document-start script, for the next page load. Every main-frame load and any
  URL outside `/golf/` drops the claim, and the page is asked again when a load
  finishes, so a stale claim cannot leave a page with no back gesture. Old
  builds ignore `webSwipe` and keep their own swipe.

### Why

- In the app the native swipe popped over a snapshot of the whole WebView,
  dragging the shell's bars and the status area with the page. The web gesture
  moves only the pushed screen and draws the page back beneath it, as Mobile
  Safari already did. This lands the held item of the 2026-10-19 entry.

### Verification

- `shell/__tests__/edge-swipe.test.tsx` (counting, hand-over in one commit,
  resync, no bridge, the chevron check) and `phone-shell-gestures.test.tsx`
  (true on mount and false on unmount, a covered screen hands over, a Cancel and
  no bridge post nothing). No visible change on the web, so no screenshots. The
  Swift compiles (`xcodebuild` for the iOS Simulator SDK, Xcode 27.1, unsigned,
  exit 0) and the built app opens the production sign-in page in the Simulator;
  the gesture itself is not checked on a device yet.

## 2026-10-19 — The phone shell feels native: edge swipe back, pushes that keep the dock, no late bars, idle prefetch

```text
Design package: none (complete-and-elevate plan, lane L10); no owner board, so the phone draft is docs/clubhouse/phone/shell-gestures.md
PR/commit:      uncommitted (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none (the sweep asks the server for pages the role can already open; no new read or write)
Held items:     the native flag window.__helmNativeSwipe (Swift): until it lands the web gesture stays off in the iOS app
```

### Changed

- Edge swipe back on a pushed phone screen. A finger that starts within the left
  20px follows the screen (the page beneath, or the screen beneath a second
  push, draws back with it by the pop's own parallax). Letting go past 35% of
  the width, or flicked right, pops it: the screen's own Back runs and the
  screen leaves on the smooth spring from where it was let go, at the finger's
  speed; sooner, and it springs back. A first travel that is vertical stays the
  page's scroll. The selection haptic ticks as the mark is crossed. With reduced
  motion nothing follows the finger and a commit pops at once. It does not run
  beside the native swipe (in the app only when the shell says its own is off),
  with a sheet or dialog open, on a round-tracking route, or for a screen whose
  only Back is a form's Cancel.
- A push is not immersive unless it says so (`PhoneScreen immersive`, implied by
  `keyboardAware`): the Resume round accessory stays up over a profile or
  details screen, which stops above it, as iOS keeps its tab bar for such a push
  (NATIVE_FEEL P2-3). Composers and the round itself still hide the dock
  (`shell/Dock.tsx` reads `dockKept`, and never shows an empty dock).
- The shell's stand-in for a pushed page's bar now draws the page's
  always-present action in its place (Share on a coach's Player stats, the
  Qualifier actions key for a coach), so the page's own bar replaces it without
  anything appearing late.
- The first visit to Roster, Messages, Team Hub, Qualifiers, Recruiting,
  Settings (every section the role can reach) shows the page, not a skeleton:
  after the tabs, when idle, the other sections are fetched whole two at a time
  with a 1.5 second rest, under the same Data Saver and offline guards, and not
  again inside two minutes after a refresh.

### Why

- A drag that tracks the finger is what an iPhone user expects of Back; a screen
  that jumps, a bar whose key arrives late and a skeleton on first visit are the
  three places the shell still read as a web page.

### Verification

- Unit tests: `shell/__tests__/edge-swipe.test.tsx` (the state machine: zone,
  slop, vertical wins, thresholds, flick, the capability check, tracking routes,
  overlays, the screen's Back), `phone-shell-gestures.test.tsx` (the swipe bound
  to a screen, the dock kept or hidden per screen, the stand-in action),
  `phone-prefetch-sweep.test.tsx` and `use-prefetch-tabs.test.tsx` (ordering,
  the two-at-a-time cap, guards, the two-minute rest).
- Captured headless WebKit 390x844, light and dark, scripted touch events:
  mid-drag, past the mark, spring back, commit with the page returning in step
  (per-frame positions in VERIFY), a thread under its details (no frame moves
  the screen beneath backward); the stand-in bar against the page's own; the
  dock over a profile with a round in progress (the accessory stays, the screen
  stops above it, the page's thumb controls step aside). Not verified: a
  physical iPhone (Safari's own swipe against ours, haptics, VoiceOver after a
  swipe pop), the iOS app (the native flag does not exist yet), the idle
  prefetch in a production build.

## 2026-10-19 — Desktop command layer: palette, shortcuts, tooltips

```text
Design package: none (complete-and-elevate plan, lane L1, desktop command layer)
PR/commit:      uncommitted (agent/clubhouse-complete)
Contract IDs:   none
Actions:        none
Data impact:    none (no new read: the palette lists what the page already loaded)
Held items:     none
```

### Changed

- Command palette on Cmd K (Ctrl K elsewhere), desktop only, in the shared Modal
  over cmdk. With nothing typed it shows Recent (the last five sections visited
  this tab, not the one you are in) and Go to (every section the role's sidebar
  has, each with its G shortcut). Typing searches Go to, People (a coach's
  players, from the roster the coach has already opened this session) and
  Actions (New round, New event, New message, Post announcement, New qualifier,
  Add class, each only for the role that can do it; every one just routes to the
  screen that does it). No matches says so and offers the nearest section.
- Shortcuts: G then H, A, C, M, T, R, S, Q, E, O, L or a comma goes to a section
  (one second between the keys), `/` focuses the page's search field, `?` opens
  a grouped shortcuts sheet. None fire while typing or inside a dialog or menu.
  N on Home and Cmd or Ctrl backslash for the sidebar are unchanged and listed
  in the sheet. While G waits for its letter, a small plate lists the letters
  and where they go.
- Tooltips: every icon-only button (IconButton, the sheet and toast close keys,
  the sidebar fold toggle with its key) shows its name and shortcut after the
  pointer rests for half a second, at once when moving along neighbours, and on
  keyboard focus. Never on touch. Escape dismisses it. The browser's native
  `title` on IconButton is gone, so there is one tip, not two.
- `ui/ContextMenu.tsx`: a right-click (and Shift F10 or the Menu key) menu on
  the shared Menu surface and rows. Shift, a text field and a phone keep the
  browser's own menu.

### Why

- A desktop tool for a coach who works from the keyboard: jump anywhere in two
  keys, and every icon button says what it is.

### Verification

- Unit tests: `shell/command/__tests__` (key sequencing and its one-second
  window, suppression in fields and dialogs, the letter map per role, what the
  palette lists per role, recent destinations, tooltip timing, the layer end to
  end), `ui/__tests__`.
- Captured headless WebKit 1280x900, light and dark: palette empty and with a
  search, no results, shortcuts sheet, rail tooltip.

## 2026-10-18 — Wave 8: push bar presses and the dark hero edge

```text
Design package: none (wave-7 premium details review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, premium details)

- Phone push bar: Back and the text action dim to half opacity while
  pressed (a disabled text action does not).
- Dark phone hero: theme-color and the html background take the bar's own
  `--ch-frame`; light keeps green-800, the light hero bar's colour.
- Controls: `.ch-btn--flush-start` / `.ch-btn--flush-end` set a ghost
  button's label on a column edge by cancelling its inline padding
  (`--ch-btn-pad-x`, ui.css; 14px until a size sets it).

## 2026-10-18 — Wave 7: a player's next event

```text
Design package: none (wave-7 player journey review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    reads only (the player's own attendance rows)
Held items:     works before and after 20261017102000 (HELD.md)
```

### Fixed (2026-10-18, next event)

- Decision B: a player's next-event card never counts down to a meeting
  they aren't invited to (their own attendance row decides; when it doesn't
  load, D2-8 from the counts; when that fails too, no meeting). It reads ten
  upcoming events, not five, so passed-over meetings don't leave it empty.

### Changed (2026-10-18, next event)

- A player's card shows "Reply needed" while their own reply is still owed,
  by Home's rule (`playerMine`), an event open to the whole team included.

## 2026-10-18 — Wave 5: toasts close, replace and hold an Undo

```text
Design package: none (wave-5 feedback review)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, toasts)

- `ui/Toast.tsx`: on a device with a mouse a toast has a ghost Dismiss X
  ("Dismiss notification"), and Esc closes it while focus is inside it;
  focus goes back where it was, and inside a dialog Esc closes only the
  toast (CH-1817). A toast raised with a `replace` key takes the place of a
  live one with the same key, so contradictory notices never stack
  (CH-1910). `onExpire` runs once when a toast leaves without its action
  (it ran out, was closed, swiped, replaced or pushed out), never while its
  action is still on screen, so held work like an Undo commits then.
- `ui/Retry.tsx`, `ui/Notices.tsx`: "Trying again…" while a retry runs.

## 2026-10-18 — Wave 4: Dynamic Type for the shell's phone text

```text
Design package: none (wave-4 Dynamic Type brief)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, shell Dynamic Type)

- `shell.css`: the phone's shell text (top bar title and section switch,
  page bar back, title and text keys, section strip, More sheet, bell
  stacks, empty page, notices, hero, offline line, skip link, toasts) is set
  in `calc(N * var(--ch-type-k))`, so it follows the iPhone's Text Size up to
  XXL. The strip's count pill scales its line height with it.
- Left fixed on purpose: the bell's count numeral, the brand word and the
  desktop sidebar (sections, items, counts, crumbs, identity, next event).
  At the default size every value is the same pixel.

### Verification (2026-10-18, shell Dynamic Type)

- WebKit 390 (Playwright, dev preview, `--ch-type-scale` 1.353), 39 phone
  states with `controls.css` and `ui.css` converted alongside: unscaled
  text 1471 to 966 in total; no horizontal overflow at XXL. Scale-1
  screenshots are pixel identical to before (the dev overlay aside).

## 2026-10-18 — Wave 3: focus rings that read; Animations off from the first frame

```text
Design package: none (wave-3 accessibility review, items 1, 3, 4, 6, 9)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, accessibility: rings and motion)

- Keyboard focus rings are solid `--ch-border-focus` (green 600, light green at
  night) where they were 45 to 55% green: the button ring (`ui.css`, still 2px
  with a 2px page gap), segments, switches and sliders (`controls.css`). Their
  dark overrides are gone; the token turns itself. Buttons 2.15:1 to 7.23:1
  light, 3.22:1 to 7.8:1 dark; switches 2.15 to 7.23 light, 2.57 to 7.8 dark;
  segments 1.96 to 5.24 light, 2.56 to 8.06 dark.
- On the green frame the ring is champagne, as the sidebar's rows have it: the
  next-event card (1.7:1 to 8.85:1) and the phone push bar's back, icon and text
  keys (1.7:1 to 8.85:1, `shell.css`).
- Animations off holds the loops still from the first frame on a hard load:
  ThemeScript marks `<html data-motion="off">` on `/golf/dashboard` from the
  stored setting; `FrameRoot` keeps it in step with the setting and clears it
  when the frame goes. Under it `--ch-dur-shimmer`, `--ch-dur-live` and
  `--ch-dur-sweep` are 0ms (`tokens.css`), and the skeleton fade and shimmer
  rules also match the `<html>` form (`base.css`, `shell.css`).
- `--ch-warning-600` is `#8a5a0c` (was `#94600e`): 4.79:1 on the page and
  4.70:1 on an inset, where it was 4.32 and 4.24. `--ch-chart-loss` is
  unchanged.

### Verification (2026-10-18, accessibility: rings and motion)

- WebKit (Playwright, dev preview, light and dark): focus ring contrast against
  the colour beside it for a button, primary button, segment, switch, week day,
  phone month day, settings rail row, sidebar row, next-event card, push bar
  back key and the strokes-gained end row, every one 5.24:1 or more; close-ups
  checked by eye (a 2px ring, not heavier than the global one).
- Animations off with `<html>` marked as ThemeScript does: no running animation
  at 150 or 400ms on Home and Stats loading, Calendar, the round or Recruiting
  (unmarked: the shimmer, the live pulse and the round draw ran). Turning the
  setting on clears `<html>`, off sets it again.
- `ThemeScript.test.tsx`: marks the dashboard when animations are off; nothing
  when absent, on, or on `/admin`, `/golf/login`, `/golf/welcome`; a malformed
  preference still boots the theme.

## 2026-10-18 — Wave 3: Head coach, the page-head line and its buttons

```text
Design package: none (wave-3 design review, items 2, 5, 13)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, identity and page-head line)

- The identity line in the sidebar footer and the account sheet says "Head coach
  · Varsity" for the team's head coach, as the boards and the phone Settings
  list do; an assistant, a player or a staff read that fails keeps "Coach" or
  "Player". The shell reads the coach's own `golf_team_coach_staff` row (`role`)
  beside its other reads (`viewerIsHeadCoach`, `data/shell.ts`; a failure is
  logged as `staffRole`).
- Two layout tokens: `--ch-page-gutter` (the 40px `--ch-gutter`) and
  `--ch-page-head-top` (34px). Every desktop page main takes them, so the title
  lands 44px in from the frame and on one line across tabs; a head with no
  eyebrow, or a shorter one, adds that room to its top (`tokens.css`).
- A page-head button takes the body's 10px radius (`--ch-radius-md`) where the
  head forced 8px; a small one keeps 8px (`shell.css`).

### Verification (2026-10-18, identity and page-head line)

- `npm run test:file` on `wiring-p001-identity.test.ts` (head coach, assistant,
  failed read, player, read starts with the others) and `shell.test.tsx`
  (sidebar and account sheet lines).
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

## 2026-10-18 — Wave 3: the next event counts who is going

```text
Design package: none (wave-3 design review, items 3, 12)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, next event and row chevrons)

- The sidebar's next-event card reads "2 of 3 going", the word Home's day
  card and the calendar peek use, where it said "confirmed"
  (`NextEventCard.tsx`).
- A Ledger row's chevron is drawn at the Clubhouse stroke (1.6) through
  `Icon`, where it was Lucide's default 2 (`ui/Ledger.tsx`).

### Verification (2026-10-18, next event and row chevrons)

- `npm run test:file` on `shell.test.tsx` and `ledger-kit.test.tsx`.

## 2026-10-18 — Polish: focus rings on page-head keys and the switcher; 44px phone fields

```text
Design package: none (wave-2 interaction review rows 1, 3, 5, 15)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, interaction review)

- Desktop page-head secondary keys (Calendar's More, every
  `[data-canopy-head] .ch-btn--secondary`) draw the shared focus ring: their
  hairline and hover ring now skip `:focus-visible` (light and dark).
- The phone section switcher's title ring is drawn inside the button, where
  the title row no longer clips it.
- A menu closed by a scroll while focus is in it hands focus back to its
  trigger instead of dropping it to the page (`ui/Menu.tsx`).
- Phone `.ch-input` fields are drawn 44px tall (base 38px).

### Verification (2026-10-18, interaction review)

- WebKit (Playwright) checks: focused vs blurred and hovered vs resting
  computed styles and crops, `scratchpad/w2-interact/`.
- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` exits 1 on the five
  existing `shell.css` findings (lines 3742-3821), none in this change.

## 2026-10-18 — Polish: one bell empty line

```text
Design package: none (wave-2 states review rows; no new pattern)
PR/commit:      uncommitted (polish review, agent/fairway-fixes-polish)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed (2026-10-18, states review)

- The bell's empty feed on the stacks reads "Messages, events, reminders and
  CoachHelm updates show up here.", the list's own words (CH-1302), where it
  said they "land here first" (`BellStacks.tsx`).

### Verification (2026-10-18, states review)

- `npm run test:file` on the page's tests, `clubhouse:check`,
  `typecheck:fast` and eslint pass. `clubhouse:css` exits 1 on five
  `shell.css` findings from commit 3730926bb, none in this change.

## 2026-10-17 — The sidebar folds to an icon rail; three new nav icons

Owner: "a little circle that collapses the sidebar and just shows the golfhelm
logo and all the icons? so it makes the dashboard bigger". A 22px ivory circle
on the seam, level with the brand (`RailToggle`, Cmd or Ctrl with \), folds the
sidebar from 240px to a 56px rail (`--ch-rail-w`) and opens it again; the canvas
takes the width. The rail is exactly the icons' column, so no icon moves. One
motion on the smooth spring: the edge slides, the circle rides it and its
chevron turns, the word's track closes (a grid column, 1fr to 0fr) and the
wheel glides to the rail's centre. Words go first and come back last (out in
about 0.13s; in after about 0.14s, drifting the last 4px), so no label is seen
squeezed. On the rail, group headings become short rules and stop taking focus
(inert), counts ride the icon's corner, the next-event or resume card folds
away (inert), and a name tip shows beside the row under the pointer or focus
(`RailTip`). The choice is remembered in a cookie (`ch_rail`) that the layout
reads, so a reload draws the rail from the first frame, and the hand-off
curtain after sign in matches it. Desktop only; reduced motion and Animations
off swap at once.

Icons (owner's picks from options shown on the live sidebar): CoachHelm is now
brain-circuit (also in the bell's CoachHelm stack), Team Hub clipboard-list,
Qualifiers trophy.

## 2026-10-17 — Wiring checked end to end: a link to the open screen opens its item; a player's next event follows D2-8

```text
Design package: none (no visible change)
PR/commit:      uncommitted (wiring audit, agent/course-picker-premium-pr)
Contract IDs:   10301 and 10404 prose (no new IDs)
Actions:        ACT-P001-OPEN-NOTIFICATION (arms the relink before the push)
Data impact:    reads golf_event_attendance_counts (or the invite rows) for a player's upcoming meetings
Held items:     none
```

### Changed

- A bell row, universal link or tapped push to the screen already open, naming
  another item (`/messages?conversation=` on Messages, `/calendar?event=` on
  Calendar), opened nothing: the route is keyed by its pathname and those
  screens read their item on mount. `shell/relink.ts` arms the link before the
  push and the frame mounts the screen again when that address arrives
  (`ClubhouseFrame` RouteFrame key, `Bell.openItem`, `DeepLinks`, and
  `helm:push-navigate`). A screen's own address changes keep their state.
- A player's sidebar next event skips a meeting nobody is invited to (D2-8, as
  their Calendar does), so the card no longer names the coach's own meeting
  and opens a Calendar that doesn't draw it (`data/shell.ts`
  `loadMeetingInvites`). A failed invite read hides nothing and is logged
  (`nextEventInvites`).
- The bell's Messages filter now holds chat message notifications. Message
  fan-out writes them to `golf_calendar_notifications` (`notification_type =
  'message'`, about 2,400 production rows), and the shared feed model filed
  every row of that table under Events, in Fairway's bell too. Shared
  production change, minimal: `categorizeCalendarNotificationRow`
  (`src/app/golf/actions/unified-notifications-model.ts`) returns `messages`
  for that type; event rows, the dedupe-keyed `event_updated:…` and
  `rsvp_response:…` included, stay Events.

### Checked, no change

- Every notification address in production and in every writer, for each
  role that receives it, lands on a rebuilt screen or an alias, and the query
  naming the item is read there (WIRING.md "Notification links").
- Bell open, filter, mark one and mark all read call the same actions with the
  same arguments as Fairway's bell; the unread count is the same sum.
- Team switch: `setActiveTeam` with the same gate the switcher shows
  (`canSwitchTeams`, head coach on two or more teams); sign out tears down the
  push token, then ends the session; the Ask sheet follows CoachHelm's gate
  and is the coach's alone; every sidebar, strip and More target is rebuilt
  for the role that sees it.

### Verification

- `npx vitest run src/clubhouse/__tests__/wiring-p001-*.test.ts*` plus
  shell, attendance-counts, deep-link, team-switch, native, route-frame and
  alias-frame tests. No screenshots: nothing visible changed.

## 2026-10-17 — A player's next-event count reads counts, not teammates' replies

```text
Design package: none (no visible change)
PR/commit:      uncommitted (owner-flagged attendance RLS, docs/clubhouse/STATUS.md)
Contract IDs:   none new (CH-1304's "N of M confirmed" unchanged)
Actions:        none
Data impact:    reads golf_event_attendance_counts (held migration 20261017102000)
Held items:     supabase/migrations/20261017102000_golf_event_attendance_players_own_rows.sql (HELD.md)
```

### Changed (2026-10-17)

- `loadClubhouseShell` (`data/shell.ts`): for a player, the sidebar next-event
  card's "N of M confirmed" comes from `golf_event_attendance_counts` (numbers
  only, the caller's own teams) instead of reading every invitee's row. A coach
  keeps the direct read. Until the migration is applied the function answers
  PGRST202 / 42883 and the player path reads the rows exactly as before; any
  other failure hides the count and is logged (`nextEventAttendance`), as a
  failed row read did.

### Why

- Migration 20261017102000 narrows `golf_event_attendance` so a player reads
  only their own row; without this the player's count would read "1 of 1".

### Verification (2026-10-17)

- `npm run test:file -- src/clubhouse/__tests__/attendance-counts.test.ts
  src/clubhouse/__tests__/shell.test.tsx` (function path, fallback, failure,
  coach). No screenshots: nothing visible changed.

## 2026-10-16 — The brand's entrance waits until the dashboard is seen

The entrance counted from the sidebar's mount, but after the welcome the
hand-off curtain stays up until fonts are in and then fades over 0.52s, so on
a slow load the word wrote itself in under the curtain. The curtain now marks
`<html data-ch-handoff>` while it is up and the entrance holds on its first
frame until it lifts (`lib/handoff.ts`, shell.css). Measured in Chrome: curtain
gone at 2.97s, the word starts at 3.63s.

## 2026-10-16 — A more premium entrance for the brand

Owner: "it needs to be more premium. i do like the wheel turning tho". After
sign in, about 3.5s in all: the dashboard settles (0.55s); "Golfhelm" writes in
behind a wide feathered edge while it comes into focus (a 3px blur and a 3px
rise settling out with it, 1.5s); the wheel spins in three quarters of a turn
from 55% and slows to a stop with a 5° settle (`--ch-ease-spring-smooth`,
1.3s, overlapping the end of the word); then one soft glint crosses the frosted
panel (1.1s). Measured in Chrome through Welcome → Continue: written by 2.0s,
wheel settled by 2.5s, glint done by 3.5s. Reduced motion draws it all at once.

## 2026-10-16 — The brand's logo, redrawn from the master as a detailed vector

Owner: an ivory border, "matte and matching the greens", "use the actual
logo", "outline the spokes", "not filled in its all white", then "pull up the
actual logo and fix it. be detailed." Tried and replaced along the way: a
simplified SVG wheel, the PNG in an ivory-ringed disc, CSS outlines on the
116px PNG, and a built PNG with a traced outline (all soft or off-model at
sidebar size).

`HelmMark` (`shell/BrandWord.tsx`) is the GolfHelm logo redrawn from the 300px
master (`public/anim/helm-golf-icon.png`), every part measured from it: the rim
(radius 84.9 to 105.7), eight round-tipped spokes 23 wide reaching 146, the ball
(radius 71.6) whose face is the overlap of two circles (the crescent below is
its shade), the 13 dimples and the 6 highlights along the shade, each at its
place in the master. Checked side by side with the master at 280px. Colours on
the green: helm and shade in the mint "helm" is set in
(`--ch-hero-mint-strong`), face and highlights ivory, dimples green
(`--ch-green-500`), the gap open to the panel. "Golf" and the face share a
darker, warmer ivory, `--ch-brand-ivory` #ebe1c8 ("golf should be ivory",
"darker ivory"; picked from four shades on the panel). 34px, centred with the
word in the panel (28px and 30px at the sides). Sharp at any size.

## 2026-10-16 — The wordmark in Norican, in its frosted panel

Owner: "fix the script font it looks trash" and "fix the layout". Great Vibes
was too thin to read at sidebar size; the owner picked Norican from twelve
scripts compared side by side on the sidebar green. The word is 34px and the
wheel 28px, 9px after it, in the brand's frosted panel (the open green was tried
and the owner asked for the panel back), tinted twice as strong as before with a
light top edge ("give pane more tint"). Then "fix the layout so its even": the
panel is as wide as the nav's rows (it overhung them by 2px), the word and wheel
are centred in it (58px of empty space sat on the right), and the script is
lifted 3px so its ink, the wheel and the panel share one centre (measured in
Chrome: about 13.5px above and below the ink, 31px and 33px at the sides).

## 2026-10-16 — The team names its own group; the brand stands alone

Owner: "put the team name somewhere else". The brand block is only "Golfhelm"
and the wheel. The team's name now heads the sidebar's Team group in place of
the word "Team" (a group with no team keeps "Team"); a head coach on more than
one team gets that heading as the switch (`TeamSwitch`, CH-1813, its label now
"{team}. Switch team"). The footer's identity line still reads role · team.

## 2026-10-16 — The brand is "Golfhelm" in script, then the wheel

Owner: "script then logo". The sidebar's brand (and the team switcher's) reads
"Golfhelm" in script (now Norican, above), helm in mint, with the wheel after
the word and the team name under both (`shell/BrandWord.tsx`, shell.css
`.ch-brand__line`). Opening the app from the welcome, the dashboard draws first,
then the word writes itself in left to right (a mask wipe, 1.3s after a 0.6s
hold), then the wheel turns a quarter into place. It plays once per sign in (a
session flag set by the welcome's Continue and cleared on read); reduced motion
and Animations off draw it whole. An owner-requested exception to the sans-only
type rule, for this wordmark only. Checked in Chrome at 1440: word hidden until
about 0.6s after the dashboard, written by 1.9s, wheel in by 2.5s.

## 2026-10-16 — The sidebar sorted into clear groups

Owner, 2026-10-16: "sort the side bar and make it look better".

- **The order** (`nav.ts`): Team Hub and Qualifiers move under Team, for both
  roles. A coach's sidebar reads Home, CoachHelm, Calendar, Messages; Team: Team
  Hub, Roster, Stats, Qualifiers, Recruiting. A player's reads Home, CoachHelm,
  Calendar, Messages; Team: Team Hub, Roster, Qualifiers; My game: Rounds, My
  stats; then Classes. `shell.test.tsx`'s order expectations follow. The phone
  strip lists the old tabs first and then the sidebar's order, so its later
  pills follow this order too (docs/clubhouse/phone/section-strip.md).
- **The look** (`shell.css`, desktop above 820px): each titled group is headed
  by its name in mint, with no panel or shade behind it (a soft well was tried
  and removed), the rows a little taller (36px) with brighter ink on those not
  chosen; the chosen row keeps the plate's own green ink. The phone is
  unchanged. No visual check is recorded; the shell vitest passed in the main
  session.

## 2026-10-16 — Section switches skip Next's scroll; the sidebar's sections are fetched ahead

Owner, desktop Safari: every switch waited on the server for the whole page.

- **RouteFrame owns the scroll** (`SectionStrip`, `Sidebar`, `section-switch`):
  the strip's and the sidebar's links and the swipe's `router.push` pass
  `scroll: false`. Next's own scroll-to-top read the arriving page's layout
  inside the navigation commit on every switch (`getClientRects`, 22ms at 4x
  CPU, Chromium); RouteFrame already opens a new page at the top and restores
  Back and Forward positions.
- **The section prefetch runs at every width** (`use-prefetch-tabs.ts`,
  `SectionStrip`). It was phone only, so on the desktop a sidebar link fetched
  only down to the route's loading boundary. `fetchAhead` and `whenIdle` are
  exported for CoachHelm's views to reuse. Still skipped with Data Saver on or
  offline, and Next prefetches only in production builds.
- The 22ms is the owner-session measurement from the commit; nothing was
  re-measured for this entry. Shared pieces: docs/clubhouse/CHANGELOG.md.

## 2026-10-16 — The app asks for push, once, at a calm moment

Release blocker 12 (finding N2). The push soft ask was mounted only in the
current app's shell, so a new Clubhouse user in the iPhone app was never asked
and push stayed off. The shell now has its own (`PushAsk`, CH-1911), built from
a draft spec with no owner board (`docs/clubhouse/phone/push-opt-in.md`): the
shell's bottom sheet, "Turn on notifications", with what push brings for a
player or a coach, Not now and Turn on. It shows in the app only, once a launch
at most, while iOS has not asked and nobody has answered it in either UI (the
stored answer is the current app's, so an answer there counts), and only at a
calm moment: a page held for 4 seconds with nothing else open or focused, and
never on round entry, onboarding or Settings. Turn on is the light tap, then
iOS's own prompt through the shared `requestPushPermission`, which registers
with Apple; a yes is the success tap and "Notifications are on". Not now, Esc,
the close button or a drag keep the answer and it never asks again. Nothing
changes in a browser. Not yet seen on a device (VERIFY).

## 2026-10-16 — The section switcher always shows in the phone's bar

Owner, testing the preview: on Stats the switcher seemed gone. The bar's
section title no longer hides behind a page's large title; the large title is
the page's heading only (no chevron, no tap). A pushed page's bar title still
waits for its large title to tuck. The switch-time "quiet" title is removed.
Shared detail: docs/clubhouse/CHANGELOG.md.

## 2026-10-14 — The frame clears the Dynamic Island in landscape

- **Safe areas on the desktop frame** (shell.css `.ch-app`): a phone turned
  sideways (874pt) gets the desktop layout, whose sidebar started at x=0 under
  the Dynamic Island and the corner (iOS reports 62pt each side) and whose
  canvas ran into the home indicator's strip. The frame now pads by the
  safe-area insets (0 on a desktop); the green fills them.

## 2026-10-14 — A thread keeps its bar over the Safari keyboard; Home's title in dark

Found in the iPhone Simulator audit (Safari 26.5, Web Inspector attached).

- **Pushed screens fit the visible area in Safari** (PhoneScreen
  `useSafariKeyboardFit`, shell.css `data-ch-vv`): with the keyboard up, Safari
  scrolled the visible area 310pt down to the composer and the thread's bar
  (Back, the name, Details) left the screen. A keyboard-aware screen now takes
  the visible area's top and height while the keyboard is up, read against the
  layout viewport's `clientHeight` (Safari 26 shrinks `innerHeight` with the
  keyboard, so `innerHeight` alone never sees it). Checked in the Simulator: the
  bar stays and the composer sits on the keys. The app's WebView keeps its own
  path (CapacitorProvider's `--keyboard-height`). Test: shell.test.tsx.
- **Home's bar title in the dark theme** (shell.css): the hero bar's title used
  `--ch-ivory-100`, which turns near-black in the dark theme, on the green bar
  (1.27:1). It takes the on-green ink, as every other bar title does.

## 2026-10-13 — Section switches fade through; the bar changes once

A section switch fades the old page out before the new one fades in (no double
image), a route skeleton waits for the old page to have gone, and the top bar's
buttons step back with the title change on the tap instead of swapping a beat
later. The shell also warms the inbox cache once idle. Shared change:
docs/clubhouse/CHANGELOG.md.

## 2026-10-12 — tab revisits go back to the server

The app-wide 30s router cache is removed (it also made Fairway, Baseball and
Lift Lab serve stale pages), so a revisited phone tab shows the route skeleton
again instead of rendering from memory. `use-prefetch-tabs.ts` still prefetches
each tab's loading boundary. Comment only in this page's code.

## 2026-10-11 — An honest offline banner and an in-shell 404

- **Offline banner (CH-1901).** It said "changes will wait until you reconnect",
  but every save except round scoring is refused offline (CH-1903). It now
  reads "You're offline. You can keep reading and keep scoring a round; other
  changes need a connection." When the offline queue holds anything, it adds
  "N changes saved on this device will sync when you reconnect"
  (`useOfflineSyncStatus().pendingCount.total`). Continue Round refreshes that
  count after it queues a round on the device
  (`use-continue-round-session.ts`), as the new-round hook already did.
- **Dashboard 404 (CH-1306).** On Clubhouse, `dashboard/not-found.tsx` draws
  Clubhouse's page empty (`shell/NotFound.tsx`: "We couldn’t find that", Back to
  Home) instead of Fairway's EmptyState and Button. Off Clubhouse it is
  unchanged.
- No before/after screenshots were captured for this change (no browser run in
  this session).

## 2026-10-10 — RSVP only when the coach requires it

- The sidebar's Next event card shows "N of M confirmed" only for an event
  that requires an RSVP; otherwise it shows when and where, and the replies are
  not read (`data/shell.ts`).

## 2026-10-08 — The course location sets the sun (P001-A1, D3-1)

- **Settings > Team, Course location (CH-8320).** A coach can set where the team
  plays, with the browser's Geolocation ("Use this device's location"), rounded
  to two decimals (about 1 km), plus a short name. There is no geocoding
  service. They can also clear it. Desktop shows a card, the phone a group
  (`screens/settings/course-location.tsx`).
- **The light takes its sun from there.** Once the course is set, the shell
  reads it (`loadClubhouseShell` → `LightProvider course`). Until then the light
  follows the team's time zone.
- **Held migration.** The columns arrive with
  `supabase/migrations/20261008150000_golf_team_settings_course_location.sql`
  (HELD.md, awaiting the owner's apply). Until then the select that names them
  fails as a missing column, the Team row draws nothing and the light stays on
  the time zone; nothing else in Team is touched. The fields are typed locally
  until `npm run db:types` runs after the apply.
- **For the light's other readers:**
  - `sunTimes(day, place, timeZone)` (`lib/sun.ts`) gives sunrise, sunset and
    the start of golden hour.
  - `useLightPlace()` (`shell/light.tsx`) gives the place and the zone.

## 2026-10-08 — Primitive fixes before pages adopt them

- **Peek (CH-1830).** The hold opens the peek with the finger still down. The
  lift, and the click it makes over the peek, no longer close it or fire an
  action under the finger; the backdrop and the actions answer once that finger
  is up. A hold whose lift ended on the peek no longer eats the next tap on the
  row. Checked in WebKit.
- **Dock (CH-1820).** Only a field on the page hides the dock. A field in the
  dock (a ThumbDock search) keeps it, and in the app the dock rides up on the
  keyboard.
- **Ask sheet (CH-1840–CH-1842).**
  - The key shows only when CoachHelm is on for the coach: the shell reads the
    same switch as the Ask page (`isCoachHelmEnabledForCoach`), and a failed
    lookup hides it.
  - Each page, or each player on a page, starts a fresh sheet, so the chip and
    the chat's player context never go stale. The chat's player chip carries the
    player's name.
  - In the app the sheet sits above the keyboard.
- **Reduce Transparency (D1).** The desktop top bar's media fallback now beats
  the glass rule after it in the file (checked in WebKit through the attribute).
  More's inert background was checked in WebKit: inert while open, put back
  when it closes, with focus returning to More.

## 2026-10-08 — Shared findings from the premium audit (P001 D1–D7, D5-1, P008-C1)

- **Reduce Transparency everywhere it can be read (D1).** Every glass token
  (`--ch-glass-bg`, the blur, the tab bar and composer fills) turns opaque under
  `prefers-reduced-transparency` and under `html[data-reduce-transparency]`.
  WebKit on iOS has no media query, so the iPhone app's native bridge will set
  that attribute (wave 2). The phone's green top bar is no longer turned to
  parchment by the old fallback.
- **More is modal for VoiceOver too (D3).** While the sheet is up, the page, its
  bars and the dock are `inert`; they are put back before focus returns to More.
  The scrim already dims the green bar (D2, re-checked in WebKit: the bar goes
  from 19/57/38 to 16/46/30).
- **Home's phone bar is right from the first paint (D4).** On a phone (the
  layout cookie), Home's server HTML already draws the green hero bar, so it no
  longer flips from "Home" to the team after hydration.
- **The date eyebrow is not tracked (D5).** 0.01em at 12.5–13px in the canopy
  head and `PageIntro`.
- **Shell colours on tokens (D6).** The repeated literals in shell.css
  (champagne, on-green inks, the press well, the skeleton sweep) are `--ch-*`
  tokens. The dark skeleton reads the same tokens. 44 hex literals are down to
  20, mostly mask blacks and whites.
- **Increase Contrast (D7).** Under `prefers-contrast: more`, one token block
  strengthens rules, hairlines and borders, sets the eyebrow and tertiary text
  to the secondary ink, makes glass opaque and drops the light's rim.
- **Failure titles in ink (D5-1).** A notice's title is the page's ink; only its
  icon carries the danger colour (`--ch-notice-icon`).
- **Sheets open on their title.** `Modal` focuses its heading, so a sheet opened
  by a tap shows no ring on Close and VoiceOver starts on the title. A field
  that asked for focus keeps it (`useDialogLifetime`).
- **One h1 per screen.** `PhoneTop` and `PhoneBar` take `heading={false}` when
  the page draws its own h1.
- **Real Dynamic Type (P008-C1).** Every `--ch-type-*` step is a multiple of
  `--ch-type-k`, which follows the root size (rem) and the iPhone's Text Size
  (`--ch-type-scale`, read from `-apple-system-body`, capped at XXL;
  `lib/dynamic-type.ts`). At a 130% root a 13px step draws at 16.9px (WebKit).
  Pages still sized in raw px do not scale until they move to the tokens.

## 2026-10-08 — Ask as a sheet over any screen

Approved by the owner on 2026-10-08.

- **Ask from anywhere (CH-1840–CH-1842).** A coach's top bar has an Ask key on
  every page except CoachHelm itself. It opens CoachHelm's Ask as a sheet over
  the page:
  - Phone: half height with the page in view, growing to full when a thread
    starts.
  - Desktop: centred.

  A "Looking at" chip names the page, and a one-player page hands the chat that
  player as context. It is the same chat hook and route, so there is no new
  spend, and the chat is saved and opens in CoachHelm. The chat's code and
  styles load on first open (`shell/AskSheet.tsx`, `AskSheetBody.tsx`); the
  CoachHelm chat files are imported, not edited.
- The sheet has no roster, so its message box hides the mention key.

## 2026-10-08 — Press-and-hold peek and the player peek (P003-C1 primitive)

Approved by the owner on 2026-10-08.

- **`PeekTarget` (`ui/Peek.tsx`, CH-1830, CH-1831).** Anything that names an
  object can show a card of it without leaving the page:
  - Phone: hold about 450ms (a selection tick) and the card rises over the
    dimmed page where the row was, with the actions under it. The tap the hold
    ends with does not open the row, and a scroll cancels the hold.
  - Desktop: rest the pointer for 400ms, or focus from the keyboard for 600ms,
    for a hover card with the same actions.

  The target always keeps its own tap.
- **`PlayerPeek` (`ui/PlayerPeek.tsx`, CH-1832).** A player's card:
  - why they need a look;
  - the last round and the average;
  - a word-sized line of the last scores.

  Its actions are Message (prefills Messages with the player, never sends),
  View stats and Plan 1:1. Pages map what they have already loaded into
  `ChPlayerPeek`, so the peek makes no reads. It is wired on Home's
  leaderboard (`leaderPeek`); page builders wrap their own names.

## 2026-10-08 — Deep links inside the app (P001-C2, shell part)

Approved by the owner on 2026-10-08.

- **A tapped link opens its screen in the app.** In the iPhone app, a
  helmsportslabs.com link opened from Messages or Mail (`appUrlOpen` when
  warm, `getLaunchUrl` once per launch when cold) becomes a client navigation
  to its Clubhouse screen, so the app is not restarted (`shell/DeepLinks.tsx`).
  Only the app's own hosts and internal paths get through
  (`lib/deep-link.ts`, over `lib/utils/safe-redirect`). A link to the screen
  already open does nothing. Nothing changes on the web.
- **Native, still to do (wave 2).** The AASA `components` (today `/golf/*` and
  `/baseball/*`, `public/.well-known/apple-app-site-association`) and the
  `applinks:` entitlement need a device check on the production domain. A cold
  open lands on the screen itself; Back follows the page's own back link.

## 2026-10-08 — The phone dock and Resume round (P001-C1)

Approved by the owner on 2026-10-08.

- **The dock (CH-1820).** A band just above the phone tab bar, in the thumb's
  reach. A page lowers its primary controls into it with
  `<ThumbDock label>` (a window switch, a search); on desktop `ThumbDock`
  renders nothing and the page keeps them in place. The dock hides with the tab
  bar (a pushed screen, a full-page form) and while a field has focus, and the
  canvas grows by its height (`--ch-dock-h`, `.ch-dock-spacer`).
- **Resume round (CH-1821, CH-1822).** While the player has a round in progress
  (touched in the last 12 hours), a parchment accessory rides on the tab bar:
  "Round in progress, Oakmont CC · Hole 7". One tap opens the shot screen. It is
  never shown on the round's own screens. On desktop the sidebar's card slot
  resumes the round in place of the next event. The shell reads it with the
  next event (`loadClubhouseShell(teamId, playerId)`, the player's own
  `golf_rounds` row, RLS-scoped) and hides it if the read fails.
- Preview: `&round=1` on any screen.

## 2026-10-08 — A quieter selected row (P001-A2)

Approved by the owner on 2026-10-08.

- **The sidebar's selected row is a well, not a plate.** The bright ivory plate
  was the loudest object on the desktop and drew the eye from the page title.
  The selected row is now pressed into the frame instead: the frame's green a
  step darker, one champagne hairline (3:1 against the rows around it), ivory
  text and a champagne glyph (`--ch-nav-well-bg`, `--ch-nav-well-shadow`). The
  gliding plate (CH-1613) draws the same well. At night the well is cut from the
  night frame, so dark mode needs no rule of its own.

## 2026-10-08 — The global light (P001-A1, D3-1)

Approved by the owner on 2026-10-08 ("the ambient light has really transformed
the app").

- **One sun for the whole Clubhouse.** The shell computes the sun's altitude and
  azimuth locally (`lib/sun.ts`, NOAA's low-precision formula; no network) for
  the team's course location, or for the team's time zone until the course is
  set (`lib/light.ts` `ZONE_POINTS`, else the zone's offset meridian). It turns
  them into seven unitless numbers (`--ch-sun-x`, `-y`, `-dir`, `-intensity`,
  `-warmth`, `-night`, `-drift`), and `LightProvider` (`shell/light.tsx`) writes
  them on `<html>` every five minutes and when the tab comes back. Portaled
  sheets and menus share the frame's sun this way. The server and first paint
  draw noon, the CSS fallbacks.
- **What it lights.** tokens.css derives the rest per theme:
  - a sky across the green frame and the sidebar field (`--ch-light-sky`), the
    phone chassis bar (`--ch-light-bar`) and the parchment's top
    (`--ch-light-canvas`);
  - the paper's temperature, warm toward golden hour and cool at night
    (`--ch-light-paper`);
  - a 1px rim on the sun-facing top and side of cards, sheets, keys and the tab
    bar (`--ch-light-rim`, `--ch-light-rim-x` inside the elevation tokens);
  - contact shadows that lean up to 6px away from the light
    (`--ch-light-drift*`).

  Morning light comes from the left and evening light from the right, as in the
  sign-in sky. The dark theme keeps its own faint, cool moonlight and no paper
  tint. Nothing is drawn over data, and nothing animates: the values change in
  place.
- **For TS consumers,** `useClubhouseLight()` returns the same numbers. The dev
  preview holds the light with `?at=HH:MM` in the fixture team's zone.
- **Not yet.** The course location needs a column on `golf_team_settings`
  (proposed to the lead). Until then every team's sun is its time zone's.

## 2026-10-08 — The page under a screen, a skeleton's reveal, pull to refresh

Approved by the owner on 2026-10-08.

- **The page under a pushed screen (CH-1618).** As a phone screen slides in,
  the page it covers (the top bar, the tab bar and the page) draws back about a
  quarter of the width and dims under a light warm scrim, on the screen's own
  smooth spring, and comes back with it over the base ease-out as it pops. The
  scrim's animation drives the page frame by frame, so the two edges never part,
  and a pop that cuts a push short reverses both from where they are. A screen
  with another pushed over it does the same. A Back that iOS animated itself
  puts the page back at once (CH-1908). Reduced motion and Animations off keep
  the page still. The screens are fixed inside the page, and a transform on any
  of their ancestors would pin them to it, so those wrappers stay put and their
  other children move (`PhoneUnderlay`, `usePhonePushed`).
- **The top bar under a sheet or a screen.** On a phone page scrolled down,
  opening a sheet or pushing a screen took the green top bar off the screen
  until it closed: the scroll lock made the body a scroller, and the sticky bar
  stuck to it, a scroll's height above the view. The lock now clips the body
  instead, and leaves the phone's canvas alone (lib/overlay-scroll.ts).
- **A page over its skeleton (CH-1619).** A page that arrives in place of its
  route skeleton after a navigation fades in over the press beat, opacity only.
  The fade waits for the page's first paint. Never on the first paint of a
  server-rendered page, never again on a refresh, and not with reduced motion or
  Animations off (`RouteFrame`).
- **Pull to refresh in the iPhone app (CH-1909, CH-1622, CH-1709).** At the top
  of a phone page a downward pull brings the parchment sheet down off the green
  chassis with UIKit's rubber band, the spinner's spokes coming in as it goes.
  Past 64px the medium tap fires once and the page reads again; let go, the
  sheet rests at the spinner and springs home when the read has landed. There is
  no native refresh plugin in the app, so the page draws its own; mobile Safari
  keeps its own pull (`PullToRefresh`).

Checked in WebKit at 390 (touch), sampled each frame:

- **Push.** The page lands at −94px (24% of 390). On every sampled frame it sits
  within a pixel of 0.24 times the screen's travel, with the scrim on the same
  curve (screen at 170px, page at −53px, scrim 0.564).
- **Pop.** The page returns on the screen's ease-out. Popped mid-push at about
  160ms, both reverse from where they are (screen at 129px, page at −63px).
- **A Back iOS animated.** The screen is gone, the page at 0 and the scrim at 0
  in the same frame.
- **Nested.** Details over a thread: the thread draws back to −94px and its veil
  reaches 1.0 in step.
- **Scrolled 300px.** The top bar stays at the top through push and pop; before,
  it sat at −300px.
- **Reduced motion and Animations off.** The page holds at 0 and the screen is
  in place on the first frame.
- **A page over its skeleton.** Roster's page was at opacity 0 on its first
  frame, 0.86 35ms later and 1 by 100ms. With reduced motion, and on a first
  paint, there was no fade.
- **Pull to refresh.** Simulated touches with the app's body class. A 220px pull
  followed the finger with resistance to 108px, turned the spinner at 64px, sent
  one refresh, held at 52px and sprang home once the read landed. A pull short
  of the trigger, a first move upward and Safari did nothing.

## 2026-10-08 — The offline refusal writes "you’re offline"

The shared action hook's offline toast (CH-1903, `lib/use-action.ts`) ends
"…: you’re offline" with the typographic apostrophe, as Settings, Messages and
Calendar already wrote theirs; every page whose saves go through `useAction`
reads it so. The words before it are the page's own; copy-apostrophes.test
holds Calendar, Team Hub, Messages, Settings, Home, Stats, Roster and
Recruiting to the curly marks.

## 2026-10-08 — The preview hands the frame its query

The dev preview (`src/app/clubhouse-preview/[screen]/page.tsx`) passes its own
query to `ClubhouseFrame` as `search`, as the live shell passes the address's,
so `&section=` and a coach's `&player=` decide the preview's phone bar too
(CH-1402). Checked in WebKit at 390 (touch), loading to loaded: Settings with
`&section=team` and `&section=account` loads and lands under "‹ Settings" (0px);
an unknown section and the bare page under "‹ More" (0px); a coach's player with
`&player=p1` under "‹ Team" and "Player stats" (0px), the page adding Share. The
preview's player screen without `&player=` is still the team's address, so it
loads under the Stats tab root's bar, as the live address would.

## 2026-10-08 — The hero bell shows keyboard focus

On Home's green bar the bell showed no focus at all (CH-1806): the keys' green
focus shadow lost to the disc's own ring, and its green would have vanished on
the hero anyway. It now takes a champagne outline 2px off the disc, with no
shadow; at rest it is unchanged. Checked in WebKit at 390: reached with
Option-Tab, it matches `:focus-visible` with a 2px `#dccda6` outline at offset 0
and only its own inset ring for a shadow; the bar at rest is pixel-identical.

## 2026-10-08 — The pushed bar for forms, Settings sections and a coach's player

- **Forms (CH-1402).** The coach's qualifier forms (new and edit) load under
  their own bar: the plain Cancel and the form's title, where the form puts
  them, with the tab bar already hidden; the form adds Create or Save. They
  loaded under the tab root's title and bell with the tab bar showing, then
  changed both. A player's new round and the round itself keep their own chrome
  (the band's Back and the plain bar, P011 111903), and now hide the tab bar
  from their first frame too (`phoneFullScreen`), so it no longer shows while
  they load and leaves as they arrive.
- **The query (CH-1402).** `ClubhouseShell` hands the address's query to the
  frame (`useSearchParams`; the dashboard renders per request, so the server
  reads it too). A Settings section named in the address (`?section=`, or the
  old `/settings/notifications` and `/settings/coaching-intelligence`) loads
  under "‹ Settings", as SettingsPhone pushes it; a coach's player on Stats
  (`?player=`) under "‹ Team" and "Player stats". Both used to load under the
  list's or the team's bar and swap the back link when the page arrived.
- Manage selections' bar is the coach's only: a player there meets the
  coach-only notice, under the plain bar.

Checked in WebKit at 390 (touch): the new and edited qualifier, loading to
loaded, Cancel and the title moved 0px with the tab bar hidden in both (before:
the tab root's title and bell, the tab bar showing); Manage selections and the
earlier routes unchanged. The Settings-section and player bars are checked in
`shell.test` only: the preview hands the frame no query yet.

## 2026-10-08 — A pushed page's bar from its first frame, 44 by 44 keys, and choices that answer a press

- **The pushed bar while a page loads (CH-1402).** On the phone a page opened
  from More (a coach's Roster, Recruiting, Qualifiers, Team Hub and Messages; a
  player's Calendar, Roster, My stats, Qualifiers, My qualifiers and Classes;
  Settings for both) and a page below another (a qualifier, its selections, a
  round, recovery) loaded under the tab root's bar, the title at the left and
  the bell, then jumped to "‹ More" and a centred title when the page arrived:
  the largest shift left on the phone. The shell now draws that bar from the
  address (`phonePushedTop` in `shell/nav.ts`, `PushedTopStandIn` in
  `shell/phone-chrome.tsx`), in the loading state and in the server's first
  paint. The page's own bar replaces it where it stood and adds its action; Back
  works while the page loads. The stand-in's title is plain text, so the heading
  stays the page's. `PhoneTop` and the chrome hooks (`usePhoneImmersive`,
  `usePhoneHero`, `usePhoneTabsHidden`) now take hold in a layout effect, in the
  commit that mounts them, so the bars never show a frame of the last page's
  state. The bar title's tracking is its own (`.ch-pbar__title`), no longer the
  app's global h1 rule, so plain text and the h1 match to the pixel. If Home's
  skeleton holds the green hero for a moment on a cold load of a pushed address,
  the team gives way to the address's back link and title.
- **44 by 44 (CH-1815).** A pushed screen's bar drew a hairline inside its 50px,
  so its row was 43px and its 44px back link and text action stood half a pixel
  out of it; it has no hairline now, as the shell bar. The hero bell's 40px disc
  sits in a 44px key (a clear 2px border), where it was drawn. A sheet's Close,
  with a title alone, was clipped to 44 by 43 by its scrolling header; its reach
  now leans up into the header's padding. The search field carries its own reach
  (Clubhouse changelog).
- **A press on a choice (CH-1617).** A segmented option or a pill that isn't on
  takes the press tint over the press beat, after the 50ms delay; the kit's
  feature card answers with a shade instead of a 0.985 scale.

Checked in WebKit at 390 (touch), machine load 9 to 14:

- Loading to loaded, back link and title (the text's own box): 0px on all 11
  pushed routes in the preview (Roster for both roles, Recruiting, Qualifiers
  for both, My qualifiers, Settings, Team Hub, Messages, Classes, a round).
  Measured before on four of them (Roster, Recruiting, Qualifiers, Settings):
  loading drew the tab root's title and bell. Sampled every frame from first
  paint through hydration (Roster loaded and loading, Settings, Recruiting, a
  round, Team Hub, Classes): the pushed bar with one back link in every frame,
  never the tab root's. Tab roots are unchanged (the coach's Calendar still
  trades the bell for its New event key on load).
- Keys: a pushed screen's back link and Edit 44 by 44 at y 0 (were 44 at y -0.5,
  hit 43.5); a thread's bare back 44; the hero bell 44 by 44 at 340,0 (was 40 by
  40), pixel-identical at rest; a title-only sheet's Close hit 44 by 44 (was 44
  by 43); the search field hit 44 tall from a 36px drawn field (3px outside
  lands on it, 5px outside on the page), its input 16px, its clear key clearing,
  in the page (Rounds, Recruiting) and in a sheet (the course picker).
- A held segment tints to `--ch-ledger-row-press` after the delay, scale none,
  and the chip moves on release.
- The preview's qualifier screens use `/golf/dashboard/qualifiers` for every
  state, so their `?state=loading` shows the list's bar; the real addresses draw
  the qualifier's.

## 2026-10-08 — The bell, Not rebuilt and the way back, in the shared states

The bell's empty (CH-1302, CH-1303) is the shared section empty and its failed
list (CH-1201) the notice, both at the rows' inset; while the list hasn't
loaded, the panel's head drops its unread count and Mark all read. Not rebuilt
(CH-1301) is the page empty's anatomy, not a card. The route error's way back
honours the route's `homePath` and names it (CH-1206). The on-green notice inks
are tokens (`--ch-notice-on-green-ink`, `--ch-notice-on-green-body`).

CH-1210 also holds on the phone in development: a section that crashes in the
commit that mounts it (the phone tree mounts after hydration) tells its group
again when StrictMode, or React's `<Activity>`, detaches and reattaches it
(`componentDidMount`). Found by phone-a on stats__crash at 390.

## 2026-10-08 — Springs in the shell, and a tab that answers a second tap

More and the bell now rise on the smooth spring (base, no bounce) and leave on
it. Swiped shut, they leave at the speed they were thrown (CH-1602, CH-1612,
CH-1611). A pushed phone screen slides in on the same spring and leaves over the
base ease-out, so the page beneath is free again at once (CH-1610). The sidebar
plate also glides on it, and a second row tapped mid-glide sends it on from
where it is, at its speed. Toward a row too near to stop at from that speed, it
starts slower instead, so it never passes the row (CH-1613). A sheet thrown back
up carries on a little past its open position over its own floor, and a finger
can catch it on the way (CH-1611).

Tapping the tab that is already open now does what a UIKit tab bar does, without
a tick. A pushed screen or section pops back to the tab's root, and at the root
the page scrolls to the top (CH-1907). When iOS has already animated a Back with
its edge swipe (`hasUAVisualTransition`), the Back shows once: the pushed screen
leaves at once and the page crossfade does not run (CH-1908). The More sheet's
rows tint after a 50ms beat, so a drag or a scroll never flashes them (CH-1606).
The springs are a D-64 extension: a lead decision under the owner's full-auto
brief, which the owner confirmed on 2026-10-08.

Machine load ran from 70 to 290 for most of the work, so the springs are checked
first by their curves, not by frame timing. Each check is one of two kinds:
framer's own spring generator sampled at fixed times, or a WebKit animation read
through `getAnimations()` and seeked while paused. All run against a harness of
the real components (390px, touch).

- framer's generator, given the stiffness and damping `chSpring` passes, draws
  the same curve as the duration-and-bounce form from rest (largest difference
  0px). Smooth is at 59.8% at 100ms and 96.7% at 260ms, within 0.5px of 100 at
  369ms, and never past its mark. Settle passes it by 0.13%.
- Handed 2000px/s, that form starts at 2000px/s, where the duration-and-bounce
  form starts at 0. Retargeted at 80ms, it carries on at 648px/s; the other
  drops to 0.
- The `Modal` sheet rises on a 462ms CSS animation whose `linear()` easing holds
  the token's 30 values. Seeked, it is within 0.001 of the spring at every
  sampled time.
- Thrown at 1.5px/ms, the `Modal` exit starts 24px on, one frame at the throw
  speed. It runs at 1.74, then 1.97px/ms (8ms seeks) and ends off screen at
  367ms.
- Let go 40px down while moving up at 1.5px/ms, More springs back over 288ms. It
  passes its open position by 3.96px at 112ms, over a seamless floor. A finger
  landing there holds it at -3.96px.
- The sidebar plate glides 200px in 408ms over 27 keyframes, never past its row.
  Sent on at about 100ms, its new glide starts within 1.4px of where it was, and
  it passes no row by more than half a pixel.
- Pulled up 160px, the sheet gives 47px over its floor.
- A Back flagged `hasUAVisualTransition` removes the pushed screen on the first
  frame.
- With reduced motion, the `Modal` fades in 1ms and the plate jumps with no
  animation.
- Frame-sampled once load fell to 14 to 18 (headless WebKit draws about every
  10ms):
  - More rises within half a pixel at 474ms and closes by the scrim in 446ms.
  - Thrown at 2.4px/ms, More runs 3.8 to 4.3px/ms and is gone at 431ms; the old
    fixed ease-out started near 10px/ms. Its first frame runs faster (6.7px/ms),
    because the 16ms lead is sized for the 60Hz frame of WKWebView and Safari.
  - The band springs back in 330ms. The plate is within half a pixel at 403ms,
    and a second tap never drops its speed.
  - A pushed screen is within half a pixel at 463ms. The pill passes its mark by
    0.22px of 147px; nothing else passes.

## 2026-10-08 — The shared states, drawn as the Ledger draws

`shell.css` now draws the shared states as flush Ledger pieces (see the
Clubhouse changelog):

- The section empty is a left-aligned line.
- The page empty keeps measured air under the framed head.
- The notice drops the pink box and draws nothing of its own: no fill, ring or
  stripe, its icon on the heading's edge, between the section's own rules (the
  2px danger stripe was dropped the same day; side stripes are avoided). In the
  bell it takes the rows' 10px inset.
- The route error is the page empty in a brick danger tone, with no card.
- On desktop Ledger pages, a skeleton block is a rule with two lines of type.
- The kit's PageIntro eyebrow is 12px (`ui.css`), the F09 phone text floor.

New: CH-1209, one notice with one Try again when several parts of a page fail;
CH-1210, the same for sections that crash together (`SectionGroup`,
`SectionGroupNotice`); CH-1211, the danger page for a page whose one read
failed (`EmptyState size="page" tone="danger"`).

## 2026-10-08 — The tab bar in Safari is one toolbar with Safari's

Opened in mobile Safari rather than the app, the phone tab bar used to float as
a pill above Safari's own floating controls: two pills stacked, with the page
showing between them. The owner chose to merge them. Outside the app
(`body:not(.capacitor)`), the bar is now a full-width shelf on the bottom edge,
square to the screen with one hairline on top, and Safari tints its controls'
strip from it. The app keeps the floating pill. Owner check on an iPhone is
pending.

## 2026-10-07 — The sidebar plate glides

The selected row's ivory plate is now one object that travels (CH-1613,
`shell/NavPlate.tsx`). On the first frame of a tap (`LinkPending`) it glides
to the new row at the base duration, and the rows' ink follows at the same
pace, instead of one row switching off and another on. It lands without
travelling on first paint and on resize, and jumps with reduced motion or
Animations off. Until it has measured, and wherever script never runs, each
row still draws its own plate. Measured in WebKit: Home to Stats, 0 to 267px in
about 210ms on the ease-out.

## 2026-10-07 — Framed workspace, replacing the ivory sidebar and canopy

The sidebar and frame are the frame green again, with the brand in its own
panel and an ivory plate for the selected row. The desktop canvas is the
parchment workspace with a left-edge green bleed and a top-left mist. The
canopy's green field and scroll-settling top bar are removed; the top bar is a
parchment glass. `main[data-canopy]` now means the framed page head (see the
Clubhouse changelog).

## 2026-10-07 — Canopy top bar at rest

On canopy pages the top bar's resting state is clear over the green with ivory
ink, and scrolling settles it into the ivory glass. A page too short to scroll
(the timeline is inactive) keeps the clear bar instead of a tinted glass. Where
scroll-driven animations are unsupported, the bar is the solid field green.

## 2026-10-07 — Ivory sidebar and canopy

The sidebar and frame are ivory, the selected row is a green key, the brand uses
the green mark with a serif wordmark, and the next-event card is a light sheet.
The shared canopy (`main[data-canopy]`) and its scroll-settling top bar live in
shell.css.

## 2026-10-06 — Smooth scroll and materials

The phone tab bar floats as a glass capsule above the safe area, and the canvas
reserves its height. Desktop wheel scrolling eases through the canvas scroller
(shared smooth scroll); route changes and Back restoration land instantly.
Sidebar brand, nav item and next-event radii are on the scale.

## 2026-10-06 — Popup geometry and focus styling

Native-dialog menus use their dialog's top layer and reserve keyboard space.
Tall menus and desktop team listboxes scroll within their available height.
Reading-destination headings retain accessible focus without a control outline;
shared buttons retain their existing rounded focus ring without a second box.
Settings form/list sheets initially focus their labelled heading. Source,
regression and local browser evidence is in [POPUP_AUDIT](../../../clubhouse/POPUP_AUDIT.md).

<!-- clubhouse:release-audit:start -->

## 2026-10-06 — Smoothness repair

Shared Menu, TeamSwitch, OfflineBanner and Toast now use zero-duration
transitions when motion is disabled.

See [repair evidence](../../../clubhouse/SMOOTHNESS_AUDIT.md).
Normal styling and approved handoffs remain unchanged. Physical-device
verification and durable writes are still pending.

## 2026-10-06 — Whole-app release audit

Reconciled page purpose, design acceptance, contract status, wiring and
verification against the current flagged implementation. Indexed 8 mapped
actions and 6 overlay/control call sites in the [all-page
audit](../../../clubhouse/ALL_PAGE_AUDIT.md#p001-shell). Approved handoffs and contract IDs
are preserved; runtime gaps stay explicit.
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

## 2026-10-02 — Slow feedback follows its request

```text
PR/commit:      codex/clubhouse-design-fidelity (PR #2121)
Design package: existing toast material, durations and action behavior
Contract IDs:   CH-1902, CH-4902, CH-5902
Data impact:    none; dismissing feedback does not cancel a write
Held items:     physical iPhone Safari acceptance
```

The shared toast lifetime and delayed-feedback helper remove obsolete progress
notices when a request completes, is replaced or loses its mounted owner.
Stats period changes, shared actions, Messages and manual Settings saves use
the same lifecycle. Old cleanup cannot remove newer feedback. Confirmation
and error durations, Retry, pending-write and unknown-outcome guards remain
unchanged. Final regression evidence is recorded in VERIFY.md.

## 2026-10-02 — Native custom overlays share one lifecycle

```text
PR/commit:      codex/clubhouse-design-fidelity (PR #2121)
Design package: approved boards; bars and dismissal policy unchanged
Contract IDs:   CH-1610, CH-1611, CH-1802
Data impact:    none; client dialog/scroll/focus/gesture lifecycle only
Held items:     physical iPhone keyboard and gesture validation
```

Shared Modal and custom native sheets/drawers now retain the last open content
and ref-counted page lock until transform/opacity exit completes. Reopen cancels
stale completions; unmount closes while the lock remains held. Opener focus uses
preventScroll. Custom bars and dismissal guards keep their existing semantics.

Targeted checks: 351 tests pass across the final focused runs; scoped ESLint and
diff check exit 0. Runtime evidence is recorded in this page's VERIFY entry.

## 2026-10-02 — Stable sheet and pushed-screen lifecycle

```text
Design package: existing owner phone sheets and right-side pushed screens
PR/commit:      codex/clubhouse-design-fidelity (working tree after 72fa726)
Contract IDs:   CH-1610, CH-1611, CH-1802, CH-1809; strengthened existing behavior
Actions:        existing open, close, drag and Back only
Data impact:    no API, schema or customer writes
Held items:     physical iPhone gesture/frame pacing and native keyboard validation
```

A shared reference-counted lock freezes the page at its existing visual position
until every nested or exiting overlay leaves. Closing More or a dialog restores
its original page scroll; navigating to another route keeps the new route at the
top. Pushed screens hold the same lock through their Framer exit and restore
focus
without scrolling. Phone More and Bell focus also avoids moving the page.

Native dialogs retain their content through a 260ms transform/opacity exit;
rapid reopening cancels the old exit instead of closing the new sheet. Nested
dialogs have distinct accessible title IDs. Sheet drags belong to one primary
pointer, ignore another finger, and cancel cleanly. Reduced-motion pushed
screens, More and Bell settle immediately. No arbitrary transition delay added.

Broader CI found four page test files without the existing jsdom dialog
polyfill. They now import the same modal API support as other Clubhouse suites;
assertions and runtime code remain unchanged.

## 2026-10-02 — Shared scrollbar ownership and design context

The Frontend Design Premium review now points to the existing page handoffs via
root DESIGN.md and the Clubhouse UI ownership index. Runtime tokens remain the
source of CSS. A scoped scrollbar baseline provides both standard and WebKit
styling, using existing ink/radius tokens. Page-specific hidden horizontal
strips retain their geometry. Forced colors restore browser defaults.

WebKit computed styles verify thin themed scrollbars and native scrolling;
forced colors verify automatic color/width. The body outside Clubhouse stays
at browser defaults. No navigation or page hierarchy changes.

## 2026-10-01 — Safari header, surface depth and crossfade

Branch: `codex/clubhouse-design-fidelity`. The supplied mobile photo showed the
wide wordmark compressed into 22px. Home now uses the existing compact GolfHelm
mark in the board's ivory medallion, with readable team text. The solid hero bar
no longer applies backdrop blur. Shared cards and wells recover the handoff's
graded surface and highlight; Messages has its own raised bubble treatment. The
named page crossfade uses simultaneous 180ms opacity animation and selectors
supported without transition classes. Browser edges now read the actual page
tokens, create a missing theme-color tag and restore it on unmount or resize. No
navigation destinations or access controls change.

## 2026-10-01 — Kept screen state never disagrees with hydration

`useChSessionState` (`src/clubhouse/lib/session-state.ts`) draws the default
while React hydrates server markup and the kept value in the render straight
after. A part of a hard load that streams in after the app is marked running
(a route's Suspense) used to read the kept filter or search during hydration
and disagree with the server's markup (Qualifiers review S1; Roster, Calendar
and the Rounds library share the hook). Test: `session-state.test.tsx`
(hydrateRoot over server markup, mutation-checked).

## 2026-10-01 — High-fidelity audit: no staggered reveal, honest press, flat cards, phone type

Owner answers on the high-fidelity audit (PROGRESS Q-139).

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none (owner decisions on the audit)
Contract IDs:   none new (CH-1601, CH-1606 behaviour changed)
Actions:        none
Data impact:    none
Held items:     none
```

- **Reveals (audit F01).** The staggered first-paint reveal is gone; a page is
  shown as soon as it is ready and the crossfade is its only entrance. The
  RouteFrame guard that stopped the reveal replaying is gone with it. An
  empty page fades in once instead of in steps.
- **Press (audit F02).** Only `.ch-btn` (and `data-ch-press`) up to 240px
  wide compress; rows, links, tabs and cards do not. A release springs back
  from where the press got to, and a second press lets the first go.
- **Materials (audit F04).** Cards (`--ch-sheet-*`) are flat ivory with a
  hairline and one light lift; content wells are a flat tint. Glass stays on
  the top bar and tab bar (20px, was 34px) with an opaque fallback when
  backdrop-filter is missing or the OS asks for less transparency.
  Popovers are opaque. Controls keep their tactile wells and raised pills.
- **Phone type (audit F09).** Below 820px the type tokens are 16px reading,
  14px secondary, 13-14px labels and 13px captions; tab labels 11.5px (were
  10.5px). Literal sizes in page CSS move to the tokens page by page.
- Not verified on a device; jsdom and the CSS checks only.

## 2026-10-01 — A team switch never shows the old team under the new name

PAGE_PERFORMANCE.md rules 4 and 8.

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none
Contract IDs:   none new (CH-1003, CH-1813, CH-1814 unchanged)
Actions:        setActiveTeam (unchanged)
Data impact:    none
Held items:     none
```

- **Switching mark.** The new team's name still shows on the tap. Until the
  new team's page commits, the old page fades out and takes no taps:
  `.ch-root[data-ch-switching]`, with `#ch-content` aria-busy. The refresh
  runs in a transition, so the mark lifts in the commit that draws the new
  page. A refused or failed switch lifts it too.
- **Toasts are team-scoped.** `ToastProvider scope` is the team. A switch
  clears the stack, so an old team's Undo or Retry cannot act from the new
  team's page.
- **Failed team read.** A coach whose team could not be read gets the route
  error with a retry. It never shows "not on a team yet" and never the default
  team (`resolveCoachActiveTeam`).

## 2026-10-01 — Page changes crossfade; a nav tap shows at once

Owner, 2026-10-01: "Everything page transition and load needs to be extremely
smooth and accurate" (crossfade chosen over a slide or none).

```text
PR/commit:      agent/swap-audit (#2111)
Design package: none (Next.js 16 view-transitions guide, `useLinkStatus`)
Contract IDs:   none new
Actions:        none
Data impact:    none
Held items:     none
```

- **Crossfade.** `RouteFrame` wraps the page in React's `<ViewTransition>`,
  keyed by route: the old page fades out in 120ms and the new one fades in
  over 200ms a beat later, in opacity only. The shell (sidebar, top bar, tab
  bar) is anchored and never fades; taps pass through while it runs. Reduced
  motion and Settings › Animations off swap at once. Tokens on `<html>`
  (`--ch-dur-vt-*`), every rule scoped to a Clubhouse document.
- **Pending.** `LinkPending` inside each sidebar and tab-bar link: the tapped
  item takes the selected look on the first frame and the old one lets go, and
  a hairline sweeps across the top only if the page takes longer than
  `--ch-dur-press`. "Loading" is announced once.
- **Checked.** Five sidebar navigations on a local stack: each ran one view
  transition with only the page named (`ch-page`), layout shift 0. Clubhouse
  suites 2667/2667; `clubhouse:check` clean.

## 2026-10-01 — The team switcher: a head coach on two or more teams switches teams (owner, Q-130)

```text
PR/commit:      agent/swap-audit: 67f40c962, a928a9416
Design package: design/handoff/ (v2): sidebar.css and the boards' team chip (the team under GolfHelm with
                chevrons-up-down), m-ch.jsx MoreM (the me card's chevrons-up-down); the popover is the design
                system's PopoverPanel
Contract IDs:   10103, 10405, 10611, 10803, 11707, 11813, 11814 (catalog CH-1003, CH-1305, CH-1707, CH-1813, CH-1814)
Actions:        ACT-P001-SWITCH-TEAM
Data impact:    none new. Reads the staff rows and teams the layout already reads (`userData.coachTeams`,
                `canSwitchTeams`); `setActiveTeam` (existing, shared with Fairway) writes the `golf_active_team` cookie.
Held items:     none
```

- **Issue.** A head coach staffed on two teams (men's and women's) could not
  switch teams in Clubhouse, as Fairway lets them. The boards draw a team chip
  with chevrons that did nothing, and the switcher had been a recorded non-goal.
- **Fix.** For a head coach on two or more teams (`canSwitchTeams`, the gate
  `setActiveTeam` enforces, so an assistant is never offered a switch the server
  refuses) the sidebar's brand block is a menu button that opens a listbox of
  the
  teams (arrows, Home, End, Enter, Esc, focus back), and the phone More sheet
  lists the teams under who they are. A pick calls `setActiveTeam`, shows the
  new
  team at once, refreshes every screen, and the route remounts for the new team
  (`RouteFrame` is keyed by pathname and team). A refusal or a network failure
  is
  a toast (CH-1003) with the reason, no Retry when trying again cannot help, and
  the team goes back. A coach on one team, an assistant and a player keep the
  plain
  label (CH-1305). The More sheet scrolls on a short screen, for every role.
- **Checked.** `team-switch.test.tsx` 16/16 (removing the `canSwitchTeams` gate
  fails 2); the Clubhouse suite 2515/2515; `clubhouse:check` clean; a browser
  pass
  at 1280 and 390 (the popover, the sheet, a refused switch). Not exercised: a
  switch that lands (the preview has no session), and a device pass of the
  sheet.
- **Open.** With `HELM_CLUBHOUSE_TEAMS` set, a head coach who switches to a team
  that is not listed gets Fairway for it.

## 2026-10-01 — Team allowlist for the first activation; the remaining old addresses open Clubhouse screens; a failed sync reports; server events carry the UI tag (swap audit §14, §18, Q-131)

```text
PR/commit:      agent/swap-audit (#2111): a49a75f6a, 6daf50afc, 5c4a9c33a, 8a1dd47f8, a99fa9638
Design package: none (no visual change)
Contract IDs:   none new
Actions:        none
Data impact:    none (reads only). New server env HELM_CLUBHOUSE_TEAMS (unset = every team).
Held items:     none
```

- **Gate.** `isClubhouseFor` is async. With `HELM_CLUBHOUSE_TEAMS` set, only
  the signed-in user's active team gets Clubhouse, and a failed team read
  falls back to Fairway; unset, the flag alone decides (Q-131). Every call
  site awaits it.
- **Old addresses.** Player pages, game, print and genome open the Stats
  profile; genome compare and a coach's `/rounds` open Team stats; `/team`
  opens Settings (Team or Golf); `/courses` and `/whats-new` open Home;
  `/intelligence` opens CoachHelm; the old qualifying workspace opens that
  qualifier's selection; a player's CoachHelm chat opens CoachHelm.
- **Push.** A tapped notification's absolute URL is reduced to a same-origin
  path before the guard, so taps open their screen (both UIs, §14 D5).
- **Observability.** `OfflineSync` reports every failed item to Sentry (high
  once retries end); `chLogServer` events carry `ui` and `surface` tags.
- **Checked.** `gate.test.ts`, `gate-allowlist.test.ts` 5/5; `alias.test.ts`
  8/8; `offline-sync.test.tsx` 4/4; `safe-redirect.test.ts` 11/11.

## 2026-09-30 — The shell starts the offline sync engine (swap audit F-14)

```text
PR/commit:      agent/clubhouse (release train #2110)
Design package: none (swap audit fix, no visual change)
Contract IDs:   none (no UI)
Actions:        none
Data impact:    `shell/OfflineSync.tsx` (new, no UI) is mounted in `ClubhouseShell`; it initializes `getSyncEngine()` and feeds `useOfflineSyncStore`, as the Fairway shell's `OfflineProvider` does. No schema change.
Held items:     none
```

- **Issue.** Only the Fairway shell started the sync engine. Under Clubhouse, a
  round, hole or shot queued offline synced only while a round screen was open:
  no interval, no sync after a reload, and service-worker sync requests went
  unanswered.
- **Fix.** `OfflineSync` starts the engine for the session, mirrors its state
  into the offline store (which drives the offline banner and round screens),
  answers `sw-sync-requested`, and stops auto-sync on unmount.
- **Checked.** `offline-sync.test.tsx` 3/3; shell 49/49.

## 2026-09-30 — Phone sheets and the keyboard; Phone tap targets reach 44 x 44; Quick second taps; Native-feel and phone-width scans; Old addresses open the rebuilt screens; The bell on phone tab roots (Clickables gap 1); Team Hub count for players (Clickables gap 3); The gear opens the page's own settings (Clickables gap 20)

```text
PR/commit:      agent/clubhouse
Data impact:    none
```

### Phone sheets and the keyboard

- **Issue.** On the phone the keyboard covered the lower fields and the Save
  button of every bottom sheet with a text field (New event, Plan a trip, New
  announcement, notes, Add a course). The app never resizes for the keyboard,
  and only Messages and the Settings sheets lifted themselves.
- **Fix.** Every sheet (`.ch-modal`) now sits on top of the keyboard while it is
  open, shrinks to the space above it and scrolls its body, so the focused field
  and the footer stay visible (`controls.css`, `--keyboard-height`).
- **Checked.** Not yet seen on an iPhone; the keyboard only exists in the native
  shell.

### Phone tap targets reach 44 x 44

- **Issue.** The native-feel scan found controls under Apple's 44pt minimum on
  the phone: segmented controls drawn at 26px, small buttons at 30px, pills at
  36px, 40px icon buttons and short text links (Team stats, Add, Message).
- **Fix.** On the phone each of these controls gets an invisible hit area that
  reaches 44 x 44 around it, without changing how it is drawn (`controls.css`,
  zero specificity so a page's own hit area wins).
- **Checked.** scripts/clubhouse/native.mjs at 390 and 430px.

### Quick second taps

- **Issue.** A fast second tap on a control (a score stepper, a toggle) could be
  read by iOS as a double-tap zoom.
- **Fix.** Buttons, links, tabs, switches, labels and selects use `touch-action:
  manipulation` and no long-press link preview; pinch zoom still works
  everywhere (`base.css`).
- **Checked.** Code change; not yet seen on an iPhone.

### Native-feel and phone-width scans

- **Issue.** The accessibility scan ran only at 1280 and 390px, never checked
  sideways scrolling, and stopped the whole run when one tap failed.
- **Fix.** New `scripts/clubhouse/native.mjs` (tap targets under 44, text fields
  under 16px that iOS zooms into, sideways scroll, at 390 and 430px); `a11y.mjs`
  takes `CH_WIDTHS`, fails a phone page that scrolls sideways, and reports a
  failed tap instead of crashing.
- **Checked.** First run: no sideways scroll and no zoom-on-focus field on any
  screen.

### Old addresses open the rebuilt screens

- **Issue.** With Clubhouse on, notifications and bookmarks to /tasks,
  /announcements, /documents, /travel, /roster/[id] and /rounds/[id]/review
  opened Fairway pages inside Clubhouse.
- **Fix.** Each route's layout sends the viewer to the rebuilt screen (Team Hub
  tabs, the player's Stats profile, /rounds/[id]) through `routes/alias.ts`,
  only when that screen is rebuilt for their role; flag off, nothing changes.
- **Checked.** alias 4/4, the mutation caught. Not run: a signed-in browser
  check.

### The bell on phone tab roots (Clickables gap 1)

- **Issue.** Tab roots that draw their own title (CoachHelm, the player's Rounds
  and Team Hub) hid the bell, so a player had no bell on three of four tabs.
- **Fix.** `PhoneTop start` with no action puts the top bar in a `start` mode:
  the page title and the bell.
- **Checked.** shell.test 47/47, 4 of 4 mutations caught; seen at 390.

### Team Hub count for players (Clickables gap 3)

- **Issue.** A player's Team Hub item had no count.
- **Fix.** The sidebar and phone tab carry the current app's Team Hub count
  (unread announcements, tasks and trips), nothing when there are none.
- **Checked.** shell.test 48/48, 3 of 3 mutations caught.

### The gear opens the page's own settings (Clickables gap 20)

- **Issue.** The coach's top-bar gear on CoachHelm and Team Hub opened the
  Settings home.
- **Fix.** There it reads CoachHelm settings or Team Hub settings and opens that
  section (?section=coachhelm, ?section=team); elsewhere and for players it
  stays Settings.
- **Checked.** shell 49/49, 2 of 2 mutations caught.

## 2026-09-30 — V2 page docs; every hand contract proven by a test

```text
Contract IDs:   10102, 10301, 10801, 10802, 10901, 11301, 11401, 11402, 11901, 12301, 12401 (new, no catalog code)
Actions:        7 (ACT-P001-*)
Data impact:    none
```

### Changed (2026-09-30)

- The six page docs, the manifest's actions, and 11 behaviour contracts, each
  named by a test.
- New tests: 10102 with 10802 (the frame, and the notice for a role's unbuilt
  route), 10301 (the bell
  re-reads on open), 11301 (Mark all read rolls back), 10901 (success toast and
  haptic; a switch shows
  no toast), 11402 (toast Retry), 11401 (route Try again), 12301 (failures
  reported), and
  `gate.test.ts` for 10801.
- `useAction`'s doc comment said a success fires the commit haptic; it fires
  success (D-70). Fixed.

### Verification (2026-09-30)

- `npx vitest run src/clubhouse/__tests__/shell.test.tsx
  src/clubhouse/__tests__/gate.test.ts`: 42/42.
  11301 and 10102/10802 fail with their code broken (checked, restored).

## 2026-09-30 — toasts inside an open dialog

- CH-1812: a toast raised while a dialog or sheet is open renders inside it, so
  it is seen, announced and its Retry can be tapped. A modal dialog makes the
  rest of the page inert and the top layer paints over it; checked in headless
  Chromium and WebKit (a top-layer popover outside the dialog is inert too, so
  it is not a fix). Found by the Calendar contract pass; it had disabled every
  in-dialog Retry on every page.
- The More sheet follows v2 `MoreM`; sign-out is shared with Settings (CH-1002).

## 2026-09-29 — v2 foundation

- v2 motion (D-64), haptics (D-70), the page empty state (D-71) and navigation
  (D-66) for every page.
