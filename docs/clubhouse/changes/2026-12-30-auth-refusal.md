---
title: One rule for when the auth server refused
---

## 2026-12-30

- **Changed:** `src/clubhouse/lib/auth-refusal.ts` is new. `isAuthRefusal`
  says whether an auth error is the server refusing (a wrong or spent link, an
  ended session) or no answer at all (offline, a server fault, too many tries).
- **Why:** the reset form and the new coach's questions both read any error as
  a refusal, so a bad connection looked like an expired link or a sign-out.
- **Used by:** `screens/auth/reset-writes.ts` and
  `screens/onboard/coach-guard.ts`.
