---
title: P015 Auth changelog, full check of sign in and setup
---

## 2026-12-31 — Full check of sign in and setup

```text
Design package: none (full check of the redesign)
PR/commit:      claude/full-check-sign-in
Contract IDs:   CH-15624, CH-15608
Actions:        none changed
Data impact:    none
Held items:     none
```

### Changed

- **Ways out.** Leaving the new-password form closes it for that tab, and waits
  while a save is on its way. The waiting page's sign-up link signs out first.
  Going back after joining a team stays back.
- **Staff invitation.** Accepting it keeps its confirmation on screen. Signing
  in from one returns to it, and a used one offers the dashboard to someone
  signed in.
- **Links into a section.** A dashboard link opened signed out comes back to the
  section or record it names, not only to its page.
- **Motion.** Forms glide to their new shape when an answer changes them. The
  setup hand-off finishes its fold before the page changes. Setup's controls use
  the app's shared times and curve.
- **Look.** The wordmark, the headline and the legal links read over the course
  on a phone; the member card's name has its own space there.
- **Names.** A coach's missing name takes the cursor and is read out.

### Verification

- `middleware-return-section.test.ts`, `settle.test.tsx`, `auth-reset.test.tsx`,
  `auth-staff.test.tsx`, `auth-join.test.tsx`, `auth-logic.test.ts`,
  `auth-demo-pending.test.tsx`, `onboard-coach.test.tsx`.
