# Clubhouse cross-page changes

## 2026-12-23 — One app name, one notice per push, one reply promise

```text
Design package: none (root causes APP-C02, C08, C09, C10, C12, C22, C25, CH-C7)
PR/commit:      see git log (agent/app-store-majors)
Contract IDs:   none
Actions:        none
Data impact:    none
Held items:     hiding the notice for the chat you are in needs a native piece
```

### Changed

- The app is called GolfHelm under the icon, in its permission questions, on
  the web app, in a notification with no words of its own and on the store page.
- A notification that arrives with the app open shows once, not twice.
- The support page and the terms promise the same reply times.
- The app no longer asks iPhone to wake it in the background, which it didn't
  use.
- `ios/appstore/SUBMISSION.md` is the only submission page, and the script that
  takes the store pictures follows its list, with the review team only.

### Verification

- `src/lib/__tests__/app-store-page.test.ts`, `src/lib/__tests__/app-store-shots.test.ts`,
  `src/lib/utils/__tests__/push-received-once.test.ts`,
  `src/app/support/__tests__/reply-times.test.tsx`.
