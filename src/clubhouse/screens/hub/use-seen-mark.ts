'use client';

import { useEffect, useRef, useState } from 'react';
import { chReport } from '../../lib/track';
import { normalise, type ServerResult } from '../../lib/use-action';

/** How long a mark that failed waits before its one try on its own. */
const TRY_AGAIN_MS = 5_000;

/**
 * Tells the server what this player has on screen, so their badge clears. `upTo` is what is showing ('' for nothing); a mark is
 * sent once for it, and again only for a later one. One that fails is tried once more on its own while the tab stays open, and
 * then each time the tab is opened, because the ref no longer holds it. The badge is left as it was until a mark lands.
 */
export function useSeenMark(upTo: string, mark: ((upTo: string) => Promise<ServerResult>) | undefined, landed: () => void, at: { surface: string; action: string }) {
  const sent = useRef('');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!upTo || upTo <= sent.current || !mark) return;
    const before = sent.current;
    sent.current = upTo;
    let open = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const failed = (err: unknown) => {
      chReport(err, { ...at, severity: 'low' });
      if (sent.current === upTo) sent.current = before;
      if (open && tries === 0) timer = setTimeout(() => setTries(1), TRY_AGAIN_MS);
    };
    void mark(upTo)
      .then((res) => {
        const seen = normalise(res);
        if (seen.success) landed();
        else failed(new Error(seen.error || 'seen mark failed'));
      })
      .catch(failed);
    return () => {
      open = false;
      clearTimeout(timer);
    };
    // `landed` and `at` belong to the render that sent the mark; only what is showing sends one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upTo, mark, tries]);
}
