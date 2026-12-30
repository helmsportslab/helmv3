# Player setup uses the role chosen at sign-up (GAP-R-04)

- Before, an account with an unfinished coach profile, an unfinished player
  profile and no saved role went back and forth between Home and setup, because
  Home fell back to the role chosen at sign-up and setup did not.
- Now both use the same rule (`declaredGolfRole`): the saved role first, then
  the one chosen at sign-up.
- Tests: `src/clubhouse/data/__tests__/onboard-load.test.ts`.
