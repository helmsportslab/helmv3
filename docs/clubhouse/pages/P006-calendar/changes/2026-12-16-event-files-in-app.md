# P006 — Changelog

## 2026-12-16 — An event's files open inside the app

In the iOS app, opening a file attached to an event left for Safari.app: the
blank `window.open` tab opened at the tap went to `UIApplication.shared.open`,
and the signed storage link followed it there (Guideline 4.2; App Store
readiness audit 2026-12-16).

```text
Design package: none
PR/commit: agent/appstore-polish
Contract IDs: none new
Actions: none new (calendar.openFile unchanged)
Data impact: none
Held items: none
```

### Changed

- `calendar/extras.tsx` (`calendar.openFile`) opens through `openPendingTab()`
  (`lib/in-app-browser.ts`, see P007's note of the same day): in the app the
  signed link opens in the in-app browser (SFSafariViewController); on the web
  the blank tab opens inside the tap and the link fills it, as before. The
  failure toast (CH-6024) is unchanged.

### Verification

- Unit: `lib/__tests__/in-app-browser.test.tsx`;
  `__tests__/calendar-parity.test.tsx` unchanged and green.
- Needs a device pass: SFSafariViewController itself is native.
