'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { initDatadog } from '@/lib/datadog';
import { isPrivateLinkPage } from '@/lib/observability/private-links';

export function DatadogProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Waits for the first page whose address is not a key (reset, sign-in, join, invite). Starting twice does nothing.
  useEffect(() => {
    if (!isPrivateLinkPage(pathname, window.location.search)) initDatadog();
  }, [pathname]);

  return <>{children}</>;
}
