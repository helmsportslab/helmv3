# Phone design: Shell gestures (edge swipe back, pushes that keep the dock, no late bars, idle prefetch)

Status: draft, 2026-10-19 (lane L10 of the complete-and-elevate plan). **No
owner board exists** for any of this: the
owner's phone shell boards (`m-shell.jsx`) draw pushed screens but not the drag
that pops them. It is built from what
iOS does, from `foundation.md` (pushed screens, CH-1610, CH-1618, CH-1908) and
from `section-strip.md`. The pieces are
visible only on an iPhone-width viewport; desktop never pushes a screen.

Code: `shell/edge-swipe.ts` (the rules), `shell/use-edge-swipe.ts` (the
binding), `shell/PhoneScreen.tsx`,
`shell/phone-chrome.tsx`, `shell/use-prefetch-tabs.ts`, and the "L10 phone
shell" block at the foot of `styles/shell.css`.

## 1. Edge swipe back

A pushed phone screen (`PhoneScreen`: a roster profile, details, a thread, a
prospect) can be dragged back with a finger
that starts at the left edge, the way every iOS push can.

- **Start.** A single finger that lands within 20px of the left edge of the
  screen. Eight pixels of travel decide what the
  touch is: mostly rightward is the swipe, anything else (a first travel that is
vertical, or leftward) is the page's, and
  the page scrolls for the rest of that touch. Vertical scroll always wins when
the touch starts vertical; a swipe that
  has been claimed stops the page from scrolling with it.
- **While dragging.** The screen follows the finger one to one (CSS `translate`,
  which composes with the transform its push
  and pop use, so nothing fights). The page beneath draws back with it by the
same parallax the pop uses (`CH_UNDERLAY_SHIFT`,
  24% of the width: a quarter, not a third) and returns to rest as the screen
reaches the right edge. With a second pushed
  screen beneath (a thread under its details) that screen moves instead of the
page. The scrim stays at its resting dim.
- **Commit mark.** Half the width (S4.2, production audit 2026-11-15). The
  selection haptic (`haptic('select')`) ticks as the finger crosses it, and
  again when it crosses back. Nothing else is felt: the sheet-settling `commit`
  haptic is for sheets (D-70).
- **Release.** Past the mark, or flicked right faster than 0.7 px/ms after at
  least 10px of travel, pops the screen: the
  screen's own Back runs and the screen leaves on the smooth spring from where
it is, starting at the finger's speed
  (the page beneath returns on the same spring, so the two edges stay together).
A flick back to the left faster than
  0.7 px/ms cancels even past the mark. Anything else springs back on the smooth
spring, from where it is and at the speed
  it was moving, and the page returns to drawn back. A finger that stopped
before it lifted is not a flick.
- **Its Back.** The swipe pops by pressing the screen's own chevron Back
  (`.ch-pbar__back`), so every screen's own close
  path (history entries, stacks, drafts) runs as if tapped. A screen with no
