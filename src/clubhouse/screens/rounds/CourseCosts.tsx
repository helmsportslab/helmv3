import { ChevronRight } from 'lucide-react';
import { avgToPar, type ChCourseHole } from '../../data/course-page-shape';
import { scoreMix, type ChCourseCosts, type ChScoreMix } from '../../data/course-insights';
import { holeLabel } from '../../data/hole-label';
import { formatFixed } from '../../lib/format';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import { PieceCard } from './PieceCard';

/**
 * Where the shots go (1 Jan 2027): the page's lead. The three holes that cost the most here, what they cost together, how
 * the scores on each fell and the one thing that goes differently there. Each row chooses its hole.
 */

const COUNT = ['No', 'One', 'Two', 'Three'] as const;
const MIX = [
  { key: 'under', one: 'birdie or better', many: 'birdies or better' },
  { key: 'par', one: 'par', many: 'pars' },
  { key: 'bogey', one: 'bogey', many: 'bogeys' },
  { key: 'double', one: 'double or worse', many: 'doubles or worse' },
] as const;

/** "1 birdie or better, 2 pars, 3 bogeys": what fell, in order; a kind that never came is left out. */
export function mixWords(mix: ChScoreMix): string {
  return MIX.filter((m) => mix[m.key] > 0).map((m) => plural(mix[m.key], m.one, m.many)).join(', ');
}

/** One bar cut by how the scores fell. Each part carries its count, so the colour is never the only sign. */
export function MixBar({ mix }: { mix: ChScoreMix }) {
  return (
    <span className="ch-cmix" role="img" aria-label={mixWords(mix)}>
      {MIX.map((m) => mix[m.key] > 0 && (
        <span key={m.key} className={`ch-cmix__p is-${m.key} ch-num`} style={{ flexGrow: mix[m.key] }}>
          {mix[m.key]}
        </span>
      ))}
    </span>
  );
}

/** The bar's key, once for the rows under it. */
export function MixKey() {
  return (
    <ul className="ch-cmix-key" aria-hidden="true">
      {(['Birdie', 'Par', 'Bogey', 'Double'] as const).map((w, i) => (
        <li key={w}>
          <i className={`is-${MIX[i]!.key}`} />
          {w}
        </li>
      ))}
    </ul>
  );
}

export function CourseCosts({ costs: c, holes, selected, onHole }: { costs: ChCourseCosts; holes: readonly ChCourseHole[]; selected: number; onHole: (n: number) => void }) {
  const many = c.holes.length;
  const rest = c.rest.holes ? `The other ${c.rest.holes} together play ${avgToPar(c.rest.total).replace(/^E$/, 'level par')}.` : null;
  return (
    <PieceCard className="ch-cost" rank="lead" flush title="Where the shots go" sub={[c.early ? `Early read, ${plural(c.early, 'play')} a hole or more.` : null, rest].filter(Boolean).join(' ') || undefined}>
      <p className="ch-cost__lead">
        <b className="ch-num">{formatFixed(c.total, 1)}</b>{' '}
        <span>{many === 1 ? 'shots a round over par on one hole' : `shots a round over par on ${COUNT[many]!.toLowerCase()} holes`}</span>
      </p>
      <ol className="ch-cost__rows">
        {c.holes.map((h) => (
          <li key={h.n}>
            <button data-ctl="CTL-P011-280" type="button" className="ch-cost__row" aria-pressed={h.n === selected} onClick={() => onHole(h.n)}>
              <span className={`ch-cost__n ch-num${h.n === selected ? ' ch-br-chosen' : ''}`}>
                <span className="ch-sr-only">Hole</span>{' '}
                {holeLabel(h.n)}
              </span>{' '}
              <span className="ch-cost__w">
                <span className="ch-cost__t">
                  <b className="ch-num">{avgToPar(h.avg)}</b>{' '}
                  <span className="ch-num">{[h.par != null ? `par ${h.par}` : null, h.yards ? `${h.yards} yards` : null, `${h.plays} times`].filter(Boolean).join(', ')}</span>
                </span>{' '}
                <MixBar mix={scoreMix(holes.find((x) => x.n === h.n)?.plays ?? [])} />{' '}
                {h.why && <span className="ch-cost__y ch-num">{h.why}</span>}
              </span>
              <Icon icon={ChevronRight} size={16} />
            </button>
          </li>
        ))}
      </ol>
      <MixKey />
    </PieceCard>
  );
}
