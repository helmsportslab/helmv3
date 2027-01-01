'use client';

import Link from 'next/link';
import type { CSSProperties } from 'react';
import { shortDate } from '../../data/course-page-shape';
import type { ChCourseScores } from '../../data/course-insights';
import { formatFixed, formatToPar } from '../../lib/format';
import { plural } from '../../lib/plural';
import { useChPhone } from '../../lib/use-phone';
import { SwapFade } from './course-motion';
import { PieceCard } from './PieceCard';

/**
 * Every score here over time (1 Jan 2027), the better ones higher up, over a line for the average. The best is brass. Each
 * point opens its round. Under it, what the three best rounds had that the others didn't.
 */

/** As many points as leave each a finger's width. */
const SHOWN = { phone: 6, desk: 10 } as const;
/** Clear of the plot's top and foot, for a score over its point. */
const PAD = { top: 16, foot: 16 } as const;

const HAD = {
  fairways: { label: 'Fairways', words: (v: number) => `${formatFixed(v, 0)}%` },
  greens: { label: 'Greens', words: (v: number) => `${formatFixed(v, 0)}%` },
  putts: { label: 'Putts', words: (v: number) => formatFixed(v, 1) },
} as const;

/** "The last 4 average 73.5, the 4 before 77.8. Better than before.", never more than the change can carry. */
function changeWords(c: NonNullable<ChCourseScores['change']>): string {
  const lead = `The last ${c.each} average ${formatFixed(c.newer, 1)}, the first ${c.each} ${formatFixed(c.older, 1)}.`;
  return `${lead} ${c.tone === 'is-gain' ? 'Clearly better.' : c.tone === 'is-loss' ? 'Clearly higher.' : 'Not a clear change yet.'}`;
}

/** Two to four whole scores to read the plot by. */
function ticksOf(lo: number, hi: number): number[] {
  const step = [1, 2, 3, 5, 10, 20].find((s) => (hi - lo) / s <= 4.5) ?? 50;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

export function CourseScores({ scores: s }: { scores: ChCourseScores }) {
  const phone = useChPhone();
  const most = phone ? SHOWN.phone : SHOWN.desk;
  const best = s.rounds.find((r) => r.id === s.bestId)!;
  const newest = s.rounds.slice(-most);
  // The best always stands on the chart: an older one takes the first place, apart from the line.
  const apart = !newest.includes(best);
  const shown = apart ? [best, ...newest.slice(1)] : newest;
  const line = apart ? shown.slice(1) : shown;
  const cut = s.rounds.length > shown.length;
  const vals = shown.map((r) => r.score);
  const lo = Math.min(...vals, Math.floor(s.avg));
  const hi = Math.max(...vals, Math.ceil(s.avg), lo + 2);
  const y = (v: number) => PAD.top + ((v - lo) / (hi - lo)) * (100 - PAD.top - PAD.foot);
  const x = (i: number) => ((i + 0.5) / shown.length) * 100;
  /** Lower than each round beside it: its score is drawn under the point. */
  const low = (i: number) => !(apart && i === 0) && [i - 1, i + 1].every((j) => !shown[j] || shown[j]!.score < shown[i]!.score);
  const practice = shown.some((r) => r.practice) && shown.some((r) => !r.practice);
  return (
    <PieceCard className="ch-cscore" title="Scores here" sub={`${s.change ? changeWords(s.change) : `An average of ${formatFixed(s.avg, 1)} over ${plural(s.rounds.length, 'round')}.`}`}>
      <SwapFade className="ch-cscore__c" swap={shown.map((r) => r.id).join()}>
        <div className="ch-cscore__ax ch-num" aria-hidden="true">
          {ticksOf(lo, hi).map((t) => (
            <span key={t} style={{ top: `${y(t)}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="ch-cscore__p">
          {ticksOf(lo, hi).map((t) => (
            <i key={t} className="ch-cscore__g" style={{ top: `${y(t)}%` }} aria-hidden="true" />
          ))}
          <i className="ch-cscore__avg" style={{ top: `${y(s.avg)}%` }} aria-hidden="true" />
          <svg className="ch-cscore__l" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={line.map((r) => `${x(shown.indexOf(r))},${y(r.score)}`).join(' ')} />
          </svg>
          <ol className="ch-cscore__rs">
            {shown.map((r, i) => (
              <li key={r.id}>
                <Link data-ctl="CTL-P011-281" prefetch={false} className={`ch-cscore__r${r.id === s.bestId ? ' is-best' : ''}${r.practice ? ' is-practice' : ''}${low(i) ? ' is-low' : ''}`} href={`/golf/dashboard/rounds/${r.id}`} style={{ '--ch-cs-y': `${y(r.score)}%` } as CSSProperties}>
                  <i aria-hidden="true" />
                  <b className="ch-num">{r.score}</b> <span className="ch-num">{shortDate(r.date)}</span>
                  <span className="ch-sr-only">{`${r.toPar == null ? '' : `, ${formatToPar(r.toPar)}`}${r.id === s.bestId ? ', the best here' : ''}${r.practice ? ', practice' : ''}. Open the round`}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </SwapFade>
      <ul className="ch-cscore__key">
        <li>
          <i className="is-best" aria-hidden="true" />
          Best, {best.score}
        </li>
        <li>
          <i className="is-avg" aria-hidden="true" />
          Average, {formatFixed(s.avg, 1)}
        </li>
        {practice && (
          <li>
            <i className="is-practice" aria-hidden="true" />
            Practice
          </li>
        )}
        {cut && <li>{`${apart ? `The best and the last ${line.length}` : `Last ${line.length}`} of ${s.rounds.length}`}</li>}
      </ul>
      {s.had && (
        <section className="ch-chad" aria-labelledby="ch-chad-h">
          <h3 id="ch-chad-h">What the best three had</h3>
          <dl>
            {s.had.rows.map((r) => {
              const w = HAD[r.key];
              // Percentages stand on their own 0 to 100; putts on the longer of the two, so neither is a cut axis.
              const of = r.of ?? Math.max(r.best, r.rest);
              return (
                <div key={r.key} className="ch-chad__r">
                  <dt>{w.label}</dt>
                  <dd>
                    <span className="ch-chad__b" aria-hidden="true">
                      <i className="is-best" style={{ transform: `scaleX(${r.best / of})` }} />
                      <i className="is-rest" style={{ transform: `scaleX(${r.rest / of})` }} />
                    </span>{' '}
                    <span className="ch-chad__v ch-num">
                      <b>{w.words(r.best)}</b>{' '}
                      <span>
                        <span className="ch-sr-only">against</span>{' '}
                        {w.words(r.rest)}
                      </span>
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
          <ul className="ch-cscore__key">
            <li>
              <i className="is-bar" aria-hidden="true" />
              Best three rounds
            </li>
            <li>
              <i className="is-rest" aria-hidden="true" />
              {`The other ${s.had.others}`}
            </li>
          </ul>
        </section>
      )}
    </PieceCard>
  );
}
