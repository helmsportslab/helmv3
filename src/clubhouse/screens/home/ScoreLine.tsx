import type { CSSProperties } from 'react';

/**
 * RD-002: the one scoring line on Home's Scoring tiles. A single line over its rounds, the end value labelled beside the last
 * point, the first and last dates under it and nothing between them (labels at least 8 px apart, I-1). The player's card adds a
 * dashed par line with its own label. The stroke is drawn in SVG; the dots and the words are HTML over it, so they never stretch
 * with the card's width.
 */
export interface ScoreLinePoint {
  value: number;
  /** "Sep 2": the day this point stands for, shown only on the first and last. */
  label?: string;
}

export function ScoreLine({ points, format, par = null, parLabel, label }: { points: readonly ScoreLinePoint[]; format: (v: number) => string; par?: number | null; parLabel?: string; label: string }) {
  if (points.length < 2) return null;
  const values = points.map((p) => p.value).concat(par != null ? [par] : []);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  // As the design draws it: a higher score sits higher on the card.
  const y = (v: number) => 100 - ((v - lo) / span) * 100;
  const x = (i: number) => (i / (points.length - 1)) * 100;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${r2(x(i))} ${r2(y(p.value))}`).join(' ');
  const last = points[points.length - 1]!;
  const first = points[0]!;
  return (
    <figure className="ch-h-line" role="img" aria-label={label}>
      <div className="ch-h-line__plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {par != null && <line className="ch-h-line__par" x1="0" x2="100" y1={y(par)} y2={y(par)} />}
          <path className="ch-h-line__path" d={d} />
        </svg>
        {points.slice(0, -1).map((p, i) => (
          <i key={i} className="ch-h-line__dot" style={{ left: `${x(i)}%`, top: `${y(p.value)}%` } as CSSProperties} />
        ))}
        <i className="ch-h-line__dot is-end" style={{ left: '100%', top: `${y(last.value)}%` } as CSSProperties} />
        {par != null && parLabel && (
          <span className="ch-h-line__parlabel ch-num" style={{ top: `${y(par)}%` } as CSSProperties}>
            {parLabel}
          </span>
        )}
      </div>
      {/* A column of its own, as wide as the figure in it: a longer score or larger text narrows the line, never the card's edge. */}
      <div className="ch-h-line__endcol" style={{ gridTemplateRows: `${y(last.value)}fr 0 ${100 - y(last.value)}fr` } as CSSProperties}>
        <b className="ch-h-line__end ch-num">{format(last.value)}</b>
      </div>
      <figcaption className="ch-h-line__axis ch-num" aria-hidden="true">
        <span>{first.label}</span>
        <span>{last.label}</span>
      </figcaption>
    </figure>
  );
}
