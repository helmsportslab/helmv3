/**
 * Error Logging Service — routes errors to Sentry + the internal error_logs table.
 *
 * @deprecated Superseded by server-error-logger for server code. New code must not import this module (ESLint enforces it;
 * existing importers are allowlisted in eslint-rules/import-allowlists.mjs). Use logServerError / logServerEvent from '@/lib/server-error-logger', or withAdminObserved from '@/lib/admin/observed-action'.
 */

import * as Sentry from '@sentry/nextjs';
import { classifyTraceSurface } from '@/lib/error-trace-classification';
import { markBridgeLogged } from '@/lib/bridge-logged-marker';
import { isTransientNetworkErrorMessage } from '@/lib/transient-network-error';
import { requestRecovery } from '@/lib/recovery/client';
import { stylesheetLoadFailureHref } from '@/lib/stylesheet-load-failure';
import { reportUncaughtError } from '@/lib/observability/uncaught-error-signal';

const SEVERITY_TO_SENTRY_LEVEL: Record<'low' | 'medium' | 'high' | 'critical', Sentry.SeverityLevel> = {
  low: 'info',
  medium: 'warning',
  high: 'error',
  critical: 'fatal',
};

export interface ErrorContext {
  userId?: string;
  userEmail?: string;
  route?: string;
  component?: string;
  action?: string;
  /**
   * A caller that must know about stale-server-action failures even though
   * the auto-recovery path swallows them (round-start, tee-pick — a player
   * who lost their pick to a reload is what we cannot see without this).
   * Downgrades to `low` and still writes the row.
   */
  bypassStaleActionFilter?: boolean;
  [key: string]: unknown;
}

interface ErrorLogEntry {
  error: Error;
  context?: ErrorContext;
  severity: 'low' | 'medium' | 'high' | 'critical';
  timestamp: string;
}

interface NavigatorConnectionLike {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NavigatorConnectionLike;
  mozConnection?: NavigatorConnectionLike;
  webkitConnection?: NavigatorConnectionLike;
  deviceMemory?: number;
}

function getBrowserDiagnostics(): ErrorContext {
  if (typeof window === 'undefined') return {};

  const nav = navigator as NavigatorWithConnection;
  const connection = nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
  const navigationEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;

  return {
    browser: {
      userAgent: navigator.userAgent,
      language: navigator.language,
      languages: navigator.languages,
      cookieEnabled: navigator.cookieEnabled,
      onLine: navigator.onLine,
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: nav.deviceMemory ?? null,
    },
    location: {
      href: window.location.href,
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      origin: window.location.origin,
      referrer: document.referrer || null,
    },
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: window.devicePixelRatio,
    },
    document: {
      visibilityState: document.visibilityState,
      readyState: document.readyState,
    },
    history: {
      length: window.history.length,
    },
    network: connection
      ? {
          effectiveType: connection.effectiveType ?? null,
          downlink: connection.downlink ?? null,
          rtt: connection.rtt ?? null,
          saveData: connection.saveData ?? null,
        }
      : null,
    navigation: navigationEntry
      ? {
          type: navigationEntry.type,
          redirectCount: navigationEntry.redirectCount,
          transferSize: navigationEntry.transferSize,
          encodedBodySize: navigationEntry.encodedBodySize,
          decodedBodySize: navigationEntry.decodedBodySize,
          domComplete: Math.round(navigationEntry.domComplete),
          loadEventEnd: Math.round(navigationEntry.loadEventEnd),
        }
      : null,
    serviceWorker: 'serviceWorker' in navigator
      ? {
          controlled: !!navigator.serviceWorker.controller,
          state: navigator.serviceWorker.controller?.state ?? null,
        }
      : null,
  };
}

