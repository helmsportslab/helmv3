import { ChartValues } from '../../ui/charts/ChartValues';
import { useId, type CSSProperties } from 'react';

/**
 * RD-002: the one scoring line on Home's Scoring tiles. A single line over its rounds with a labelled stroke axis (the lowest and
 * highest plotted values), the end value beside the last point, the lowest value under its own, and the first and last dates under it
 * (labels at least 8 px apart, I-1). A dashed line with its own label is what the scores are read against: par, or the team's average. The stroke and the grid are
 * drawn in SVG; the dots and the words are HTML over it, so they never stretch with the card's width. Every plotted value is in
 * the table under the chart.
 */
export interface ScoreLinePoint {
  value: number;
  /** "Sep 2": the day this point stands for, shown only on the first and last. */
  label?: string;
  date?: string;
}

export function ScoreLine({ points, format, par = null, parLabel, label, best = false }: { points: readonly ScoreLinePoint[]; format: (v: number) => string; par?: number | null; parLabel?: string; label: string; /** Ring the lowest point (the newest of them), unless it is the last, which has its own mark. */ best?: boolean }) {
  const descriptionId = useId();
  if (!points.length) return null;
  const rows = points.map((p, i) => [p.date || p.label || `Point ${i + 1}`, Number.isFinite(p.value) ? format(p.value) : null]);
  const values = points.map((p) => p.value).concat(par != null ? [par] : []);
  const data = <ChartValues title="Scoring values" headings={['Date', 'Strokes']} rows={rows} />;
  if (!values.every(Number.isFinite)) return data;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  // The fallback span keeps the geometry finite. It is not an extra stroke of data.
  const span = hi - lo || 1;
  // As the design draws it: a higher score sits higher on the card.
  const y = (v: number) => 100 - ((v - lo) / span) * 100;
  const x = (i: number) => (points.length === 1 ? 100 : (i / (points.length - 1)) * 100);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  // The axis reads the plotted bounds; a middle line only where it prints as a figure of its own, and never beside the reference line.
  const mid = Number(format((hi + lo) / 2));
  const ticks = hi === lo ? [lo] : par == null && mid > lo && mid < hi && format(mid) !== format(lo) && format(mid) !== format(hi) ? [hi, mid, lo] : [hi, lo];
  // Par is named on the axis, off the line's path: in the place of the tick it meets, whose figure it says again.
  const near = (t: number) => par != null && !!parLabel && Math.abs(y(t) - y(par)) < 12;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${r2(x(i))} ${r2(y(p.value))}`).join(' ');
  const last = points[points.length - 1]!;
  const first = points[0]!;
  const low = best && points.length > 2 ? points.reduce((at, p, i) => (p.value <= points[at]!.value ? i : at), 0) : -1;
  return (
    <>
      <figure className="ch-h-line" aria-label={label} aria-describedby={descriptionId}>
        <span hidden id={descriptionId}>
          {points.map((point, i) => `${point.label || i + 1}: ${format(point.value)}`).join('; ')}
          {par != null && `. ${parLabel || `Par ${par}`}`}
        </span>
        <div className="ch-h-line__plot" aria-hidden="true">
          {ticks.filter((t) => !near(t)).map((t) => (
            <span key={t} className="ch-h-line__tick ch-num" style={{ top: `${y(t)}%` } as CSSProperties}>
              {format(t)}
            </span>
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            {ticks.map((t) => <line key={t} className="ch-h-line__grid" x1="0" x2="100" y1={r2(y(t))} y2={r2(y(t))} />)}
            {par != null && <line className="ch-h-line__par" x1="0" x2="100" y1={y(par)} y2={y(par)} />}
            <path className="ch-h-line__path" d={d} />
          </svg>
          {points.slice(0, -1).map((p, i) => (
            <i key={i} className={'ch-h-line__dot' + (i === low ? ' is-best' : '')} style={{ left: `${x(i)}%`, top: `${y(p.value)}%` } as CSSProperties} />
          ))}
          {/* At the left edge the axis says it already, beside the dot. */}
          {low > 0 && low < points.length - 1 && (
            <span className="ch-h-line__low ch-num" style={{ left: `${x(low)}%`, top: `${y(points[low]!.value)}%` } as CSSProperties}>
              {format(points[low]!.value)}
            </span>
          )}
          <i className="ch-h-line__dot is-end" style={{ left: '100%', top: `${y(last.value)}%` } as CSSProperties} />
          <b className="ch-h-line__end ch-num" style={{ top: `${y(last.value)}%` } as CSSProperties}>
            {format(last.value)}
          </b>
          {par != null && parLabel && (
            <span className="ch-h-line__parlabel ch-num" style={{ top: `${y(par)}%` } as CSSProperties}>
              {parLabel}
            </span>
          )}
        </div>
        <figcaption className="ch-h-line__axis ch-num" aria-hidden="true">
          <span>{points.length === 1 ? null : first.label}</span>
          <span>{last.label}</span>
        </figcaption>
      </figure>
      {data}
    </>
  );
}
