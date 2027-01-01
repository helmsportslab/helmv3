'use client';

import { ChevronRight, Flag, Plane } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { useChClock } from '../../lib/use-clock';
import { addDays, dayNum, dowOf, fmtHour, monthName, startLabel, type ChCalEvent, type ChCalPerson, type ChDaylight } from './model';
import type { ChClassTerms } from './free-check';
import { LOAD_KINDS, LOAD_LABEL, axisTop, dayLineAt, daysBetween, hoursWords, isTeamEvent, nextEvent, openForAll, roadTo, untilWords, weekLoad, type DayLoad } from './week-figures';
import type { ChNow } from './views';
import '../../styles/calendar-widgets.css';

type Open = (id: string, date: string) => void;
const shortDate = (d: string) => `${monthName(d).slice(0, 3)} ${dayNum(d)}`;
const whenOf = (date: string, now: ChNow) => (date === now.date ? 'Today' : date === addDays(now.date, 1) ? 'Tomorrow' : daysBetween(now.date, date) < 7 ? dowOf(date) : `${dowOf(date)}, ${shortDate(date)}`);

/**
 * The foot of the green head in Week, where the summary is under the grid: where to be next, how much light is left, and
 * how far off the next competition is. Each opens what it names.
 */
export function WeekBrief({ events, now, light, onOpen, onDay }: { events: ChCalEvent[]; now: ChNow; light: ChDaylight; onOpen: Open; onDay: (d: string) => void }) {
  const clock = useChClock();
  const e = nextEvent(events, now);
  const road = roadTo(events, now);
  const far = road && road.event.id !== e?.id ? road : null;
  const today = events.filter((x) => x.date === now.date && isTeamEvent(x));
  const said = light.rise != null && light.set != null ? lightWords(light.rise, light.set, now.hour) : null;
  return (
    <div className="ch-cw-brief" role="group" aria-label="At a glance">
      {e && (
        <button data-ctl="CTL-P006-240" type="button" className="ch-cw-brief__c" onClick={() => (haptic('select'), onOpen(e.id, e.date))}>
          <span className="ch-cw-seat is-brass ch-num">
            <b>{dayNum(e.date)}</b>
            <span>{dowOf(e.date)}</span>
          </span>
          <span className="ch-cw-brief__t">
            <b>{e.title}</b>
            <span className="ch-num">
              {e.date === now.date ? `Next, ${untilWords(now.hour, e.start ?? now.hour)}` : `${whenOf(e.date, now)}${e.allDay ? ', all day' : ` at ${startLabel(e, true, clock)}`}`}
              {e.location && <span className="ch-cw-brief__at">, {e.location}</span>}
            </span>
          </span>
          <Icon icon={ChevronRight} size={16} />
        </button>
      )}
      {said && (
        <button data-ctl="CTL-P006-241" type="button" className="ch-cw-brief__c" aria-label={`${said}. Sunrise ${fmtHour(light.rise!, true, clock)}, sunset ${fmtHour(light.set!, true, clock)}. Open today`} onClick={() => (haptic('select'), onDay(now.date))}>
          <span className="ch-cw-light" aria-hidden="true">
            <Arc rise={light.rise!} set={light.set!} events={today} hour={now.hour} w={104} h={42} r={4.5} />
          </span>
          <span className="ch-cw-brief__t">
            <b>{said}</b>
            <span className="ch-num">
              {fmtHour(light.rise!, true, clock)} to {fmtHour(light.set!, true, clock)}
            </span>
          </span>
          <Icon icon={ChevronRight} size={16} />
        </button>
      )}
      {far && (
        <button data-ctl="CTL-P006-242" type="button" className="ch-cw-brief__c is-far" onClick={() => (haptic('select'), onOpen(far.event.id, far.event.date))}>
          <span className="ch-cw-seat ch-num">
            <b>{far.days}</b>
            <span>{far.days === 1 ? 'day' : 'days'}</span>
          </span>
          <span className="ch-cw-brief__t">
            <b>{far.event.title}</b>
            <span className="ch-num">{far.practices.length ? `${plural(far.practices.length, 'practice')} before it` : 'No practice before it yet'}</span>
          </span>
          <Icon icon={ChevronRight} size={16} />
        </button>
      )}
    </div>
  );
}

