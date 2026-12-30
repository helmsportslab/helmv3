import * as Sentry from '@sentry/nextjs';
import '@supabase/supabase-js/tracing';
import { redactEventPii } from '@/lib/observability/redact-pii';
import { removePrivateLinks } from '@/lib/observability/remove-private-links';
import { fingerprintSupabaseAutoCapture } from '@/lib/observability/supabase-error-grouping';
import { isAlreadyBridgeLogged } from '@/lib/bridge-logged-marker';
import { bridgeCopyOf } from '@/lib/observability/sentry-bridge-copy';
import { logCapturedErrorToBridge, setupGlobalErrorHandlers } from '@/lib/error-logging';
import { buildClientSentryOptions, isHealthProbeFetchEcho } from '@/lib/sentry-client-options';
import { sendsErrorEventsToSentry } from '@/lib/sentry-environment';
import { classifyTraceSurface } from '@/lib/error-trace-classification';
import { enforceMetricAttributeAllowlist } from '@/lib/observability/metrics';
import { enforceLogAttributeAllowlist } from '@/lib/observability/structured-log';
import { createRepeatErrorSampler } from '@/lib/observability/repeat-error-sampler';
import { uiSurfaceForPath } from '@/lib/observability/ui-surface';
import { recordOncePageIsUp } from '@/lib/observability/record-once-page-is-up';
import { isNativeAppBrowser } from '@/lib/observability/native-app-ua';
import { followTheChoice, sendOnlyWithAYes, type Recorder } from '@/lib/observability/sentry-usage-gate';

/**
 * MAC-12 (production audit 2026-11-15): the same error sent on every render or retry rate limited the Sentry tunnel
 * (429), and the reports that mattered were dropped with it. A page load sends the first few of each error and a
 * bounded total (lib/observability/repeat-error-sampler.ts).
 */
const repeatErrors = createRepeatErrorSampler();

/**
 * True when this event came from `captureConsoleIntegration` rather than an
 * explicit capture call. Sentry tags console captures both ways depending on
 * version/path — `event.logger === 'console'` and/or a
 * `mechanism.type === 'console'` on the exception — so check both rather
 * than betting on one.
 */
function isConsoleOriginEvent(event: Sentry.ErrorEvent): boolean {
  if (event.logger === 'console') return true;
  return Boolean(
    event.exception?.values?.some((value) => value.mechanism?.type === 'console'),
  );
}

/**
 * `@supabase/supabase-js/tracing` captures resolved RPC errors as unhandled.
 * A timed-out presence refresh is a deliberate best-effort retry path; scope
 * this suppression to its exact source frame so no other Supabase timeout is
 * hidden from Sentry.
 */
function isBackgroundPresenceHeartbeatTimeout(event: Sentry.ErrorEvent): boolean {
  return Boolean(
    event.exception?.values?.some((value) => {
      // The live auto-instrumented event is an `Error` whose value contains
      // the Supabase timeout name, so match its complete value rather than
      // depending on Sentry's error-type normalization.
      const timeout = /^TimeoutError:\s*signal timed out$/i.test(value.value ?? '');
      const heartbeatFrame = value.stacktrace?.frames?.some((frame) =>
        frame.filename?.includes('src/hooks/use-presence') && frame.function === 'sendHeartbeat',
      );
      return timeout && heartbeatFrame;
    }),
  );
}

const isDev = process.env.NODE_ENV === 'development';

// All the non-integration, non-beforeSend options (dsn, release, environment,
// sample rates, ignoreErrors, tracePropagationTargets) are computed by a pure
// function so they can be unit-tested without booting the SDK — see
// src/lib/sentry-client-options.ts / src/lib/__tests__/sentry-client-options.test.ts.
// The iOS app's web view, by the marker it appends to its user agent (capacitor.config.ts).
const nativeAppShell = isNativeAppBrowser();
const clientOptions = buildClientSentryOptions(
  {
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    SENTRY_DSN: process.env.SENTRY_DSN,
    NEXT_PUBLIC_SENTRY_RELEASE: process.env.NEXT_PUBLIC_SENTRY_RELEASE,
    VERCEL_GIT_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA,
    // The browser cannot read `VERCEL` (Next only inlines NEXT_PUBLIC_*), and
    // next.config.mjs bakes NEXT_PUBLIC_VERCEL_ENV from VERCEL_ENV || NODE_ENV
    // at BUILD time — so a local `next build` ships the literal string
    // "production" in the bundle. `resolveClientEnvironment` (inside
    // buildClientSentryOptions) downgrades that using the hostname passed
    // below, which is the only signal that can still tell the truth at
    // runtime.
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SENTRY_PROFILES_SAMPLE_RATE: process.env.NEXT_PUBLIC_SENTRY_PROFILES_SAMPLE_RATE,
    NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE:
      process.env.NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE,
  },
  typeof window === 'undefined' ? undefined : window.location.hostname,
  // The iOS app records no session replay (App Store 5.1.2): its screens carry team messages and player data.
  { nativeApp: nativeAppShell },
);

