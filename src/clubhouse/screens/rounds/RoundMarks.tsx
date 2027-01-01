import { holeLabel } from '../../data/hole-label';
import { plural } from '../../lib/plural';
import { MISS_SIDES, type GreenMisses } from './round-insights';

/**
 * Two pictures inside a round's cards (1 Jan 2027): where the tee shots and the shots at the green missed, and a lane of
 * feet with each hole's own ball on it. Both are drawn from the review's shots, and neither is drawn without them.
 */

export interface FeetMark {
  hole: number;
  feet: number;
  kind: 'made' | 'missed' | 'three';
  /** "24 ft, three putts": said for the hole, and never by the colour alone. */
  words: string;
}

/** A ball's own width as a share of the narrowest lane, so two never cover each other. */
const BALL = 8;
const TICK_STEPS = [5, 10, 20, 30, 50] as const;

/** The lane each ball sits in: the lowest row with room for it. */
export function laneRows(at: readonly number[]): number[] {
  const ends: number[] = [];
  return at.map((x) => {
    const row = ends.findIndex((e) => x - e >= BALL);
    const to = row < 0 ? ends.length : row;
    ends[to] = x;
    return to;
  });
}

const KEYS: ReadonlyArray<{ kind: FeetMark['kind']; label: string }> = [
  { kind: 'made', label: 'Holed' },
  { kind: 'missed', label: 'Not holed' },
  { kind: 'three', label: 'Three putts or more' },
];

export function FeetLane({ marks }: { marks: readonly FeetMark[] }) {
  if (marks.length < 2) return null;
  const sorted = [...marks].sort((a, b) => a.feet - b.feet || a.hole - b.hole);
  const far = sorted[sorted.length - 1]!.feet;
  const step = TICK_STEPS.find((s) => far / s <= 5) ?? 100;
  const end = Math.max(step, Math.ceil(far / step) * step);
  const x = (feet: number) => (feet / end) * 100;
  const rows = laneRows(sorted.map((m) => x(m.feet)));
  const ticks = Array.from({ length: Math.round(end / step) + 1 }, (_, i) => i * step);
  return (
    <div className="ch-rzlane">
      <div className="ch-rzlane__in" role="img" aria-label={`First putts by hole: ${[...marks].sort((a, b) => a.hole - b.hole).map((m) => `${holeLabel(m.hole)}, ${m.words}`).join('; ')}`}>
        <div className="ch-rzlane__b" style={{ height: `calc(${Math.max(...rows) + 1} * 26 * var(--ch-type-k))` }}>
          {sorted.map((m, i) => (
            <span key={m.hole} className={`ch-rzlane__m is-${m.kind} ch-num`} style={{ left: `${x(m.feet)}%`, bottom: `calc(${rows[i]!} * 26 * var(--ch-type-k))` }}>
              {holeLabel(m.hole)}
            </span>
          ))}
        </div>
        <div className="ch-rzlane__ax ch-num">
          {ticks.map((t) => (
            <span key={t} style={{ left: `${x(t)}%` }}>
              {t === end ? `${t} ft` : t}
            </span>
          ))}
        </div>
      </div>
      <p className="ch-rzlegend" aria-hidden="true">
          {KEYS.filter((k) => marks.some((m) => m.kind === k.kind)).map((k) => (
            <span key={k.kind}>
              <i className={`ch-rzlane__k is-${k.kind}`} />
              {k.label}
            </span>
          ))}
          <span>Numbers are holes</span>
        </p>
    </div>
  );
}

/** Where the misses went: the fairway with its two sides, and the green with the eight places around it. */
export function GreenMissMap({ tee, green }: { tee: { left: number; right: number; other: number }; green: GreenMisses }) {
  const sides = MISS_SIDES.filter((s) => green.at[s]);
  const teeKnown = tee.left + tee.right > 0;
  if (!teeKnown && !sides.length) return null;
  const greens = sides.map((s) => `${green.at[s]} ${s}`).join(', ');
  return (
    <div className="ch-rzmiss">
      <h3>Where the misses went</h3>
      <div className="ch-rzmiss__in">
        {teeKnown && (
          <div className="ch-rzmiss__f" role="img" aria-label={`Tee shots that missed the fairway: ${tee.left} left, ${tee.right} right`}>
            <div className="ch-rzmiss__fw ch-num">
              <b className={tee.left ? undefined : 'is-nil'}>{tee.left}</b>
              <i />
              <b className={tee.right ? undefined : 'is-nil'}>{tee.right}</b>
            </div>
            <p>{`Off the tee, left and right${tee.other ? `. ${tee.other} with no side` : ''}`}</p>
          </div>
        )}
        {sides.length > 0 && (
          <div className="ch-rzmiss__f" role="img" aria-label={`Greens missed: ${greens}`}>
            <div className="ch-rzmiss__gr ch-num">
              <i>
                <i />
              </i>
              {sides.map((s) => (
                <b key={s} className={`is-${s.replace(' ', '-')}`}>
                  {green.at[s]}
                </b>
              ))}
            </div>
            <p>{`${plural(green.total, 'green')} missed${green.other ? `, ${green.other} with no side` : ''}`}</p>
          </div>
        )}
      </div>
    </div>
  );
}
