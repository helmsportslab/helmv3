# Settings › This device: Keep screen on while scoring

- A new row, "Keep screen on while scoring", in the app only and only on a build that has it (`keepAwakeV1`). The
  setting lives in the app (on by default): while a round is being scored the iPhone doesn't lock between shots,
  never in Low Power Mode. The switch reads the app's setting and holds still until the app answers; a change the
  app doesn't take goes back with an error haptic (`screens/settings/keep-awake.ts`, `Preferences.tsx`).
- Part of the native premium pass (`docs/clubhouse/changes/2026-12-16-native-premium-pass.md`).

Verification: `screens/settings/__tests__/keep-awake.test.tsx`, `npm run check:changed`. Needs a device pass.
