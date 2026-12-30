# P015 — Changelog

## 2026-12-22 — Signing out before the shell keeps what is unsent

```text
Design package: docs/clubhouse/pages/P015-auth
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Sign out on the coach approval page, and Switch account at an invite, have no
  shell to ask the question in. What has not sent stays on the device under the
  person who wrote it, and sends when they sign in again. Nobody else sees it.

### Verification

- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
- `src/clubhouse/screens/auth/__tests__`
