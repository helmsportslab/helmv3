import type { CSSProperties, ReactNode } from 'react';
import { ArrowDown, ArrowUp, type LucideIcon } from 'lucide-react';
import { Icon } from '../../../ui/Icon';
import type { changeChip } from './ledger-model';

/**
 * The Strokes ledger's small marks (SPEC 3): the change chip, a leg dot and a sparkline. Marks are hidden from
 * assistive tech; the figure or words beside each carry its meaning.
 */

/** Path and dash geometry, rounded so the markup stays short (not display rounding, CONS-15). */
const tenth = (v: number) => Math.round(v * 10) / 10;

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

/** A card's head: its icon in the brass seat, its title and what its figures are. */
export function CardHead({ icon, id, title, sub, children }: { icon: LucideIcon; id: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="ch-stl-chead">
      <span className="ch-stl-seat" aria-hidden="true">
        <Icon icon={icon} size={16} />
      </span>
      <span>
        <h2 id={id} className="ch-stl-title">
          {title}
        </h2>
        <p className="ch-stl-sub">{sub}</p>
      </span>
      {children}
    </div>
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
