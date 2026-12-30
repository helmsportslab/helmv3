'use client';

import { useSyncExternalStore } from 'react';
import { CH_PHONE_QUERY } from '../../lib/phone-query';

/** The command layer's keys are for a keyboard and a pointer that hovers, on the desktop layout. The search it opens is for every screen (`useSearchPlace`). */
export const CH_COMMAND_DESKTOP = '(hover: hover) and (min-width: 821px)';

/** True where the command layer runs (CH_COMMAND_DESKTOP); false on the server and on the phone. */
export function useCommandDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(CH_COMMAND_DESKTOP);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia(CH_COMMAND_DESKTOP).matches,
    () => false,
  );
}

/**
 * How the one search is drawn on this screen (SET-C32: a phone and a tablet had none). `desk`: a keyboard and a pointer,
 * the glass panel with its key caps. `wide`: a tablet or another touch screen on the desktop layout, the same panel with
 * nothing that names a key. `sheet`: the phone, a full sheet. Null on the server, where the screen is not known.
 */
export type ChSearchPlace = 'desk' | 'wide' | 'sheet';

export function useSearchPlace(): ChSearchPlace | null {
  return useSyncExternalStore(
    (cb) => {
      const all = [CH_COMMAND_DESKTOP, CH_PHONE_QUERY].map((q) => window.matchMedia(q));
      all.forEach((mql) => mql.addEventListener('change', cb));
      return () => all.forEach((mql) => mql.removeEventListener('change', cb));
    },
    () => (window.matchMedia(CH_COMMAND_DESKTOP).matches ? 'desk' : window.matchMedia(CH_PHONE_QUERY).matches ? 'sheet' : 'wide'),
    () => null,
  );
}

/** The event the command layer listens for: something other than Cmd or Ctrl K (the top bar's search, the phone's section menu) opens the palette. */
export const CH_PALETTE_EVENT = 'ch:palette';

/** Opens the one command palette (CommandLayer), the same way Cmd or Ctrl K does, on every screen. */
export function openCommandPalette(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(CH_PALETTE_EVENT));
}
