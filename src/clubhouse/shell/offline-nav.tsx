'use client';

import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { haptic } from '../lib/haptics';
import { pageHeld } from '../lib/held-page';
import { chAskToLeave, chLeavesPage } from '../lib/leave-guard';
import { chMoveRefused, chMoveStarted, chNavStarted } from '../lib/nav-once';
import { noteRefusedMove } from '../lib/refused-move';
import { isOffline } from '../lib/use-action';
import { useToast } from '../ui/Toast';
import { chNavigate } from '../lib/nav-motion';

const samePage = (url: URL) => url.pathname === location.pathname && url.search === location.search;

/**
 * Whether opening `href` now would lose the page on screen: the phone reports no network, and the address is another
 * page of this app that Next does not hold whole. Next's router answers a page it can't fetch by loading the address as
 * a new document, which offline replaces the running app with the phone's offline page (every-page-01).
 */
function wouldLoseThePage(href: string): boolean {
  if (!isOffline()) return false;
  const url = new URL(href, location.href);
  if (url.origin !== location.origin || samePage(url)) return false;
  return !pageHeld(url.pathname + url.search);
}

/**
 * CH-1914: with no network, a tap on a link keeps the page that is on screen and says why, instead of losing the app.
 * A page fetched ahead still opens. Links are heard at window capture, before the double-tap hold (lib/nav-once.ts), the
 * page transition (lib/nav-motion.ts) and Next's Link, which all leave a click alone once its default is prevented; the
 * click itself still reaches the link, so a row that opens a panel in place does so. Pushes in code get the same answer
 * from the router `useRouter` returns below this, and a refresh is skipped. Back and forward are untouched.
 *
 * It goes by what the phone reports. A Wi-Fi that is connected but dead reads as online, as it does for CH-1901.
 */
export function OfflineNav({ children }: { children: ReactNode }) {
  const toast = useToast();
  const router = useContext(AppRouterContext);

  const refuse = useCallback(() => {
    noteRefusedMove();
    chMoveRefused();
    haptic('warning');
    toast({ tone: 'error', title: 'You’re offline', body: 'That page needs a connection. This one stays open.', code: 'CH-1914', reported: true, replace: 'offline-nav' });
  }, [toast]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("[data-ui='clubhouse'] a[href]") : null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || !wouldLoseThePage(a.href)) return;
      e.preventDefault();
      // From here a call to preventDefault is the link's own handler saying it did something else with the tap.
      let handled = false;
      e.preventDefault = () => {
        handled = true;
      };
      window.setTimeout(() => {
        if (!handled) refuse();
      });
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [refuse]);

  const guarded = useMemo(() => {
    if (!router) return router;
    // A form with something unsaved asks first (lib/leave-guard.ts). Nothing unsaved, and the push goes through as it was called.
    const open = <R,>(href: string, go: () => R): R | undefined => {
      if (!chLeavesPage(href)) return go();
      let asked = true;
      let result: R | undefined;
      chAskToLeave(() => {
        // Answered later: the step the form held in the history stays put under the page that opens (lib/sheet-back.ts).
        // The connection may have gone while the question stood.
        if (!asked && wouldLoseThePage(href)) return refuse();
        if (!asked) chNavStarted(href);
        result = go();
      });
      asked = false;
      return result;
    };
    return {
      ...router,
      push: (...to) => {
        if (wouldLoseThePage(to[0])) return refuse();
        return open(to[0], () => {
          chNavigate(to[0]);
          chMoveStarted(to[0]);
          return router.push(...to);
        });
      },
      replace: (...to) => {
        if (wouldLoseThePage(to[0])) return refuse();
        return open(to[0], () => {
          chNavigate(to[0], { replaced: true });
          chMoveStarted(to[0]);
          return router.replace(...to);
        });
      },
      refresh: () => {
        if (!isOffline()) router.refresh();
      },
    } satisfies typeof router;
  }, [router, refuse]);

  return <AppRouterContext.Provider value={guarded}>{children}</AppRouterContext.Provider>;
}
