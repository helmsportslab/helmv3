'use client';

import { CircleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Icon } from '../../ui/Icon';
import { haptic } from '../../lib/haptics';
import { friendlyReason, isOffline, useAction, type ActionCopy, type ActionResult, type ServerResult } from '../../lib/use-action';
import { chReport } from '../../lib/track';
import { chSignal } from '../../lib/signal';

/**
 * A save that failed while its pop-up is open (approved design, 30 Dec 2026): the pop-up stays with what was typed, and a
 * strip above its buttons says what didn't happen, what is safe, and to try again. Its own button is the way to try again,
 * so the strip has none. Calendar's copy until helm's shared strip is here; only these two exports are used.
 */
export type ChSaveFailure = { title: string; body: string; code?: string };

/** "Failed to update event" says nothing the title hasn't; a reason a person can act on goes before what is safe. */
function reasonOf(error: string | undefined): string {
  const said = friendlyReason(error);
  if (!said || /^(failed to|something went|unknown)/i.test(said) || /\b(uuid|json|sql|syntax)\b/i.test(said)) return '';
  return said.replace(/[.,]?\s*((and|then|pl\w+) )?(try again|retry)\.?$/i, '.');
}

/**
 * `useAction` for a pop-up's own button. A failure is the strip while the pop-up it was sent from is still open, and the
 * usual toast once that one has closed, even if the same pop-up is open again by then for another event.
 */
export function usePopupSave<A extends unknown[], T>(
  name: string,
  action: (...args: A) => Promise<ServerResult<T>>,
  copy: ActionCopy | ((...args: A) => ActionCopy),
  {
    open,
    refine,
    reopened,
    away,
  }: {
    open: boolean;
    /** `here`: the pop-up this was sent from is still open. */
    refine?: (result: ActionResult<T>, copy: ActionCopy, here: boolean) => ActionCopy;
    /** The pop-up closed as it sent and is being opened again with what was typed (a new event's place on the calendar). */
    reopened?: RefObject<boolean>;
    /** The hint once the pop-up has closed, when its own speaks of what is still in the form. */
    away?: string;
  },
) {
  const [failure, setFailure] = useState<ChSaveFailure | null>(null);
  // Which opening of the pop-up is on the page (0: none), and which one the save was sent from.
  const openings = useRef(0);
  const showing = useRef(0);
  const sentFrom = useRef(0);
  // The pop-up's own button is being pressed (a toast's Try again runs `save.run` on its own).
  const pressed = useRef(false);
  const threw = useRef(false);
  useEffect(() => {
    // Cleared as it opens too: a save that failed while the pop-up was away says so in a toast, never in the next one.
    if (!open || !reopened?.current) setFailure(null);
    if (!open) return;
    showing.current = ++openings.current;
    return () => {
      showing.current = 0;
    };
  }, [open, reopened]);
  const here = () => !!reopened?.current || (showing.current !== 0 && showing.current === sentFrom.current);
  const send = async (...args: A) => {
    // Only here, where it really goes out: a press refused while an earlier save is still unanswered must not make that
    // save's answer this opening's.
    sentFrom.current = pressed.current ? showing.current : 0;
    if (pressed.current) setFailure(null);
    threw.current = false;
    try {
      return await action(...args);
    } catch (err) {
      threw.current = true;
      throw err;
    }
  };
  const save = useAction<A, T>(name, send, copy, (result, was) => {
    const isHere = here();
    const c = refine ? refine(result, was, isHere) : was;
    if (result.success || c.quiet) return c;
    const reason = reasonOf(result.error);
    // The order a plain failure toast keeps: the server's reason, then the hint.
    if (!isHere) return { ...c, hint: c.hint !== was.hint ? c.hint : (friendlyReason(result.error) ?? away ?? c.hint) };
    haptic('error');
    // A throw is reported by `useAction` itself.
    if (!threw.current) chReport(new Error(result.error || 'action failed'), { surface: name.split('.')[0] ?? name, action: name, severity: 'low' });
    const safe = c.hint ?? 'Nothing was changed. Try again.';
    setFailure({ title: c.failed, body: reason && !safe.startsWith(reason) ? `${reason} ${safe}` : safe, code: c.code });
    return { ...c, quiet: true };
  });
  const run = async (...args: A): Promise<ActionResult<T>> => {
    // CH-1903: nothing is sent while offline. Said here, in the pop-up, for the same reason.
    if (!save.pending && showing.current !== 0 && isOffline()) {
      const c = typeof copy === 'function' ? copy(...args) : copy;
      haptic('warning');
      chSignal({ kind: 'action', outcome: 'offline', code: 'CH-1903', act: name });
      setFailure({ title: `${c.failed}: you’re offline`, body: 'Nothing was changed. Reconnect, then try again.', code: 'CH-1903' });
      return { success: false, error: 'offline' };
    }
    pressed.current = true;
    const out = save.run(...args);
    pressed.current = false;
    return out;
  };
  return { run, pending: save.pending, failure, setFailure, here };
}

/** The strip itself: first in the pop-up's footer. */
export function SaveFailed({ failure }: { failure: ChSaveFailure | null | undefined }) {
  if (!failure) return null;
  return (
    <div className="ch-ed-fail" role="alert" data-ch-code={failure.code}>
      <Icon icon={CircleAlert} size={18} />
      <div>
        <b>{failure.title}</b>
        <p>{failure.body}</p>
      </div>
    </div>
  );
}
