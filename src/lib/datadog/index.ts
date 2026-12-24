import { describeError } from '@/lib/utils/describe-error';
import { originPattern, originPatternFromUrl } from '@/lib/observability/trace-targets';
import { isNativeAppBrowser } from '@/lib/observability/native-app-ua';
import { cleanAddress, cleanAddressesInText, isPrivateLinkPage } from '@/lib/observability/private-links';

/**
 * Session replay's share of RUM sessions: none in the iOS app (App Store 5.1.2; its screens carry team messages and
 * player data), 20% on the web, where text typed into fields is masked (`defaultPrivacyLevel`).
 */
export function datadogReplaySampleRate(nativeApp: boolean): number {
  return nativeApp ? 0 : 20;
}

/**
 * What was pressed is recorded by its place on the page, not by its words: a roster row's words are a player's name.
 * `enablePrivacyForActionName` alone only covers form fields at our privacy level, so `cleanDatadogEvent` covers the
 * rest. A button that should keep a name in Datadog says so itself with `data-dd-action-name`.
 */
export const DATADOG_PRIVACY_OPTIONS = { enablePrivacyForActionName: true } as const;

/** The parts of a RUM or log event that can hold an address or on-screen words. */
type DatadogEventParts = {
  type?: string;
  message?: string;
  view?: { url?: string; referrer?: string; performance?: { lcp?: { resource_url?: string } } };
  http?: { url?: string };
  resource?: { url?: string };
  error?: { message?: string; stack?: string; resource?: { url?: string } };
  long_task?: { scripts?: { source_url?: string }[] };
  vital?: { websocket?: { url?: string } };
  action?: { type?: string; target?: { name?: string } };
  _dd?: { action?: { name_source?: string } };
};

function cleanField<K extends string>(holder: { [key in K]?: string } | undefined, key: K, clean: (value: string) => string) {
  const value = holder?.[key];
  if (holder && value) holder[key] = clean(value) as (typeof holder)[K];
}

/**
 * Last stop before Datadog (both SDKs edit the event in place). Drops what comes from a page whose address may be a key,
 * cleans every address in the rest, and leaves the words out of clicks.
 */
export function cleanDatadogEvent(sent: object): boolean {
  const event = sent as DatadogEventParts;
  for (const holder of [event.http, event.resource, event.error?.resource, event.vital?.websocket, event.view]) {
    cleanField(holder, 'url', cleanAddress);
  }
  cleanField(event.view, 'referrer', cleanAddress);
  cleanField(event.view?.performance?.lcp, 'resource_url', cleanAddress);
  event.long_task?.scripts?.forEach((script) => cleanField(script, 'source_url', cleanAddress));
  cleanField(event, 'message', cleanAddressesInText);
  cleanField(event.error, 'message', cleanAddressesInText);
  cleanField(event.error, 'stack', cleanAddressesInText);
  if (event.action?.type !== 'custom' && event._dd?.action?.name_source !== 'custom_attribute') {
    cleanField(event.action?.target, 'name', () => '[not recorded]');
  }
  // Datadog does not let a page view be dropped, so that one goes out with its address cleaned.
  return event.type === 'view' || !isPrivateLinkPage(window.location.pathname, window.location.search);
}

// Datadog RUM (Real User Monitoring) and Browser Logs initialization
// This runs on the client side to track user sessions, errors, and performance
// SDKs are lazy-loaded to avoid blocking initial page render (~150KB savings)

let isInitialized = false;
/** Whether the person shares how they use the app right now (Settings, off until yes). */
let sharing = false;
let tools: Array<{ setTrackingConsent: (consent: 'granted' | 'not-granted') => void }> = [];

const consentNow = () => (sharing ? 'granted' : 'not-granted');
const tellTools = () => tools.forEach((tool) => tool.setTrackingConsent(consentNow()));

/** Stops sending at once. Does nothing when Datadog never started. */
export function stopDatadog() {
  sharing = false;
  tellTools();
}

/** Starts Datadog, or starts it again after `stopDatadog`. Only call it for a person who shares how they use the app. */
export function initDatadog() {
  sharing = true;
  tellTools();
  if (isInitialized || typeof window === 'undefined') {
    return;
  }

  const applicationId = process.env.NEXT_PUBLIC_DD_APPLICATION_ID;
  const clientToken = process.env.NEXT_PUBLIC_DD_CLIENT_TOKEN;

  // Bail early before loading any SDK code if credentials are missing
  if (!applicationId || !clientToken || applicationId === 'YOUR_APPLICATION_ID') {
    return;
  }

  // Skip in development — no need for RUM locally
  if (process.env.NODE_ENV === 'development') {
    return;
  }

  isInitialized = true;

  // This module only ever runs in the browser (see the typeof window guard
  // above), so these MUST be NEXT_PUBLIC_-prefixed — un-prefixed vars are
  // stripped at build time and would always read as undefined here, silently
  // falling back to the defaults in every deployed env. Reuse the
  // NEXT_PUBLIC_VERCEL_ENV Next.js already inlines (see next.config.mjs)
  // for env detection instead of requiring a separate var.
  const site = process.env.NEXT_PUBLIC_DD_SITE || 'datadoghq.com';
  const supabaseTraceTarget = originPatternFromUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const service = process.env.NEXT_PUBLIC_DD_SERVICE || 'helm-sports-labs';
  const env = process.env.NEXT_PUBLIC_DD_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || 'development';

  // Lazy-load SDKs after initial page render to avoid blocking
  requestIdleCallback(async () => {
    try {
      const [{ datadogRum }, { datadogLogs }] = await Promise.all([
        import('@datadog/browser-rum'),
        import('@datadog/browser-logs'),
      ]);
      tools = [datadogRum, datadogLogs];

      datadogRum.init({
        applicationId,
        clientToken,
        site,
        service,
        env,
        version: '1.0.0',
        sessionSampleRate: 100,
        sessionReplaySampleRate: datadogReplaySampleRate(isNativeAppBrowser()),
        trackUserInteractions: true,
        trackingConsent: consentNow(),
        enableExperimentalFeatures: [],
        trackResources: true,
        trackLongTasks: true,
        defaultPrivacyLevel: 'mask-user-input',
        // Browser SDK v7 flipped this default. Pin the v6 value so the
        // upgrade does not change what we send:
        // - v7 defaults propagateTraceBaggage to true, adding a `baggage`
        //   header to traced requests (Supabase is cross-origin, so that is a
        //   new CORS-preflighted header). v6 never sent it.
        propagateTraceBaggage: false,
        ...DATADOG_PRIVACY_OPTIONS,
        beforeSend: cleanDatadogEvent,
        // Anchored patterns: Datadog matches a string as a prefix, and the old
        // unanchored /https:\/\/.*\.supabase\.co/ matched any URL containing
        // ".supabase.co", look-alike hosts included.
        allowedTracingUrls: [
          ...(supabaseTraceTarget
            ? [{ match: supabaseTraceTarget, propagatorTypes: ['tracecontext' as const] }]
            : []),
          { match: originPattern(window.location.origin), propagatorTypes: ['tracecontext'] },
        ],
      });

      datadogLogs.init({
        clientToken,
        site,
        service,
        env,
        forwardErrorsToLogs: true,
        // Logs v7 decoupled forwardErrorsToLogs from console.error capture;
        // v6 forwarded console.error as part of forwardErrorsToLogs.
        forwardConsoleLogs: ['error'],
        sessionSampleRate: 100,
        trackingConsent: consentNow(),
        beforeSend: cleanDatadogEvent,
      });
    } catch (error) {
      console.error('[Datadog] Failed to initialize:', describeError(error));
    }
  });
}