function enrichErrorContext(error: Error, context?: ErrorContext): ErrorContext | undefined {
  const browserDiagnostics = getBrowserDiagnostics();
  const contextRoute = typeof context?.route === 'string' ? context.route : null;
  const locationRoute =
    typeof browserDiagnostics.location === 'object' &&
    browserDiagnostics.location !== null &&
    'pathname' in browserDiagnostics.location &&
    typeof browserDiagnostics.location.pathname === 'string'
      ? browserDiagnostics.location.pathname
      : null;
  const component = typeof context?.component === 'string' ? context.component : null;
  const trace = classifyTraceSurface(contextRoute ?? locationRoute, component);
  const mergedContext = {
    ...browserDiagnostics,
    sport: context?.sport ?? trace.sport ?? undefined,
    feature: context?.feature ?? trace.feature ?? undefined,
    featureArea: context?.featureArea ?? trace.feature ?? undefined,
    ...context,
    error: {
      name: error.name,
      message: error.message,
      digest: 'digest' in error ? (error as Error & { digest?: string }).digest ?? null : null,
      stackPreview: error.stack ? error.stack.split('\n').slice(0, 5).join('\n') : null,
    },
  };

  return Object.keys(mergedContext).length > 0 ? mergedContext : undefined;
}

/**
 * Detects the specific Next.js stale-server-action error that surfaces when a
 * client tab references an action ID from a previous deployment. Not actionable
 * in error tracking — the fix is a single page reload to pick up the new
 * action map. We suppress server-side capture and rely on the client error
 * boundary's reload-once logic to recover.
 *
 * Accepts `unknown` so window error handlers and React error boundaries can
 * pass through whatever they got (Error, string, or random rejection value)
 * without their own type guards.
 */
export function isStaleServerActionError(error: unknown): boolean {
  if (!error) return false;

  let msg = '';
  if (typeof error === 'string') {
    msg = error;
  } else if (typeof error === 'object' && 'message' in error) {
    const candidate = (error as { message?: unknown }).message;
    msg = typeof candidate === 'string' ? candidate : '';
  }

  if (!msg) return false;

  return (
    /Server Action ".*" was not found on the server/.test(msg) ||
    msg.includes('was not found on the server') ||
    // Next 16: the server answers a stale action id with a 404 text/plain
    // body of exactly "Server action not found." and the client throws it
    // verbatim; the dev/server-side wording is "Failed to find Server Action".
    /^server action not found\.?$/i.test(msg.trim()) ||
    /failed to find server action/i.test(msg)
  );
}

/**
 * For code that catches its own server-action failures (a picker that toasts
 * "Could not load…" and stays put): true when the failure is a stale action
 * id and the one-per-session reload has been requested, so the caller shows
 * nothing of its own; false for every other error, which the caller handles
 * as before. Without this, a caught stale-action error never reaches the
 * global handlers and the player keeps tapping into the same dead action.
 */
export function recoverFromStaleServerAction(error: unknown): boolean {
  if (!isStaleServerActionError(error)) return false;
  softReloadForStaleServerAction(error instanceof Error ? error.message : error);
  return true;
}

/** Track suppressed stale-action warnings so we still emit one per session. */
let staleActionWarnedThisSession = false;

/**
 * `ResizeObserver loop completed with undelivered notifications` (and its
 * older Chrome/Firefox alias `ResizeObserver loop limit exceeded`) fires
 * whenever an observed element's resize callback triggers another resize
 * within the same frame — routine with elastic/spring layouts — and the
 * browser simply defers delivery to the next frame. It is not a bug and
 * never carries a useful stack. Sentry's own `ignoreErrors` (instrumentation
 * -client.ts) already filters it from becoming an issue, but that filter
 * only guards Sentry's automatic capture — this module's own Bridge pipeline
 * (`sendToMonitoringService` → /api/log-error → error_logs/admin_events)
 * is a separate path and would otherwise persist one row per occurrence.
 */
function isResizeObserverLoopNoise(message: string): boolean {
  return /ResizeObserver loop (completed with undelivered notifications|limit exceeded)/.test(
    message,
  );
}

/**
 * CefSharp's JavaScript bridge emits `Object Not Found Matching Id:1,
 * MethodName:update, ParamCount:4` when an embedded-browser host tears down a
 * bound object before a queued callback runs. It originates OUTSIDE our bundle
 * — there is no Helm frame to fix, no stack, and no user impact — which is why
 * instrumentation-client.ts already lists this exact pattern in Sentry's
 * `ignoreErrors`. Same asymmetry as the ResizeObserver case above: that filter
 * only guards Sentry's automatic capture, so without this the Bridge pipeline
 * still persists one `severity:error` row per occurrence.
 */
