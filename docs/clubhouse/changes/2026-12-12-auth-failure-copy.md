# Clubhouse cross-page change

## 2026-12-12 — One voice for sign up, sign in and join errors

```text
Design package: none (GitHub issue #2878)
PR/commit: agent/clubhouse-issues-2
Contract IDs: CH-1206
Actions: none
Data impact: none
Held items: none
```

### Changed

- `ui/auth-copy.ts` (new): `AUTH_FAILURE_COPY`, the first screens' failures in
  `FAILURE_COPY`'s voice: what happened, then what to do, keeping what was
  typed.
- `ui/Notices.tsx`: the route error title is "This page didn’t load".

### Why

- Sign up, sign in and join still said "please", "invalid" and "something went
  wrong" (UI_CONSTITUTION Article XVIII).

### Verification

- `error-copy` guard (now bans those words, with recorded allowances) and the
  auth, onboarding, join, shell and states suites.
