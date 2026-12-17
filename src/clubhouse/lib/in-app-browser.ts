import type { MouseEvent } from 'react';
import { isNativeApp, openExternalUrl } from '@/lib/utils/capacitor';

/**
 * Click handler for a `target="_blank"` link that should stay inside the iOS app.
 *
 * In the app a `target="_blank"` link goes through WKWebView's createWebViewWith, which Capacitor answers with
 * `UIApplication.shared.open`: the user is thrown out to Safari.app, even for our own /privacy and /terms. On native
 * this opens the link in the in-app browser (SFSafariViewController, via openExternalUrl) instead, the way chat links
 * already do (MessageText). On the web it does nothing and the link opens a new tab as written. A link with no address
 * yet (a file whose signed link has not come back) is left alone: it goes nowhere in either place.
 */
export function openInAppBrowser(e: MouseEvent<HTMLAnchorElement>): void {
  if (!isNativeApp()) return;
  // currentTarget.href is the resolved absolute URL, which SFSafariViewController needs ("/privacy" alone is refused).
  const href = e.currentTarget.href;
  if (!href) return;
  e.preventDefault();
  void openExternalUrl(href);
}

/** A place for a link that is only known after an await (a file's signed link): `land` it there, or `cancel`. */
export interface PendingTab {
  land(url: string): void;
  cancel(): void;
}

/**
 * Open a file or document whose address is asked for at the tap (a signed storage link), inside the iOS app.
 *
 * On the web the tab has to open inside the tap or Safari blocks it as a pop-up, so this opens a blank one now (its way
 * back to this page cut) and `land` fills it in; with no tab (blocked anyway) the page itself goes. In the app that
 * blank tab is the problem: WKWebView hands a `_blank` window to Safari.app, and the storage host is not the app's, so
 * the file opened outside the app. There nothing opens at the tap and `land` shows the file in the in-app browser
 * (SFSafariViewController, openExternalUrl), which needs no pop-up allowance. Call it straight from the tap, before the
 * first await. `blank` is the web tab's first address, as each screen opened it ('' or 'about:blank').
 */
export function openPendingTab(blank = ''): PendingTab {
  if (typeof window === 'undefined') return { land: () => {}, cancel: () => {} };
  if (isNativeApp()) {
    return {
      // SFSafariViewController refuses a relative address: resolve it against the page.
      land: (url) => void openExternalUrl(new URL(url, window.location.href).href),
      cancel: () => {},
    };
  }
  const tab = window.open(blank, '_blank');
  if (tab) tab.opener = null;
  return {
    land: (url) => {
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    },
    cancel: () => tab?.close(),
  };
}
