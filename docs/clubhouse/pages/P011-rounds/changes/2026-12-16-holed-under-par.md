# Rounds: a hole finished under par ends on one bright tap

- The holing putt (Hole out and Tap in, `screens/rounds/track/ShotEntry.tsx`) plays `holedUnder` when the hole's
  score is under par (a birdie or better): the `holed` signature, then one bright tap. Par or worse stays `holed`;
  haptics never judge a bad hole. The kind is chosen by `holedHaptic` (`lib/haptic-moments.ts`) and prepared as the
  finger lands, as before.
- A binary that predates `holedUnder` gets `holed` (it announces the kinds it plays, `window.__helmHaptics`); where
  signatures are off, `success`, as every signature.
- Part of the native premium pass (`docs/clubhouse/changes/2026-12-16-native-premium-pass.md`).

Verification: `src/clubhouse/__tests__/motion-haptics.test.ts` (choice and fallbacks),
`scripts/ios/haptics-math-test.mjs` (the pattern), the shot-entry tests. The feel needs a device pass.
