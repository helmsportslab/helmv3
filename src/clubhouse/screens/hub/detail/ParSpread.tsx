/**
 * Scores against par: one bar a round from the par line, the newest at the right in brass, each with its own figure, so
 * the chart needs no scale to read. Under par hangs below the line in green. Decoration to a screen reader, which gets
 * the same facts in the line under it.
 */
import type { CSSProperties } from 'react';
import { plural } from '../../../lib/plural';
import type { ParSpread as Spread } from './model';

const pct = (share: number) => `${Math.round(share * 100)}%`;

export function ParSpread({ spread, coach }: { spread: Spread; coach: boolean }) {
  const { bars, par } = spread;
  const said = bars.map((b) => `${b.tag} ${b.label}`).join(', ');
  return (
    <div className={'ch-hd-spread' + (coach ? '' : ' ch-hd-run__dates')} role="img" aria-label={`The last ${bars.length} full rounds against par, oldest first: ${said}`}>
      <div className="ch-hd-spread__plot" aria-hidden="true" style={{ '--ch-hd-par': pct(par) } as CSSProperties}>
        <span className="ch-hd-spread__axis">
          <span className="ch-hd-spread__col">
            <b>Par</b>
          </span>
        </span>
        {bars.map((b) => (
          <span key={b.id} className={'ch-hd-bar ' + toneOf(b.toPar) + (b.newest ? ' is-newest' : '')} style={{ '--ch-hd-size': pct(b.size) } as CSSProperties}>
            <span className="ch-hd-spread__col">
              <i />
              <b className="ch-num">{b.label}</b>
            </span>
            <em className={coach ? undefined : 'ch-num'}>{b.tag}</em>
          </span>
        ))}
      </div>
    </div>
  );
}

const toneOf = (toPar: number) => (toPar < 0 ? 'is-under' : toPar > 0 ? 'is-over' : 'is-even');

/** What the chart adds up to, and what it covers. */
export function SpreadFigures({ spread }: { spread: Spread }) {
  const n = spread.bars.length;
  return (
    <dl className="ch-hd-figs">
      <div>
        <dt>Average to par</dt>
        <dd className="ch-num">{spread.average}</dd>
      </div>
      <div>
        <dt>Under par</dt>
        <dd className="ch-num">
          {spread.under} <small>of {n}</small>
        </dd>
      </div>
      {spread.greens == null ? null : (
        <div>
          <dt>Greens hit</dt>
          <dd className="ch-num">{spread.greens}%</dd>
        </div>
      )}
    </dl>
  );
}

/** "Last 12 rounds average +2.6, 4 under par": the tile's one line. */
export function spreadLine(spread: Spread): string {
  return `Last ${plural(spread.bars.length, 'full round')} average ${spread.average}, ${spread.under} under par`;
}
