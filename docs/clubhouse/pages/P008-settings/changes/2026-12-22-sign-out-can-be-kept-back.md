# P008 — Changelog

## 2026-12-22 — Sign out can end in staying signed in

```text
Design package: docs/clubhouse/pages/P008-settings
PR/commit:      claude/project-thread-m62o5x
Contract IDs:   CH-7036
Actions:        none
Data impact:    none
Held items:     none
```

### Changed

- Sign out in Settings asks first when messages or Practice scores have not sent
  (P001, CH-7036). If the person stays, the row stops saying “Signing out” and
  works again.

### Verification

- `src/clubhouse/lib/__tests__/sign-out.test.tsx`
- `src/clubhouse/screens/settings/__tests__`
