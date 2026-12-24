'use client';

import { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { cleanAddress, isPrivateLinkPage } from '@/lib/observability/private-links';
import { isSharingUsage, useSharingUsage } from '@/lib/observability/usage-share';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1']);

/** Counts nothing without a yes (its script stays on the page after a no) or on a page whose address may be a key, and sends every other address without its query. */
export function withoutPrivateLink<T extends { url: string }>(event: T): T | null {
  if (!isSharingUsage() || isPrivateLinkPage(window.location.pathname, window.location.search)) return null;
  const { pathname, search } = new URL(event.url, window.location.origin);
  if (isPrivateLinkPage(pathname, search)) return null;
  return { ...event, url: cleanAddress(event.url) };
}

export function VercelAnalyticsProvider() {
  const [enabled, setEnabled] = useState(false);
  const sharing = useSharingUsage();

  useEffect(() => {
    setEnabled(!LOCAL_HOSTNAMES.has(window.location.hostname));
  }, []);

  // Both no-op until the matching product is enabled in the Vercel dashboard
  // (Web Analytics + Speed Insights); gated off localhost to avoid dev noise.
  return enabled && sharing ? (
    <>
      <Analytics beforeSend={withoutPrivateLink} />
      <SpeedInsights beforeSend={withoutPrivateLink} />
    </>
  ) : null;
}
