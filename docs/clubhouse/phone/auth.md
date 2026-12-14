# Phone: Auth (sign in, welcome, sign up, onboarding)

<!-- clubhouse:release-audit:start -->
## Phone acceptance audit — 2026-10-06

Sign-in course scene, welcome, onboarding and dashboard handoff. Check
shortest phone heights, credential zoom/autocomplete, reduced-motion camera
and no blank handoff frames.

See [current all-page evidence](../ALL_PAGE_AUDIT.md#p015-auth). Existing
checklist ticks and catalog identifiers retain their recorded scope. Automated
browser checks do not replace physical keyboard, gesture or
assistive-technology acceptance.
<!-- clubhouse:release-audit:end -->

Status: approved. The owner's mobile boards are the spec: `Sign in - Mobile.html` (ten phones: sign in, four errors, three welcomes, two empty welcomes) and `Sign up - Mobile.html` (twenty phones: every step, the errors and the empty states) in `design/handoff/auth/`, with `screenshots/mobile/`, handed off with the desktop design and answered by Q-96. The boards win over any prose here. Sign up and onboarding are phase 2; this file covers what is built.

The phone layout is `@media (max-width: 820px)`, the same breakpoint as `useChPhone`, in the same stylesheet as desktop (`styles/auth.css`): the screens are one structure, and CSS turns the right-hand panel into a sheet under the course.

## First run in the app (2026-12-13)

The owner asked for a native-feel redo of the signed-out screens; this section
wins over the boards where they differ.

- **Launch** (owner: "an ivory screen with the ship wheel logo that lasts 2
  seconds then the sign in screen"): native, continuous from the tap.
  `LaunchScreen.storyboard` is `LaunchIvory` (#F4F1E8, `--ch-au-ivory`, one
  value in light and dark) with `LaunchMark` (the Helm ship wheel from
  `public/Helm-Logo-New-Main.png`), 120pt, centred across and a little above the
  middle (its centre at 42.7% of the height: centerY multiplier 0.855). Design
  "E · Horizon" (owner, 2026-12-13): `LaunchHills`, three soft green hills and a
  small flag (390×300, full width, aspect 390:300) along the view's bottom edge,
  leading into the sign-in course.
- **Launch motion** (owner, 2026-12-13: "Turn and hand-off", haptic "Wheel
  ticks"). A native overlay (`HelmLaunchOverlay`,
  `ios/App/App/CapacitorView.swift`) is laid over the web view in
  `GolfBridgeViewController`'s `viewDidLoad`, on a cold launch only, with the
  launch screen's exact picture (`HelmLaunchCanvas` computes the storyboard's
  geometry by hand). The mark is two layers cut from LaunchMark
  (`scripts/ios/launch-layers.mjs`; recombined they equal it pixel for pixel):
  `LaunchWheel` (ring and spokes) turns, `LaunchBoat` (disc and boat) stays
  level.
  - Turn: 150ms after the overlay appears, 135° (three spokes cross 12 o'clock)
    on a spring (ζ 0.8, ω 9.5: Apple's terms, duration 0.66s, bounce 0.2; 2.2°
    overshoot, settled by 0.87s), driven per frame by a CADisplayLink at up to
    120Hz.
  - Ticks: a Core Haptics transient (intensity 0.55, 0.42, 0.30, sharpness 0.75)
    fires on the display-link frame that shows each spoke crossing; the engine
    and its three players start with the overlay, before the first tick.
    UISelectionFeedbackGenerator is the fallback. Off under Reduce Motion and
    when the in-app haptics switch is off (the page passes it on at each
    hand-off, for the next launch). The engine stops after the turn.
  - Hold: until 2s from launch and the page's word through the `HelmLaunch`
    plugin (`src/lib/native/helm-launch.ts`; `SplashHide` sends it,
    `hideSplashScreen` after hydration is the fallback).
  - Hand-off on sign in: the page sends the lockup mark's rect once the document
    is parsed and the mark has held still for two frames. Native places its copy
    of the page's mark (`LaunchWebMark`, rendered from `HelmMark.tsx` by
    `scripts/ios/launch-web-mark.mjs`) there, and the page hides its mark. The
    overlay's mark (the wheel turning 8° more) glides and scales along a gentle
    arc into that rect in 550ms on a critically damped spring. Meanwhile the
    hills sink 40pt and fade (300ms) and the ivory clears (200ms ease-in from
    100ms, so it never hangs as a haze over the course). The last 120ms
    crossfade into the copy of the page's own mark. The page then shows its mark
    and the overlay goes on the next frame.
  - Without a mark (signed in, a gate, any route without the lockup), the
    overlay fades in 250ms once the page has painted.
  - Reduce Motion: no turn, glide or ticks; hold, then a 250ms crossfade.
  - The overlay is hidden from VoiceOver and stops taking touches once the
    hand-off starts. An 8s ceiling always takes it away.
  - The SplashScreen plugin's launch splash is off (`launchShowDuration: 0`).
    Binaries from before the overlay (no `HelmLaunch`) keep their own config and
    splash, which `SplashHide` hides after 2s as before.
  - `Splash.imageset` (from `config/native-canvas/splash/clubhouse/`) stays as
    the legacy picture.
  - Nothing under the overlay can show black: the window
    (`GolfBridgeViewController.viewWillAppear`) and the SwiftUI root
    (`App.swift`) are `LaunchIvory`, and the bridge view, web view and scroll
    view are `AppCanvas`. The launch is ivory in dark appearance too.
  - Evidence builds must be signed (ad hoc is enough; `helm-ios build` signs).
    SplashBoard refuses to snapshot an unsigned app ("rejected due to the app
    being denylisted"), so a `CODE_SIGNING_ALLOWED=NO` build shows a black
    launch screen in the Simulator that no shipped build has.
  There is no welcome screen: after the launch the app opens straight on sign
  in.
- **Layout** (`.ch-au[data-sheet='hug']`): a column. The course's share
  (`.ch-au-art`, at least 120px) sits over a sheet that hugs its content and
  scrolls past the room it has. The lockup ("GolfHelm" and "GolfHelm for college
  golf.") is ivory in the art's lower left in every sky; the corner wordmark is
  gone. A top scrim sits under the status bar, and sign in sets
  `html[data-status-bar="light"]` while it is mounted.
- **Fields**: one grouped block, two 52pt rows with a hairline between, labels
  hidden on the phone and kept in the DOM, placeholders "Email" and "Password".
  Under Sign in: "Forgot password?", then (web only) "Have a team code?"
  (`/golf/join`), then Privacy · Terms and "A Helm Sports Labs product".
- **Remembered email**: in the app, the last address that signed in
  (`golf_last_email`, `first-run.ts`) fills Email; nothing takes focus.
- **Offline at submit**: `navigator.onLine === false` shows CH-15004 with no
  request; the button stays enabled.
- **Keyboard**: the art closes to the band under the status bar and the lockup
  fades; `useKeyboardLift` measures how far the sheet rises (`--ch-au-kb-lift`)
  because the sheet's height is its content's.
- **Reduce Motion**: the art's first-paint fade is Reduce Motion's crossfade
  beat (`--ch-dur-quick`, 180ms).
- Gate screens (join, staff invite, reset link, pending) keep the older layout
  below.

## Board to component

| Board | Component and behaviour |
| --- | --- |
| Sign in: the course on top, the GolfHelm mark and "GolfHelm for college golf." over it, an ivory sheet with "Sign in", grouped email and password rows, the button, "Forgot password?", "Have a team code?" (web), "New here? Create an account" (web), Privacy and Terms, "A Helm Sports Labs product" | `SignIn` over the same DOM as desktop. The sheet's two inputs are one group (`.ch-au-fields`) with a hairline between the rows; the labels are kept for assistive technology and hidden on the phone; the forgot link moves under the button (there are two links in the markup and CSS shows one). The sheet hugs its content (first run, above). The top bar's Home link and the panel's lockup are desktop only |
| Four sign-in errors (wrong password, no connection, too many attempts, email not verified) | `AuthNotice` under the group: danger, danger, warning, warning. A credentials refusal rings the whole group in red (`data-invalid`), as the board does (CH-15001) |
| Welcome: coach at sunrise, player at golden hour, night with the name lookup failed | `Welcome` over the full-screen course, with the camera slid 180 units so the clubhouse is centred (the board's framing) and scaled 1.06. The type flips to ivory after dark |
| Welcome empty: all caught up, first sign-in | `NewsEmpty` (CH-15301, CH-15302), the list stacked one item to a row |
| Continue | The one big button on the card (52px). There is no Return hint on the phone |

## Gestures and haptics

No gestures. Sign in is tapped (light), a sign-in landing is success, a refusal
is warning or error by kind, and Continue on the welcome route is medium
(CH-15701 to CH-15705), through `src/clubhouse/lib/haptics.ts`. The password eye
is a selection tick.

## Phone notes

- Every control is 44 x 44 or has a hit area that reaches it (the password eye and both links extend past their drawn size); text fields are 16px so iOS does not zoom.
- The sheet pads its bottom by `var(--keyboard-height)` and scrolls the button into view when a field is focused, so the keyboard never covers the field or the button.
- The App Store build hides "Home", "Have a team code?" and "Create an
  account" (CH-15905). Accounts are never made in the app (owner,
  2026-12-14): the proxy sends the app's sign-up, team-code join and
  staff-invite join pages to sign in (`src/lib/native/account-creation-routes.ts`).
- The hand-off on the phone is a fade to the canvas colour, then the destination. The board draws a sheet rising to the dashboard's hero with the card flying into the tab bar; that needs the dashboard mounted under the welcome, which a route change cannot do, so it is not built (`pages/P015-auth/DESIGN.md` "Not built").
- Not yet: a pass on a real iPhone (keyboard, safe areas, haptics felt, the course's frame rate).
