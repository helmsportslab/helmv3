import type { CSSProperties } from 'react';
import { ChevronRight } from 'lucide-react';
import type { ChCourseHistory } from '../../data/course-page-shape';
import { Icon } from '../../ui/Icon';
import { PieceCard } from './PieceCard';

/**
 * P-7 4.2.5: how the course plays for the player against their other courses, in one sentence, then the rows that pass
 * their floors (nines, pars, the costly and the best stretch, qualifiers against practice). A stretch row picks its first
 * hole on the map. Nines and pars are bars from par (1 Jan 2027), each kind on its own scale, over par to the right.
 */
export function HowItPlays({ data, who, onHole }: { data: ChCourseHistory['howItPlays']; who: string | null; onHole: (n: number) => void }) {
  // Nothing passes a floor yet: the card has nothing to say (design A, 31 Dec 2026).
  if (!data.rows.length && !data.sample) return null;
  const most = (per: 'round' | 'hole') => Math.max(per === 'round' ? 1 : 0.5, ...data.rows.map((r) => (r.bar?.per === per ? Math.abs(r.bar.v) : 0)));
  const row = (r: (typeof data.rows)[number]) => (
    <>
      <span>{r.label}</span>{' '}
      {r.bar && <span className={`ch-hip__b${r.bar.v < 0 ? ' is-under' : ''}`} style={{ '--ch-hip-v': Math.abs(r.bar.v) / most(r.bar.per) } as CSSProperties} aria-hidden="true" />}
      <b className="ch-num">{r.value.replaceAll(' · ', ', ')}</b>
    </>
  );
  return (
    <PieceCard
      className="ch-hip"
      title={who ? `How it plays for ${who}` : 'How it plays for you'}
      sub={
        <>
          {data.sentence}
          {data.sample && <span className="ch-hip__n ch-num">{data.sample.replaceAll(' · ', ', ')}</span>}
        </>
      }
    >
      {data.rows.length > 0 ? (
        <ul className="ch-hip__rows">
          {data.rows.map((r) => (
            <li key={r.label}>
              {r.hole != null ? (
                <button data-ctl="CTL-P011-032" type="button" className="ch-hip__row" onClick={() => onHole(r.hole!)}>
                  {row(r)}
                  <Icon icon={ChevronRight} size={16} />
                </button>
              ) : (
                <div className={`ch-hip__row${r.bar ? ' has-bar' : ''}`}>{row(r)}</div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </PieceCard>
  );
}
