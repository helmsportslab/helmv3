'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { readRows, type AskTurnRead } from '../../../../data/coachhelm-chat-thread';
import { plural } from '../../../../lib/plural';
import { Icon } from '../../../../ui/Icon';

/** Rows drawn before the rest fold behind one key: a long answer's sources never push its next steps off the screen. */
const SHOWN = 3;

/** The one fact a row carries beside its name: its sample ("8 rounds"), else its window; what it says when it brought nothing back. */
function metaOf(read: AskTurnRead): string | null {
  if (read.envelope.coverage === 'unavailable') return 'Didn’t come back';
  if (read.envelope.coverage === 'empty') return 'Nothing recorded';
  return readRows(read).find((r) => r.label !== 'Read' && r.label !== 'Computed')?.value ?? null;
}

/**
 * Ask option A's answer foot (SPEC "Conversation"): what the answer rests on, then the answer's own keys (thumbs and copy).
 *
 * Every read is one row: the numeral its marker has in the sentences, its name, its sample, and a tap that opens its figures
 * in the evidence sheet or panel. Under an answer this is where the rest of the evidence lives, one tap away, instead of a
 * card for each read. A computed answer has no markers in its sentences, so its rows say "Worked out from" and carry none.
 */
export function AnswerFootA({ reads, onOpen, openRef = null, action }: { reads: AskTurnRead[]; /** Opens one read in the evidence sheet or panel. */ onOpen?: (ref: string, label: string) => void; openRef?: string | null; /** Thumbs and copy. */ action?: ReactNode }) {
  const [all, setAll] = useState(false);
  if (reads.length === 0 && !action) return null;
  const computed = reads.length > 0 && reads.every((r) => r.via === 'code');
  // One row is never folded alone: the key that hides it would take its place.
  const shown = all || reads.length <= SHOWN + 1 ? reads : reads.slice(0, SHOWN);
  const more = reads.length - shown.length;
  return (
    <footer className="ch-aka-foot">
      {reads.length > 0 && (
        <section className="ch-aka-src" aria-label={computed ? 'Worked out from' : 'Sources'}>
          <h3>{computed ? 'Worked out from' : `From ${plural(reads.length, 'read')}`}</h3>
          <ul>
            {shown.map((r, i) => {
              const meta = metaOf(r);
              const inner = (
                <>
                  {!computed && <span className="n ch-num">{i + 1}</span>}
                  <span className="t">{r.name}</span>
                  {meta && <span className="m ch-num">{meta}</span>}
                </>
              );
              return (
                <li key={r.ref}>
                  {onOpen ? (
                    <button data-ctl="CTL-P013-319" type="button" className={'ch-aka-src__open' + (openRef === r.ref ? ' is-on' : '')} aria-pressed={openRef === r.ref} data-ch-press="" onClick={() => onOpen(r.ref, r.name)}>
                      {inner}
                      <Icon icon={ChevronRight} size={16} />
                    </button>
                  ) : (
                    <span className="ch-aka-src__open is-still">{inner}</span>
                  )}
                </li>
              );
            })}
            {more > 0 && (
              <li>
                <button data-ctl="CTL-P013-341" type="button" className="ch-aka-src__open is-more" aria-label={`Show ${more} more reads`} data-ch-press="" onClick={() => setAll(true)}>
                  <span className="t">{more} more</span>
                  <Icon icon={ChevronDown} size={16} />
                </button>
              </li>
            )}
          </ul>
        </section>
      )}
      {action && <div className="ch-aka-acts">{action}</div>}
    </footer>
  );
}
