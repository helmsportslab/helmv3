'use client';

import type { CSSProperties } from 'react';
import { format, isToday, setHours, setMinutes, startOfDay } from 'date-fns';
import { Button } from '@/components/ui/button';
import { columnsOf, foldCrowded, hoursFor, KINDS, planFor, type CRMEvent, type DayPlan, shortTitle } from './calendar-items';

const HOUR = 56;
const hourWords = (hour: number) => format(setHours(startOfDay(new Date()), hour), 'h a');

/** A day or a week, hour by hour. What has a date but no time stands above the hours. */
export function HourGrid({ days, plans, onSlot, onDay, onEvent, onCoach }: {
  days: readonly Date[];
  plans: ReadonlyMap<string, DayPlan>;
  onSlot: (date: Date) => void;
  onDay?: (date: Date) => void;
  onEvent: (event: CRMEvent) => void;
  onCoach: (coachId: string) => void;
}) {
  const single = days.length === 1;
  const hours = hoursFor(days.flatMap((day) => planFor(plans, day).events));
  const untimed = days.some((day) => { const p = planFor(plans, day); return p.followUps.length > 0 || p.events.some((e) => e.all_day); });
  return (
    <section aria-label={single ? format(days[0]!, 'EEEE, MMMM d') : 'The week'} className="crm-card overflow-x-auto">
      <div className="crm-hours" style={{ '--days': days.length, '--hour': `${HOUR}px`, minWidth: single ? undefined : 720 } as CSSProperties}>
        {!single && (
          <div className="crm-hours__head">
            <span />
            {days.map((day) => (
              <span key={day.toISOString()}>
                {format(day, 'EEE')}
                <span className="crm-cal__date" data-today={isToday(day) ? '' : undefined}>{format(day, 'd')}</span>
              </span>
            ))}
          </div>
        )}
        {untimed && (
          <div className="crm-hours__untimed">
            <span>Any time</span>
            {days.map((day) => {
              const { events, followUps } = planFor(plans, day);
              const line = (key: string, color: string, text: string, onClick: () => void) => (
                <Button key={key} variant="ghost" onClick={onClick} className="crm-cal__line" style={{ '--kind': color } as CSSProperties}><span className="truncate">{text}</span></Button>
              );
              return (
                <div key={day.toISOString()}>
                  {events.filter((e) => e.all_day).map((e) => line(e.id, KINDS[e.event_type].color, e.title, () => onEvent(e)))}
                  {!single && followUps.length > 2
                    ? line('all', KINDS.follow_up.color, `${followUps.length} follow-ups`, () => onDay?.(day))
                    : followUps.map((c) => line(c.id, KINDS.follow_up.color, single ? `Follow up: ${c.name}, ${c.school}` : c.name, () => onCoach(c.id)))}
                </div>
              );
            })}
          </div>
        )}
        <div className="crm-hours__body">
          <div aria-hidden>{hours.map((hour) => <span key={hour} className="crm-hours__hour">{hourWords(hour)}</span>)}</div>
          {days.map((day) => {
            const timed = planFor(plans, day).events.filter((e) => !e.all_day);
            const columns = columnsOf(timed);
            const { shown, more, place } = single ? { shown: timed, more: [], place: (id: string) => columns.get(id)! } : foldCrowded(timed);
            const box = (from: Date, to: Date) => {
              const top = (from.getHours() - hours[0]! + from.getMinutes() / 60) * HOUR;
              const minutes = Math.max(30, (to.getTime() - from.getTime()) / 60_000);
              return { top, height: Math.min((minutes / 60) * HOUR, hours.length * HOUR - top) - 2 };
            };
            return (
              <div key={day.toISOString()} className="relative">
                {hours.map((hour) => (
                  <Button key={hour} variant="ghost" onClick={() => onSlot(setHours(setMinutes(startOfDay(day), 0), hour))} className="crm-hours__slot">
                    <span className="sr-only">Schedule on {format(day, 'EEEE, MMMM d')} at {hourWords(hour)}</span>
                  </Button>
                ))}
                {shown.map((event) => {
                  const start = new Date(event.start_time);
                  const end = new Date(event.end_time);
                  const { top, height } = box(start, end);
                  const { column, of } = place(event.id);
                  return (
                    <Button
                      key={event.id}
                      variant="ghost"
                      onClick={() => onEvent(event)}
                      data-off={event.status === 'cancelled' || undefined}
                      className="crm-hours__event"
                      style={{ '--kind': KINDS[event.event_type].color, top, height, left: `calc(${(column / of) * 100}% + 3px)`, width: `calc(${100 / of}% - 6px)` } as CSSProperties}
                    >
                      <span className="crm-hours__title">{event.status === 'cancelled' && <span className="sr-only">Cancelled: </span>}{days.length > 1 ? shortTitle(event.title) : event.title}</span>
                      {height > 40 && <span className="crm-row-line">{[`${format(start, 'h:mm')} to ${format(end, 'h:mm a')}`, single && event.location].filter(Boolean).join(', ')}</span>}
                      {height > 60 && event.coach_name && <span className="crm-row-line">{[event.coach_name, single && event.coach_school].filter(Boolean).join(', ')}</span>}
                    </Button>
                  );
                })}
                {more.map((fold) => (
                  <Button key={fold.from} variant="ghost" onClick={() => onDay?.(day)} className="crm-hours__event crm-hours__more" style={box(new Date(fold.from), new Date(fold.to))}>
                    {fold.count} more<span className="sr-only"> on {format(day, 'EEEE, MMMM d')}</span>
                  </Button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
