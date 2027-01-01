'use client';

import { Bus } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChHomeDay } from '../../data/home';
import { useChClockText } from '../../lib/use-clock';
import { rebuiltHref } from '../../shell/nav';
import { HomeTile } from './HomeTile';
import { EMPTY_COPY } from '../../ui/empty-copy';
import { Icon } from '../../ui/Icon';
import { weekdayMonthDay } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { chTrail } from '../../lib/track';
import { TYPE_ICON } from '../calendar/type-icon';
import { TILE_FAILED, eventOver, weekAhead, weekDots, weekIsEmpty, weekLine, weekRange, type WeekDot, type WeekUpcoming } from './board-model';
import type { Fail } from './board-fail';
import { CALENDAR, tripHref } from './event-links';

/** How many of a day's events the desk's column names before "1 more". */
const DAY_EVENTS = 3;
/** How many of the week's events the phone lists under its seven days. */
const AHEAD_ROWS = 3;

/** "Wednesday, Dec 23, today: 2 events, 3:30 PM Team practice, 5:00 PM Short game": a day in words, for its link into the calendar. */
const dayWords = (d: WeekDot, day: ChHomeDay, t: (text: string) => string) => {
  const names = (day.events ?? []).slice(0, DAY_EVENTS).map((e) => `${t(e.timeLabel)} ${e.title}`);
  return `${d.name}, ${weekdayMonthDay(d.date).split(', ')[1]}${d.today ? ', today' : ''}: ${d.events === 0 ? 'no events' : plural(d.events, 'event')}${names.length ? `, ${names.join(', ')}` : ''}${day.trip ? `, on the road for ${day.trip}` : ''}${d.ring && !day.trip ? ', a competition' : ''}`;
};

const OUTLINE_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The empty card's outline: the week's seven days with their dates, and nothing on them. */
function OutlineWeek({ days, desk }: { days: readonly ChHomeDay[]; desk: boolean }) {
  return (
    <ol className={'ch-h-wk is-outline' + (desk ? ' is-ribbon' : '')} aria-hidden="true">
      {OUTLINE_DAYS.map((l, i) => (
        <li key={l} className={days[i]?.isToday ? 'is-today' : undefined}>
          <em className="ch-h-wk__wd">{desk ? l : l.slice(0, 1)}</em>
          <b className="ch-h-wk__date ch-num">{days[i]?.dayOfMonth ?? ''}</b>
          {!desk && <i className="ch-h-wk__dot is-hollow" />}
        </li>
      ))}
    </ol>
  );
}

/** "Winter qualifier · Round 1" as "Winter qualifier, Round 1": in a narrow column a dot is left alone at a line's edge, a comma isn't. */
const unstranded = (title: string) => title.replace(/ · /g, ', ');

/** A day on the desk: what is on, in time order, each with its time; a trip across it; and nothing said as nothing. */
function DayEvents({ day, today, now }: { day: ChHomeDay; today: string | null; now: Date | null }) {
  const t = useChClockText();
  const events = day.events ?? [];
  const more = day.eventCount - Math.min(events.length, DAY_EVENTS);
  return (
    <div className="ch-h-wk__ev" aria-hidden="true">
      {day.trip && (
        <span className="ch-h-wk__trip">
          <Icon icon={Bus} size={14} />
          {day.trip}
        </span>
      )}
      {events.slice(0, DAY_EVENTS).map((e) => (
        <span key={e.id} className={'ch-h-wk__e is-' + e.type + (eventOver(e, day, today, now) ? ' is-over' : '')}>
          <span className="ch-num">{t(e.timeLabel)}</span>
          <b>{unstranded(e.title)}</b>
        </span>
      ))}
      {more > 0 && <span className="ch-h-wk__more ch-num">{events.length ? `${more} more` : plural(more, 'event')}</span>}
      {day.eventCount === 0 && !day.trip && <span className="ch-h-wk__free">Nothing on</span>}
    </div>
  );
}

