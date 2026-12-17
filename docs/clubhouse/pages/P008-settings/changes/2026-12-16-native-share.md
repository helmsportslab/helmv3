# Settings: one share sheet path for invite links

- The team, other-team and staff invite Share buttons now go through the
  shared `chShareOrCopy` and `useCanShare` (`lib/native-share.ts`), so
  they behave exactly as the roster and onboarding ones do: the iOS share
  sheet, nothing said when it is closed, and on a refusal the error is
  reported and the link copied with the screen's own toast.
- Nothing visible changed.

Code: `screens/settings/hooks.ts`, `lib/native-share.ts`.
Verification: `lib/__tests__/native-share.test.ts`.
