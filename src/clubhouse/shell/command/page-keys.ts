'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { readOneKey } from './one-key';
import { useCommandDesktop } from './palette-open';
import { isInOverlay, isTypingTarget, modalOpen } from './shortcuts';

/** A key a screen adds while it is open, as the shortcuts sheet lists it. */
export interface ChPageKey {
  label: string;
  keys: readonly string[];
}

interface ChPageKeys {
  page: string;
  keys: readonly ChPageKey[];
}

/**
 * A screen's own one-key shortcuts, by the letter that fires them (lower case; Shift is allowed, so `R` is `r` too). A
 * handler that returns false did not use the key (the screen's own state says no), so it is left to the page.
 */
export type ChPageLetters = Readonly<Partial<Record<string, (e: KeyboardEvent) => boolean | void>>>;

/**
 * The one guard every page letter passes (WCAG 2.1.4, issue #2874), the command layer's own: not with Cmd, Ctrl or Alt
 * held, not held down, not a key a control already used, not typed into a field, not inside a dialog, menu or list,
 * not while any modal is open, and not when one-key shortcuts are off on this device.
 */
export function pageLetterAllowed(e: KeyboardEvent, doc: Document): boolean {
  if (typeof e.key !== 'string' || e.key.length !== 1) return false;
  if (e.defaultPrevented || e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return false;
  if (isTypingTarget(e.target) || isInOverlay(e.target) || modalOpen(doc)) return false;
  return readOneKey();
}

/**
 * B11: the shortcuts sheet is page-aware. A screen registers the keys it handles while it is mounted, and the sheet
 * lists them under "On {page}". One page at a time: the last screen to register wins, and it clears only its own.
 * Pass a stable `keys` array (a module constant), or the sheet re-renders on every render of the screen.
 *
 * `letters` are the screen's bare-letter handlers (Home N, Calendar N and T, Live R, a read's J and K): the one place a
 * page answers a single key, so every one passes the same guard (pageLetterAllowed) and the command layer's desk gate
 * (CH_COMMAND_DESKTOP). Where the layer and its sheet are off (the phone, an iPad without a hovering pointer), no page
 * letter fires, so nothing acts that the sheet doesn't list. The handlers may change every render; the latest is used.
 */
let current: ChPageKeys | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function usePageKeys(page: string, keys: readonly ChPageKey[] | null, letters?: ChPageLetters | null) {
  useEffect(() => {
    if (!keys?.length) return;
    const mine: ChPageKeys = { page, keys };
    current = mine;
    emit();
    return () => {
      if (current !== mine) return;
      current = null;
      emit();
    };
  }, [page, keys]);

  const desktop = useCommandDesktop();
  const live = useRef(letters);
  live.current = letters;
  const listening = desktop && !!letters;
  useEffect(() => {
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      const run = live.current?.[typeof e.key === 'string' ? e.key.toLowerCase() : ''];
      if (!run || !pageLetterAllowed(e, document)) return;
      if (run(e) === false) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listening]);
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** The open screen's keys, or null when it registered none. */
export function usePageKeysNow(): ChPageKeys | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