/** The phone's list under its seven days: what is still ahead after Up next, each opening its event. */
function Ahead({ rows, calendar, who }: { rows: WeekUpcoming[]; calendar: string | null; who: 'coach' | 'player' }) {
  const t = useChClockText();
  return (
    <ul className="ch-h-wkl">
      {rows.slice(0, AHEAD_ROWS).map((r) => {
        const href = r.tripId ? rebuiltHref(tripHref(r.tripId), who) : calendar && `${calendar}?date=${r.date}&event=${r.id}`;
        const mark = r.tripId ? Bus : r.type === 'qualifier' || r.type === 'tournament' ? TYPE_ICON[r.type] : null;
        const body = (
          <>
            <span className="ch-h-wkl__t ch-num">
              <b>{r.day}</b>
              <span>{t(r.time)}</span>
            </span>
            <span className="ch-h-wkl__title">{unstranded(r.title)}</span>
            {mark && (
              <span className="ch-h-wkl__mark" aria-hidden="true">
                <Icon icon={mark} size={16} />
              </span>
            )}
          </>
        );
        return (
          <li key={r.id}>
            {href ? (
              <Link data-ctl="CTL-P002-113" prefetch={false} href={href} className="ch-h-wkl__row" data-ch-press="" onClick={() => chTrail('home open week event')}>
                {body}
              </Link>
            ) : (
              <span className="ch-h-wkl__row">{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * This week. On the desk it is the full-width ribbon: seven dated days, each with its events by time, today in brass, and every day
 * opens the calendar on that day. On the phone the seven days are the strip (a day opens the calendar on it), and under it the next
 * events after the one Up next carries. Empty when no event and no trip.
 */
export function WeekTile({
  days,
  note,
  fail,
  desk = false,
  action,
  className,
  who = 'coach',
  now = null,
  skip = null,
}: {
  days: readonly ChHomeDay[];
  note: { weekday: string; title: string } | null | undefined;
  fail: Fail;
  desk?: boolean;
  /** A coach's New event, on the phone and only if Up next didn't carry it. */
  action?: ReactNode;
  className?: string;
  who?: 'coach' | 'player';
  /** The page's clock, so an event that has ended steps back. */
  now?: Date | null;
  /** The event Up next already shows: the phone's list starts after it. */
  skip?: string | null;
}) {
  const t = useChClockText();
  const base = { tile: 'week', title: 'This week', className } as const;
  if (fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.week.what} reassure={TILE_FAILED.week.reassure} quiet={fail === 'quiet'} visual={<OutlineWeek days={days} desk={desk} />} />;
  if (weekIsEmpty(days))
    return (
      <HomeTile
        {...base}
        mode="empty"
        visual={<OutlineWeek days={days} desk={desk} />}
        line={EMPTY_COPY.noEvents('this week')}
        sentence={who === 'coach' ? 'Events you add show on their day.' : 'Your coach’s events show on their day.'}
        action={action}
      />
    );
  const dots = weekDots(days);
  const today = days.find((d) => d.isToday)?.date ?? null;
  const calendar = rebuiltHref(CALENDAR, who);
  const ahead = desk ? [] : weekAhead(days, now, skip);
  const named = days.some((d) => d.events?.length || d.tripId);
  // Without the events' names (an older read), the line for the next notable one stands in for the list.
  const line = named ? null : weekLine(note);
  const left = ahead.length - AHEAD_ROWS;
  return (
    <HomeTile data-ctl="CTL-P002-105" {...base} meta={days.length === 7 ? weekRange(days[0]!.date, days[6]!.date) : undefined} href={calendar} linkLabel="Open the calendar">
      <ol className={'ch-h-wk' + (desk ? ' is-ribbon' : '')}>
        {dots.map((d, i) => {
          const day = days[i]!;
          return (
            <li key={d.date} className={[d.today && 'is-today', today && d.date < today && 'is-past', d.ring && 'is-big'].filter(Boolean).join(' ') || undefined} aria-current={d.today ? 'date' : undefined}>
              <em className="ch-h-wk__wd" aria-hidden="true">
                {desk ? day.weekday.slice(0, 3) : d.letter}
              </em>
              <b className={'ch-h-wk__date ch-num' + (d.today ? ' ch-br-chosen' : '')} aria-hidden="true">
                {day.dayOfMonth}
              </b>
              {desk ? (
                <DayEvents day={day} today={today} now={now} />
              ) : (
                <span className="ch-h-wk__dots" aria-hidden="true">
                  {Array.from({ length: d.dots }, (_, n) => (
                    <i key={n} className={'ch-h-wk__dot' + (d.ring && n === 0 ? ' is-big' : '')} />
                  ))}
                </span>
              )}
              {calendar ? (
                <Link data-ctl="CTL-P002-106" prefetch={false} href={`${calendar}?view=day&date=${d.date}`} className="ch-h-wk__go" aria-label={dayWords(d, day, t)} />
              ) : (
                <span className="ch-sr-only">{dayWords(d, day, t)}</span>
              )}
            </li>
          );
        })}
      </ol>
      {line && <p className="ch-h-wk__line">{line}</p>}
      {!desk && named && (ahead.length > 0 ? <Ahead rows={ahead} calendar={calendar} who={who} /> : <p className="ch-h-wk__line is-quiet">Nothing else this week</p>)}
      {left > 0 && <p className="ch-h-wk__line is-quiet ch-num">{`${left} more this week`}</p>}
    </HomeTile>
  );
}
