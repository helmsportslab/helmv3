'use client';

/**
 * This week (RD-003, tile 3): the next event's time in large type, its title and "Today · Green 2", over a seven-day strip
 * from today: weekday letter and date, today selected in ink, a dot on a day with events, a flag on a day with a trip or a
 * qualifier. Empty: EMPTY_COPY's "No events this week" with the strip drawn and no dots.
 */
import { Flag } from 'lucide-react';
import type { ChTeamHub } from '../../../../data/hub';
import { EMPTY_COPY } from '../../../../ui/empty-copy';
import { Icon } from '../../../../ui/Icon';
import { nextEvent, nextEventWhere, splitTime, weekStrip } from '../board-model';
import { Tile, TileFailed, type OpenTile } from './Tile';

export function WeekTile({ week, role, covered, open }: { week: ChTeamHub['week']; role: ChTeamHub['role']; covered: boolean; open: OpenTile }) {
  const coach = role === 'coach';
  if (week.error) {
    return (
      <Tile index={2} tab="week" title="This week" aside="Calendar" open={open} className="is-failed">
        <TileFailed what="the next 7 days" code="CH-10201" covered={covered} />
      </Tile>
    );
  }
  const days = weekStrip(week.days);
  const next = nextEvent(week.days);
  return (
    <Tile index={2} tab="week" title="This week" aside="Calendar" open={open} className={'ch-sl-week' + (next ? '' : ' is-empty')}>
      {next ? (
        <div className="ch-sl-week__next">
          <b className="ch-sl-week__time ch-num">
            {splitTime(next.time).figure}
            {splitTime(next.time).suffix ? <small>{splitTime(next.time).suffix}</small> : null}
          </b>
          <span className="ch-sl-week__what">
            <b>{next.title}</b>
            <span>{nextEventWhere(next.day, week.days[0], next.place, next.now)}</span>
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
          <li key={d.date} className={(d.today ? 'is-today ' : '') + (d.dot ? 'has-dot ' : '')} aria-current={d.today ? 'date' : undefined}>
            <span className="ch-sl-days__w" aria-hidden="true">
              {d.letter}
            </span>
            <b className="ch-num">{d.day}</b>
            {d.flag ? <Icon icon={Flag} size={11} /> : d.dot ? <i aria-hidden="true" /> : <i className="is-none" aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </Tile>
  );
}
