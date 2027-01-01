import { dateShares } from '../../lib/chart';
import { formatFixed } from '../../lib/format';
import { halvesChange, halvesTone } from '../../lib/stats-signal';
import { shortDate } from './format';

/**
 * A player's scores, newest at the right and a lower score higher up, as the rows' dots are. The plot names what it holds: their average
 * as a rule with its figure, the low round on the shared brass point (`Spark` has no average, dates or scores, so the plot is ours) with its score, the latest round's score, and the first and last dates. The words
 * are text over the drawing, so they keep their size at any width. Still on first paint.
 */
export function RosterTrend({ name, scores, dates }: { name: string; scores: readonly number[]; dates?: readonly string[] }) {
  if (scores.length < 2) return null;
  const dated = dates?.length === scores.length ? dates : undefined;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const low = Math.min(...scores);
  const high = Math.max(...scores);
  const last = scores.length - 1;
  // The latest of the rounds level at the low.
  const lowAt = scores.lastIndexOf(low);
  // Never drawn on less than four strokes, so a steady player reads as steady.
  const pad = Math.max(0, (4 - (high - low)) / 2);
  const top = low - pad;
  const span = high + pad - top;
  const share = dateShares(dated ?? scores.map(() => null));
  const x = (i: number) => Math.round(share[i]! * 1000) / 10;
  const y = (v: number) => Math.round(((v - top) / span) * 1000) / 10;
  const line = scores.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)} ${y(v)}`).join(' ');
  const end = (i: number) => (x(i) > 80 ? ' is-end' : x(i) < 20 ? ' is-start' : '');
  // Green or amber only for a change the rounds support, as the row's words are; steady is ink.
  const tone = halvesTone(halvesChange([...scores]), true);
  const label = `${name}, last ${scores.length} rounds, oldest first: ${scores.join(', ')}. Average ${formatFixed(mean)}, low ${low}.`;
  return (
    <div className={'ch-rs-trend ' + tone} role="img" aria-label={label}>
      <div className="ch-rs-trend__p" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path className="ch-rs-trend__ar" d={`${line} L100 100 L0 100 Z`} />
          <path className="ch-rs-trend__ln" d={line} />
        </svg>
        <span className="ch-rs-trend__m" style={{ top: `${y(mean)}%` }} />
        {scores.map((v, i) => (
          <i key={i} className={i === lowAt ? 'ch-br-pt ch-br-pt--key' : undefined} style={{ left: `${x(i)}%`, top: `${y(v)}%` }} />
        ))}
        <b className={'is-low ch-num' + end(lowAt)} style={{ left: `${x(lowAt)}%`, top: `${y(low)}%` }}>
          Low {low}
        </b>
        {lowAt !== last && (
          <b className={'ch-num' + end(last) + (scores[last]! > scores[last - 1]! ? ' is-under' : '')} style={{ left: `${x(last)}%`, top: `${y(scores[last]!)}%` }}>
            {scores[last]}
          </b>
        )}
      </div>
      <div className="ch-rs-trend__x ch-num" aria-hidden="true">
        <span>{dated ? shortDate(dated[0]!) : 'Oldest'}</span>
        <span className="ch-rs-trend__k">
          <i /> {scores.length}-round average {formatFixed(mean)}
        </span>
        <span>{dated ? shortDate(dated[last]!) : 'Latest'}</span>
      </div>
      <p className="ch-rs-trend__n" aria-hidden="true">
        Counting rounds. A lower score sits higher.
      </p>
    </div>
  );
}
