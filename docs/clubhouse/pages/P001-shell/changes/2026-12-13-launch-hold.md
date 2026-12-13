# P001 — Changelog

## 2026-12-13 — The launch splash: 2s at least, until paint, 8s at most

```text
Design package: owner call ("an ivory screen with the ship wheel logo that lasts 2 seconds then the sign in screen")
PR/commit: agent/first-run
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `SplashHide`'s inline hide (A15) waits until the page's clock reads
  `SPLASH_MIN_MS` (2000ms) before its two frames, so the splash comes down at
  the later of 2s from launch and the page's first paint.
  `hideSplashScreen()` (CapacitorProvider) waits the same. The native
  auto-hide (`launchShowDuration: 8000`) is only the ceiling.
- The signed-out routes in `clubhouse/routes/auth.tsx` mount `SplashHide`
  too, so sign in and the gates take the splash down themselves.
- The copy in the `/golf` loading skeleton stands down while SkyScript's
  front-door cover (`html[data-ch-au-boot]`) hides that skeleton, so nothing
  unseen ends the splash. The launch itself is in P015's first-run note.

### Verification

- `src/clubhouse/shell/__tests__/splash-hide.test.tsx`: no hide before 2s
  from launch, the second frame after paint past it, the hidden skeleton's
  copy stands down, the 8s ceiling with auto-hide on, and every signed-out
  route mounts the hide.

## 2026-12-13 — SplashHide sends the launch hand-off

```text
Design package: owner call (launch motion "Turn and hand-off", haptic "Wheel ticks")
PR/commit: agent/first-run
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `SplashHide`'s inline script is now `launchHandoff`
  (`src/lib/native/helm-launch.ts`). It is serialised with `toString()`,
  so it can be tested directly.
- On a build with the native launch overlay (`HelmLaunch` in Capacitor's
  plugin headers), it waits for the document to be parsed. It then watches
  for the sign-in lockup's Helm mark for up to a second, until the mark is
  on screen and has held still for two frames.
  - If the mark is found, it calls `prepare` with the mark's rect, hides the
    mark (`html[data-ch-launch-mark]`) and calls `handoff`. When the glide
    resolves, it shows the mark again and calls `finish` two frames later.
  - If there is no mark, or the overlay cannot place its copy, it calls
    `handoff({mark:false})` and the overlay fades.
  - Whatever happens, the mark is never hidden past 8s.
- The `/golf` skeleton's copy never speaks on overlay builds, since the
  skeleton is not a destination.
- Builds without the overlay keep the old path: the SplashScreen splash is
  hidden after 2s, and the skeleton's copy stands down under SkyScript's
  cover.
- `hideSplashScreen()` (CapacitorProvider) sends `handoff({mark:false})`
  after hydration if no inline copy has spoken.

### Verification

- `splash-hide.test.tsx` covers the following:
  - the mark stays hidden until native says the glide is done, then
    `finish`;
  - the fade when there is no mark, or when the overlay cannot place its copy;
  - the mark comes back on a native rejection and by the 8s ceiling;
  - the wait for parse;
  - a quiet skeleton copy;
  - one hand-off per page;
  - the haptics switch is passed on;
  - the old-binary path.
- WebKit, with a stand-in bridge
  (`~/helm-audit-runs/2026-12-13-first-run/launch-motion/webkit-handshake-*.json`):
  - sign in sends `prepare` with the mark visible, `handoff` with it hidden,
    and `finish` once it is shown;
  - `/privacy` sends `handoff({mark:false})`.
