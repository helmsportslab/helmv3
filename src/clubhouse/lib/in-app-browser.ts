import type { MouseEvent } from 'react';
import { isNativeApp, openExternalUrl } from '@/lib/utils/capacitor';

/**
 * Click handler for a `target="_blank"` link that should stay inside the iOS app.
 *
 * In the app a `target="_blank"` link goes through WKWebView's createWebViewWith, which Capacitor answers with
 * `UIApplication.shared.open`: the user is thrown out to Safari.app, even for our own /privacy and /terms. On native
 * this opens the link in the in-app browser (SFSafariViewController, via openExternalUrl) instead, the way chat links
 * already do (MessageText). On the web it does nothing and the link opens a new tab as written.
 */
export function openInAppBrowser(e: MouseEvent<HTMLAnchorElement>): void {
  if (!isNativeApp()) return;
  e.preventDefault();
  // currentTarget.href is the resolved absolute URL, which SFSafariViewController needs ("/privacy" alone is refused).
  void openExternalUrl(e.currentTarget.href);
}
