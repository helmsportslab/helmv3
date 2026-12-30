# P008 Settings — Changelog

## 2026-12-23 — Notices that arrive, and a push row that says so

```text
Design package: none
PR/commit:      agent/settings-notices
Contract IDs:   CH-8029, CH-8902, CH-8903
Actions:        retry push registration; Send a test in the iPhone app
Data impact:    none; no migration
Held items:     none
```

### Changed

- **Push on this device, in the iPhone app.** It says On only once the phone is
  registered with the server. Until then it says Connecting…, or Not connected
  with Try again. Send a test works on phones too.
- **Quiet mode** holds back emails as it holds back pushes.
- **Two saves** of the notification switches close together both survive.
- **Version** says the app's version and build, or the day the web was built, in
  words. A problem report still carries the release code.
- **Tasks by push** is a switch for players now, because task reminders reach
  phones.
- **Coaching staff.** A notice that a coach joined or was approved opens
  Settings at Staff.

### Verification

- `native-push.test.tsx`, `app-version.test.tsx`, `settings.test.tsx`,
  `notification-preferences-two-saves.test.ts`, `test-route.test.ts`,
  `staff-changes-are-told.test.ts`, `notice-rows.test.ts`, `team-join-approved.test.ts`.
