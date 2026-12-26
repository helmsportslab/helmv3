import type { CSSProperties, ReactNode } from 'react';

export const TICKS = 60;
/** The arc, in degrees either side of twelve o'clock. */
const HALF = 104;
const R_OUT = 160;
const R_IN = 142;

/** How many of the sixty ticks are lit: the minutes left in the last hour, the share of a day before that, then the share of a week. */
export function dialLit(secondsLeft: number): number {
  if (!(secondsLeft > 0)) return 0;
  const whole = secondsLeft <= 3600 ? 3600 : secondsLeft <= 86_400 ? 86_400 : 7 * 86_400;
  return shareLit(secondsLeft / whole);
}

/** A share of the dial as ticks: never none while any is left. */
export const shareLit = (share: number) => Math.max(1, Math.min(TICKS, Math.ceil(share * TICKS)));

const r2 = (n: number) => Math.round(n * 100) / 100;
const AT = Array.from({ length: TICKS }, (_, i) => {
  const a = ((-HALF + (i / (TICKS - 1)) * 2 * HALF) * Math.PI) / 180;
  const [s, c] = [Math.sin(a), Math.cos(a)];
  const inner = i % 15 === 0 || i === TICKS - 1 ? R_IN - 6 : R_IN;
  return {
    x1: r2(164 + inner * s),
    y1: r2(164 - inner * c),
    x2: r2(164 + R_OUT * s),
    y2: r2(164 - R_OUT * c),
  };
});

/** The countdown's dial: sixty ticks around what it holds, going out one by one as the event nears. The number says it; the ticks are for the eye. */
export function Dial({ lit, children }: { lit: number; children?: ReactNode }) {
  return (
    <span className="ch-h-dial">
      <svg viewBox="0 0 328 206" aria-hidden="true" focusable="false">
        {AT.map((t, i) => (
          <line key={i} {...t} className={i < lit ? (i === lit - 1 ? 'is-lit is-now' : 'is-lit') : undefined} style={{ '--ch-hc-i': i } as CSSProperties} />
        ))}
      </svg>
      {children}
    </span>
  );
}