const lightWords = (rise: number, set: number, h: number) => (h >= rise && h < set ? `${hoursWords(set - h)} of light left` : h < rise ? `Light in ${hoursWords(rise - h)}` : 'Dark now');

/** The sun's path over the horizon. Dark hours lie on the ground; the light arches over it. */
function Arc({ rise, set, events, hour, w, h, r, label }: { rise: number; set: number; events: ChCalEvent[]; hour: number; w: number; h: number; r: number; label?: string }) {
  const ground = h - r - 2;
  const at = (x: number) => {
    const t = dayLineAt(x, rise, set);
    const u = (t - 0.12) / 0.76;
    return { x: r + t * (w - 2 * r), y: u <= 0 || u >= 1 ? ground : ground - Math.sin(u * Math.PI) * (ground - r - 1) };
  };
  const path = (a: number, b: number) => {
    const n = Math.max(2, Math.ceil((b - a) * 6));
    return Array.from({ length: n + 1 }, (_, i) => at(a + ((b - a) * i) / n))
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join('');
  };
  const here = at(hour);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <line className="ch-cw-light__ground" x1={r} x2={w - r} y1={ground} y2={ground} />
      <path className="ch-cw-light__way" d={path(rise, set)} />
      {hour > rise && <path className="ch-cw-light__gone" d={path(rise, Math.min(hour, set))} />}
      {events
        .filter((e) => !e.allDay && e.start != null && e.end != null && e.end > e.start)
        .map((e) => (
          <path key={`${e.id}${e.date}`} className={'ch-cw-light__ev' + (e.end! <= hour ? ' is-past' : '')} d={path(e.start!, Math.min(24, e.end!))} />
        ))}
      <circle className={'ch-cw-light__sun' + (hour >= rise && hour < set ? '' : ' is-down')} cx={here.x} cy={here.y} r={r} />
    </svg>
  );
}

/**
 * The day's light with today's events seated on it: golf is played between the two ends. The sun's path is brass up to
 * now; each event is a stretch of the path at its own hours.
 */
export function DayLine({ light, events, now, paper = false }: { light: ChDaylight; events: ChCalEvent[]; now: ChNow; /** On a light ground. */ paper?: boolean }) {
  const clock = useChClock();
  const { rise, set } = light;
  if (rise == null || set == null || set <= rise) return null;
  const on = events.filter((e) => !e.allDay && e.start != null);
  const said = lightWords(rise, set, now.hour);
  return (
    <figure className={'ch-cw-light' + (paper ? ' is-paper' : '')}>
      <Arc
        rise={rise}
        set={set}
        events={events}
        hour={now.hour}
        w={300}
        h={76}
        r={6.5}
        label={`Sunrise ${fmtHour(rise, true, clock)}, sunset ${fmtHour(set, true, clock)}. ${said}.${on.length ? ` ${on.map((e) => `${e.title}, ${startLabel(e, true, clock)}`).join('. ')}.` : ''}`}
      />
      <figcaption className="ch-num">
        <span>{fmtHour(rise, true, clock)}</span>
        <b>{said}</b>
        <span>{fmtHour(set, true, clock)}</span>
      </figcaption>
    </figure>
  );
}

/** How many of an event's players have accepted, as a bar with its own words. */
export function Accepted({ n, of }: { n: number; of: number }) {
  return (
    <span className="ch-cw-acc ch-num">
      <span className="ch-cw-acc__bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${of ? n / of : 0})` }} />
      </span>
      <span>
        {n} of {of}
        <span className="ch-sr-only"> accepted</span>
      </span>
    </span>
  );
}

const daySaid = (d: DayLoad, kinds: readonly (keyof DayLoad['hours'])[]) => {
  const parts = kinds.filter((k) => d.hours[k] > 0).map((k) => `${LOAD_LABEL[k].toLowerCase()} ${hoursWords(d.hours[k])}`);
  const more = d.untimed.map((e) => e.title);
  return [...parts, ...more].join(', ') || 'nothing on';
};

