# P001 — Changelog

## 2026-12-13 — The app's launch screen holds two seconds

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
  `SPLASH_MIN_MS` (2000ms) before its two frames, so the app's ivory launch
  screen is never cut short. `hideSplashScreen()` (CapacitorProvider) waits
  the same. The native auto-hide (`launchShowDuration: 2000`) usually gets
  there first. The launch itself is in P015's 2026-12-13 first-run note.

### Verification

- `src/clubhouse/shell/__tests__/splash-hide.test.tsx`: no hide before 2s
  from launch, the second frame after it.