function isEmbeddedBrowserBridgeNoise(message: string): boolean {
  return /Object Not Found Matching Id:\d+, MethodName:\w+, ParamCount:\d+/.test(message);
}

// `isTransientNetworkErrorMessage` — the transport-layer TypeError class — now
// lives in `@/lib/transient-network-error`, shared with the message-send retry
// and the incident classifier so the three never disagree about what counts.

/**
 * Ceiling on the severity of failures that carry their own recovery path.
 *
 * A chunk-load failure means the tab is holding asset URLs from a deployment
 * that no longer exists. It is not a defect: the `beforeInteractive` recovery
 * script plus `ChunkLoadErrorHandler` reload the tab once per session and the
 * user lands on the new build. Sentry already declines to open an issue for it
 * (`instrumentation-client.ts` `ignoreErrors`, "Stale deployment assets are
 * already handled by the global one-shot ChunkLoadError recovery"), so leaving
 * the Bridge at `severity:error` meant one class read as a live incident in
 * Helm Bridge while being deliberately ignored one layer over — the same
 * inconsistency `RouteErrorBoundary` already resolved for transient-network
 * failures by tiering them to 'medium'.
 *
 * Transient network failures belong in the same bucket, and this is where the
 * Bridge disagreed with the code that reports them. `useShotStateMachine`
 * auto-save calls `logError(..., 'high')` from all three of its failure sites,
 * but those sites sit ON a recovery ladder: the initial attempt retries at 5s,
 * 15s and 30s, then a circuit breaker takes over with 60s cooldown probes, and
 * any success resets the whole thing. So one dropped request mid-round — a
 * phone on a golf course, `Load failed` from iOS WebKit — was filed as a
 * `severity:error` incident describing a save that the very next tick almost
 * certainly completed. The report is still worth having; calling it an error is
 * not.
 *
 * Capped rather than dropped, in both cases: one stale tab or one dropped
 * request is noise, but a SPIKE is a real signal (a bad deploy, a purged CDN,
 * an API that is actually down), so the rows must keep arriving — just as
 * warnings, not as errors. A sustained auto-save outage still produces a
 * warning per retry and per probe, which is the shape worth alerting on.
 *
 * `critical` is left untouched; a caller that has escalated that far knows
 * something this filter does not.
 */
function capSeverityForSelfRecovering(
  message: string,
  severity: ErrorLogEntry['severity'],
): ErrorLogEntry['severity'] {
  if (severity !== 'high') return severity;
  return isChunkLoadErrorMessage(message) || isTransientNetworkErrorMessage(message)
    ? 'medium'
    : severity;
}

/**
 * Automated clients: crawlers, link previewers, uptime probes, headless agents.
 *
 * A crawler is not a user, so a failure it hits is not a user-facing defect —
 * and it reaches pages no user flow does, with no cookies, no consent state and
 * frequently with JavaScript features disabled. Production example: Stripe's
 * `Stripebot/1.0` fetched the public `/products` page, Stripe.js could not
 * reach its own API, and the resulting unhandled rejection ("A network error
 * occurred.") was filed as a `severity:error` incident against a marketing
 * page that was working perfectly for every human on it.
 *
 * Matched on the conventional self-identifying tokens rather than a vendor
 * list, so a new crawler is covered without an edit. `HeadlessChrome` is
 * included because that is what Lighthouse CI and the synthetic checks in
 * `.circleci/config.yml` report, and their failures are CI's to surface.
 */
// `claude-agent`: a cloud agent's browser (`compatible; Claude-Agent/1.0`), which carries none of the tokens above.
// Production 2026-12-22: one audit session filed a59b75c2 at severity:error plus six aborted-navigation rows.
const AUTOMATED_CLIENT_UA = /bot|crawl|spider|slurp|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|pingdom|uptimerobot|semrush|ahrefs|bingpreview|facebookexternalhit|preview|claude-agent/i;

function isAutomatedClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // `navigator.webdriver` is the spec-mandated automation flag; Playwright and
  // Selenium set it even when the UA is spoofed to look like a real browser.
  if ((navigator as Navigator & { webdriver?: boolean }).webdriver === true) return true;
  return typeof ua === 'string' && AUTOMATED_CLIENT_UA.test(ua);
}