/** The hours of the week on show, a bar a day by kind, against the week before. Each day opens. */
export function WeekHours({ events, date, now, range, mine, onDay }: { events: ChCalEvent[]; date: string; now: ChNow; range: { from: string; to: string }; /** A player's own. */ mine: boolean; onDay: (d: string) => void }) {
  const w = weekLoad(events, date, range);
  const top = axisTop(w.days);
  const diff = w.before == null ? null : Math.round((w.total - w.before) * 60) / 60;
  const shown = w.days[0]!.date <= now.date && now.date <= w.days[6]!.date;
  const against = shown ? 'last week' : 'the week before';
  return (
    <section className="ch-cw ch-cw-hours" aria-label={mine ? 'Your hours' : 'Team hours'}>
      <div className="ch-cw__head">
        <h3>{mine ? 'Your hours' : 'Team hours'}</h3>
        <span className="ch-num">
          {shortDate(w.days[0]!.date)} to {shortDate(w.days[6]!.date)}
        </span>
      </div>
      <p className="ch-cw__fig ch-num">
        <b>{hoursWords(w.total)}</b>
        {diff != null && (w.total > 0 || w.before! > 0) && <span>{diff === 0 ? `Same as ${against}` : `${hoursWords(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${against}`}</span>}
      </p>
      <div className="ch-cw-hours__plot">
        <div className="ch-cw-hours__axis ch-num" aria-hidden="true">
          <span>{top} h</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        {/* By weekday, so on another week each bar moves to its new height. */}
        {w.days.map((d, i) => (
          <button data-ctl="CTL-P006-243" key={i} type="button" className={'ch-cw-hours__day' + (d.date === now.date ? ' is-today' : '')} aria-label={`${dowOf(d.date)}, ${shortDate(d.date)}: ${daySaid(d, w.kinds)}. Open the day`} onClick={() => (haptic('select'), onDay(d.date))}>
            <span className="ch-cw-hours__col">
              {d.untimed.length > 0 && <i className="ch-cw-hours__all" title={d.untimed.map((e) => e.title).join(', ')} />}
              {LOAD_KINDS.map((k, n) => {
                const base = (LOAD_KINDS.slice(0, n).reduce((sum, x) => sum + d.hours[x], 0) / top) * 100;
                const up = base + (d.hours[k] / top) * 100;
                return <i key={k} data-kind={k} style={{ clipPath: `inset(${100 - up}% 0 calc(${base}% + ${base > 0 && up > base ? 1 : 0}px) 0 round ${up > base ? 3 : 0}px ${up > base ? 3 : 0}px 0 0)` }} />;
              })}
            </span>
            <span className="ch-cw-hours__d">{dowOf(d.date)}</span>
          </button>
        ))}
      </div>
      <p className="ch-cw-hours__key">
        {w.kinds.map((k) => (
          <span key={k}>
            <i data-kind={k} />
            {LOAD_LABEL[k]} <span className="ch-num">{hoursWords(w.days.reduce((n, d) => n + d.hours[k], 0))}</span>
          </span>
        ))}
        {w.days.some((d) => d.untimed.length) && (
          <span>
            <i className="is-all" />
            All day, hours not counted
          </span>
        )}
        {!w.kinds.length && !w.days.some((d) => d.untimed.length) && <span>{mine ? 'Nothing of yours this week.' : 'No team events this week.'}</span>}
      </p>
    </section>
  );
}

