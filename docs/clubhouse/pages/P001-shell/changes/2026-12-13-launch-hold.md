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