// "Share how I use the app" is off until a yes. The recorder starts by keeping only the last minute, for a crash, and
// timings are held back as they leave (lib/observability/sentry-usage-gate.ts).
// Asked for by name: Sentry's own replay getter would put the recorder's code in every page's first files (ALL-C11).
const recordings = followTheChoice(
  () => Sentry.getClient?.()?.getIntegrationByName?.('Replay') as Recorder | undefined,
  clientOptions.replaysSessionSampleRate,
);

Sentry.init({
  ...clientOptions,
  replaysSessionSampleRate: 0,
  transport: (options: Parameters<typeof Sentry.makeFetchTransport>[0]) => sendOnlyWithAYes(Sentry.makeFetchTransport(options), recordings.held),

  // Second, independent line of defence beyond metrics.ts's/
  // structured-log.ts's own sanitization at the call site — see
  // instrumentation.ts (the server twin of this hardening) for the full
  // rationale, including why each fails CLOSED on an internal error.
  beforeSendMetric: enforceMetricAttributeAllowlist,
  beforeSendLog: enforceLogAttributeAllowlist,

  integrations: typeof window !== 'undefined' ? [
    // Drops an event identical to the one just before it. It is one of the SDK's defaults; it is named here so the
    // repeat sampling in beforeSend is never the only guard if the defaults are ever turned off (MAC-12).
    Sentry.dedupeIntegration(),
    // The session recorder is not in this list: it is fetched after the page is up (recordOncePageIsUp, below).
    Sentry.browserTracingIntegration(),
    // Browser UI (JS Self-Profiling) — sampled at
    // clientOptions.profileSessionSampleRate / profileLifecycle: 'trace'
    // (see src/lib/sentry-client-options.ts for why `profilesSampleRate`
    // itself is never set). Requires the `Document-Policy: js-profiling`
    // response header, already present for every route in next.config.mjs
    // `headers()`. Chromium-only API — Safari/iOS sessions never profile
    // regardless of sample rate; that is a platform limit, not a bug here.
    Sentry.browserProfilingIntegration(),
    // Release health (crash-free session rate) — a session starts on load
    // and on every navigation (`lifecycle: 'route'`, the default).
    Sentry.browserSessionIntegration(),
    // Auto-captures failed fetch/XHR calls (default: 5xx only, see
    // node_modules/@sentry/browser/build/npm/types/integrations/
    // httpclient.d.ts) as breadcrumbs/events. No request/response body or
    // header capture exists on this integration's option surface, so
    // defaults cannot leak auth headers or bodies.
    Sentry.httpClientIntegration(),
    // Browser Reporting API — surfaces crash/deprecation/intervention
    // reports the browser itself generates (distinct from CSP violation
    // reports, which this app does not currently route through a
    // report-to/report-uri endpoint).
    Sentry.reportingObserverIntegration(),
    // Forward client console.log/.warn/.error to Sentry → Explore → Logs
    // (separate stream from issues). Catches anything that goes through
    // console rather than Sentry.captureException.
    Sentry.consoleLoggingIntegration({ levels: ['log', 'warn', 'error'] }),
    // Capture console.error AS issues too — high-signal, picks up React
    // error boundary console.errors, hydration warnings, unhandled promise
    // rejections that get logged but not thrown.
    Sentry.captureConsoleIntegration({ levels: ['error'] }),
    // Drops events whose stack is entirely third-party script (a browser
    // extension, an external CDN script). `exclusively`, not `contains`: with
    // `contains`, ONE frame without the marker drops the whole error, and the
    // Turbopack runtime chunk (turbopack-*.js, the code that runs every module
    // factory) never carries the marker, because the build plugin stamps
    // modules and the runtime is not a module. So every error thrown while a
    // module evaluates (a lazy import, next/dynamic, a top-level throw) and
    // every stack that passes through an inline <script> on the page was
    // silently dropped from Sentry while still reaching the Bridge.
    // `applicationKey: 'helm-web'` in next.config.mjs's withSentryConfig
    // marks first-party modules at build time — PRODUCTION BUILDS ONLY:
    // withSentryConfig itself is skipped in dev (next.config.mjs `isDev`
    // branch), so in dev no frame ever carries the marker and every frame
    // would read as third-party — this integration is gated the same way
    // the recorder is gated below, for the same reason.
    ...(!isDev ? [Sentry.thirdPartyErrorFilterIntegration({
      filterKeys: ['helm-web'],
      behaviour: 'drop-error-if-exclusively-contains-third-party-frames',
    })] : []),
    // Programmatic feedback form only — `autoInject: false` means NO
    // floating widget is injected. Opened via the `ReportProblemButton`
    // component (src/components/fairway/feedback/ReportProblemButton.tsx)
    // calling `Sentry.getFeedback()?.createForm()`.
    //
    // A comment here previously said `Sentry.feedbackIntegration` "moved out
    // of @sentry/nextjs in v10.x" into `@sentry-internal/feedback` and would
    // crash the SDK if called. Re-verified at RUNTIME (not just against
    // .d.ts files, which is what missed it the first time) against the
    // installed @sentry/nextjs 10.71.0: `node -e "import('@sentry/nextjs')..."`
    // resolves `feedbackIntegration` as a real function all the way through
    // the actual export chain this file uses — @sentry/nextjs's
    // `index.client.js` (`export * from '@sentry/react'`) -> @sentry/react's
    // `index.js` (`export * from '@sentry/browser'`) -> @sentry/browser's
    // prod bundle, which exports `feedbackSyncIntegration as feedbackIntegration`
    // from `@sentry/feedback` directly. That crash was real for an older
    // @sentry/nextjs v10.x minor; it does not describe this one.
    Sentry.feedbackIntegration({
      autoInject: false,
      showBranding: false,
      colorScheme: 'system',
      isEmailRequired: false,
      isNameRequired: false,
    }),
  ] : [],

  // Scrub PII from error payloads + auto-tag every event with the sport
  // derived from URL path. Helm handles recruiting + roster data, so we drop
  // cookies, auth headers, and any URL query/fragment that may carry magic-
  // link tokens or OAuth codes — across BOTH event.request.url and the
  // duplicated event.contexts.location written by error-logging.ts.
  // Replay already masks DOM text.
  beforeSend(event, hint) {
    // Only production's errors go to Sentry: a preview's or a local build's would use up production's allowance.
    // Before every other rule, so nothing below runs for an event that is not sent. See sendsErrorEventsToSentry.
    if (!sendsErrorEventsToSentry(event.environment, process.env.NEXT_PUBLIC_SENTRY_ERRORS_ALL_ENVIRONMENTS)) {
      return null;
    }

    // /api/health's database readiness failure is independently captured on
    // the server and persisted through the Bridge. The connectivity hook
    // intentionally accepts its 503 response as proof that the DEVICE is
    // still online, so do not turn the same probe into an unhandled browser
    // issue for every active page.
    if (isHealthProbeFetchEcho(event)) {
      return null;
    }

    // Drop the console-origin ECHO of an error the Bridge pipeline already
    // captured. React's default onCaughtError console.error's every error a
    // boundary catches, and captureConsoleIntegration({levels:['error']})
    // above turns that into a SECOND Sentry issue for the same crash — one
    // from error-logging.ts's own captureException, one from the console.
    //
    // Scoped strictly to console-origin events on purpose: the deliberate
    // captureException is never console-origin, so it survives regardless of
    // whether React logs before or after the boundary's handler runs. That
    // ordering is not something this file should have to depend on.
    //
    // Only ever suppresses a strict duplicate — an error nothing bridge-logged
    // still reaches Sentry through the console path exactly as before.
    if (isConsoleOriginEvent(event) && isAlreadyBridgeLogged(hint?.originalException)) {
      return null;
    }

    if (isBackgroundPresenceHeartbeatTimeout(event)) {
      return null;
    }

    // An error Sentry caught by itself (a console.error, a failed request, an SDK's own capture) reaches the Bridge
    // too, before the repeat sampling below and whether or not Sentry accepts it. See copyToBridge.
    copyToBridge(event, hint);

    // Last of the drops, so an event dropped above never uses up an error's allowance.
    if (!repeatErrors.keep(event)) {
      return null;
    }

    // Before the address is cut below: the whole event is read for private calendar links, in every field.
    event = removePrivateLinks(event);

    if (event.request) {
      delete event.request.cookies;
      if (event.request.headers) {
        delete event.request.headers['Cookie'];
        delete event.request.headers['cookie'];
        delete event.request.headers['Authorization'];
        delete event.request.headers['authorization'];
        // Defensive, same reasoning as the server twin in instrumentation.ts:
        // Set-Cookie is a response header and should never appear on
        // event.request in a well-formed event, but scrubbing it costs
        // nothing and the privacy-sentinel suite checks for it explicitly.
        delete event.request.headers['Set-Cookie'];
        delete event.request.headers['set-cookie'];
      }
      if (event.request.url) {
        // Strip both query string (?...) and fragment (#...) — either may
        // carry magic-link tokens or OAuth codes.
        event.request.url = event.request.url.replace(/[?#].*$/, '');
      }
    }
    // error-logging.ts attaches a 'location' context with full href/search/
    // hash/referrer — strip those URL-bearing fields too. Keep pathname /
    // origin since they're useful for debugging and don't carry tokens.
    const locationCtx = event.contexts?.location as
      | { href?: string; search?: string; hash?: string; referrer?: string | null }
      | undefined;
    if (locationCtx) {
      delete locationCtx.href;
      delete locationCtx.search;
      delete locationCtx.hash;
      delete locationCtx.referrer;
    }
    // Auto-tag sport from current pathname — makes "errors in /golf vs
    // /baseball" a one-click filter in the Sentry UI. /admin and /lifting
    // get their own buckets (rather than falling into 'marketing') since
    // both carry meaningfully different error populations than the public
    // marketing/landing surfaces.
    //
    // This is a DIFFERENT, coarser axis than error-trace-classification.ts's
    // `classifyTraceSurface` (golf | baseball | shared | null) — it has no
    // admin/lifting/marketing buckets of its own — and Sentry alert rules /
    // saved searches key on these exact `sport` tag values. Do not replace
    // this with classifyTraceSurface; that would silently re-bucket events
    // under saved searches built against the values below.
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const sport = path.startsWith('/admin') ? 'admin'
        : path.startsWith('/lifting') ? 'lifting'
        : path.startsWith('/baseball') ? 'baseball'
        : path.startsWith('/golf') ? 'golf'
        : 'marketing';
      event.tags = { ...event.tags, sport };

      // `feature` is the finer-grained tag error-logging.ts's `logError()`
      // already attaches (via this SAME `classifyTraceSurface`, promoted to
      // a real Sentry tag by its `Sentry.withScope` "remaining keys become
      // tags" loop) for errors routed through the ~140 boundary components.
      // Events that reach Sentry WITHOUT going through `logError` — a raw
      // uncaught exception, a console.error not already bridge-logged and
      // picked up by captureConsoleIntegration above — never got a `feature`
      // tag at all. Reusing the existing classifier here closes that gap
      // instead of building a second one.
      const { feature } = classifyTraceSurface(path);
      if (feature) {
        event.tags.feature = feature;
      }

      // The Bridge's Clubhouse-only Sentry views search `ui:clubhouse`. The
      // browser sets that tag for the session only once the Clubhouse frame
      // mounts (chTagSession), so a crash while a Clubhouse page is still
      // loading, before the frame mounts, went out untagged and never showed
      // in those views. Fill it from the address,
      // the same rule /api/log-error uses; an existing tag is left alone.
      const ui = uiSurfaceForPath(path);
      if (ui && !event.tags.ui) {
        event.tags.ui = ui;
      }
    }
    // Mask email addresses in message / extra / contexts / exception values.
    // The scrubbing above covers only the request envelope; the free-text fields
    // are where addresses actually appear.
    // Browser Supabase clients are instrumented too (src/lib/supabase/client.ts),
    // so their auto-captured PostgREST errors get the same grouping as the
    // server's — see supabase-error-grouping.ts.
    return fingerprintSupabaseAutoCapture(redactEventPii(event), hint);
  },

  // Performance traces never pass through beforeSend. Same hook and reason as the server (scrubTrace, instrumentation.ts).
  beforeSendTransaction: (event) => removePrivateLinks(event),
});

/**
 * Writes the Bridge copy of an event Sentry captured by itself (lib/observability/sentry-bridge-copy.ts decides which).
 * It waits for the rest of this task: React logs an error a boundary caught before or after the boundary reports it,
 * so the copy is written only if no Bridge path has claimed the same error by then.
 */
function copyToBridge(event: Sentry.ErrorEvent, hint: Sentry.EventHint | undefined): void {
  if (typeof window === 'undefined') return;
  const copy = bridgeCopyOf(event, hint, window.location.origin);
  if (!copy) return;
  const original = hint?.originalException;
  setTimeout(() => {
    if (isAlreadyBridgeLogged(original)) return;
    logCapturedErrorToBridge(copy.error, copy.context, copy.severity);
  }, 0);
}

// The Bridge's window handlers, installed before the page hydrates: an error while the page loads reaches the Bridge
// too, not only Sentry. GlobalErrorHandlerSetup installs the same handlers after hydration, which then does nothing.
if (typeof window !== 'undefined') {
  setupGlobalErrorHandlers();
}

// The session recorder: on the website only, after the page is up, so no page waits for its code. Skipped in development
// (it records every DOM change) and never fetched in the iOS app (App Store 5.1.2), whatever the sample rates say.
if (typeof window !== 'undefined' && !isDev && !nativeAppShell) recordOncePageIsUp();

// Required by @sentry/nextjs v8+ for App Router navigation tracing.
// Without this export, client-side route transitions aren't traced.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
