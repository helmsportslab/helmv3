import { useSyncExternalStore } from 'react';

/** True when the browser says it has no network. */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

const onConnection = (change: () => void) => {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
};

/**
 * The browser says it has no network, kept current by the `online` and `offline` events (what the offline banner hears,
 * CH-1901). False on the server and while hydrating, so the first client frame matches the server's.
 */
export function useIsOffline(): boolean {
  return useSyncExternalStore(onConnection, isOffline, () => false);
}
