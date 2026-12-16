'use client';

import { useEffect, useState } from 'react';

/** What to share: the share sheet's title, a line of text and the link. */
export interface ChShareData {
  title: string;
  text?: string;
  url: string;
}

/** How a share ended: the sheet sent it, the person closed the sheet, or it fell back to copying (`copied`). */
export type ChShareOutcome = 'shared' | 'cancelled' | 'copied';

/** Whether this browser has the system share sheet (`navigator.share`): Safari and the iOS app's WKWebView do. */
export function chCanShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/**
 * The system share sheet, read after hydration: false on the server and on the first client render, so the HTML the
 * server sent and the first render agree (Copy), then true where the sheet is there.
 */
export function useCanShare(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => setCan(chCanShare()), []);
  return can;
}

/**
 * Share a link the native way (owner, 16 Dec 2026): `navigator.share` opens the iOS share sheet in Safari and in the
 * app's WKWebView, where Messages, Mail, AirDrop and Copy all are. Where there is no sheet, or it refuses (not allowed
 * here, a link it will not take), `copy` runs instead, the screen's own Copy with its toast. The person closing the sheet
 * (`AbortError`) is not a failure: nothing more happens and nothing is said. No haptic: the system sheet owns its own.
 */
export async function chShareOrCopy(
  data: ChShareData,
  copy: () => void | Promise<unknown>,
  /** Told the error when the sheet refused for a reason other than being closed (a screen that reports it does so here). */
  onRefused?: (err: unknown) => void,
): Promise<ChShareOutcome> {
  if (chCanShare()) {
    try {
      await navigator.share({ title: data.title, ...(data.text ? { text: data.text } : {}), url: data.url });
      return 'shared';
    } catch (e) {
      // A DOMException: read by name, not by class, so an engine whose DOMException is not an Error still counts.
      if ((e as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled';
      onRefused?.(e);
    }
  }
  await copy();
  return 'copied';
}
