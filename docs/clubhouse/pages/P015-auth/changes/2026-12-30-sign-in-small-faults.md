---
title: P015 Auth changelog, five small sign-in faults
---

## 2026-12-30 — Five small sign-in and setup faults

```text
Design package: none (follow-up to the sign-in fixes of the same day)
PR/commit:      agent/sign-in-small-faults
Contract IDs:   CH-15290, CH-15921
Actions:        requestPasswordResetAction, signupAction
Data impact:    none
Held items:     none
```

### Changed

- **Staff code at sign up.** A lookup that fails says the code couldn't be
  verified and asks to try again. It no longer says the code is not valid.
- **You're on the roster.** The card stays until the player presses a button.
- **New password.** The way out of the form is the dashboard, because the link
  already signed the device in.
- **New program and reset request.** Failed checks and mail delivery are
  handled more consistently.

### Verification

- `auth-signup-staff-code.test.ts`, `staff-invite-lookup.test.ts`,
  `password-reset-same-answer.test.ts`, `onboard-coach.test.tsx`,
  `onboard-failed.test.tsx`, `sign-in-setup-honest.test.tsx`.
