# P008 Settings — Changelog

## 2026-12-23 — The weekly digest has a switch; phone notices stack by subject

```text
Design package: none
PR/commit:      agent/accounts-lane
Contract IDs:   none
Actions:        none new
Data impact:    none
Held items:     the announcement's team name (Messages passes it)
```

### Changed

- Notifications, Insights now covers the weekly digest, so turning Insights off
  turns it off too.
- On iPhone, notices about one chat, event, qualifier, practice or task list
  stack together.
- A phone notice always says what it is about. A finished round names the
  player; no notice is titled only "Helm Sports".

### Verification

- `src/clubhouse/__tests__/notice-switch-groups.test.ts`;
  `src/lib/notifications/__tests__/push-thread.test.ts`.
