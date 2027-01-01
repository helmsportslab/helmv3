'use client';

// The day's light: the sun's path over the day's events, on the iPhone's green head. Used by CalendarPhone.tsx.
import { useMemo, type CSSProperties } from 'react';
import { useLightPlace } from '../../shell/light';
import { useChClock } from '../../lib/use-clock';
import { SkelLine } from '../../ui/States';
import { lightDay } from './day-facts';
import { hoursWords } from './week-figures';
import { daylightOn, fmtHour, isMajor, type ChCalEvent, type ChDaylight } from './model';
import type { ChNow } from './views';

/** The sun's times at the team's place on the team's clock, each day worked out once. */
export function useDaylight(timeZone: string): (date: string) => ChDaylight {
  const { place } = useLightPlace();
  return useMemo(() => {
    const memo = new Map<string, ChDaylight>();
    return (d: string) => {
      const had = memo.get(d);
      if (had) return had;
      const day = daylightOn(d, place, timeZone);
      memo.set(d, day);
      return day;
    };
  }, [place, timeZone]);
}

/** The drawing's own units: the sun's path stands on the ground line. */
const H = 30;
const GROUND = 29;
const TOP = 25;
const STEPS = 32;
/** A point of the path, short enough to read in the page. */
const at = (n: number) => Math.round(n * 100) / 100;

/** The same drawing in waiting: a day's arc with no sun, no events and no times on it yet. */
export function DayLightSkeleton() {
  const path = Array.from({ length: STEPS + 1 }, (_, i) => `${i ? 'L' : 'M'}${at(4 + (92 * i) / STEPS)} ${at(GROUND - TOP * Math.sin((Math.PI * i) / STEPS))}`).join('');
  return (
    <div className="ch-light">
      <div className="ch-light__h">
        <SkelLine line={18} bar={11} width={132} />
      </div>
      <div className="ch-light__d">
        <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" focusable="false">
          <path className="ch-light__sky" d={`${path}Z`} />
          <path className="ch-light__arc" d={path} />
        </svg>
      </div>
      <div className="ch-light__g" />
      <div className="ch-light__x" />
    </div>
  );
}

export function DayLight({ date, events, now, light }: { date: string; events: ChCalEvent[]; now: ChNow; light: ChDaylight }) {
  const clock = useChClock();
  const { rise, set } = light;
  const { from, to, blocks, dark } = lightDay(events, date, light);
  const x = (h: number) => ((h - from) / (to - from)) * 100;
  // A place where the sun doesn't rise or set today has no path to draw.
  if (rise == null || set == null || set <= rise) return null;
  const y = (h: number) => GROUND - TOP * Math.sin((Math.PI * (h - rise)) / (set - rise));
  const path = Array.from({ length: STEPS + 1 }, (_, i) => rise + ((set - rise) * i) / STEPS).map((h, i) => `${i ? 'L' : 'M'}${at(x(h))} ${at(y(h))}`).join('');
  const today = date === now.date;
  const up = today && now.hour > rise && now.hour < set;
  const gone = date < now.date || (today && now.hour >= set);
  const words = up ? `${hoursWords(set - now.hour)} of light left` : today && now.hour < rise ? `${hoursWords(set - rise)} of light today` : today ? 'The sun is down' : `${hoursWords(set - rise)} of light`;
  const late = dark ? `Past sunset by ${hoursWords(dark.by)}` : null;
  const time = (h: number) => fmtHour(h, true, clock);
  return (
    <div className="ch-light" role="img" aria-label={`${words}. Sunrise ${time(rise)}, sunset ${time(set)}.${dark ? ` ${dark.e.title} runs ${hoursWords(dark.by)} past sunset.` : ''}`}>
      <div className="ch-light__h ch-num" aria-hidden="true">
        <b>{words}</b>
        {late && <span>{late}</span>}
      </div>
      <div className="ch-light__d" data-gone={gone ? '' : undefined} aria-hidden="true">
        <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" focusable="false">
          <path className="ch-light__sky" d={`${path}Z`} />
          <path className="ch-light__arc" d={path} />
          {up && (
            <svg x="0" y="0" width={x(now.hour)} height={H} viewBox={`0 0 ${x(now.hour)} ${H}`} preserveAspectRatio="none" overflow="hidden">
              <path className="ch-light__arc is-run" d={path} />
            </svg>
          )}
        </svg>
        {up && <i className="ch-light__sun" style={{ left: `${x(now.hour)}%`, top: `${(y(now.hour) / H) * 100}%` }} />}
      </div>
      <div className="ch-light__g" aria-hidden="true">
        {blocks.map(({ e, a, b, lane }) => (
          <i
            key={`${e.id}${e.date}`}
            className={`is-${isMajor(e.type) ? 'major' : e.type === 'class' || e.type === 'busy' ? 'own' : 'team'}${date < now.date || (today && b <= now.hour) ? ' is-past' : ''}`}
            data-lane={lane}
            style={{ left: `${x(a)}%`, width: `${x(b) - x(a)}%` }}
          />
        ))}
        {dark && set < to && dark.e.end != null && (
          <i className="is-dark" data-lane={blocks.find((b) => b.e === dark.e)?.lane ?? 0} style={{ left: `${x(set)}%`, width: `${x(Math.min(to, set + dark.by)) - x(set)}%` }} />
        )}
        {today && now.hour >= from && now.hour <= to && <em style={{ left: `${x(now.hour)}%` }} />}
      </div>
      <div className="ch-light__x ch-num" aria-hidden="true">
        <span style={{ '--ch-light-x': `${x(rise)}%` } as CSSProperties}>{time(rise)}</span>
        <span style={{ '--ch-light-x': `${x(set)}%` } as CSSProperties}>{time(set)}</span>
      </div>
    </div>
  );
}