/**
 * Next's `redirect()` and `notFound()` throw an error carrying a `NEXT_REDIRECT…` or `NEXT_NOT_FOUND` digest; the
 * router handles it. Thrown after a streamed shell was sent (an old address whose layout redirects, e.g.
 * /golf/dashboard/roster/[id]), the browser also sees React #419 with that digest while the redirect completes. That
 * is control flow, not a failure (prod 2026-12-22, a59b75c2). Same rule as `isNextControlFlowError` in
 * src/lib/admin/observed-action.ts, kept here so the client bundle does not import the server-side Bridge writer.
 */
function isNextControlFlowDigest(error: Error): boolean {
  const digest = (error as Error & { digest?: unknown }).digest;
  return typeof digest === 'string' && (digest.startsWith('NEXT_REDIRECT') || digest === 'NEXT_NOT_FOUND');
}

/**
 * Client-side report de-duplication.
 *
 * A single flaky tab — e.g. a backgrounded `/golf/dashboard/rounds/new` on a
 * weak connection throwing `TypeError: network error` every few seconds — was
 * writing hundreds of identical rows to error_logs + Sentry (one client wrote
 * 320 in 8 hours). Collapse identical `(severity|component|message)` reports:
 * always send the first, then at most one per REPORT_WINDOW_MS, capped at
 * REPORT_SESSION_CAP total per tab. Distinct errors (different message or
 * component) each get their own budget and are never suppressed, so a genuine
 * multi-error outage still surfaces — and it spans many tabs/users anyway.
 */
const REPORT_WINDOW_MS = 60_000;
const REPORT_SESSION_CAP = 8;
const reportLedger = new Map<string, { last: number; count: number }>();

function shouldThrottleClientReport(
  severity: string,
  error: Error,
  context?: ErrorContext,
): boolean {
  const who =
    (typeof context?.component === 'string' && context.component) ||
    (typeof context?.route === 'string' && context.route) ||
    'unknown';
  const key = `${severity}|${who}|${error.message}`;
  const now = Date.now();
  const prev = reportLedger.get(key);
  if (!prev) {
    reportLedger.set(key, { last: now, count: 1 });
    return false;
  }
  if (prev.count >= REPORT_SESSION_CAP) return true;
  if (now - prev.last < REPORT_WINDOW_MS) return true;
  prev.last = now;
  prev.count += 1;
  return false;
}

/**
 * Main error logging function
 * Logs errors to console in development and sends to monitoring service in production
 *
 * @deprecated Use logServerError / logServerEvent from '@/lib/server-error-logger', or withAdminObserved from '@/lib/admin/observed-action'.
 */
export function logError(
  error: Error,
  context?: ErrorContext,
  requestedSeverity: ErrorLogEntry['severity'] = 'medium'
): void {
  const logEntry = admitClientReport(error, context, requestedSeverity);
  if (logEntry) deliverClientReport(logEntry);
}

/** Sends an admitted report to Sentry and to the Bridge's error log. */
function deliverClientReport(logEntry: ErrorLogEntry): void {
  const { error } = logEntry;
  let sentryEventId: string | undefined;
  // Send to Sentry — captures stack, breadcrumbs, replay, user context
  Sentry.withScope((scope) => {
    scope.setLevel(SEVERITY_TO_SENTRY_LEVEL[logEntry.severity]);
    if (logEntry.context) {
      const { browser, location, viewport, document: docCtx, history, network, ...rest } = logEntry.context as Record<string, unknown>;
      // Promote diagnostic blocks to Sentry contexts (queryable in UI)
      if (browser) scope.setContext('browser', browser as Record<string, unknown>);
      if (location) scope.setContext('location', location as Record<string, unknown>);
      if (viewport) scope.setContext('viewport', viewport as Record<string, unknown>);
      if (docCtx) scope.setContext('document', docCtx as Record<string, unknown>);
      if (history) scope.setContext('history', history as Record<string, unknown>);
      if (network) scope.setContext('network', network as Record<string, unknown>);
      // Remaining keys become tags / extras
      for (const [key, value] of Object.entries(rest)) {
        if (value === undefined || value === null) continue;
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
          scope.setTag(key, String(value));
        } else {
          scope.setExtra(key, value);
        }
      }
    }
    sentryEventId = Sentry.captureException(error);
  });

  // The Bridge's row keeps Sentry's event id, so the Bridge can show the source-mapped trace Sentry holds in place of the
  // minified stack this phone printed (lib/admin/sentry-stack.ts).
  if (sentryEventId) logEntry.context = { ...logEntry.context, sentryEventId };

  // Also persist to error_logs table for product analytics
  sendToMonitoringService(logEntry);
}

