TITLE: Clubhouse · Sign in and onboarding (both, phone and desk): the golf-course scene loops for as long as the page is open and has no pause control
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, severity:p3, source:claude

## Where

- Production routes: `/golf/login` and the other auth screens that use the gate frame, and `/golf/onboard`
- Preview fixtures: `/clubhouse-preview/auth?screen=signin&state=coach`, `/clubhouse-preview/onboard?step=account`
- Role: both (everyone sees it before they are signed in)
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: sign-in screen, outlining the drifting clouds, birds and swaying trees beside the form
- coach-phone-light: onboarding account step with the scene behind it
- Optional recording: 15 seconds of the sign-in screen, showing the motion never stops while the form has focus

## Steps to reproduce

1. With Reduce Motion off, open `/clubhouse-preview/auth?screen=signin&state=coach` at 1440 × 900.
2. Click into the email field and wait 30 seconds.
3. Look for any control that pauses the scene; tab through the page.

## Actual

- The scene runs nine infinite CSS loops beside the form: clouds (90 s, alternate), birds (46 s), sway on trees, boughs, oak and reeds (5-13 s), water shimmer (3.4 s) and twinkle (3.6 s) (`auth.css:204-243`, durations in `auth-tokens.css:57-65`), plus SMIL in the flag.
- They stop only when the system asks for reduced motion or the tab is hidden (`GolfScene.tsx:121-135`). There is no on-page pause, and the scene is `aria-hidden` (`GolfScene.tsx:195`), so there is nothing to tab to.
- The same scene is mounted on the onboarding steps (`Onboard.tsx`, through `SceneMount.tsx`), where a new coach may spend several minutes filling in forms next to it.

The implementation is careful (each loop on its own layer, reduced motion honoured, hidden tabs paused); the gap is only the pause for people who have not turned on Reduce Motion but are distracted by movement, which WCAG treats separately.

## Expected

Moving content that starts by itself, lasts more than 5 seconds and sits beside other content can be paused, stopped or hidden by the person, on the page. Alternatively the loops settle and stop on their own within 5 seconds of the page loading (for example, after the arrival camera move), leaving the scene still.

Constitution: Article IX (Motion): "Only two parts are standards: motion must reduce when the user asks, and anything auto-playing for over 5 s must be pausable (WCAG 2.2.2, Apple)." Article II table row "2.2.2 Pause, stop, hide … Motion lasting over 5 s can be paused; motion reduces when the user asks — Decides".

## Measurements

From source on `b0a82e2`:
- Infinite loops on the auth scene: 9 CSS layers (plus the SMIL flag).
- Longest single loop: 90 s (clouds); all run indefinitely.
- Pause triggers: `prefers-reduced-motion` and `visibilitychange` only. On-page controls: 0.
- Screens that mount the scene: sign-in and the other gate screens (`GateFrame.tsx`, `SignIn.tsx`, `WelcomeStage.tsx`) and onboarding (`Onboard.tsx`).

## Code

- `src/clubhouse/styles/auth.css:204-243` (the loops): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/auth.css#L204-L243
- `src/clubhouse/styles/auth-tokens.css:56-65` (loop durations): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/styles/auth-tokens.css#L56-L65
- `src/clubhouse/screens/auth/GolfScene.tsx:121-136` (pause on reduced motion or hidden tab): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/GolfScene.tsx#L121-L136
- `src/clubhouse/screens/auth/GolfScene.tsx:195` (`aria-hidden` scene root): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/GolfScene.tsx#L195
- `src/clubhouse/screens/auth/SceneMount.tsx`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/auth/SceneMount.tsx
- Tests: `src/clubhouse/__tests__/` (search `GolfScene`, `CH-15606`).

## Cause

The scene was built as a signature moment and reduced motion was treated as the off switch. WCAG 2.2.2 also requires a way to pause for people who leave Reduce Motion off.

## Proposed fix

Proposal, owner decision (this is a signature screen):
- Option A: a small, quiet "Pause scene" / "Play scene" toggle in a corner of the scene (focusable, named, 24 px target), which sets the existing `data-paused` attribute and pauses SMIL through the same `sync` path; remember the choice on the device.
- Option B: let the loops run for the arrival (under 5 s) and then ease to rest, so the scene is a still picture while the person types. Keep the hidden-tab and reduced-motion behaviour.

## Acceptance criteria

- [ ] On sign-in and onboarding, the scene either stops by itself within 5 s or has a keyboard-reachable control that pauses every loop, SMIL included.
- [ ] Reduced motion and hidden-tab pausing still work.
- [ ] A test covers the new pause path (`data-paused` set, `pauseAnimations` called).

## Verify

- `npm run test:file -- src/clubhouse/__tests__` (filter `GolfScene`)
- `/clubhouse-preview/auth?screen=signin&state=coach` and `/clubhouse-preview/onboard?step=account` at 1440 × 900 (Chromium) and 402 × 874 (WebKit), Reduce Motion off; wait 10 s; pause.

## Links

- WCAG 2.2 SC 2.2.2 Pause, Stop, Hide: https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide
- `docs/design/UI_CONSTITUTION.md` Article IX and Article II.
- Tracking: ISSUE_TRACKING
