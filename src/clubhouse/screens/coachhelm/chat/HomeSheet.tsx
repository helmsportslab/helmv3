'use client';

import { Check, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChAskData, ChAskFinding } from '../../../data/coachhelm-chat-shape';
import { pulseGapsLabel } from '../../../data/coachhelm-shape';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { AskDigestCard, fillAsk } from './DigestCard';
import { findingFigure, findingTone, setupRows, stepsLeft, worthLabel, type ChAskHomeLine } from './home-a';
import { AllowanceMeter } from './parts/Allowance';

/** The sheet's width on a desk; the home centres it under the box. */
export const SHEET_WIDTH = 560;

/** Frames to wait for the sheet to finish closing before its question goes into the box. */
const CLOSE_FRAMES = 120;

/** The sheet closes first (the box is behind a modal until then, and closing hands the focus back to the line), then the question goes in. */
function fillOnceClosed(question: string) {
  let left = CLOSE_FRAMES;
  const wait = () => {
    if (left-- > 0 && document.querySelector('dialog.ch-ak-line[open]')) window.requestAnimationFrame(wait);
    else window.requestAnimationFrame(() => fillAsk(question));
  };
  window.requestAnimationFrame(wait);
}

/**
 * What the home's one line opens (RD-010, "The sheet"): everything the home used to lay out on the page. A coach's findings with
 * the newest digest first, or the first-time setup steps; a player's focus and the week's Ask. Picking anything closes it.
 */
export function HomeSheet({ open, onClose, data, opens, onAsk, outCard }: { open: boolean; onClose: () => void; data: ChAskData; opens: NonNullable<ChAskHomeLine['opens']>; onAsk: (text: string) => void; /** A player out of this week's Ask: the card that says so, with Request more. */ outCard?: ReactNode }) {
  const player = data.role === 'player';
  const ask = (text: string) => {
    onClose();
    onAsk(text);
  };
  const findings = player ? [] : (data.pulse?.findings ?? []).slice(0, 3);
  const focus = player ? (data.focus ?? []) : [];
  const rows = opens === 'setup' ? setupRows(data.setup) : [];
  const done = rows.filter((r) => r.done).length;
  const asOf = opens === 'findings' ? data.pulse?.asOfLabel : null;
  const title =
    opens === 'setup'
      ? `Hi ${data.firstName ?? 'Coach'}, I’m CoachHelm.`
      : opens === 'focus'
        ? focus.length > 0
          ? 'Your focus'
          : 'Ask this week'
        : opens === 'findings'
          ? worthLabel(findings.length)
          : data.digest?.eventKind === 'qualifier'
            ? 'Qualifier digest'
            : 'Tournament digest';

  return (
    <Modal open={open} onClose={onClose} title={title} width={SHEET_WIDTH} className="ch-ak-line" action={asOf ? <small className="ch-ak-line__asof">as of {asOf}</small> : undefined}>
      {(opens === 'findings' || opens === 'digest') && (
        <>
          {data.digest && (
            <AskDigestCard
              digest={data.digest}
              show={3}
              onPick={(q) => {
                onClose();
                fillOnceClosed(q);
              }}
            />
          )}
          {findings.length > 0 && (
            <div className="ch-aka-cards">
              <ul aria-label={worthLabel(findings.length)}>
                {findings.map((f) => (
                  <Finding key={f.id} finding={f} onAsk={ask} />
                ))}
              </ul>
              <Gaps data={data} />
            </div>
          )}
          {!data.noRounds && data.pulse?.coverage && <p className="ch-aka-home__cover">{data.pulse.coverage}</p>}
        </>
      )}

      {opens === 'setup' && (
        <section className="ch-aka-setup" aria-label="Get CoachHelm ready" data-ch-code="CH-13322">
          <p>I read every round, shot and practice your team logs. {stepsLeft(rows)}</p>
          <div className="ch-aka-setup__meter" role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={done} aria-valuetext={`${done} of ${rows.length} done`}>
            <i style={{ inlineSize: `${(done / rows.length) * 100}%` }} />
          </div>
          <ul>
            {rows.map((r) => (
              <li key={r.id} data-done={r.done || undefined}>
                <span className="ch-aka-setup__tick" aria-hidden="true">
                  {r.done && <Icon icon={Check} size={14} />}
                </span>
                <span className="ch-aka-setup__t">
                  <b>
                    {r.title}
                    {r.done && <span className="ch-sr-only"> (done)</span>}
                  </b>
                  <small>{r.sub}</small>
                </span>
                {r.href && r.action && (
                  <Link data-ctl="CTL-P013-316" className={'ch-aka-setup__go' + (r.id === 'round' ? ' is-primary' : '')} href={r.href} aria-label={`${r.action}: ${r.title}`}>
                    {r.action}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {opens === 'focus' && (
        <>
          {outCard}
          {focus.length > 0 && (
            <div className="ch-aka-cards is-focus">
              <ul aria-label="Your focus">
                {focus.map((l) => (
                  <li key={l.text}>
                    <button data-ctl="CTL-P013-346" type="button" data-ch-ask-source="" data-ch-code="CH-13721" disabled={!l.ask || !!outCard} onClick={() => l.ask && ask(l.ask)}>
                      {/* A focus area with no outcome yet has no dot, so nothing on the row claims a direction. */}
                      {l.trend && <i className="ch-aka-cards__dot" data-tone={l.trend === 'up' ? 'gain' : 'loss'} aria-hidden="true" />}
                      <span className="ch-aka-cards__t">
                        <b>{l.text}</b>
                      </span>
                      {l.ask && !outCard && <Icon icon={ChevronRight} size={16} />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* Out, the card says it and when it comes back; the meter would say it twice. */}
          {data.allowance && !outCard && <AllowanceMeter bucket={data.allowance} />}
          <p className="ch-aka-home__cover">I read your rounds and shots. Only you and your coaches see this.</p>
        </>
      )}
    </Modal>
  );
}

function Finding({ finding: f, onAsk }: { finding: ChAskFinding; onAsk: (text: string) => void }) {
  const figure = findingFigure(f.headline);
  return (
    <li>
      <button data-ctl="CTL-P013-326" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => onAsk(f.ask ?? `${f.headline}. What’s behind it, and what should I do?`)}>
        <span className="ch-aka-cards__fig ch-num" data-tone={findingTone(f.tone)}>
          {figure ? <b>{figure}</b> : <i aria-hidden="true" />}
          <small>{f.category}</small>
        </span>
        <span className="ch-aka-cards__t">
          <b>{f.headline}</b>
          {/* The dot between two players stays with the one before it, so no line starts with a dot. */}
          {f.evidence && <small>{f.evidence.replaceAll(' · ', '\u00a0· ')}</small>}
        </span>
        <Icon icon={ChevronRight} size={16} />
      </button>
    </li>
  );
}

/** Part of the pulse did not read: said under what was found, so a short list never reads as the whole of it. */
function Gaps({ data }: { data: ChAskData }) {
  const missing = data.pulse?.missing;
  return missing?.length ? <p className="ch-aka-cards__gap">{pulseGapsLabel(missing)} didn’t load, so there may be more.</p> : null;
}
