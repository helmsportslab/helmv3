# Shared pieces — 2026-12-16 — files and attachments open inside the iOS app

- `lib/in-app-browser.ts`: `openPendingTab()` for a file whose signed link is
  asked for at the tap. On the web it opens the blank tab inside the tap (its
  opener cut) and `land(url)` fills it in, or `cancel()` closes it, as the
  screens did by hand. In the iOS app nothing opens at the tap (WKWebView sent
  that blank tab to Safari.app) and `land(url)` shows the file in the in-app
  browser (SFSafariViewController, `openExternalUrl`), a relative address made
  absolute. Used by Messages (shared files, announcement documents), Calendar
  (an event's files) and the Team Hub (documents); notes in P007, P006 and
  P010 of the same day.
- `openInAppBrowser` leaves a link with no address yet alone (an attachment
  chip before its signed link comes back), and is now on Messages' attachment
  links.
