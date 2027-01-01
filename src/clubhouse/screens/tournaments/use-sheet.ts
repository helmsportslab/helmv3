'use client';

import { useCallback, useState } from 'react';

/**
 * A sheet that starts fresh each time it opens and still leaves with its own motion. Mounting a sheet only while it is
 * open (or keying it on what it is for) gave it fresh state, but took it off the page in one frame on Cancel, Done and
 * Save. Here what it was opened for stays until the next opening, so the sheet closes the way it came; `key` is new for
 * every opening, so nothing typed the last time is there.
 *
 *   const swap = useSheet<Lane>();
 *   {swap.value && <SwapSheet key={swap.key} open={swap.open} onClose={swap.hide} lane={swap.value} />}
 */
export interface ChTourSheet<T> {
  open: boolean;
  /** What it was last opened for; null until the first opening. */
  value: T | null;
  /** New for every opening. */
  key: number;
  show: (value: T) => void;
  /** Closes the opening it was made for: a slow save's answer never closes the sheet opened after it. */
  hide: () => void;
}

export function useSheet<T>(): ChTourSheet<T> {
  const [s, set] = useState<{ value: T | null; open: boolean; key: number }>({ value: null, open: false, key: 0 });
  const show = useCallback((value: T) => set((x) => ({ value, open: true, key: x.key + 1 })), []);
  const hide = useCallback(() => set((x) => (x.open && x.key === s.key ? { ...x, open: false } : x)), [s.key]);
  return { ...s, show, hide };
}
