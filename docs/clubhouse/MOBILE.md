# Clubhouse on iPhone

## October 6 release evidence

Existing rules, route ticks and device requirements retain their scope.
They do not certify the dependency-upgraded release candidate.

[ALL_PAGE_AUDIT.md](ALL_PAGE_AUDIT.md) covers all 15 page families;
[SMOOTHNESS_AUDIT.md](SMOOTHNESS_AUDIT.md) records confirmed motion findings.
Physical Safari/iPhone acceptance and production-build profiling remain open.

How a mobile design in `design/handoff/mobile/` becomes the phone version of
a Clubhouse page, running in the iOS app. Desktop steps are in `README.md`,
and the rules that hold throughout are in `docs/clubhouse/DESIGN_RULES.md`. The
phone is **iPhone only, portrait** (D-22). It follows the GolfHelm Appearance
setting, light or dark: the dark theme ("Clubhouse at night", owner
2026-10-08) supersedes D-22's light-only rule.

## How the app works (read this first)

- The iOS app (`ios/App`, Capacitor 9) is a shell around the live website: it
  loads `https://helmsportslabs.com/golf/dashboard` (`capacitor.config.ts`).
  A phone layout is web code. It reaches phones with a normal web deploy, and
  needs no App Store build unless native code changes.
- Old app builds run new web code indefinitely. Any native feature beyond
  what build 9 has is used only behind `hasNativeCapability()`
  (`src/lib/native/capabilities.ts`), with a web fallback.
- The platform contract lives in `memory/features/ios-native-shell.md`.
  Clubhouse inherits these pieces from the root layout (`CapacitorProvider`):
  - the status bar and splash
  - the keyboard pair `--keyboard-height` and `body.keyboard-open`
  - push notification listeners and tap routing
  - the offline page
- Detect the app with `isNativeApp()` (`@/lib/utils/capacitor`), never by
  reading the user agent.

## Native pieces Clubhouse owns

