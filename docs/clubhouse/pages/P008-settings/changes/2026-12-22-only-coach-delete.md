# P008 — Changelog

## 2026-12-22 — The only coach of a team is asked before their account goes

```text
Design package: none
PR/commit:      agent/login-settings-code
Contract IDs:   CH-8512
Actions:        CTL-P008-104, 105, 106, 107
Data impact:    none
Held items:     none
```

### Changed

- Deleting an account that would leave a team with players and no coach first
  names the team and its players, and offers Invite another coach or Delete
  anyway. Nothing is removed until Delete anyway.
- On the phone the question takes the place of the typed sheet, and the Delete
  just pressed is off, so a second tap can't answer it.

### Why

- A team with no coach can be run by nobody, and the only coach was never told.
  An account can still always be deleted (App Store 5.1.1(v)).

### Verification

- `src/clubhouse/__tests__/settings.test.tsx` (CH-8512, desktop and phone);
  `src/app/api/account/delete/__tests__/route.test.ts`.
