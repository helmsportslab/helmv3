import type { CSSProperties } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Icon } from '../../../ui/Icon';
import type { changeChip } from './ledger-model';

/**
 * The Strokes ledger's small marks (SPEC 3): the change chip, a leg dot, a sparkline and the gap ring. Marks are hidden from
 * assistive tech; the figure or words beside each carry its meaning.
 */

/** Path and dash geometry, rounded so the markup stays short (not display rounding, CONS-15). */
const tenth = (v: number) => Math.round(v * 10) / 10;
const hundredth = (v: number) => Math.round(v * 100) / 100;

export function LedgerChip({ chip, short = false }: { chip: NonNullable<ReturnType<typeof changeChip>>; short?: boolean }) {
  const words = `${chip.dir === 'up' ? 'Up' : chip.dir === 'down' ? 'Down' : 'No change'} ${chip.text} ${chip.words}`;
  return (
    <span className={`ch-stl-chip ch-num is-${chip.tone}`} role="img" aria-label={chip.tone === 'flat' && chip.dir !== 'flat' ? `${words}, inside its likely error` : words}>
      {chip.dir === 'up' && <Icon icon={ArrowUp} size={12} />}
      {chip.dir === 'down' && <Icon icon={ArrowDown} size={12} />}
      <span aria-hidden="true">
        {chip.text}
        {!short && ` ${chip.words}`}
      </span>
    </span>
  );
}

export function LedgerDot({ token, square = false }: { token: string; square?: boolean }) {
  return <span className={'ch-stl-dot' + (square ? ' is-square' : '')} style={{ '--ch-stl-mark': token } as CSSProperties} aria-hidden="true" />;
}

/** A sparkline over a weekly series (gaps stay gaps); a dotted zero line for a strokes gained series. */
export function LedgerSpark({ values, token, zero = false, width = 76, height = 22, invert = false }: { values: ReadonlyArray<number | null>; token: string; zero?: boolean; width?: number; height?: number; invert?: boolean }) {
  const known = values.filter((v): v is number => v != null);
  if (known.length < 2) return <span className="ch-stl-spark is-empty" style={{ width, height }} aria-hidden="true" />;
  const lo = Math.min(...known, ...(zero ? [0] : []));
  const hi = Math.max(...known, ...(zero ? [0] : []));
  const span = hi - lo || 1;
  const pad = 3;
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - pad * 2);
  const y = (v: number) => {
    const t = (v - lo) / span;
    return pad + (invert ? t : 1 - t) * (height - pad * 2);
  };
  let d = '';
  let pen = false;
  values.forEach((v, i) => {
    if (v == null) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${tenth(x(i))} ${tenth(y(v))}`;
    pen = true;
  });
  const lastIdx = values.reduce<number>((a, v, i) => (v != null ? i : a), -1);
  return (
    <svg className="ch-stl-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ '--ch-stl-mark': token } as CSSProperties} aria-hidden="true" focusable="false">
      {zero && <line className="ch-stl-spark__zero" x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} />}
      <path className="ch-stl-spark__line" d={d} />
      {lastIdx >= 0 && <circle className="ch-stl-spark__end" cx={x(lastIdx)} cy={y(values[lastIdx]!)} r={2.5} />}
    </svg>
  );
}

/** The gap ring: how much of the first week's gap is closed, 0 to 100 drawn. */
export function LedgerRing({ pct, size }: { pct: number; size: number }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <span className="ch-stl-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
        <circle className="ch-stl-ring__track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="ch-stl-ring__value"
          data-ch-ledger-ring=""
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={`${hundredth(c * share)} ${hundredth(c)}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="ch-stl-ring__v ch-num">{Math.max(0, pct)}%</span>
    </span>
  );
}
