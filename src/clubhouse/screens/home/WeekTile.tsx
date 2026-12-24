'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChAgendaRow, ChHomeDay } from '../../data/home';
import { useChClock } from '../../lib/use-clock';
import { rebuiltHref } from '../../shell/nav';
import { HomeTile } from './HomeTile';
import { EMPTY_COPY } from '../../ui/empty-copy';
import { weekdayMonthDay } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { TILE_FAILED, weekDots, weekIsEmpty, weekLine, type WeekDot } from './board-model';
import type { Fail } from './board-fail';
import { agendaDetail, agendaTime } from './agenda-clock';
import { CALENDAR } from './event-links';

/** The desk card lists at most this many events. */
const AGENDA_ROWS = 3;

/** "Wednesday, Dec 23, today: 2 events": a day in words, for its link into the calendar. */
const dayWords = (d: WeekDot) =>
  `${d.name}, ${weekdayMonthDay(d.date).split(', ')[1]}${d.today ? ', today' : ''}: ${d.events === 0 ? 'no events' : plural(d.events, 'event')}${d.ring ? ', a competition or trip' : ''}`;

const OUTLINE_DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The empty card's outline: the day letters, today ringed with an outlined pill, one hollow dot under each day. */
function OutlineWeek({ todayAt }: { todayAt: number }) {
  return (
    <ol className="ch-h-wk is-outline" aria-hidden="true">
      {OUTLINE_DAYS.map((l, i) => (
        <li key={i} className={i === todayAt ? 'is-today' : undefined}>
          <span>{l}</span>
          <i className="ch-h-wk__dot is-hollow" />
        </li>
      ))}
    </ol>
  );
}

/** Today's events, then the competitions later this week, as a short list for the desk's wider card: the time or day, the title and where. */
function Agenda({ rows }: { rows: ChAgendaRow[] }) {
  const clock = useChClock();
  if (!rows.length) return null;
  return (
    <ul className="ch-h-agenda">
      {rows.map((r) => (
        <li key={r.id}>
          <span className="ch-h-agenda__t ch-num">{agendaTime(r, clock)}</span>
          <span className="ch-h-agenda__b">
            <b>{r.title}</b>
            {agendaDetail(r, clock) && <span>{agendaDetail(r, clock)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * This week: day letters M to S with no dates under them, today as a pill, a dot per event, a ring for a qualifier,
 * tournament or trip, and one line for the next notable event. On the desk each day opens the calendar on that day; the
 * phone's half card is too narrow for seven of them (about 16 px a day), so there the card is the one link. The desk lists today's events
 * and the week's competitions, and then leaves out the line, which would name one of them twice. Empty when no event and no trip.
 */
export function WeekTile({
  days,
  note,
  agenda,
  fail,
  desk = false,
  action,
  className,
  who = 'coach',
}: {
  days: readonly ChHomeDay[];
  note: { weekday: string; title: string } | null | undefined;
  agenda?: ChAgendaRow[];
  fail: Fail;
  desk?: boolean;
  /** A coach's New event, on the phone and only if Up next didn't carry it. */
  action?: ReactNode;
  className?: string;
  who?: 'coach' | 'player';
}) {
  const base = { tile: 'week', title: 'This week', className } as const;
  if (fail) return <HomeTile {...base} mode="failed" what={TILE_FAILED.week.what} reassure={TILE_FAILED.week.reassure} quiet={fail === 'quiet'} />;
  if (weekIsEmpty(days)) {
    const at = days.findIndex((d) => d.isToday);
    return (
      <HomeTile
        {...base}
        mode="empty"
        visual={<OutlineWeek todayAt={at < 0 ? 0 : at} />}
        line={EMPTY_COPY.noEvents('this week')}
        sentence={who === 'coach' ? 'Events you add show as a dot on their day.' : 'Your coach’s events show as a dot on their day.'}
        action={action}
      />
    );
  }
  const dots = weekDots(days);
  const line = weekLine(note);
  const listed = desk ? (agenda ?? []).slice(0, AGENDA_ROWS) : [];
  const calendar = rebuiltHref(CALENDAR, who);
  return (
    <HomeTile data-ctl="CTL-P002-105" {...base} href={calendar} linkLabel="Open the calendar" ctl="CTL-P002-082">
      <ol className="ch-h-wk">
        {dots.map((d) => (
          <li key={d.date} className={d.today ? 'is-today' : undefined} aria-current={d.today ? 'date' : undefined}>
            <span aria-hidden="true">{d.letter}</span>
            <span className="ch-h-wk__dots" aria-hidden="true">
              {d.events + (d.ring && d.events === 0 ? 1 : 0) === 0 ? (
                <i className="ch-h-wk__dot is-muted" />
              ) : (
                Array.from({ length: Math.max(1, d.dots) }, (_, i) => <i key={i} className={'ch-h-wk__dot' + (d.ring && i === 0 ? ' is-ring is-flag' : '')} />)
              )}
            </span>
            {desk && calendar ? (
              <Link data-ctl="CTL-P002-106" prefetch={false} href={`${calendar}?view=day&date=${d.date}`} className="ch-h-wk__go" aria-label={dayWords(d)} />
            ) : (
              <span className="ch-sr-only">{dayWords(d)}</span>
            )}
          </li>
        ))}
      </ol>
      {line && !listed.some((r) => r.when === 'later') && <p className="ch-h-wk__line">{line}</p>}
      <Agenda rows={listed} />
    </HomeTile>
  );
}
