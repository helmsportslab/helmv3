---
title: P015 Auth changelog, sign-in and setup say only what is known
---

## 2026-12-30 — Sign-in and setup say only what is known

```text
Design package: none (RD-025 issue list, seven fixes)
PR/commit:      claude/project-thread-30dby6
Contract IDs:   CH-15293 (new), CH-15010, CH-15290, CH-15921, CH-15930,
                CH-15932, CH-15952; CTL-P015-106 to CTL-P015-108 (new)
Actions:        requestPasswordResetAction, validateAccessCode
Data impact:    none
Held items:     none
```

### Changed

- **Reset link.** It is called expired only when the server refuses it. With no
  connection or a server fault the link is kept and Try again checks it.
- **Reload.** The new password form comes back after a reload, only for the
  session the link made, for up to an hour. An ordinary sign-in never opens it.
- **Check your email** says a link is on its way if the address has an account,
  and Change it goes back to fix the address. A failure is said only when it is
  the same for every address.
- **New coach.** A slow or failed account check waits, then offers Try again.
  Only a signed-out person goes to Sign in.
- **Team code.** A lookup that failed says the code couldn't be checked. A
  rate-limited try still reads as no match.
- **Handicap.** Nothing is saved until the player sets a number.
- **Password updated** says other devices were signed out only when they were.

### Verification

- `sign-in-setup-honest.test.tsx`, `reset-writes.test.tsx`,
  `signup-gate-lookup-failed.test.ts`, `password-reset-same-answer.test.ts`.
- Walked in the running app against a local test database, coach and player:
  sign in, reset, team code and setup, with slow, offline and double-tap cases.
