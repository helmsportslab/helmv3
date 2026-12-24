# P015 Auth — Changelog

## 2026-12-23 — Sign-up saves the handicap as the index

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   none
Actions:        completePlayerOnboarding: also writes handicap_index
Data impact:    new sign-ups only
Held items:     none
```

### Changed

- The handicap a player gives at sign-up is saved as the index, the number every
  screen shows, so a scratch player's 0 is kept.
- A half-finished sign-up opens with the index first, and an old 0 with no index
  starts blank.

### Verification

- `src/clubhouse/data/__tests__/onboard-load.test.ts`,
  `src/app/golf/actions/__tests__/player-onboarding-join-reason.test.ts`.