/**
 * Writes to the Bridge an error that Sentry captured by itself: a console.error, a failed request, an SDK's own
 * capture (src/lib/observability/sentry-bridge-copy.ts decides which). Sentry already has the event, so this sends
 * no second one. It goes through the same filters and per-tab throttle as `logError`, so a crawler, browser noise
 * or one flaky tab writes no more rows this way than the other.
 */
export function logCapturedErrorToBridge(
  error: Error,
  context: ErrorContext,
  severity: ErrorLogEntry['severity'],
): void {
  const logEntry = admitClientReport(error, context, severity);
  if (logEntry) sendToMonitoringService(logEntry);
}

/**
 * The checks every client report passes before it is sent anywhere: the stale-deployment, browser-noise and crawler
 * filters, the severity cap, the diagnostics, and the per-tab throttle. Null when the report is not sent.
 */
function admitClientReport(
  error: Error,
  context: ErrorContext | undefined,
  requestedSeverity: ErrorLogEntry['severity'],
): ErrorLogEntry | null {
  // Claim this error for the Bridge pipeline BEFORE anything else runs.
  //
  // Every class/effect boundary that funnels through here (PanelBoundary,
  // RouteErrorBoundary, CompactRouteErrorBoundary — ~140 route error.tsx
  // files) produced TWO Sentry issues per crash: one from logError's
  // Sentry.captureException, and a second when React's default
  // onCaughtError console.error's the same object into
  // captureConsoleIntegration. instrumentation-client.ts's beforeSend reads
  // this marker to drop that console-origin echo. Marking here rather than at
  // each call site means the dedup covers every current and future caller.
  //
  // Marking is deliberately unconditional and FIRST — even for the
  // early-return paths below — because React still console.error's an error
  // this function chose not to report, and that echo is exactly as duplicative.
  markBridgeLogged(error);

  // Stale-server-action errors are deployment artifacts, not bugs. Downgrade
  // to a single per-session warning instead of paging error tracking 18 times
  // for one user with an open tab.
  if (isStaleServerActionError(error)) {
    if (!staleActionWarnedThisSession) {
      staleActionWarnedThisSession = true;
      console.warn('[error-logging] stale server action detected — client will reload to pick up the new bundle');
    }
    if (!context?.bypassStaleActionFilter) return null;
    // Otherwise fall through: a critical flow (round-start, tee-pick) asked
    // to be recorded even here. Force `low` so this never pages, and continue
    // to the normal enrich/send path — the row is what we need, not a page.
    requestedSeverity = 'low';
  }

  // Benign browser noise — filter before Sentry AND before the Bridge write,
  // not just from Sentry's ignoreErrors. See isResizeObserverLoopNoise and
  // isEmbeddedBrowserBridgeNoise above.
  if (isResizeObserverLoopNoise(error.message) || isEmbeddedBrowserBridgeNoise(error.message)) {
    return null;
  }

  // A redirect or 404 Next is already carrying out. See isNextControlFlowDigest above.
  if (isNextControlFlowDigest(error)) {
    return null;
  }

  // Nobody is looking at the screen. See isAutomatedClient above: a crawler's
  // failure is not a user's failure, and it is reported against pages and
  // states no user flow reaches.
  if (isAutomatedClient()) {
    return null;
  }

  const severity = capSeverityForSelfRecovering(error.message, requestedSeverity);

  const enrichedContext = enrichErrorContext(error, context);
  const logEntry: ErrorLogEntry = {
    error,
    context: enrichedContext,
    severity,
    timestamp: new Date().toISOString(),
  };

  // Always log to console in development
  if (process.env.NODE_ENV === 'development') {
    console.group(`🔴 Error [${severity}]`);
    console.error('Message:', error.message);
    console.error('Stack:', error.stack);
    if (enrichedContext) {
      console.log('Context:', enrichedContext);
    }
    console.groupEnd();
  }

  // De-duplicate identical reports from a single tab before paying the
  // network/Sentry cost. Dev console logging above is unaffected.
  if (shouldThrottleClientReport(severity, error, context)) {
    return null;
  }

  return logEntry;
}

