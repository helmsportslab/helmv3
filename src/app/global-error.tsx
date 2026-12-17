'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { logError } from '@/lib/error-logging';
import { NATIVE_VIEWPORT_LOCK } from '@/lib/native/native-viewport';
import { isNativeAppBrowser } from '@/lib/observability/native-app-ua';

/**
 * The last-resort error page: what shows when the root layout itself fails, in the browser and in the iOS app. It
 * replaces the root layout, so it draws its own <html> and <body> with nothing the layout provides (no providers, no
 * app CSS, no fonts): its look lives in the <style> below, kept to Clubhouse's own route error (RouteErrorView in
 * src/clubhouse/ui/Notices.tsx) so that, inside the app, a crash reads as the app's own calm error state and not as a web
 * page's: the canvas colour by day and by night (prefers-color-scheme), clear of the notch and home indicator, a brick
 * medallion, one primary Try again, a quiet way Home, and the reference for support small underneath (App Store
 * readiness, 2026-12-16).
 */

/** Where Home is for the app that crashed: the sport's own start, and GolfHelm's dashboard for everything else. */
function globalErrorHome(pathname: string | undefined): string {
  if (pathname === '/baseball' || pathname?.startsWith('/baseball/')) return '/baseball';
  if (pathname === '/lifting' || pathname?.startsWith('/lifting/')) return '/lifting';
  return '/golf/dashboard';
}

const noSubscription = () => () => {};

