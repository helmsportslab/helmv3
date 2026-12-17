'use client';

import { useSyncExternalStore } from 'react';
import { isNativeApp } from '@/lib/utils/capacitor';

/**
 * Files and printing inside the iOS app (App Review risk check, 16 Dec 2026).
 *
 * The app's WKWebView (Capacitor 9) has no download delegate and no print handler: a blob `<a download>` click and
 * `window.print()` both do nothing there, with no error to catch. So inside the app a file only ever leaves through the
 * system share sheet (`navigator.share({ files })`), where Save to Files, Mail, AirDrop and Print all are, and a screen
 * never says a file was exported, saved or printed unless the sheet took it.
 */

/** The share sheet would not take the file inside the app: nothing was saved, and the caller says so. */
export class ChInAppShareUnavailable extends Error {
  constructor(message = 'the share sheet did not take the file') {
    super(message);
    this.name = 'ChInAppShareUnavailable';
  }
}

/** Whether this is the iOS (or Android) app, where downloads and `window.print()` do nothing. */
export function chInApp(): boolean {
  return isNativeApp();
}

const never = () => () => {};

/** `chInApp()` for a render: false on the server and while hydrating, so the server's HTML and the first render agree. */
export function useChInApp(): boolean {
  return useSyncExternalStore(never, chInApp, () => false);
}

/** The share sheet's answer: it took the file, or the person closed it (not a failure). */
export type ChInAppShared = 'shared' | 'cancelled';

/**
 * Hands one file to the share sheet. Closing the sheet is `cancelled`. Throws `ChInAppShareUnavailable` when there is no
 * sheet that takes files, and passes on any other refusal, so the caller never claims a file went out when it did not.
 */
export async function chShareFile(file: File, title?: string): Promise<ChInAppShared> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  if (!nav || typeof nav.share !== 'function' || (nav.canShare && !nav.canShare({ files: [file] }))) throw new ChInAppShareUnavailable();
  try {
    await nav.share({ files: [file], ...(title ? { title } : {}) });
    return 'shared';
  } catch (e) {
    if ((e as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled';
    throw e;
  }
}
