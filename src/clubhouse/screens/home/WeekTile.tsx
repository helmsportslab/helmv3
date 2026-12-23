'use client';

import type { ReactNode } from 'react';
import type { ChAgendaRow, ChHomeDay } from '../../data/home';
import { useChClock } from '../../lib/use-clock';
import { rebuiltHref } from '../../shell/nav';
import { HomeTile } from './HomeTile';
import { EMPTY_COPY } from '../../ui/empty-copy';
import { plural } from '../../lib/plural';
import { TILE_FAILED, weekDots, weekIsEmpty, weekLine, weekLineIsLong } from './board-model';
import type { Fail } from './board-fail';
import { agendaDetail, agendaTime } from './agenda-clock';
import { CALENDAR } from './event-links';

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

/** Today's events as a short list, for the desk's wider card: the time, the title and where. */
function Agenda({ rows }: { rows: ChAgendaRow[] }) {
  const clock = useChClock();
  if (!rows.length) return null;
  return (
    <ul className="ch-h-agenda">
      {rows.slice(0, 3).map((r) => (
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
 * tournament or trip, and one line for the next notable event. The desk adds today's agenda. Empty when no event and no trip.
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
  const today = agenda?.filter((r) => r.when === 'today') ?? [];
  return (
    <HomeTile data-ctl="CTL-P002-105" {...base} className={weekLineIsLong(line) ? [className, 'is-long'].filter(Boolean).join(' ') : className} href={rebuiltHref(CALENDAR, who)} linkLabel="Open the calendar" ctl="CTL-P002-082">
      <ol className="ch-h-wk">
        {dots.map((d) => (
          <li key={d.date} className={d.today ? 'is-today' : undefined} aria-current={d.today ? 'date' : undefined}>
            <span aria-hidden="true">{d.letter}</span>
            <span className="ch-h-wk__dots" aria-hidden="true">
              {d.events + (d.ring && d.events === 0 ? 1 : 0) === 0 ? (
                <i className="ch-h-wk__dot is-muted" />
              ) : (
                Array.from({ length: Math.max(1, d.dots) }, (_, i) => <i key={i} className={'ch-h-wk__dot' + (d.ring && i === 0 ? ' is-ring' : '')} />)
              )}
            </span>
            <span className="ch-sr-only">{`${d.name}${d.today ? ', today' : ''}: ${d.events === 0 ? 'no events' : plural(d.events, 'event')}${d.ring ? ', a competition or trip' : ''}`}</span>
          </li>
        ))}
      </ol>
      {line && <p className="ch-h-wk__line">{line}</p>}
      {desk && <Agenda rows={today} />}
    </HomeTile>
  );
}
