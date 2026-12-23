'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { logError } from '@/lib/error-logging';
import { NATIVE_VIEWPORT_LOCK } from '@/lib/native/native-viewport';
import { isNativeAppBrowser } from '@/lib/observability/native-app-ua';
import { PlainErrorScreen } from '@/lib/recovery/PlainErrorScreen';

/**
 * The last-resort error page: what shows when the root layout itself fails, in the browser and in the iOS app. It
 * replaces the root layout, so it draws its own <html> and <body> with nothing the layout provides (no providers, no
 * app CSS, no fonts): its look lives in PlainErrorScreen (lib/recovery/PlainErrorScreen.tsx), kept to Clubhouse's own route error (RouteErrorView in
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

/** The page around the screen: the root layout's own margins and canvas are gone with it. */
const PAGE_STYLE = 'html,body{margin:0;min-height:100%;background:#e4ddcc}@media (prefers-color-scheme:dark){html,body{background:#101411}}body{-webkit-text-size-adjust:100%;text-size-adjust:100%}';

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
        <style dangerouslySetInnerHTML={{ __html: PAGE_STYLE }} />
      </head>
      <body>
        <PlainErrorScreen
          title="Something went wrong"
          body="This screen couldn’t open. Nothing you saved is lost. Try again."
          onRetry={reset}
          home={{ href: home, label: 'Go to Home' }}
          reference={error.digest}
        />
      </body>
    </html>
  );
}