chevron Back (a form's text "Cancel") has no
  swipe: a stray swipe must not abandon a form. A Back that refuses (an
unsaved-changes prompt) brings the screen home
  again two frames later.
- **Not while.** The screen's entry spring is still settling (480ms), the screen
  is leaving, a sheet or dialog is open
  (`[role=dialog|alertdialog][data-state=open]`, `dialog[open]`,
`[data-vaul-drawer][data-state=open]`, an open popover:
  the list the native shell reports as `overlayOpen`), or the address is a
round-tracking route (`/golf/dashboard/rounds/new`,
  `/golf/dashboard/rounds/continue`: the native shell's `isTrackingRoute`).
- **Reduced motion and Animations off.** The touch is read the same way, but
  nothing follows the finger: a release past the
  mark (or a flick) pops the screen at once, anything else does nothing. The
haptic still ticks.
- **The system takes the touch.** iOS's own edge swipe in Safari cancels the
  page's touch (`touchcancel`): every part goes
  back where it was at once, and the existing `hasUAVisualTransition` handling
(`lib/ua-pop.ts`) lets the pop that follows
  leave without a second animation.

### A pushed route page, and a push you can grab (C1, rows 2 and 89)

A drill-in to another route (a roster row to a player page) gets the same swipe
(`shell/use-route-swipe.ts`), with the same start, mark, haptic, release and
"not while" rules, with two differences:

- **The push is drawn by the page itself.** The view transition swaps at once;
  the new page (`#ch-content`, under the bars) slides in from the right over a
  copy of the page it left, which draws back by the parallax share and dims, on
  the smooth spring (`lib/nav-motion.ts playPush`). The copy is kept beneath the
  pushed page (up to four deep) so a swipe back shows what is under the finger.
  It goes with a Back to its page, a section switch, a crossfade or a team
  switch.
- **No settle wait.** A finger at the edge while the push is still sliding in
  takes the page where it stands (`grabPush`): its travel adds to the page's
  place, so a push taken past the mark and let go commits. A Back mid-push
  reverses from where it stood (`takeRunningPush`). A pushed screen
  (`PhoneScreen`) keeps its 480ms settle wait.

Phone only, with motion full: Reduce Motion keeps the crossfade and Animations
off the swap. Owed: an iPhone pass (the drag, the copy beneath in dark mode, a
grab mid-push) before this is called done.

### Who runs it: the capability check

| Where | Web gesture |
| --- | --- |
| Mobile Safari, and a home-screen web app | runs (Safari's own swipe cancels the touch when it wins, above) |
| The iOS app, no `helmNav` bridge (an older shell) | off: WKWebView's own back gesture is on and plays the pop itself |
| The iOS app, bridge present, `window.__helmNativeSwipe` not `false` | off: the native gesture is on |
| The iOS app, bridge present, `window.__helmNativeSwipe === false` | runs |

It is read each time a finger lands, because the shell changes it while the page
is open.

**The native contract** (`ios/App/App/GolfBridgeViewController.swift`,
2026-10-20). Without it the app's WKWebView swipe
(`allowsBackForwardNavigationGestures`) pops over a snapshot of the whole
WebView, dragging the shell's bars and the status area with the page; with it a
pushed screen gets the web gesture above.

- **The page asks.** While a `PhoneScreen` that has a chevron Back (disabled or
  not) is the top screen, it holds the swipe: `claimWebSwipe` (`edge-swipe.ts`)
  posts `{ webSwipe: true }` to `webkit.messageHandlers.helmNav`, and
  `{ webSwipe: false }` once no screen holds it. Claims are counted and posted
  after the commit, so a screen pushed over another (or a covered screen coming
  back to the top) hands the swipe on in one message. A covered screen, a screen
  whose Back is a text "Cancel", and every page without a pushed screen post
  nothing. No bridge (Mobile Safari, the desktop): nothing is posted. The
  `{ overlayOpen }` message (`NativeSwipeBackBridge`) is unchanged.
- **The shell answers.** `applySwipeBack()` sets the native gesture to
  `!(onTrackingRoute || overlayOpen || webHandlesSwipe)`, and every time it
  applies it, it sets `window.__helmNativeSwipe` to the same value
  (`evaluateJavaScript`) and installs it as a document-start `WKUserScript`,
  replacing the previous one, so a new page starts with the right value. A round
  or an open sheet still turns the native gesture off by itself; the web gesture
  checks both again on its own, so neither runs there, as before.
- **Fail-safe: when in doubt the native gesture is on.** Every main-frame load
  drops the claim as it starts and as it finishes; when it finishes the shell
  calls `window.__helmWebSwipeResync()`, and the page posts its claim again if a
  pushed screen is up. A URL outside `/golf/` (where Clubhouse renders) drops it
  too. A claim therefore never outlives the page that made it, and a page can
  never be left with no back gesture by a stale one.
- **Old shells.** A build without this code ignores `webSwipe` (its handler
  reads only `overlayOpen`) and never sets `window.__helmNativeSwipe`, so the
  web gesture stays off and the native swipe works exactly as before. A native
  change ships only with a new App Store build.

## 2. A push keeps the dock unless it is immersive (NATIVE_FEEL P2-3)

`NATIVE_FEEL_PERF_AUDIT_2026-10-08` P2-3: iOS keeps its tab bar on a push that
is not fully immersive. The tab bar this
described was replaced by the section strip (`section-strip.md`: "nothing at the
bottom of the screen"); what remains at
the bottom is the dock, and the one part of it that belongs to the whole app
rather than to a page is the **Resume round
accessory**.

- A `PhoneScreen` is **not immersive by default**. It covers the page as before
  (the shell's top bar and strip are inert
  under it, pull to refresh is off), but the dock's Resume round accessory stays
up over it and the screen stops above it
  (`--ch-pscreen-dock`, measured from the accessory, 0 when there is none). The
page's own thumb controls (`ThumbDock`)
  belong to the page under the screen, so they step aside while it is up.
- **Immersive is an opt-in**: a screen with a composer or fields at its foot
  (`keyboardAware`, which implies it), or one that
  passes `immersive`. The round itself (`usePhoneImmersive` in the tracking and
setup screens) and full-page forms
  (`usePhoneTabsHidden`) are unchanged. An immersive screen over a plain one
hides the dock.
- Which screens that changes: the Roster profile, Recruiting prospect, CoachHelm
  deep dive, Messages details and
  announcement now keep the dock. Messages' thread, New message and New
announcement (composers) still hide it. No call
  site changes.

## 3. No bar arrives late

The shell draws a pushed page's bar from the address while the page loads
(`PushedTopStandIn`, CH-1402): back and title.
It now also draws the page's action where that action is always there, as a
picture of the key (hidden from assistive tech,
not pressable): Share on a coach's Player stats, the Qualifier actions key on a
coach's qualifier. The bar the page then
brings has the same key in the same place, so nothing appears late. A form's
submit is deliberately not drawn (it joins with
the form; there is nothing to submit before it exists), and an action that
depends on data (Roster's Invite players, which
is absent on an empty roster) is left to the page.

Section roots with an action (Messages' New message, Calendar's New event,
Roster's Invite players, Recruiting's Add
prospect) draw the shell's own root bar (title and bell) until their `PhoneTop`
mounts; closing that gap is a change to the
shell's `TopBar`, listed as open below.

## 4. The first visit to a section shows the page, not a skeleton

`usePrefetchTabs` fetched the tabs whole and the last two sections visited. It
now also sweeps the other sections the role
can reach (the strip's, in its order), after the tabs and when the thread is
idle: **two at a time**, a 1.5 second rest
between batches, whole pages (`PrefetchKind.FULL`) like the tabs, and the same
guards (Data Saver or offline asks for nothing
and stops a sweep under way). A section is not asked for again inside two
minutes whatever a refresh dropped, so a refresh
(every tab revisit after 30s) does not re-render every section. Next prefetches
only in production builds, so this shows in
a production build.

## 5. A section keeps its place; a status-bar tap goes to the top (NA-3, NA-4)

Owner picks, 2026-12-03. On the phone a section keeps its scroll when you
switch away by the strip and back, as an iOS tab does (`lib/section-scroll.ts`
notes the strip tap; `shell/RouteFrame.tsx` puts the section back in its first
frame, with no animation). This reverses CH-1904 for a strip switch only: a
drill-in, a link or a pushed screen still opens at the top, retapping the open
section still scrolls it to the top (CH-1907), and the desk is unchanged. A
kept place is dropped when a write changes the sections
(`invalidatePrefetchTabs`, a round posted or discarded) or the team changes, so
a new row is never hidden above the fold. A strip tap counts for 10 seconds.

In the app, a tap on the status bar scrolls the open sheet, or else the top
pushed screen that is not covered, to its top (`shell/status-tap.ts`, mounted
by `ClubhouseShell`). It listens for `@capacitor/status-bar`'s window
`statusTap`, already in the app, so it needs no native change. The page itself
is left to the WebView's own scroll to top. Never on a tracked round or with
the keyboard up; smooth with motion on, at once under Reduce Motion or
Animations off; no haptic.

## 6. Content gestures beside Back (16 Dec 2026)

- Team Hub's tabs turn with a sideways swipe on the panel
  (`lib/tab-swipe.ts`). It ignores a finger within Back's 20 px edge,
  so the edge stays Back's, and the panel carries `data-ch-no-back`, so a
  content swipe there never also starts Back on a pushed page.
- The course view's shot list drags between detents by its grab only
  (`lib/panel-drag.ts`); the map keeps every pan.
- A peek's card can be pulled down and away once the hold has let go
  (`lib/peek-drag.ts`).
- The scoring screen's hole turns to the hole before or after it with a
  sideways swipe (the same hook), only where the strip lets a tap go, and
  through the strip's own handler. Its area is `touch-action: pan-y`, so
  a content swipe there never starts Back either.
- A message in a thread swipes right to reply (`thread/bubble-swipe.ts`),
  with a `threshold` tick as it arms; the long press gives up on
  `SWIPE_CLAIM_EVENT`.
- Each keeps its tap or keyboard way: the tabs, a tap on the grab, Esc and
  the dim, the hole strip, the message menu's Reply. Not yet felt on an
  iPhone.

## Open

- NA-3 and NA-4: check on an iPhone (the app for the status-bar tap). Neither
  has been seen on a device yet.

- Native: the Swift compiles (2026-10-21, Simulator SDK). Check the `webSwipe`
  contract on an iPhone or in the Simulator
  against a Clubhouse build (section 1), then ship it in an App Store build.
- `shell/TopBar.tsx` and `shell/nav.ts`: a root-action stand-in for section
  roots (section 3), and `ChPhonePushedTop.action`
  to replace the title match in `standInAction`.
- Physical iPhone check: the swipe against Safari's own, haptics, VoiceOver
  after a swipe pop.