/** From today to the next qualifier or tournament: each practice left on the way, and when the team leaves. */
export function RoadTo({ events, now, range, onOpen }: { events: ChCalEvent[]; now: ChNow; range: { from: string; to: string }; onOpen: Open }) {
  const clock = useChClock();
  const r = roadTo(events, now);
  if (!r)
    return range.from <= now.date && range.to > now.date ? (
      <section className="ch-cw ch-cw-road" aria-label="Next competition">
        <div className="ch-cw__head">
          <h3>Next competition</h3>
        </div>
        <div className="ch-cw-road__way is-none" aria-hidden="true">
          <i className="ch-cw-road__now" />
          <span className="ch-cw-road__flag">
            <Icon icon={Flag} size={13} />
          </span>
        </div>
        <p className="ch-cw__none ch-num">No qualifier or tournament on the calendar through {shortDate(range.to)}.</p>
      </section>
    ) : null;
  const { event: e, days, practices, leaves } = r;
  const spanDays = Math.max(1, days);
  const left = (d: string) => `${(daysBetween(now.date, d) / spanDays) * 100}%`;
  const practiceDays = [...new Set(practices.map((p) => p.date))];
  return (
    <section className="ch-cw ch-cw-road" aria-label="Next competition">
      <div className="ch-cw__head">
        <h3>Next competition</h3>
        <span className="ch-num">{whenOf(e.date, now)}</span>
      </div>
      <button data-ctl="CTL-P006-244" type="button" className="ch-cw-road__open" onClick={() => (haptic('select'), onOpen(e.id, e.date))}>
        <span className="ch-cw-road__days ch-num">
          <b>{days}</b>
          <span>{days === 1 ? 'day' : 'days'}</span>
        </span>
        <span className="ch-cw-road__t">
          <b>{e.title}</b>
          <span>{[e.location, e.allDay ? null : startLabel(e, true, clock)].filter(Boolean).join(', ') || 'All day'}</span>
        </span>
        <Icon icon={ChevronRight} size={16} />
      </button>
      {days > 0 && (
        <div className="ch-cw-road__way" aria-hidden="true">
          <i className="ch-cw-road__now" />
          {practiceDays.map((d) => (
            <i key={d} className="ch-cw-road__p" style={{ left: left(d) }} />
          ))}
          <span className="ch-cw-road__flag">
            <Icon icon={Flag} size={13} />
          </span>
        </div>
      )}
      <p className="ch-cw-road__s ch-num">
        <span>{practices.length ? `${plural(practices.length, 'practice')} before it` : 'No practice before it yet'}</span>
        {leaves && (
          <span>
            <Icon icon={Plane} size={13} />
            Leaves {whenOf(leaves.date, now).replace('Today', 'today').replace('Tomorrow', 'tomorrow')}
            {leaves.trip?.leaves != null ? ` at ${fmtHour(leaves.trip.leaves, true, clock)}` : leaves.allDay || leaves.start == null ? '' : ` at ${startLabel(leaves, true, clock)}`}
          </span>
        )}
      </p>
    </section>
  );
}

/** Coach: two hours in daylight when everyone is free, on days with no practice yet. A press starts the event there. */
export function OpenTimes({ events, people, terms, now, to, light, onNew }: { events: ChCalEvent[]; people: ReadonlyMap<string, ChCalPerson>; /** null: the classes didn't load. */ terms: ChClassTerms | null; now: ChNow; to: string; light?: (d: string) => ChDaylight; onNew: (date: string, win: [number, number]) => void }) {
  const clock = useChClock();
  if (!people.size || to < now.date) return null;
  const { times, unknown } = openForAll({ events, people, terms, now, to, light });
  const known = people.size - unknown;
  return (
    <section className="ch-cw ch-cw-open" aria-label="Open for everyone">
      <div className="ch-cw__head">
        <h3>Open for everyone</h3>
        <span>Next 7 days</span>
      </div>
      {times.length ? (
        <>
          <p className="ch-cw__lead">Two hours before dark, on days with no practice yet.</p>
          <ul className="ch-cw-open__l">
            {times.map(({ date, win }) => (
              <li key={date}>
                <button data-ctl="CTL-P006-245" type="button" aria-label={`Plan something ${whenOf(date, now)}, ${fmtHour(win[0], true, clock)} to ${fmtHour(win[1], true, clock)}`} onClick={() => (haptic('select'), onNew(date, win))}>
                  <b>{whenOf(date, now)}</b>
                  <span className="ch-num">
                    {fmtHour(win[0], false, clock)} to {fmtHour(win[1], true, clock)}
                  </span>
                  <span className="ch-cw-open__go">Plan it</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="ch-cw__none">No two hours before dark suit everyone on a day without a practice.</p>
      )}
      <p className="ch-cw__note ch-num">
        {terms === null ? 'Class schedules didn’t load, so only team events were checked.' : unknown ? (known ? `Class schedules saved for ${known} of ${people.size} players.` : 'No class schedules saved, so only team events were checked.') : 'Checked against everyone’s classes and team events.'}
      </p>
    </section>
  );
}
