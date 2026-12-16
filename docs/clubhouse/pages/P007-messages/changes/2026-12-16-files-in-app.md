# P007 — Changelog

## 2026-12-16 — Files, attachments and announcement documents open inside the app

In the iOS app a conversation's shared files, a message's attachments ("Open
original" and the file chips) and an announcement's documents left for
Safari.app: they opened through `target="_blank"` or a blank `window.open` tab,
which WKWebView hands to `UIApplication.shared.open`, and the Supabase storage
host is not one of the app's. A web-wrapper tell for App Review (Guideline 4.2;
App Store readiness audit 2026-12-16).

```text
Design package: none
PR/commit: agent/appstore-polish
Contract IDs: none new (CTL-P007-113, CTL-P007-115, CTL-P007-117 unchanged)
Actions: none new
Data impact: none
Held items: none
```

### Changed

- `lib/in-app-browser.ts` gains `openPendingTab()` for a link known only after
  an await (a signed storage link): on the web it opens the blank tab inside
  the tap (its opener cut) and `land(url)` fills it in, as before; in the app
  nothing opens at the tap and `land(url)` shows the file in the in-app browser
  (SFSafariViewController, `openExternalUrl`), with a relative address made
  absolute. `cancel()` closes the blank tab on the web.
- `messages/files.ts` (`useConversationFiles().open`) and
  `messages/announcements.tsx` (`openDoc`, both the signed and the unsigned
  path) use it.
- `messages/thread/Attachments.tsx`: the three attachment links take
  `openInAppBrowser`, which now leaves a link with no address yet alone.
- The web is unchanged.

### Verification

- Unit: `lib/__tests__/in-app-browser.test.tsx` (app: no tab at the tap, the
  link lands in the in-app browser, relative made absolute, a failed sign
  opens nothing; web: blank tab, opener cut, filled in, closed on failure; a
  source guard that these screens no longer call `window.open`).
- `__tests__/wiring-p007-messages.test.tsx` unchanged and green.
- Needs a device pass: SFSafariViewController itself is native.
