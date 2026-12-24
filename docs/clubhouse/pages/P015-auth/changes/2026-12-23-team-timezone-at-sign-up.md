# P015 — Changelog

## 2026-12-23 — A new program starts with the right timezone

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   none
Actions:        none
Data impact:    a new team's golf_team_settings row holds its timezone
Held items:     teams that already have no timezone are left alone
```

### Changed

- The program step of a coach's sign-up has a Team timezone, already set to the
  timezone the device keeps. It is saved with the team.
- A second team starts with the timezone the program's other team keeps.
- If the timezone can't be saved, the sign-up starts clean and says so.

### Verification

- `src/app/golf/actions/__tests__/coach-onboarding-save.test.ts`,
  `src/app/golf/actions/__tests__/team-create-rls-returning.test.ts`,
  `src/clubhouse/__tests__/onboard-coach.test.tsx`.