| Piece | Where | State |
| --- | --- | --- |
| Haptics, one grammar (select, press, commit, threshold, lift, snap, settle, success, warning, error; signatures holed, holedUnder for a birdie or better, and posted, on unless a device turns them off), honouring the user's setting: silent by default, outcomes only for the person's own writes, a destructive warning on its confirm, one haptic per moment (coalesced in `haptic()`, touch kinds at once); haptics v2 plays them on prepared native generators, an older binary on @capacitor/haptics | `src/clubhouse/lib/haptics.ts`, `ios/App/App/HelmHapticsPlugin.swift` | done (feel needs the owner's iPhone pass) |
| Safe areas: top bar, section menu and toasts pad by `env(safe-area-inset-*)` | `src/clubhouse/styles/shell.css`, `ui.css` | done |
| Swipe-back guard: no edge swipe while a sheet or dialog is open | `NativeSwipeBackBridge` in `ClubhouseShell`; an overlay is `<dialog open>`, or `role="dialog"` with `data-state="open"` | done |
| Edge swipe back on a pushed screen: the in-page gesture, not WKWebView's whole-app snapshot | `claimWebSwipe` in `shell/edge-swipe.ts` posts `{ webSwipe }` to `helmNav` while a `PhoneScreen` with a chevron Back is up; the shell turns its own swipe off and sets `window.__helmNativeSwipe` ([phone/shell-gestures.md](phone/shell-gestures.md), section 1). Old builds ignore it and keep their own swipe | web done; native in `GolfBridgeViewController.swift`, needs a Simulator check and an App Store build |
| Sign-out stops this phone getting the old account's pushes | `teardownDeviceTokenOnSignOut()` first in `writes.signOut` | done |
| Push permission prompt (soft ask before the iOS dialog) | Fairway's version can't be reused; needs a Clubhouse sheet | waits for the foundation design |
| Pull to refresh (every phone page, at its top; the app only, Safari keeps its own) | `PullToRefresh` in the shell: `router.refresh()`, the `threshold` haptic at the trigger, prepared as the pull starts (owner-approved 2026-10-08, CH-1909; haptics v2 2026-12-13) | done |
| Keyboard: anything pinned to the bottom (composer, sheet footer) lifts by `var(--keyboard-height)` and carries `data-fw-keyboard-aware` | the page | per page |
| Shell bridge (native premium pass, 2026-12-16): contract v1 requests over `helmBridge`; what the build answers is announced at document start (`window.__helmNative.caps`), so every capability is true exactly where the Swift is | `src/lib/native/helm-shell.ts`; `ios/App/App/GolfBridgeViewController.swift` ("The shell bridge") | web done; native held for an App Store build, needs a device pass |
| Home Screen quick actions by role (player: Start a Round, Calendar, Messages, My Stats; coach: Live, Calendar, Messages, Roster), cleared on sign-out | `shell/NativeShellSync.tsx`, `lib/native-shell.ts`; `ios/App/App/SceneDelegate.swift` | as above |
| App icon badge: unread messages only, cleared on sign-out | `shell/NativeShellSync.tsx` (`useNotificationBadges().messages`) | as above |
| Siri, Spotlight, Shortcuts and the Action button: Continue my round, Start a Round, Calendar, Messages, Stats, Roster, Live (also answers to "Helm" and "GolfHelm"). Continue opens `dashboard/rounds/continue`, which picks the player's unfinished round | `ios/App/App/App.swift` (`HelmShortcuts`, `HelmRoute`), `Info.plist` `INAlternativeAppNames`; arrives through `DeepLinks.tsx` like a universal link | native held, needs a device pass |
| Answering from a notification: **Accept** on an event that asks for replies, **Reply** on a message. A button opens the app (unlocked) and the page writes with the signed-in session (`respondToEvent`, the Messages outbox); a push sent to someone else does nothing | `src/lib/native/push-answers.ts`, `shell/PushAnswers.tsx`; `ios/App/App/AppDelegate.swift` | web done; native held for an App Store build, needs a device pass |
| The round on the Lock Screen and Dynamic Island (Live Activity) | `src/lib/native/live-round.ts`, `screens/rounds/entry/use-live-round.ts`; `ios/App/HelmWidgets/README.md` | web done and silent; **not in the app**: the widget extension target has to be created in Xcode |
| Keep the screen on while scoring (the tracking routes; never in Low Power Mode); Settings › This device turns it off | `screens/settings/keep-awake.ts`; `GolfBridgeViewController.applyKeepAwake` | as above |
| Handoff: the signed-in screen open now continues in Safari on the person's Mac or iPad (path only, never indexed) | `GolfBridgeViewController.updateHandoff` | native held, needs a device pass |
| Calendar: Subscribe opens Calendar's Subscribe prompt in the app (NA-5); Add to Calendar fills in iOS's New Event sheet, iOS 17+ (NA-6) | `screens/calendar/add-to-calendar.ts`, `/api/calendar/events/[id]/ics?format=json`; `HelmLinksPlugin`, `HelmCalendarPresenter` | web done; native held, needs a device pass |

A Clubhouse test (`src/clubhouse/__tests__/native.test.tsx`) pins the done
rows. Add to it when a row lands.

## Building a page's phone version

1. **Spec (gate `phone-spec`).** Write `docs/clubhouse/phone/<slug>.md` with
   these parts:
   - `Status: approved (owner design, design/handoff/mobile/<files>)`
   - what each screen maps to: the desktop component it reuses, or the new
     phone component
   - every gesture and its haptic
   - any gap between the design and the data, logged as a decision in
     `PROGRESS.md`

   A page with no mobile design keeps its draft, which still needs the
   owner's approval before it is built. `clubhouse:check` refuses a done
   `phone` gate without an approved spec.
2. **Build (gate `phone`).** Same components, data and catalog as desktop.
   - The phone layout is CSS under `@media (max-width: 820px)` in the page's
     stylesheet.
   - When the structure itself differs (a sheet instead of a panel, a pushed
     screen instead of a split view), add a phone component beside the
     desktop one in `src/clubhouse/screens/<slug>/`. Pick between them with
     `useChPhone()` (`src/clubhouse/lib/use-phone.ts`, the same 820px
     breakpoint as the CSS), and never by sniffing the device.
   - Rules:
     - Touch targets are at least 44px.
     - Every hover affordance gets a tap or long-press equivalent.
     - Popovers become sheets that drag to dismiss.
     - Modals become full-height sheets with the primary action above the
       home indicator.
     - Wide content scrolls inside its own container (`ScrollRegion`),
       never the page.
     - Nothing sits under the home indicator or the keyboard.
3. **States.** Every catalog number still holds on the phone. A phone-only
   state (a sheet, a gesture) gets a new number in the page's block, and a
   test like any other. Toasts sit above the home indicator and any thumb dock.
4. **Motion and haptics.** Same doctrine:
   - Screens push over 520ms and pop over 312ms on the iOS curve, and sheets
     rise over 520ms and follow the finger (`--ch-motion-page`,
     `--ch-motion-sheet-in`; pinned by `motion-durations-pinned.test.ts`).
   - Reduced motion swaps both for fades.
   - Haptics go only through `haptic()`.

## Seeing it

| Where | How | Good for |
| --- | --- | --- |
| Browser | `/clubhouse-preview/<slug>` at 402px wide, every `?state=` | layout, states, screenshots against the design |
| a11y scan | `npm run clubhouse:a11y` runs every preview at 390px as well as 1280px | contrast, names, targets |
| Simulator or a real iPhone | `npm run dev -- -H 0.0.0.0`, then `npm run ios:dev` (needs Xcode; for a phone, the same network as the Mac) | safe areas, keyboard, swipe-back, real haptics (device only) |

`npm run ios:dev` points one debug run of the app at this Mac's dev server,
where Clubhouse draws (the `golf_clubhouse_ui` flag this once needed was removed
on 2026-11-14). When it finishes, the native files go back to production.
Nothing that points anywhere but production can be committed:
`src/test/lib/capacitor-config.test.ts` fails CI if it is. The preview routes
aren't reachable inside the app, so on a phone you use the real pages, signed
in.

## Done for a page's phone gate

- [ ] Matches the mobile design at 402 px side by side
- [ ] Every catalog state checked at 402px in the preview; phone-only states
  numbered and tested
- [ ] `clubhouse:a11y` clean at 390px
- [ ] On a real iPhone through `ios:dev`:
  - safe areas right
  - keyboard never covers the field or the composer
  - edge swipe blocked while a sheet is open
  - haptics felt
  - dark status-bar glyphs on the light theme, light glyphs on the dark theme
- [ ] Logged in `PROGRESS.md` with the device and iOS version

Shipping follows the desktop rules. Clubhouse is on for every team and has no
flag; rollback is in [STATUS.md](STATUS.md), and deploys follow AGENTS.md
"Invariants". A native change (a new plugin, anything in `ios/`) also needs a
new App Store build, which is the owner's call too (`ios/appstore/`).
