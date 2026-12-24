import { useEffect, useId, useRef } from 'react';

/**
 * The CRM is one page, so its address and the browser's Back are kept by hand. Each history entry carries the ids of what
 * is open on it; Back closes the top one, then goes to the place before.
 */
const openHere = (): string[] => (window.history.state as { crmOpen?: string[] } | null)?.crmOpen ?? [];

/** Writes to the address; null takes a part out. A `new` entry is one Back returns from. */
export function writeAddress(parts: Record<string, string | null>, entry: 'same' | 'new' = 'same') {
  const params = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(parts)) {
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  const url = `${window.location.pathname}?${params.toString()}`;
  // Leaving something open behind: its entry becomes the new place, or Back would stop there with nothing to close.
  if (entry === 'new' && openHere().length === 0) window.history.pushState({ crmOpen: [] }, '', url);
  else window.history.replaceState({ crmOpen: entry === 'new' ? [] : openHere() }, '', url);
}

/** While `open`, Back closes it instead of leaving. What was already open when the page loaded has no entry to go back to. */
export function useBackCloses(open: boolean, close: () => void) {
  const id = useId();
  const was = useRef(open);
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (!open) {
      if (openHere().includes(id)) window.history.back();
    } else if (!openHere().includes(id)) {
      window.history.pushState({ crmOpen: [...openHere(), id] }, '');
    }
  }, [open, id]);
  useEffect(() => {
    const onPop = () => { if (was.current && !openHere().includes(id)) latest.current(); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [id]);
}
