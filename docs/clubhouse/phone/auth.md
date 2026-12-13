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

The owner asked for a native-feel redo of the signed-out screens; this section wins over the boards where they differ.

- **Launch** (owner: "an ivory screen with the ship wheel logo that lasts 2 seconds then the sign in screen"): native,
  continuous from the tap. `LaunchScreen.storyboard` is `LaunchIvory` (#F4F1E8, `--ch-au-ivory`, one value in light and
  dark) with `LaunchMark` (the Helm ship wheel from `public/Helm-Logo-New-Main.png`), 120pt, centred across and a little
  above the middle (its centre at 42.7% of the height: centerY multiplier 0.855). Design "E · Horizon" (owner,
  2026-12-13): `LaunchHills`, three soft green hills and a small flag (390×300, full width, aspect 390:300) along the
  view's bottom edge, leading into the sign-in course. The SplashScreen
  plugin shows that storyboard as its splash. The page takes it down at the later of 2s from launch (`SPLASH_MIN_MS`)
  and its own first paint: `SplashHide` is mounted by every signed-out route in `routes/auth.tsx` (sign in, reset, join,
  staff invite, coach pending, demo) and the dashboard shell, and `hideSplashScreen` is the fallback. A slow page keeps
  the ivory up instead of a plain canvas; `launchShowDuration: 8000` is only the ceiling (auto-hide stays on), and the
  fade is 250ms. The `/golf` skeleton's copy stands down while SkyScript's front-door cover hides that skeleton.
  `Splash.imageset` (from `config/native-canvas/splash/clubhouse/`) is the same picture at 2732px for the legacy path:
  a phone's aspect-fill crop shows the full-height centre strip, so the hills run the full width (mirrored past the
  strip) and the mark sits at 42.7% of the height. No motion yet (the owner is choosing it).
  There is no welcome screen: after the launch the app opens straight on sign in.
- **Layout** (`.ch-au[data-sheet='hug']`): a column. The course's share (`.ch-au-art`, at least 120px) sits over a sheet
  that hugs its content and scrolls past the room it has. The lockup ("GolfHelm" and "GolfHelm for college golf.") is
  ivory in the art's lower left in every sky; the corner wordmark is gone. A top scrim sits under the status bar, and
  sign in sets `html[data-status-bar="light"]` while it is mounted.
- **Fields**: one grouped block, two 52pt rows with a hairline between, labels hidden on the phone and kept in the DOM,
  placeholders "Email" and "Password". Under Sign in: "Forgot password?", then "Have a team code?" (`/golf/join`), then
  Privacy · Terms and "A Helm Sports Labs product".
- **Remembered email**: in the app, the last address that signed in (`golf_last_email`, `first-run.ts`) fills Email;
  nothing takes focus.
- **Offline at submit**: `navigator.onLine === false` shows CH-15004 with no request; the button stays enabled.
- **Keyboard**: the art closes to the band under the status bar and the lockup fades; `useKeyboardLift` measures how far
  the sheet rises (`--ch-au-kb-lift`) because the sheet's height is its content's.
- **Reduce Motion**: the art's first-paint fade is 120ms.
- Gate screens (join, staff invite, reset link, pending) keep the older layout below.

## Board to component

| Board | Component and behaviour |
| --- | --- |
| Sign in: the course on top, the GolfHelm mark and "GolfHelm for college golf." over it, an ivory sheet with "Sign in", grouped email and password rows, the button, "Forgot password?", "Have a team code?", "New here? Create an account" (web), Privacy and Terms, "A Helm Sports Labs product" | `SignIn` over the same DOM as desktop. The sheet's two inputs are one group (`.ch-au-fields`) with a hairline between the rows; the labels are kept for assistive technology and hidden on the phone; the forgot link moves under the button (there are two links in the markup and CSS shows one). The sheet hugs its content (first run, above). The top bar's Home link and the panel's lockup are desktop only |
| Four sign-in errors (wrong password, no connection, too many attempts, email not verified) | `AuthNotice` under the group: danger, danger, warning, warning. A credentials refusal rings the whole group in red (`data-invalid`), as the board does (CH-15001) |
| Welcome: coach at sunrise, player at golden hour, night with the name lookup failed | `Welcome` over the full-screen course, with the camera slid 180 units so the clubhouse is centred (the board's framing) and scaled 1.06. The type flips to ivory after dark |
| Welcome empty: all caught up, first sign-in | `NewsEmpty` (CH-15301, CH-15302), the list stacked one item to a row |
| Continue | The one big button on the card (52px). There is no Return hint on the phone |

## Gestures and haptics

No gestures. Sign in is tapped (light), a sign-in landing is success, a refusal is warning or error by kind, and Continue on the welcome route is medium (CH-15701 to CH-15705), through `src/clubhouse/lib/haptics.ts`. The password eye is a selection tick.

## Phone notes

- Every control is 44 x 44 or has a hit area that reaches it (the password eye and both links extend past their drawn size); text fields are 16px so iOS does not zoom.
- The sheet pads its bottom by `var(--keyboard-height)` and scrolls the button into view when a field is focused, so the keyboard never covers the field or the button.
- The App Store build hides "Home" and "Create an account" (CH-15905).
- The hand-off on the phone is a fade to the canvas colour, then the destination. The board draws a sheet rising to the dashboard's hero with the card flying into the tab bar; that needs the dashboard mounted under the welcome, which a route change cannot do, so it is not built (`pages/P015-auth/DESIGN.md` "Not built").
- Not yet: a pass on a real iPhone (keyboard, safe areas, haptics felt, the course's frame rate).
