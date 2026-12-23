import { NoData } from '../../ui/NoData';
import { markOf, scorecardStripLabel, total, type StripHole } from './ScorecardStrip';

const blank = (from: number): StripHole[] =>
  Array.from({ length: 9 }, (_, i) => ({
    n: from + i,
    par: null,
    score: null,
  }));
const parSum = (nine: readonly StripHole[]) => (nine.every((h) => h.par != null) ? nine.reduce((s, h) => s + (h.par as number), 0) : null);

/**
 * The round as the paper card reads it: hole, par and score in columns, a circle round every birdie and a square round every bogey,
 * Out and In at the end of each nine. One image to a screen reader, which hears the totals and the counts, never 54 cells.
 */
export function Scorecard({ holes }: { holes: readonly StripHole[] | null }) {
  const all = holes ?? [...blank(1), ...blank(10)];
  const nines = [all.filter((h) => h.n <= 9), all.filter((h) => h.n > 9)].filter((n) => n.length > 0);
  return (
    <div className={'ch-h-card' + (holes ? '' : ' is-empty')} role="img" aria-label={scorecardStripLabel(holes)}>
      {nines.map((nine) => (
        <div key={nine[0]!.n} className="ch-h-card__nine ch-num" role="presentation">
          <div className="ch-h-card__r is-hole">
            {nine.map((h) => (
              <span key={h.n}>{h.n}</span>
            ))}
            <span>{nine[0]!.n <= 9 ? 'Out' : 'In'}</span>
          </div>
          <div className="ch-h-card__r is-par">
            {nine.map((h) => (
              <span key={h.n}>{h.par ?? ''}</span>
            ))}
            <span>{parSum(nine) ?? ''}</span>
          </div>
          <div className="ch-h-card__r is-score">
            {nine.map((h) => (
              <span key={h.n}>
                <i data-mark={markOf(h)}>{h.score ?? ''}</i>
              </span>
            ))}
            <b>{total(nine) ?? (holes ? <NoData /> : '')}</b>
          </div>
        </div>
      ))}
    </div>
  );
}
