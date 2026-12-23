'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { plural } from '../../lib/plural';
import { Dial, dialLit } from './Dial';

/** The last hour counts mm:ss each second; before that the two largest units change once a minute (I-17, C-2). */
const HOUR = 3600;

/**
 * Time to an event in its two largest units (Player - Home.html `Countdown`; owner item E): days and hours a day or more out
 * ("1d 18h"), hours and minutes inside a day ("18h 02m"), ticking each minute; inside the last hour mm:ss ("50:00") ticking each
 * second, the colon at --ch-h-count-sep so the digits lead. The leading figure is never zero-padded. Reserves its wells until the
 * clock is known (no hydration jump), and disappears once the event starts. `frozen` (ISO) stops the clock for previews. `lead` is
 * what a screen reader hears first: a trip "Leaves in" (F-0001). Reduce Motion: the digits swap with no roll (nothing here rolls).
 */
export function Countdown({ to, frozen, lead = 'Starts in', dial = false }: { to: string; frozen?: string; lead?: string; dial?: boolean }) {
  const [now, setNow] = useState<number | null>(frozen ? Date.parse(frozen) : null);
  const target = Date.parse(to);
  const fast = now != null && (target - now) / 1000 <= HOUR;
  useEffect(() => {
    if (frozen) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), fast ? 1000 : 60_000);
    return () => window.clearInterval(id);
  }, [frozen, fast]);
  const wrap = (body: ReactNode, secondsLeft: number) => (dial ? <Dial lit={dialLit(secondsLeft)}>{body}</Dial> : body);
  if (now == null)
    return wrap(
      <span className="ch-h-cd" aria-hidden="true">
        <b className="ch-num">—</b>
      </span>,
      0,
    );
  const left = Math.floor((target - now) / 1000);
  if (!(left > 0)) return null;
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const said = (v: number, name: string) => plural(v, name);
  if (left <= HOUR) {
    const label = m > 0 ? said(m, 'minute') : 'less than a minute';
    return wrap(
      <span className="ch-h-cd is-clock" role="timer" aria-label={`${lead} ${label}`}>
        <b className="ch-num" aria-hidden="true">
          {String(m).padStart(2, '0')}
        </b>
        <i className="ch-h-cd__sep" aria-hidden="true">
          :
        </i>
        <b className="ch-num" aria-hidden="true">
          {String(left % 60).padStart(2, '0')}
        </b>
      </span>,
      left,
    );
  }
  const parts: Array<[number, string]> =
    d > 0
      ? [
          [d, 'd'],
          [h, 'h'],
        ]
      : [
          [h, 'h'],
          [m, 'm'],
        ];
  const label = d > 0 ? `${said(d, 'day')} and ${said(h, 'hour')}` : `${said(h, 'hour')} and ${said(m, 'minute')}`;
  return wrap(
    <span className="ch-h-cd" role="timer" aria-label={`${lead} ${label}`}>
      {parts.map(([v, s], i) => (
        <span key={s} aria-hidden="true">
          <b className="ch-num">{i ? String(v).padStart(2, '0') : v}</b>
          <em>{s}</em>
        </span>
      ))}
    </span>,
    left,
  );
}
