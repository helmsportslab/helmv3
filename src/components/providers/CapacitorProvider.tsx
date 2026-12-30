'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Capacitor } from '@capacitor/core';
import { initCapacitor, isNativeApp, hideSplashScreen, syncStatusBarToTheme } from '@/lib/utils/capacitor';
import { createClient } from '@/lib/supabase/client';
import {
  initPushListeners,
  setPushOwner,
  PUSH_NAVIGATE_EVENT,
  type PushNavigateDetail,
} from '@/lib/utils/push-registration';

/**
 * Tells the phone's pushes who is signed in, read from the session itself. A session that can't be read (no signal
 * while it renews) changes nothing.
 */
async function syncPushOwner(): Promise<void> {
  try {
    const { data, error } = await createClient().auth.getSession();
    if (!error) await setPushOwner(data.session?.user.id ?? null);
  } catch {
    // Not known just now. The next page or session change asks again.
  }
}

export function CapacitorProvider() {
  const router = useRouter();
  const pathname = usePathname();

  // Signing in, and an idle sign-out, happen on the server, so the session can change with no event in this page.
  // Every one of them changes the page.
  useEffect(() => {
    if (isNativeApp()) void syncPushOwner();
  }, [pathname]);

  /**
   * Bridge a tapped notification (plain module, registered once at boot) to
   * the Next router, which only exists inside React. One that arrives while
   * the app is open is the phone's to show: its banner is the only notice.
   *
   * Calling preventDefault() tells the emitter a listener handled the event,
   * so it skips its `window.location.href` fallback and we keep the SPA alive
   * instead of cold-starting it on every notification tap.
   */
  useEffect(() => {
    if (!isNativeApp()) return undefined;

    const onNavigate = (event: Event) => {
      const { url } = (event as CustomEvent<PushNavigateDetail>).detail;
      event.preventDefault();
      router.push(url);
    };

    window.addEventListener(PUSH_NAVIGATE_EVENT, onNavigate);
    return () => {
      window.removeEventListener(PUSH_NAVIGATE_EVENT, onNavigate);
    };
  }, [router]);

  useEffect(() => {
    initCapacitor();

    if (isNativeApp()) {
      // Tag the <body> so native-only CSS (iOS font, web-ism removals,
      // momentum scroll) can target `body.capacitor`.
      // The platform class was hardcoded to `capacitor-ios` because iOS was the
      // only shell. That becomes a lie on Android: every `body.capacitor-ios`
      // rule would apply there too, and no Android-specific rule could ever
      // match. Read the real platform instead.
      document.body.classList.add('capacitor', `capacitor-${Capacitor.getPlatform()}`);

      // Match the status bar to the active theme, then keep it matched.
      // `useGolfTheme` toggles `.dark` on <html> for an explicit choice, an OS
      // `prefers-color-scheme` change under `system`, and a cross-tab sync —
      // observing the class covers all three without duplicating that logic.
      void syncStatusBarToTheme();
      const themeObserver = new MutationObserver(() => {
        void syncStatusBarToTheme();
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        // `data-status-bar`: a surface with its own bar colour under the status area (Clubhouse's green phone bar).
        attributeFilter: ['class', 'data-status-bar'],
      });

      // Hide splash screen once the login content has actually painted.
      let innerRaf = 0;
      const rafId = requestAnimationFrame(() => {
        innerRaf = requestAnimationFrame(() => {
          hideSplashScreen();
        });
      });

      // Wire up push notification listeners WITHOUT prompting the user.
      initPushListeners();

      // The phone can hand over its push address before anyone has signed in,
      // and it is parked until someone does (6 of 7 were lost in the week to
      // 2026-08-06). Every session change, a sign-out from any button included,
      // is passed on. Read after the event, not inside it: the auth client holds
      // its lock while it calls this.
      const authClient = createClient();
      const { data: { subscription: authSub } } = authClient.auth.onAuthStateChange(() => {
        setTimeout(() => void syncPushOwner(), 0);
      });
      const pushAuthUnsubscribe = () => authSub.unsubscribe();

      // Keyboard lifecycle — dynamic import to avoid "Keyboard plugin
      // is not implemented on web" errors. The static import was causing
      // unhandled rejections on every web page load. A `cancelled` flag
      // prevents listener leaks if the component unmounts before the
      // dynamic-import promise resolves (fast route-nav case).
      let cancelled = false;
      let cleanupKeyboard: (() => void) | undefined;
      import('@capacitor/keyboard').then(({ Keyboard }) => {
        if (cancelled) return;
        // Guard against a native build where the JS dependency is present
        // (package.json) but the plugin was never registered on the native
        // platform project (e.g. missing from android/capacitor.settings.gradle
        // autolinking). Without this check, addListener() below still fires;
        // its returned promise rejects ASYNCHRONOUSLY with "plugin is not
        // implemented", and since nothing awaits or catches it until unmount,
        // that rejection reaches the global unhandled-rejection handler and
        // pollutes the error feed on every load — this was the "Keyboard
        // plugin is not implemented on android" incident.
        if (!Capacitor.isPluginAvailable('Keyboard')) return;
        const showListener = Keyboard.addListener('keyboardWillShow', (info) => {
          document.body.classList.add('keyboard-open');
          document.documentElement.style.setProperty(
            '--keyboard-height',
            `${info.keyboardHeight}px`
          );
          // Then bring the focused field back into view above the keyboard.
          //
          // `resize: 'ionic'` (capacitor.config.ts) does NOT resize the
          // WebView — it only expects the app to react to the keyboard itself.
          // In an Ionic app the framework does that; this is not an Ionic app,
          // so nothing did. The layout viewport stays full height, the browser
          // believes every input is still visible, and the keyboard simply
          // covers the bottom ~45% of the screen. Reported against the golf
          // shot-entry "Distance remaining" field, which sits low enough that
          // the numeric keypad hides the box you are typing into.
          //
          // globals.css already sets, on every input under `body.capacitor`:
          //     scroll-margin-bottom: calc(var(--keyboard-height) + 40px)
          // That rule is exactly right and was dead — it shapes where a scroll
          // LANDS, and no keyboard-aware scroll was ever triggered. This is the
          // missing trigger, so the fix is one call rather than new machinery.
          //
          // It runs after the property is set above, so the margin is live when
          // the scroll resolves; `block: 'center'` because the height reported
          // by iOS excludes nothing we can rely on and centring is robust to a
          // taller keypad (predictive bar, third-party keyboards).
          //
          // Deliberately global rather than per-screen: a scroll on
          // keyboardWillShow is user-initiated by definition — the keyboard
          // only opens because someone tapped an input. That is a different
          // event from the unrequested programmatic scroll that
          // `shouldAutoScrollDistanceInput` guards against during putt tagging,
          // so this does not undo that guard.
          const active = document.activeElement;
          // A surface that resizes itself against --keyboard-height (the
          // messages screen) has already put the field above the keys;
          // centring it in the full, keyboard-covered viewport would only
          // scroll its own header away.
          if (
            active instanceof HTMLElement &&
            active.isConnected &&
            !active.closest('[data-fw-keyboard-aware]')
          ) {
            requestAnimationFrame(() => {
              if (document.activeElement !== active) return;
              active.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
          }
        });
        const hideListener = Keyboard.addListener('keyboardWillHide', () => {
          document.body.classList.remove('keyboard-open');
          document.documentElement.style.setProperty('--keyboard-height', '0px');
        });
        // addListener() rejects asynchronously, not synchronously, so a
        // try/catch around this block would not have caught it anyway.
        // Attach no-op catches immediately so a rejection is never left
        // unhandled between now and unmount (independent of the cleanup
        // handlers below, which only run then).
        showListener.catch(() => {});
        hideListener.catch(() => {});
        cleanupKeyboard = () => {
          showListener.then((h) => h.remove()).catch(() => {});
          hideListener.then((h) => h.remove()).catch(() => {});
        };
      }).catch(() => {
        // Keyboard plugin not available — no-op on web
      });

      return () => {
        cancelled = true;
        cancelAnimationFrame(rafId);
        if (innerRaf) cancelAnimationFrame(innerRaf);
        themeObserver.disconnect();
        cleanupKeyboard?.();
        pushAuthUnsubscribe();
      };
    }

    // Web fallback for the same two hooks the native path publishes above
    // (`--keyboard-height`, `body.keyboard-open`), so a screen that lays out
    // against them behaves the same in Mobile Safari / the installed PWA.
    // Safari does not resize the layout viewport for the keyboard either; the
    // only signal is `visualViewport` shrinking. A pinch-zoom shrinks it too,
    // which is why `scale` gates the reading — zooming is not a keyboard.
    // Fine-pointer devices have no soft keyboard; skip them entirely so a
    // desktop window resize never masquerades as one.
    const viewport = window.visualViewport;
    if (!viewport || !window.matchMedia('(pointer: coarse)').matches) return undefined;
    const publish = () => {
      const inset =
        // clientHeight, not innerHeight: Safari 26 shrinks innerHeight with the visible area, so that sum read 0 with the keyboard up and every sheet's Save sat under the keys (MOB-SHELL-1, ASK-2).
        viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(document.documentElement.clientHeight - viewport.height));
      document.documentElement.style.setProperty('--keyboard-height', `${inset}px`);
      document.body.classList.toggle('keyboard-open', inset > 120);
    };
    viewport.addEventListener('resize', publish);
    viewport.addEventListener('scroll', publish);
    return () => {
      viewport.removeEventListener('resize', publish);
      viewport.removeEventListener('scroll', publish);
      document.documentElement.style.removeProperty('--keyboard-height');
      document.body.classList.remove('keyboard-open');
    };
  }, []);

  return null;
}
