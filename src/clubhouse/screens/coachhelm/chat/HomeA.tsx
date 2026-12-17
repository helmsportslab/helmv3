'use client';

import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { ChAskData } from '../../../data/coachhelm-chat-shape';
import { haptic } from '../../../lib/haptics';
import { ListSheet } from '../../../ui/FormSheet';
import { Icon } from '../../../ui/Icon';
import { CoachMark } from './CoachMark';
import { AskDigestCard } from './DigestCard';
import { FIRST_TIME_STARTERS, findingFigure, findingTone, movedLabel, setupRows } from './home-a';
import { zoneHour } from './Home';
import { getGreeting, timeOfDayForHour } from '@/lib/utils/time-of-day';

const TAG: Record<ChAskData['suggestions'][number]['id'], string> = { brief: 'Team', strokes: 'Strokes gained', trending: 'Season', week: 'Practice plan' };

/**
 * CoachHelm Ask option A's home on the phone (docs/clubhouse/coachhelm-ask SPEC "Home", STATES `home`, `sheet` and `first`; BUILD step 2).
 * The mark and the greeting sit in the middle of the page; "N things moved since Monday" opens the Since Monday sheet, whose lines each
 * ask about themselves; the starters are a row of cards over the composer the screen pins. A team with players and no round yet gets the
 * first-time card instead: what is set up, what is left, and starters that need no stats. On a desk (step 10) the composer is
 * centered under the greeting, Since Monday is three cards in a row, and the starters sit under them.
 */
export function AskHomeA({ data, onAsk, heroComposer }: { data: ChAskData; onAsk: (text: string) => void; heroComposer?: ReactNode }) {
  // On a desk the composer sits in the page, and Since Monday is three cards in a row instead of a pill that opens a sheet.
  const desk = heroComposer !== undefined;
  const [sheet, setSheet] = useState(false);
  const findings = data.noRounds ? [] : (data.pulse?.findings ?? []).slice(0, 3);
  const name = data.firstName ?? 'Coach';
  const greeting = getGreeting(timeOfDayForHour(zoneHour(data.nowIso, data.timezone)));
  const rows = data.noRounds ? setupRows(data.setup) : [];
  const done = rows.filter((r) => r.done).length;
  const starters = data.noRounds ? FIRST_TIME_STARTERS : data.suggestions.slice(0, 4).map((s) => ({ id: s.id, text: s.text, tag: TAG[s.id] }));
  const askFinding = (f: (typeof findings)[number]) => {
    setSheet(false);
    onAsk(f.ask ?? `${f.headline}. What’s behind it, and what should I do?`);
  };

  return (
    <div className={'ch-aka-home' + (desk ? ' is-desk' : '')} data-ch="ask-home">
      <div className="ch-aka-home__hi">
        <span className="ch-aka-home__mark" aria-hidden="true">
          <CoachMark size={46} />
        </span>
        {data.noRounds ? (
          <>
            <h2>Hi {name}, I’m CoachHelm.</h2>
            <p>I read every round, shot and practice your team logs. Two steps and I can start.</p>
          </>
        ) : (
          <h2>
            {greeting}, {name}. What should we look at?
          </h2>
        )}
        {!desk && findings.length > 0 && (
          <button
            data-ctl="CTL-P013-315"
            type="button"
            className="ch-aka-moved"
            aria-haspopup="dialog"
            aria-expanded={sheet}
            onClick={() => {
              haptic('select');
              setSheet(true);
            }}
          >
            <span className="ch-aka-moved__dots" aria-hidden="true">
              {findings.map((f) => (
                <i key={f.id} data-tone={findingTone(f.tone)} />
              ))}
            </span>
            <span>{movedLabel(findings.length)}</span>
            <Icon icon={ChevronDown} size={16} />
          </button>
        )}
      </div>

      {desk && heroComposer}

      {desk && findings.length > 0 && (
        <section className="ch-aka-cards" aria-label="Since Monday">
          <h3>{movedLabel(findings.length)}</h3>
          <ul>
            {findings.map((f) => {
              const figure = findingFigure(f.headline);
              return (
                <li key={f.id}>
                  <button data-ctl="CTL-P013-326" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => askFinding(f)}>
                    <span className="ch-aka-cards__fig ch-num" data-tone={findingTone(f.tone)}>
                      {figure ? <b>{figure}</b> : <i aria-hidden="true" />}
                      <small>{f.category}</small>
                    </span>
                    <span className="ch-aka-cards__t">{f.headline}</span>
                    {f.evidence && <small>{f.evidence}</small>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {rows.length > 0 && (
        <section className="ch-aka-setup" aria-label="Get CoachHelm ready">
          <div
            className="ch-aka-setup__meter"
            role="progressbar"
            aria-label="Setup"
            aria-valuemin={0}
            aria-valuemax={rows.length}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${rows.length} done`}
          >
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

      {data.digest && <AskDigestCard digest={data.digest} />}

      {starters.length > 0 && (
        <ul className={'ch-aka-starters' + (desk ? ' is-desk' : '')} aria-label="Questions to start with">
          {starters.map((s) => (
            <li key={s.id}>
              <button data-ctl="CTL-P013-317" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => onAsk(s.text)}>
                <b>{s.text}</b>
                <small>{s.tag}</small>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ListSheet open={sheet} onClose={() => setSheet(false)} title="Since Monday" subtitle="Tap one and I’ll dig in." code="CH-13721">
        <ul className="ch-aka-since">
          {findings.map((f) => {
            const figure = findingFigure(f.headline);
            const tone = findingTone(f.tone);
            return (
              <li key={f.id}>
                <button data-ctl="CTL-P013-318" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => askFinding(f)}>
                  <span className="ch-aka-since__fig ch-num" data-tone={tone}>
                    {figure ? <b>{figure}</b> : <i aria-hidden="true" />}
                    <small>{f.category}</small>
                  </span>
                  <span className="ch-aka-since__t">
                    <b>{f.headline}</b>
                    {f.evidence && <small>{f.evidence}</small>}
                  </span>
                  <Icon icon={ChevronRight} size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      </ListSheet>
    </div>
  );
}
