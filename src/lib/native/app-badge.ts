/**
 * The number on the app's icon (item 18), set by the page on open and as things are read; a push sets it too.
 *
 * In the iOS app the page posts `{ count }` to the native `helmBadge` handler (GolfBridgeViewController.swift), as haptics
 * do to theirs: a binary without it has no handler and nothing happens (the web ships separately from the binary). In an
 * installed web app the browser's own badge is used where it has one.
 */

export const APP_BADGE_HANDLER = 'helmBadge';

interface MessageHandler {
  postMessage(body: unknown): void;
}

export function setAppIconBadge(count: number): void {
  if (typeof window === 'undefined') return;
  const n = Math.max(0, Math.round(count));
  const native = (window as unknown as { webkit?: { messageHandlers?: Record<string, MessageHandler | undefined> } }).webkit?.messageHandlers?.[APP_BADGE_HANDLER];
  if (native) {
    native.postMessage({ count: n });
    return;
  }
  const nav = window.navigator as Navigator & { setAppBadge?: (count: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  // A browser that refuses (not installed, no permission) leaves the icon as it was; there is nothing to tell anyone.
  const done = n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.();
  done?.catch(() => undefined);
}
