'use client';

import type { ReactNode } from 'react';
import type { AskTurnRead } from '../../../../data/coachhelm-chat-thread';

/**
 * Ask option A's answer foot (SPEC "Conversation": the actions row). One line names what the answer read, each name opening
 * that read; under it, the answer's own keys (thumbs and copy) as round buttons. It replaces the numbered source rows the
 * other looks hang under an answer: in option A each card already carries its own sample line.
 */
export function AnswerFootA({ reads, onOpen, openRef = null, action }: { reads: AskTurnRead[]; /** Opens one read in the evidence sheet or panel. */ onOpen?: (ref: string, label: string) => void; openRef?: string | null; /** Thumbs and copy. */ action?: ReactNode }) {
  if (reads.length === 0 && !action) return null;
  const computed = reads.length > 0 && reads.every((r) => r.via === 'code');
  return (
    <footer className="ch-aka-foot">
      {reads.length > 0 && (
        <p className="ch-aka-src">
          <span>{computed ? 'Worked out from' : 'From'}</span>{' '}
          {reads.map((r, i) => (
            <span key={r.ref} className="ch-aka-src__item">
              {i > 0 && <span aria-hidden="true"> · </span>}
              {onOpen ? (
                <button data-ctl="CTL-P013-319" type="button" className={'ch-aka-src__open' + (openRef === r.ref ? ' is-on' : '')} aria-pressed={openRef === r.ref} data-ch-press="" onClick={() => onOpen(r.ref, r.name)}>
                  {r.name}
                </button>
              ) : (
                <b>{r.name}</b>
              )}
            </span>
          ))}
        </p>
      )}
      {action && <div className="ch-aka-acts">{action}</div>}
    </footer>
  );
}
