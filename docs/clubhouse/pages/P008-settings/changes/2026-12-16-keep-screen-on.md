# Settings › This device: Keep screen on while scoring

- A new row, "Keep screen on while scoring", on the phone (`phone/PreferencesPhone.tsx`) and the desk
  (`Preferences.tsx`), in the app only and only on a build that has it (`keepAwakeV1`, found after mount so the
  server's render and the client's first render agree). The setting lives in the app (on by default): while a round
  is being scored the iPhone doesn't lock between shots, never in Low Power Mode. The switch shows the default until
  the app answers with its setting; a change the app doesn't take goes back with an error haptic
  (`screens/settings/keep-awake.ts`).
- Part of the native premium pass (`docs/clubhouse/changes/2026-12-16-native-premium-pass.md`).

Verification: `screens/settings/__tests__/keep-awake.test.tsx`, `npm run check:changed`; Playwright WebKit at
402 wide, light and dark, with a stand-in shell bridge: the row shows, reads the app's setting, and a tap sends
`screen.keepAwake { enabled: false }` (`~/helm-audit-runs/2026-12-16-ios-native-premium/webkit/`). Needs a device
pass.