/** 429 (rate-limited) and 5xx (backend fault) are worth retrying; other 4xx are not — the
 * request itself is malformed/rejected and a retry or beacon fallback would just repeat it. */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Send error to external monitoring service
 *
 * Lossless-effort delivery: a plain `fetch().catch(() => {})` drops the report
 * the moment the network hiccups or the tab is backgrounded mid-request, which
 * is exactly when we most need the report. `keepalive` lets the request outlive
 * a navigating/closing page; one retry absorbs a transient 429/5xx or network
 * blip; `sendBeacon` is the last-resort transport that the browser guarantees
 * to attempt even during unload, when `fetch` itself can be aborted outright.
 *
 * This path must never recurse into `logError` (that would risk an infinite
 * loop reporting its own delivery failures) and must never throw — the worst
 * outcome here is a `console.error`, not a crashed caller.
 */
function sendToMonitoringService(logEntry: ErrorLogEntry): void {
  if (typeof window === 'undefined') return;

  const body = JSON.stringify({
    message: logEntry.error.message,
    stack: logEntry.error.stack,
    context: logEntry.context,
    severity: logEntry.severity,
    timestamp: logEntry.timestamp,
    url: window.location.href,
    // The deploy this tab is running, which can be older than the server's after a release. The Bridge shows it in the
    // row's release, and it names the uploaded source maps that turn the stack back into source lines. next.config.mjs
    // bakes it into the bundle, the same value Sentry's events carry.
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
  });

  const fallbackToBeacon = (): void => {
    try {
      if (typeof navigator.sendBeacon === 'function') {
        const delivered = navigator.sendBeacon('/api/log-error', new Blob([body], { type: 'application/json' }));
        if (delivered) return;
      }
    } catch {
      // fall through to the console.error below
    }
    console.error('[error-logging] failed to deliver error report to /api/log-error');
  };

  const post = (isRetry: boolean): void => {
    fetch('/api/log-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    })
      .then((response) => {
        if (response.ok || !isRetryableStatus(response.status)) return;
        if (isRetry) {
          fallbackToBeacon();
        } else {
          setTimeout(() => post(true), 2000);
        }
      })
      .catch(() => {
        // Network-level failure (offline, DNS, aborted) — treat the same as a
        // retryable status: one retry, then the beacon fallback.
        if (isRetry) {
          fallbackToBeacon();
        } else {
          setTimeout(() => post(true), 2000);
        }
      });
  };

  post(false);
}

/**
 * Storage key the stale-server-action reload used to guard itself with.
 *
 * Kept only because `RouteErrorBoundary` reports its value in error logs —
 * a session that reloaded under the old scheme still carries it. The live
 * budget is the recovery coordinator's ledger, not this key.
 */
export const STALE_ACTION_RELOAD_KEY = 'stale-action-auto-reload';

/**
 * Hand a stale-server-action failure to the one recovery coordinator.
 *
 * This function used to own its own session flag, module flag and
 * `window.location.reload()`, which meant it could replace the document
 * while the boot script was separately replacing it for the same error —
 * and it did so without asking whether the user had unsaved work. Both
 * decisions now belong to `window.__helmRecovery`: it holds the single
 * attempt budget, the in-flight latch, and the work-state check.
 *
 * The toast is still ours, because the coordinator is boot-safe and cannot
 * import `sonner`. It only appears when an attempt was actually claimed.
 */
export function softReloadForStaleServerAction(message?: unknown): void {
  if (typeof window === 'undefined') return;

  const status = requestRecovery(
    message ?? 'Failed to find Server Action. This request was not found on the server.',
  );
  if (status !== 'scheduled') return;

  void import('sonner')
    .then(({ toast }) => {
      try {
        toast('Updating to latest version…');
      } catch {
        /* noop */
      }
    })
    .catch(() => {
      /* sonner not available — a silent recovery is fine */
    });
}

/**
 * Stale-deployment chunk-load detection, shared by the global handlers here and
 * `RouteErrorBoundary` (which used to keep its own copy; the two drifted) — a
 * stale deployment reference is a distinct, non-actionable failure mode worth
 * tagging separately from a generic runtime error.
 */
export function isChunkLoadErrorMessage(message: string): boolean {
  const msg = message.toLowerCase();
  return (
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('chunkloaderror') ||
    (msg.includes('cannot read properties of undefined') && msg.includes("'call'")) ||
    // WebKit's wording for the same missing webpack module factory
    // ("undefined is not an object (evaluating 'n[e].call')"). The boot
    // recovery script (boot-recovery-source.ts) already matched it; this path
    // did not, so on the iOS app a stale tab was filed as severity:error and
    // the route boundary never asked for the reload (3756e441, 2026-09-27).
    (msg.includes('undefined is not an object') && msg.includes('.call')) ||
    // ESM dynamic-import wording for the same stale-asset failure (Safari/
    // Firefox phrase it this way instead of webpack's "Loading chunk N
    // failed"). `admin-data.ts`'s incident classifier already recognizes
    // this exact phrase for the same root cause — recognize it here too so
    // the recovery/severity-capping path doesn't miss the browsers that use it.
    msg.includes('failed to fetch dynamically imported module')
  );
}

/** React hydration mismatches, including the minified production error codes
 * (#418/#419/#421/#425) that replace the descriptive dev-mode message. */
function isHydrationErrorMessage(message: string): boolean {
  const msg = message.toLowerCase();
  return (
    msg.includes('hydration failed') ||
    msg.includes('while hydrating') ||
    msg.includes('text content does not match server-rendered html') ||
    msg.includes('#418') ||
    msg.includes('#419') ||
    msg.includes('#421') ||
    msg.includes('#425')
  );
}

/**
 * Kebab-case to match `RouteErrorBoundary`'s five `errorKind` values
 * ('chunk-load', 'stale-server-action', 'transient-network', …). The two paths
 * previously disagreed — 'chunk_load' here vs 'chunk-load' there — which split
 * one failure class across two keys in every telemetry grouping.
 */
function classifyGlobalErrorKind(message: string): 'chunk-load' | 'hydration' | undefined {
  if (isChunkLoadErrorMessage(message)) return 'chunk-load';
  if (isHydrationErrorMessage(message)) return 'hydration';
  return undefined;
}

/**
 * What a browser hands the page for an error thrown by a script it may not see into: the bare message "Script error.",
 * no file, line 0, no Error object. WebKit does this for a script from another origin loaded without CORS, and for
 * scripts a Safari extension injects. Every script Helm ships is same-origin (Next's chunks, /_vercel), so the real
 * cause is outside the bundle and cannot be recovered from the event (prod 2026-12-11, CH-1955: three on Home in iPhone
 * Safari, no stack).
 */
export function isOpaqueScriptError(event: { message?: string; filename?: string; error?: unknown }): boolean {
  return !event.error && !event.filename && /^Script error\.?$/.test((event.message ?? '').trim());
}

/**
 * The page's scripts that are not this origin's, so the next opaque error names its candidates: `<script>` tags,
 * including ones an extension added (its own scheme), and script resources fetched from elsewhere. Origin and path only,
 * never a query string; ten of each at most. Never throws.
 */
export function foreignScriptSources(doc: Document = document, origin: string = window.location.origin): { tags: string[]; fetched: string[] } {
  const strip = (src: string): string | null => {
    try {
      const u = new URL(src, origin);
      return u.origin === origin ? null : `${u.protocol.startsWith('http') ? u.origin : `${u.protocol}//${u.host}`}${u.pathname}`;
    } catch {
      return null;
    }
  };
  const tags: string[] = [];
  const fetched: string[] = [];
  try {
    for (const el of Array.from(doc.scripts)) {
      const src = el.getAttribute('src');
      const s = src ? strip(src) : null;
      if (s && !tags.includes(s) && tags.length < 10) tags.push(s);
    }
    const entries = typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function' ? performance.getEntriesByType('resource') : [];
    for (const e of entries as PerformanceResourceTiming[]) {
      if (e.initiatorType !== 'script') continue;
      const s = strip(e.name);
      if (s && !fetched.includes(s) && fetched.length < 10) fetched.push(s);
    }
  } catch {
    // Diagnostics only.
  }
  return { tags, fetched };
}

let globalHandlersInstalled = false;

/**
 * Writes an error the page didn't catch, as logError does, and counts it where the page counts its failures: inside
 * the Clubhouse, its reporter queues a failure signal (CH-1955) and the row carries it (uncaught-error-signal.ts), so
 * the Bridge session that saw it no longer reads as clean. Only a report written as an error counts. One that logError
 * drops (browser noise, a crawler, the same error again in this tab) or writes as a warning (a chunk that didn't load,
 * a dropped request: both recover by themselves) is no failure of the session.
 */
function logUncaughtError(error: Error, context: ErrorContext): void {
  const entry = admitClientReport(error, context, 'high');
  if (!entry) return;
  if (entry.severity !== 'high') {
    deliverClientReport(entry);
    return;
  }
  reportUncaughtError(error, (signal) =>
    deliverClientReport(signal ? { ...entry, context: { ...entry.context, chSignal: signal } } : entry),
  );
}

/**
 * Sends to the Bridge every error the page does not catch. Installed once, as early as possible: by
 * instrumentation-client.ts before the page hydrates, so a crash while the page loads is written too, and again by
 * `GlobalErrorHandlerSetup`, which then does nothing. A second install would write every error twice.
 */
export function setupGlobalErrorHandlers(): void {
  if (typeof window !== 'undefined' && !globalHandlersInstalled) {
    globalHandlersInstalled = true;
    // The page going away cancels the stylesheets still loading: those are not failures (stylesheet-load-failure.ts).
    let leaving = false;
    window.addEventListener('pagehide', () => {
      leaving = true;
    });
    window.addEventListener('pageshow', () => {
      leaving = false;
    });

    // Unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;

      // React's promise for a stylesheet link it inserted, rejected with the link's error Event: said as what it is,
      // the sheet that did not load, not an opaque "[object Event]" (audit 2026-11-19).
      const sheet = stylesheetLoadFailureHref(reason);
      if (sheet !== null) {
        event.preventDefault();
        if (!leaving) {
          logError(
            new Error(`Stylesheet failed to load: ${sheet}`),
            { component: 'GlobalErrorHandler', action: 'unhandledrejection', errorKind: 'stylesheet-load', href: sheet },
            'medium'
          );
        }
        return;
      }
      const reasonMessage =
        (reason && typeof reason === 'object' && 'message' in reason ? String(reason.message) : '') ||
        (typeof reason === 'string' ? reason : '');

      // Stale server action — soft-reload once per session and don't log.
      if (isStaleServerActionError(reason) || isStaleServerActionError(reasonMessage)) {
        softReloadForStaleServerAction(reasonMessage);
        return;
      }

      const errorKind = classifyGlobalErrorKind(reasonMessage);
      // A rejection with an Error is logged as that Error: its own stack, not this handler's, and the same object
      // Sentry's handler sees, so the marker logError sets keeps Sentry from filing it twice.
      logUncaughtError(reason instanceof Error ? reason : new Error(reasonMessage || 'Unhandled Promise Rejection'), {
        component: 'GlobalErrorHandler',
        action: 'unhandledrejection',
        reason,
        ...(errorKind ? { errorKind } : {}),
      });
    });

    // Global error handler
    window.addEventListener('error', (event) => {
      const err = event.error || new Error(event.message);
      if (isStaleServerActionError(err)) {
        softReloadForStaleServerAction(err.message || event.message);
        return;
      }
      const opaque = isOpaqueScriptError(event);
      const errorKind = opaque ? 'opaque-script' : classifyGlobalErrorKind(err.message || event.message || '');
      logUncaughtError(err, {
        component: 'GlobalErrorHandler',
        action: 'error',
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        ...(errorKind ? { errorKind } : {}),
        ...(opaque ? { foreignScripts: foreignScriptSources() } : {}),
      });
    });
  }
}
