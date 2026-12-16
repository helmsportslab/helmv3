# P008 — Changelog

## 2026-12-16 — Privacy and Terms open in the in-app browser, not Safari.app

In the iOS app, Settings' Privacy policy and Terms of service rows and the
CoachHelm consent sheet's "Read the privacy policy" were `target="_blank"`
links. WKWebView hands those to Capacitor's `createWebViewWith`, which calls
`UIApplication.shared.open`: the user left the app for Safari.app, a web-wrapper
tell for App Review (Guideline 4.2; App Store readiness audit 2026-12-16).

```text
Design package: none
PR/commit: agent/appstore-readiness
Contract IDs: none new (CTL-P008-004, CTL-P008-005, CTL-P008-075, CTL-P008-076, CTL-P001-086 unchanged)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- `src/clubhouse/lib/in-app-browser.ts` (`openInAppBrowser`): on native, the
  click opens the link's absolute URL with `openExternalUrl`
  (SFSafariViewController), the way message links already do (`MessageText`).
  On the web the link still opens a new tab.
- Used by `settings/phone/ui.tsx` (`LinkRow`), `settings/Account.tsx` (Help and
  legal card) and `shell/CoachHelmConsent.tsx`.
- Needs a device pass: the sheet itself is native and the simulator build only
  proves the web side.
