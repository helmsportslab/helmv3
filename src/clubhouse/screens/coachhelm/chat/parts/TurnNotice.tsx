'use client';

import { useEffect, useRef } from 'react';
import { RotateCw } from 'lucide-react';
import type { ChatErrorNotice } from '../../../../data/coachhelm-chat-error';
import { Button } from '../../../../ui/Button';
import { OFFLINE_LINE } from '../../../../ui/Retry';
import { saysNothingHappened } from './said-nothing';
import { useAskLook } from '../look';
import { bringIntoView } from '../thread-place';

/**
 * What ended the turn early: the coach's Stop, or a failure with its sentence and the one thing to offer. `restored`: it ended on an
 * earlier visit. `note`: how that turn says it ended, when nothing above says it yet.
 */
export type TurnEnd = { kind: 'stopped'; restored?: boolean; note?: string | null } | { kind: 'failed'; notice: ChatErrorNotice };

/**
 * The turn notice (SPEC Moment 10): the last thing in the turn that failed or was stopped. What arrived stays above it; the way
 * to recover is here, inside the thing that failed. Amber, never red (red means an error, MOTION-AND-VISUAL 4.7). "Nothing was
 * changed." is said only when it is true of this turn.
 */
export function TurnNotice({ end, offline, changed, onRetry, onNewChat }: { end: TurnEnd; offline: boolean; changed: { changedNothing: boolean; unconfirmedWrite: boolean }; onRetry: () => void; onNewChat: () => void }) {
  const failed = end.kind === 'failed';
  // Option A puts the way on underneath, as two large keys: Try again, then a fresh chat.
  const lookA = useAskLook() === 'a' && failed;
  // A turn that was cut off on an earlier visit says so itself (its own note, above): this line says what to do about it.
  const message = failed ? end.notice.message : end.restored ? (end.note ?? 'Ask it again for the whole answer.') : 'Stopped.';
  // Silent: the notice is drawn when a turn ends (or is restored), not by a write the coach made (Article XX).
  const recovery = failed ? end.notice.recovery : 'retry';
  const offlineRetry = offline && recovery === 'retry';
  // The coach pressed Stop, and this is what came of it: a coach who is at the end of the words sees all of it, with Try again. One who
  // is reading further up is left there, and so is everyone when a turn ends by itself.
  const row = useRef<HTMLDivElement>(null);
  const pressed = end.kind === 'stopped' && !end.restored;
  useEffect(() => {
    const at = pressed ? row.current?.getBoundingClientRect() : null;
    if (at && at.bottom > 0 && at.top < window.innerHeight) bringIntoView(row.current);
  }, [pressed]);
  return (
    <div ref={row} className={'ch-ak-notice' + (failed ? ' is-failed' : ' is-stopped') + (lookA ? ' is-keys' : '')} role={failed ? 'alert' : 'status'} data-ch-code="CH-13251">
      {failed && (
        <span className="mk" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="9" cy="9" r="7" />
            <path d="M6 9h6" />
          </svg>
        </span>
      )}
      <div className="tx">
        <p className="t">{offline && failed ? 'You’re offline. What arrived is above.' : message}</p>
        {changed.changedNothing && !(end.kind === 'stopped' && end.restored) && !saysNothingHappened(message) && <p className="s">{failed ? 'Nothing was changed.' : 'Nothing was saved.'}</p>}
        {changed.unconfirmedWrite && <p className="s">You confirmed an action in this answer. Check whether it was created before you ask again.</p>}
        {offlineRetry && (
          <p className="s" data-ch-code="CH-1905">
            {OFFLINE_LINE}
          </p>
        )}
      </div>
      {lookA && recovery !== 'none' ? (
        <div className="keys">
          {recovery === 'retry' && (
            <Button data-ctl="CTL-P013-110" size="md" variant="primary" leftIcon={RotateCw} disabled={offlineRetry} onClick={onRetry} data={{ 'data-ch-ask-retry': '' }}>
              Try again
            </Button>
          )}
          <Button data-ctl="CTL-P013-111" size="md" variant="secondary" onClick={onNewChat}>
            {recovery === 'new-chat' ? 'Start a new chat' : 'New chat'}
          </Button>
        </div>
      ) : (
        <>
          {recovery === 'retry' && (
            <Button data-ctl="CTL-P013-336" size="sm" variant="secondary" leftIcon={RotateCw} disabled={offlineRetry} onClick={onRetry} data={{ 'data-ch-ask-retry': '' }}>
              Try again
            </Button>
          )}
          {recovery === 'new-chat' && (
            <Button data-ctl="CTL-P013-337" size="sm" variant="secondary" onClick={onNewChat}>
              Start a new chat
            </Button>
          )}
        </>
      )}
    </div>
  );
}
