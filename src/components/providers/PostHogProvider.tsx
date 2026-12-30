'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import type { CaptureResult, PostHog } from 'posthog-js';
import { cleanAddress, cleanEventProperties, isPrivateLinkPage } from '@/lib/observability/private-links';
import { isSharingUsage, useSharingUsage } from '@/lib/observability/usage-share';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1']);

/** What the loader needs to know about where it runs. */
export interface PostHogLoaderEnv {
  hostname: string;
  key: string | undefined;
  host: string;
}

/**
 * Privacy options every PostHog load carries, web and the iOS app alike (security review of #2988, M1). The screens
 * show player names, scores and team messages, so: no session recording, whatever the project's setting, and
 * autocapture keeps the click (which element, on which page) without the text on screen.
 *
 * `before_send` is the last stop for every event, the ones posthog-js makes by itself included. It drops anything from a
 * page whose address may be a key (reset, sign-in, join, invite), or once the person stops sharing how they use the app,
 * and cleans every address in the rest.
 */
export const POSTHOG_PRIVACY_OPTIONS = {
  disable_session_recording: true,
  mask_all_text: true,
  before_send: (event: CaptureResult | null): CaptureResult | null => {
    if (!event || !isSharingUsage() || isPrivateLinkPage(window.location.pathname, window.location.search)) return null;
    return {
      ...event,
      properties: cleanEventProperties(event.properties),
      ...(event.$set ? { $set: cleanEventProperties(event.$set) } : {}),
      ...(event.$set_once ? { $set_once: cleanEventProperties(event.$set_once) } : {}),
    };
  },
} as const;

/**
 * A loader for posthog-js that fetches the library on first use and initialises it once.
 *
 * posthog-js used to be a static import here and in DemoEnterTracker. That put about 105 KB gzipped
 * in the JavaScript every route loads before its first paint (production audit 2026-11-15, MAC-11;
 * the largest chunk of the 846 KB every Clubhouse route shared). Nothing on screen needs it, so it now
 * loads after hydration, the first time an event is captured. Every capture waits on the same promise,
 * so events keep their order.
 *
 * Resolves to null when PostHog is off: on localhost (no analytics from local development) or with no
 * key (previews and CI). In those cases posthog-js is never fetched.
 */
export function createPostHogLoader(
  env: PostHogLoaderEnv,
  importer: () => Promise<{ default: PostHog }> = () => import('posthog-js'),
): () => Promise<PostHog | null> {
  let loading: Promise<PostHog | null> | null = null;
  return () => {
    if (loading) return loading;
    const key = env.key;
    if (LOCAL_HOSTNAMES.has(env.hostname) || !key) {
      loading = Promise.resolve(null);
      return loading;
    }
    loading = importer().then(
      ({ default: posthog }) => {
        posthog.init(key, {
          api_host: env.host,
          capture_pageview: false, // we emit pageviews manually on route change
          capture_pageleave: true,
          persistence: 'localStorage+cookie',
          ...POSTHOG_PRIVACY_OPTIONS,
        });
        return posthog;
      },
      // A chunk that failed to load is analytics lost, never an error on the page.
      () => null,
    );
    return loading;
  };
}

let browserLoader: (() => Promise<PostHog | null>) | null = null;

/**
 * PostHog for this browser tab, loaded and initialised on first use. Null when it is off, on the server, or without the
 * person's yes to sharing how they use the app: then it is never fetched.
 */
export function loadPostHog(): Promise<PostHog | null> {
  if (typeof window === 'undefined' || !isSharingUsage()) return Promise.resolve(null);
  browserLoader ??= createPostHogLoader({
    hostname: window.location.hostname,
    key: process.env.NEXT_PUBLIC_POSTHOG_KEY,
    host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com',
  });
  return browserLoader().then((posthog) => {
    // An earlier no is remembered in the browser. This yes is newer.
    if (posthog?.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false });
    return posthog;
  });
}

/** Stops PostHog if it ran in this tab, and forgets the random identifier it kept. */
export function stopPostHog(): void {
  void browserLoader?.().then((posthog) => {
    if (isSharingUsage()) return;
    // Reset also forgets an opt-out, so it goes first.
    posthog?.reset();
    posthog?.opt_out_capturing();
  });
}

/**
 * Inner component that uses useSearchParams — must live inside a <Suspense>
 * boundary (Next.js App Router requirement for root-layout usage).
 */
function PostHogPageviewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sharing = useSharingUsage();

  useEffect(() => {
    if (!sharing) stopPostHog();
  }, [sharing]);

  useEffect(() => {
    // Capture pageview on every route change (App Router does not auto-fire it).
    // The first call loads and initialises PostHog (nothing on localhost or without a key).
    if (!sharing) return;
    const qs = searchParams.toString();
    // Not even loaded on a page whose address may be a key (reset, sign-in, join, invite).
    if (isPrivateLinkPage(pathname, qs)) return;
    const url = cleanAddress(window.location.origin + pathname + (qs ? `?${qs}` : ''));
    void loadPostHog().then((posthog) => posthog?.capture('$pageview', { $current_url: url }));
  }, [pathname, searchParams, sharing]);

  return null;
}

/**
 * Mounts PostHog and captures App Router pageview events on every route change.
 *
 * Guard rules (mirrors VercelAnalyticsProvider / DatadogProvider pattern):
 *   - No-ops until the signed-in person turns on "Share how I use the app" (Settings).
 *   - No-ops entirely when NEXT_PUBLIC_POSTHOG_KEY is absent.
 *   - No-ops on localhost / 127.0.0.1 / ::1 to avoid polluting analytics
 *     during local development.
 *   - Safe to render even before the key is set (preview / CI environments).
 *
 * Wraps the inner tracker in Suspense because useSearchParams() requires it
 * when used outside of a page's own Suspense boundary (Next.js App Router rule).
 */
export function PostHogProvider() {
  return (
    <Suspense fallback={null}>
      <PostHogPageviewTracker />
    </Suspense>
  );
}
