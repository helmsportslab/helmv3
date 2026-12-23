'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { initDatadog, stopDatadog } from '@/lib/datadog';
import { isPrivateLinkPage } from '@/lib/observability/private-links';
import { useSharingUsage } from '@/lib/observability/usage-share';

export function DatadogProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const sharing = useSharingUsage();

  // Runs only while the person shares how they use the app (Settings). Waits for the first page whose address is not a
  // key (reset, sign-in, join, invite). Starting twice does nothing.
  useEffect(() => {
    if (!sharing) stopDatadog();
    else if (!isPrivateLinkPage(pathname, window.location.search)) initDatadog();
  }, [pathname, sharing]);

  return <>{children}</>;
}
