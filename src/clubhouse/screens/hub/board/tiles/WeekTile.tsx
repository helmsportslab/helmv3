'use client';

/**
 * This week (RD-003, tile 3): the next event's time in large type, its title and "Today · Green 2", over a seven-day strip
 * from today: weekday letter and date, today selected in ink, a dot on a day with events, a flag on a day with a trip or a
 * qualifier. Empty: EMPTY_COPY's "No events this week" with the strip drawn and no dots.
 */
import { CalendarDays, Flag } from 'lucide-react';
import type { ChHubRsvp, ChRsvp, ChTeamHub } from '../../../../data/hub';
import { EMPTY_COPY } from '../../../../ui/empty-copy';
import { Icon } from '../../../../ui/Icon';
import { nextEvent, nextEventWhere, splitTime, weekStrip } from '../board-model';
import { eventsAfterNext, notAcceptedCount } from '../../detail/model';
import { Tile, TileFailed, type OpenTile } from './Tile';

/** Where the next event's replies stand, in the owner's words: who has not accepted. Nothing when nobody was asked. */
function replyWords(r: ChHubRsvp | undefined, coach: boolean, mine: ChRsvp | undefined): { text: string; open: boolean } | null {
  if (!r) return null;
  if (coach) {
    const not = notAcceptedCount(r.counts);
    if (not == null) return null;
    return not ? { text: `${not} not accepted`, open: true } : { text: 'All accepted', open: false };
  }
  return (mine ?? r.mine) === 'accepted' ? { text: 'You accepted', open: false } : { text: 'Not accepted yet', open: true };
}

export function WeekTile({
  week,
  rsvps,
  replies,
  role,
  covered,
  open,
}: {
  week: ChTeamHub['week'];
  rsvps: ChTeamHub['rsvps'];
  replies: ReadonlyMap<string, ChRsvp>;
  role: ChTeamHub['role']; covered: boolean; open: OpenTile }) {
  const coach = role === 'coach';
  if (week.error) {
    return (
      <Tile index={2} tab="week" icon={CalendarDays} title="This week" aside="Calendar" open={open} className="is-failed">
        <TileFailed what="the next 7 days" code="CH-10201" covered={covered} />
      </Tile>
    );
  }
  const days = weekStrip(week.days);
  const next = nextEvent(week.days);
  const asked = next && !rsvps.error ? rsvps.rows.find((r) => r.eventId === next.id) : undefined;
  const answer = replyWords(asked, coach, asked && replies.get(asked.eventId));
  const later = eventsAfterNext(week.days);
  return (
    <Tile index={2} tab="week" icon={CalendarDays} title="This week" aside="Calendar" open={open} className={'ch-sl-week' + (next ? '' : ' is-empty')}>
      {next ? (
        <div className="ch-sl-week__next">
          <b className="ch-sl-week__time ch-num">
            {splitTime(next.time).figure}
            {splitTime(next.time).suffix ? <small>{splitTime(next.time).suffix}</small> : null}
          </b>
          <span className="ch-sl-week__what">
            <b>{next.title}</b>
            <span>{nextEventWhere(next.day, week.days[0], next.place, next.now)}</span>
            {answer ? <em className={'ch-hd-answer ch-num' + (answer.open ? ' is-open' : '')}>{answer.text}</em> : null}
          </span>
        </div>
      ) : (
        <div className="ch-sl-week__none">
          <b>{EMPTY_COPY.noEvents('this week')}</b>
          {coach ? <span>Events you add in Calendar show up here.</span> : null}
        </div>
      )}
      <ol className="ch-sl-days" aria-label="The next seven days">
        {days.map((d) => (
          <li key={d.date} className={(d.today ? 'is-today ch-br-chosen ' : '') + (d.dot ? 'has-dot ' : '')} aria-current={d.today ? 'date' : undefined}>
            <span className="ch-sl-days__w" aria-hidden="true">
              {d.letter}
            </span>
            <b className="ch-num">{d.day}</b>
            {d.flag ? <Icon icon={Flag} size={11} /> : d.dot ? <i aria-hidden="true" /> : <i className="is-none" aria-hidden="true" />}
          </li>
        ))}
      </ol>
      {later.length ? (
        <ul className="ch-hd-later" aria-label="After that">
          {later.map(({ day, event }) => (
            <li key={event.id}>
              <span className="ch-num">{`${day.date === week.days[0]?.date ? 'Today' : day.weekday} ${event.time}`}</span>
              <b>{event.title}</b>
            </li>
          ))}
        </ul>
      ) : null}
    </Tile>
  );
}
