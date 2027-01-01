import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import '../styles/brass.css';
import { Icon } from './Icon';
import { NoData } from './NoData';

/*
 * The brass widget parts every tab shares (the jobs brass has: the head of styles/brass.css). All server-safe: no state,
 * no effects. They draw what they are given and invent nothing: a figure with no value draws the no-data mark, a trend
 * with fewer than two points draws nothing, a meter with no value is an empty track.
 */

const SEAT_ICON = { sm: 14, md: 16, lg: 22 } as const;

/** The seat an icon sits in. `wash` on paper (the default), `foil` for the one that leads, `green` for a green disc. */
export function BrassSeat({ icon, tone = 'wash', size = 'md' }: { icon: LucideIcon; tone?: 'wash' | 'foil' | 'green'; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`ch-br-seat ch-br-seat--${tone} ch-br-seat--${size}`} aria-hidden="true">
      <Icon icon={icon} size={SEAT_ICON[size]} />
    </span>
  );
}

/**
 * A figure with what makes it mean something: its label, its unit, the change (`delta`, usually a `DeltaChip`), what it
 * is measured against (`context`), and under them a trend (`Spark`, `Meter`). Put `ch-br-green` on the green surface
 * it stands on and the number turns brass.
 */
export function StatFigure({
  label,
  value,
  unit,
  delta,
  context,
  size = 'md',
  children,
}: {
  label: ReactNode;
  /** Already formatted. Null draws the no-data mark. */
  value: string | number | null | undefined;
  /** Drawn beside the figure; a lone "%" sits against it. */
  unit?: ReactNode;
  delta?: ReactNode;
  context?: ReactNode;
  size?: 'md' | 'lg';
  children?: ReactNode;
}) {
  return (
    <div className={`ch-br-fig ch-br-fig--${size}`}>
      <span className="ch-br-fig__label">{label}</span>
      <span className="ch-br-fig__row">
        <span className="ch-br-fig__v ch-num">{value ?? <NoData />}</span>
        {unit != null && value != null && <span className={unit === '%' ? 'ch-br-fig__u ch-br-fig__u--tight' : 'ch-br-fig__u'}>{unit}</span>}
        {delta}
      </span>
      {context != null && <span className="ch-br-fig__ctx">{context}</span>}
      {children}
    </div>
  );
}

const pct = (v: number) => `${v}%`;

/**
 * A trend with no axes, oldest first, its latest point in brass. Higher values draw higher; pass `lowerIsUp` where a
 * lower number is the better one and the line should climb as it improves. `label` is what a screen reader hears, and
 * says what the line shows with its first and latest values.
 */
export function Spark({ values, label, lowerIsUp = false }: { values: readonly number[]; label: string; lowerIsUp?: boolean }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const y = (v: number) => {
    const t = span === 0 ? 0.5 : (v - min) / span;
    return 90 - 80 * (lowerIsUp ? 1 - t : t);
  };
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const points = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <span className="ch-br-spark" role="img" aria-label={label}>
      <span className="ch-br-spark__plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <polyline className="ch-br-spark__line" points={points} />
        </svg>
        <i className="ch-br-pt ch-br-pt--key ch-br-spark__end" style={{ left: '100%', top: pct(y(values[values.length - 1]!)) }} />
      </span>
    </span>
  );
}

/** A value on its scale, with the benchmark (Tour, a target) as a brass tick. `label` says all three in words. */
export function Meter({ value, benchmark, min = 0, max = 100, label }: { value: number | null | undefined; benchmark?: number | null; min?: number; max?: number; label: string }) {
  const at = (v: number) => (max > min ? Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100)) : 0);
  return (
    <span className="ch-br-meter" role="img" aria-label={label}>
      {value != null && <i className="ch-br-meter__fill" style={{ width: pct(at(value)) }} />}
      {benchmark != null && <i className="ch-br-meter__tick" style={{ left: pct(at(benchmark)) }} />}
    </span>
  );
}
