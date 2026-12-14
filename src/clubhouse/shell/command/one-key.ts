'use client';

import { useSyncExternalStore } from 'react';

/**
 * One-key shortcuts on this device (WCAG 2.1.4, issue #2874): G then a letter, `/`, `?` and a page's own letters (Home N,
 * Calendar N and T, Live R, a CoachHelm read's J and K). On by default; off, no bare letter or symbol does anything, while
 * the shortcuts with Cmd or Ctrl and Esc keep working. A device preference, kept in this browser's storage like the
 * others (Settings › Preferences, and the switch at the top of the shortcuts sheet), never a column.
 */
export const CH_ONE_KEY_STORAGE_KEY = 'ch_one_key_shortcuts';

let cache: boolean | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Whether one-key shortcuts are on. Read at the moment a key arrives, so a change applies to the next key. */
export function readOneKey(): boolean {
  if (cache !== null) return cache;
  if (typeof window === 'undefined') return true;
  try {
    cache = window.localStorage.getItem(CH_ONE_KEY_STORAGE_KEY) !== 'off';
  } catch {
    // Private mode or storage blocked: the default.
    cache = true;
  }
  return cache;
}

/** Turns one-key shortcuts on or off on this device; every switch that shows it redraws. */
export function setOneKey(on: boolean): void {
  cache = on;
  try {
    if (on) window.localStorage.removeItem(CH_ONE_KEY_STORAGE_KEY);
    else window.localStorage.setItem(CH_ONE_KEY_STORAGE_KEY, 'off');
  } catch {
    // Private mode or full storage: this tab still has it.
  }
  emit();
}

/** Tests: forget the cached reading so the next read goes to storage again. */
export function resetOneKey(): void {
  cache = null;
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  // Another tab of this browser changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CH_ONE_KEY_STORAGE_KEY && e.key !== null) return;
    cache = null;
    f();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener('storage', onStorage);
  };
};

/** One-key shortcuts on this device, for a switch that shows it. The server's frame reads on (the default). */
export function useOneKey(): boolean {
  return useSyncExternalStore(subscribe, readOneKey, () => true);
}
