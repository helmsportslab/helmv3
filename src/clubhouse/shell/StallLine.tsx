'use client';

import { RotateCw } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { Button } from '../ui/Button';
import { OFFLINE_LINE, useOfflineRetry } from '../ui/Retry';
import { useRefresh } from '../lib/use-refresh';

/** A route's loading screen, as every `loading.tsx` draws it (base.css fades it in by the same mark). */
export const ROUTE_SKELETON = "main[aria-busy='true'][aria-label^='Loading']";
/** How long a route's loading screen may stand before the page says it is slow. */
export const STALL_LINE_MS = 4_000;
/** And before it offers Try again. The same wait again after a press, before the next press loads the page afresh. */
export const STALL_RETRY_MS = 10_000;

const reloadPage = () => window.location.reload();

/**
 * A stalled load says so (CH-1915): one quiet line under the loading screen after 4 seconds, and Try again under it after
 * 10. Both go the moment the page arrives. The first press asks for the page again inside the app, so nothing else on
 * screen is lost; if the page is still missing 10 seconds later, the next press loads it afresh. The words are a status,
 * so VoiceOver reads them once.
 */
export function StallLine({
  frame,
  routeKey,
  reload = reloadPage,
}: {
  frame: RefObject<HTMLDivElement | null>;
  routeKey: string;
  reload?: () => void;
}) {
  // How long the loading screen has stood, in the steps that change what is shown.
  const [stage, setStage] = useState<'none' | 'slow' | 'stuck'>('none');
  // The press that is still being answered, and whether one already went unanswered.
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);
  const { refresh } = useRefresh();

  useEffect(() => {
    const clear = () => {
      setStage('none');
      setAsking(false);
      setAsked(false);
    };
    clear();
    let since: number | null = null;
    const tick = window.setInterval(() => {
      if (!frame.current?.querySelector(ROUTE_SKELETON)) {
        since = null;
        clear();
        return;
      }
      since ??= performance.now();
      const stood = performance.now() - since;
      setStage(stood >= STALL_RETRY_MS ? 'stuck' : stood >= STALL_LINE_MS ? 'slow' : 'none');
    }, 500);
    return () => window.clearInterval(tick);
  }, [frame, routeKey]);

  useEffect(() => {
    if (!asking) return;
    const free = window.setTimeout(() => setAsking(false), STALL_RETRY_MS);
    return () => window.clearTimeout(free);
  }, [asking]);

  const { retry, offline } = useOfflineRetry(() => {
    if (asked) return reload();
    setAsking(true);
    setAsked(true);
    refresh();
  }, asking);

  if (stage === 'none') return null;
  return (
    <div className="ch-stall" data-ch-code="CH-1915">
      <p role="status">{offline ? OFFLINE_LINE : 'Still loading. This is taking longer than usual.'}</p>
      {stage === 'stuck' && (
        <Button data-ctl="CTL-P001-090" leftIcon={RotateCw} onClick={retry} busy={asking}>
          {asking ? 'Trying again…' : 'Try again'}
        </Button>
      )}
    </div>
  );
}
