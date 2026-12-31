'use client';

import { useState } from 'react';

/**
 * A sheet that starts fresh at each opening and still plays its way out. Keying a sheet by what is open (or mounting it only while
 * it is) takes the dialog away in the render that closes it, so it blinks out. This key changes as the sheet opens, never as it closes.
 */
export function useOpenKey(open: boolean): number {
  const [seen, setSeen] = useState({ open, key: 0 });
  if (seen.open !== open) setSeen({ open, key: open ? seen.key + 1 : seen.key });
  return seen.key;
}

/** What a sheet was opened on, kept while it leaves: the value now, else the last one there was. Pass a value held in state. */
export function useLastShown<T>(value: T | null): T | null {
  const [last, setLast] = useState(value);
  if (value !== null && value !== last) setLast(value);
  return value ?? last;
}