const STYLE = `
:root{color-scheme:light dark;--bg:#e8e3d5;--title:#0b3a25;--body:#3a3833;--quiet:#46433d;--key:#0b3a25;--key-ink:#f4eedd;--key-press:#08301e;--alt:#faf7ef;--alt-ink:#1c1b18;--alt-edge:rgb(28 25 18 / 0.13);--medal:linear-gradient(180deg,#8d4235 0%,#74352b 100%);--medal-ink:#f8ede8;--rings:rgb(126 59 48 / 0.12);--focus:#1f6b45}
@media (prefers-color-scheme:dark){:root{--bg:#131814;--title:#f1ecdf;--body:#e2dccd;--quiet:#d0c9b8;--key:#25734d;--key-ink:#f4eedd;--key-press:#1f6342;--alt:#212722;--alt-ink:#f1ecdf;--alt-edge:rgb(255 255 255 / 0.1);--rings:rgb(220 140 120 / 0.1);--focus:#6db488}}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg)}
body{font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
.ge{display:grid;place-items:center;min-height:100vh;min-height:100dvh;padding:calc(env(safe-area-inset-top) + 32px) calc(env(safe-area-inset-right) + 24px) calc(env(safe-area-inset-bottom) + 32px) calc(env(safe-area-inset-left) + 24px)}
.ge__in{display:flex;flex-direction:column;align-items:center;gap:12px;max-width:420px;text-align:center}
.ge__art{position:relative;display:grid;place-items:center;width:148px;height:148px;margin-bottom:4px}
.ge__art::before{content:'';position:absolute;inset:0;border-radius:50%;background:repeating-radial-gradient(circle at center,var(--rings) 0 1px,transparent 1.5px 17px);-webkit-mask:radial-gradient(circle,#000 20%,transparent 55%);mask:radial-gradient(circle,#000 20%,transparent 55%)}
.ge__ic{position:relative;display:grid;place-items:center;width:64px;height:64px;border-radius:20px;background:var(--medal);color:var(--medal-ink);box-shadow:0 1px 2px rgb(28 25 18 / 0.18),0 8px 18px -8px rgb(28 25 18 / 0.4)}
.ge__title{margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.01em;color:var(--title)}
.ge__body{margin:0;max-width:34ch;font-size:15px;line-height:20px;color:var(--body)}
.ge__a{display:flex;flex-direction:column;align-self:stretch;gap:10px;margin-top:12px}
.ge__btn{display:flex;align-items:center;justify-content:center;min-height:50px;padding:0 20px;border-radius:14px;font:inherit;font-size:17px;line-height:22px;font-weight:600;text-decoration:none;cursor:pointer;border:0;touch-action:manipulation}
.ge__btn:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.ge__btn--primary{background:var(--key);color:var(--key-ink);box-shadow:0 0 0 1px rgb(14 70 44 / 0.6),inset 0 1px 0 rgb(255 255 255 / 0.1)}
.ge__btn--primary:active{background:var(--key-press)}
.ge__btn--secondary{background:var(--alt);color:var(--alt-ink);box-shadow:0 0 0 1px var(--alt-edge),0 1px 2px rgb(28 25 18 / 0.08)}
.ge__btn--secondary:active{opacity:0.85}
.ge__ref{margin:6px 0 0;font-size:13px;line-height:18px;color:var(--quiet);font-variant-numeric:tabular-nums}
@media (min-width:600px){.ge__a{flex-direction:row;justify-content:center;align-self:auto}.ge__btn{min-height:44px;font-size:15px}}
@media (prefers-reduced-motion:no-preference){.ge__in{animation:ge-in 240ms cubic-bezier(0.2,0.8,0.2,1) backwards}@keyframes ge-in{from{opacity:0;transform:translateY(4px)}}}
`;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // The address bar is read on the client; the server, which has none, draws GolfHelm's.
  const home = useSyncExternalStore(noSubscription, () => globalErrorHome(window.location.pathname), () => '/golf/dashboard');
  // This page replaces the root <head>, and with it the app's no-zoom viewport (lib/native/native-viewport.ts): its own
  // tag carries the lock in the app. WebKit applies a viewport tag's content when it changes.
  const inApp = useSyncExternalStore(noSubscription, isNativeAppBrowser, () => false);

  useEffect(() => {
    // Deliberately no explicit console.error here (Phase A finding #2). It
    // used to sit before logError() and raced its own dedup marker:
    // captureConsoleIntegration captures a console.error SYNCHRONOUSLY, at
    // the instant it runs — before logError's first statement,
    // markBridgeLogged(error), had set the marker that
    // instrumentation-client.ts's beforeSend checks to drop a
    // console-origin echo of an error already reported. Every hit of this
    // last-resort root boundary minted TWO Sentry issues. logError already
    // console.group-logs the message/stack/context in development
    // (error-logging.ts) — after markBridgeLogged, so it does not race.
    logError(error, {
      component: 'GlobalErrorBoundary',
      action: 'render',
      digest: error.digest ?? null,
      route: typeof window !== 'undefined' ? window.location.href : undefined,
    }, 'critical');
  }, [error]);

  return (
    <html lang="en">
      <head>
        <meta name="viewport" content={`width=device-width, initial-scale=1, viewport-fit=cover${inApp ? `, ${NATIVE_VIEWPORT_LOCK}` : ''}`} />
        <meta name="color-scheme" content="light dark" />
        <title>Something went wrong</title>
        <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      </head>
      <body>
        <main className="ge" role="alert">
          <div className="ge__in">
            <span className="ge__art" aria-hidden="true">
              <span className="ge__ic">
                {/* lucide's circle-alert, inline: this page loads nothing it can do without. */}
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" x2="12" y1="8" y2="12" />
                  <line x1="12" x2="12.01" y1="16" y2="16" />
                </svg>
              </span>
            </span>
            <h1 className="ge__title">Something went wrong</h1>
            <p className="ge__body">This screen couldn’t open. Nothing you saved is lost. Try again.</p>
            <div className="ge__a">
              {/* eslint-disable-next-line helm/no-raw-button -- this page replaces the root layout and its CSS, which the app's Button needs; it styles its own key */}
              <button type="button" className="ge__btn ge__btn--primary" onClick={reset}>
                Try again
              </button>
              <a className="ge__btn ge__btn--secondary" href={home}>
                Go to Home
              </a>
            </div>
            {error.digest && <p className="ge__ref">Reference {error.digest}</p>}
          </div>
        </main>
      </body>
    </html>
  );
}
