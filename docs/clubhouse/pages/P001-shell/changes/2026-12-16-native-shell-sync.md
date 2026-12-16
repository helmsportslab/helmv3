# Shell: the iPhone app's quick actions and icon badge follow the signed-in person

- `NativeShellSync` (in `ClubhouseFrame`, beside `PushAsk`) sets the Home Screen quick actions for the person's role
  (player: Start a Round, Calendar, Messages, My Stats; coach: Live, Calendar, Messages, Roster;
  `lib/native-shell.ts`) and keeps the app icon's badge on their unread messages only. Each is sent once per change.
  Sign-out clears both (`lib/sign-out.ts`). Renders nothing; on the web and on a build without the shell bridge it
  does nothing.
- Part of the native premium pass (`docs/clubhouse/changes/2026-12-16-native-premium-pass.md`), held for an App
  Store build.

Verification: `shell/__tests__/native-shell-sync.test.tsx`, `lib/__tests__/sign-out.test.tsx`,
`src/lib/native/__tests__/helm-shell.test.ts`. Needs a device pass.
