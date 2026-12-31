import type { CSSProperties } from 'react';

/** One stroke on the drawing: where it started and ended, 0 at the tee and 1 at the hole. */
export type DrawnShot = { key: string | number; from: number; to: number; penalty?: boolean };

/** How high an arc stands: a full one from a quarter of the hole, and less for a short shot. */
const rise = (d: number) => 50 * Math.min(1, Math.max(0.24, Math.sqrt(Math.abs(d) / 0.25)));
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * A hole and its shots, tee to flag (design A, 31 Dec 2026): the fairway, the green, an arc a shot and a mark where each one
 * finished. `card` is the hole card's, across. `green` is the correction sheet's, across on the phone and upright on a desk.
 */
export function HoleDrawing({ shots, look, fairway, label }: { shots: readonly DrawnShot[]; look: 'card' | 'green'; fairway: boolean; label?: string }) {
  const full = shots.filter((s) => !s.penalty);
  const ends = full.filter((s) => s.to < 1);
  // Penalties taken from one spot are one mark that counts them: two marks there would stand on each other as one.
  const penalties = new Map<number, number>();
  for (const s of shots) if (s.penalty) penalties.set(s.to, (penalties.get(s.to) ?? 0) + 1);
  const at = (v: number) => ({ '--ch-rz-at': `${r1(v * 100)}%` }) as CSSProperties;
  return (
    <div className={`ch-rzh is-${look}`} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <div className="ch-rzh__in">
        {fairway && <span className="ch-rzh__fw" />}
        <span className="ch-rzh__gr" />
        <svg className="ch-rzh__arcs" viewBox="0 0 100 100" preserveAspectRatio="none">
          {full.map((s) => (
            <path key={s.key} d={`M${r1(s.from * 100)},100 Q${r1((s.from + s.to) * 50)},${r1(100 - 2 * rise(s.to - s.from))} ${r1(s.to * 100)},100`} />
          ))}
        </svg>
        {look === 'green' && (
          <svg className="ch-rzh__arcs is-tall" viewBox="0 0 100 100" preserveAspectRatio="none">
            {full.map((s) => (
              <path key={s.key} d={`M100,${r1(100 - s.from * 100)} Q${r1(100 - 2 * rise(s.to - s.from))},${r1(100 - (s.from + s.to) * 50)} 100,${r1(100 - s.to * 100)}`} />
            ))}
          </svg>
        )}
        <span className="ch-rzh__tee" />
        <span className="ch-rzh__pin">
          <i />
        </span>
        {ends.map((s) => (
          <span key={s.key} className="ch-rzh__at" style={at(s.to)} />
        ))}
        {[...penalties].map(([to, n]) => (
          <span key={to} className="ch-rzh__penalty ch-num" style={at(to)}>
            +{n}
          </span>
        ))}
      </div>
    </div>
  );
}
