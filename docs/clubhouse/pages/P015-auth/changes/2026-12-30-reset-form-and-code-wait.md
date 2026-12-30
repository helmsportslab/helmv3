---
title: P015 Auth changelog, the reset form and the team code wait
---

## 2026-12-30 — The reset form and the team code wait

```text
Design package: none (follow-up to the sign-in fixes of the same day)
PR/commit:      agent/reset-and-code-check
Contract IDs:   CH-15010, CH-15930
Actions:        validateAccessCode
Data impact:    none
Held items:     none
```

### Changed

- **Reset form.** It saves only for the session it was opened for. When the
  device has signed in again since, nothing is changed and the page offers a
  new link.
- **Team code.** The check has a time limit. Past it the page says the code
  couldn't be checked and offers Try again.

### Verification

- `reset-writes.test.tsx`, `sign-in-setup-honest.test.tsx`,
  `signup-gate-lookup-failed.test.ts`.
