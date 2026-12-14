# P015 — Changelog

## 2026-12-12 — Sign up, sign in and join: errors in the house voice

```text
Design package: none (GitHub issues, batch 2)
PR/commit: agent/clubhouse-issues-2
Contract IDs: none
Actions: none
Data impact: none
Held items: none
```

### Changed

- `ui/auth-copy.ts` (new): `AUTH_FAILURE_COPY`, beside `FAILURE_COPY`: network,
  email format, email taken, rate limit, profile, join, reset, demo (#2878).
- Onboarding, the staff invite, join, forgot password, the demo entry and
  `golf-sign-in-logic.ts` use it; no "please", "invalid" or "something went
  wrong".

### Why

- The first screens still said "Please enter a valid email address." and
  "Unable to reach the server. Please check your internet connection".

### Verification

- `error-copy` guard now fails on "Please", "something went wrong",
  "unexpected error" and "check your internet connection" (a ratchet with
  five recorded allowances).
- Auth, onboarding and join suites updated to the new copy.
