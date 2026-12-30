# P015 Auth — Changelog

## 2026-12-23 — Send the reset link again, and the team a player is on now

```text
Design package: none
PR/commit:      agent/settings-polish
Contract IDs:   CH-15605, CH-15921, CH-15923, CH-15983
Actions:        requestPasswordResetAction, a second time after a 60 second wait
Data impact:    none; the join page reads the player's own team place
Held items:     none
```

### Changed

- **Check your email** says what to do when nothing comes: check spam, then send
  it again after 60 seconds. It reads the same for any address.
- **Joining a team** says a player must leave their team first only to a player
  who is on another one, names it, and links to Settings.
- **Reduce Motion** now fades the sign-in views and the welcome instead of
  cutting to them. Animations off in Settings still turns every move off.

### Verification

- `auth.test.tsx`, `auth-logic.test.ts`, `auth-forgot.test.tsx`,
  `auth-join.test.tsx`, `join/[code]/__tests__/page.test.tsx`.
