'use client';

import type { CSSProperties } from 'react';
import { format, isSameDay, isSameMonth, isToday } from 'date-fns';
import { Button } from '@/components/ui/button';
import { KINDS, planFor, type CRMEvent, type DayPlan, shortTitle } from './calendar-items';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHOWN = 3;

/** An event or follow-up as one line of the month. */
function Line({ color, time, off, children, onClick }: { color: string; time?: string; off?: boolean; children: string; onClick: () => void }) {
  return (
    <Button variant="ghost" onClick={onClick} data-off={off || undefined} className="crm-cal__line" style={{ '--kind': color } as CSSProperties}>
      {off && <span className="sr-only">Cancelled: </span>}
      {time && <span className="crm-cal__time">{time}</span>}
      <span className="truncate">{children}</span>
    </Button>
  );
}

/** The month on a desktop. A day is a cell with a button behind its lines, never around them: buttons don't nest. */
export function MonthGrid({ days, month, plans, onSlot, onDay, onEvent, onCoach }: {
  days: readonly Date[];
  month: Date;
  plans: ReadonlyMap<string, DayPlan>;
  onSlot: (date: Date) => void;
  onDay: (date: Date) => void;
  onEvent: (event: CRMEvent) => void;
  onCoach: (coachId: string) => void;
}) {
  return (
    <section aria-label={format(month, 'MMMM yyyy')} className="crm-card crm-cal">
      <div aria-hidden className="crm-cal__week crm-cal__week--names">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="crm-cal__week crm-cal__days">
        {days.map((day) => {
          const { events, followUps } = planFor(plans, day);
          const more = events.length - SHOWN;
          return (
            <div key={day.toISOString()} data-outside={isSameMonth(day, month) ? undefined : ''}>
              <Button variant="ghost" onClick={() => onSlot(day)} className="crm-cal__slot"><span className="sr-only">Schedule on {format(day, 'EEEE, MMMM d')}</span></Button>
              <span className="crm-cal__date" data-today={isToday(day) ? '' : undefined}>{format(day, 'd')}</span>
              {events.slice(0, SHOWN).map((event) => (
                <Line key={event.id} off={event.status === 'cancelled'} color={KINDS[event.event_type].color} time={event.all_day ? undefined : format(new Date(event.start_time), 'h:mm')} onClick={() => onEvent(event)}>{shortTitle(event.title)}</Line>
              ))}
              {more > 0 && <Button variant="ghost" onClick={() => onDay(day)} className="crm-cal__line">{`${more} more`}</Button>}
              {followUps.length > 0 && (
                <Line color={KINDS.follow_up.color} onClick={() => (followUps.length === 1 ? onCoach(followUps[0]!.id) : onDay(day))}>
                  {followUps.length === 1 ? followUps[0]!.name : `${followUps.length} follow-ups`}
                </Line>
              )}
            </div>
          );
        })}
      </div>
      <p className="crm-cal__key">
        {(['demo', 'meeting', 'call', 'follow_up', 'email_reminder'] as const).map((kind) => (
          <span key={kind}><i style={{ background: KINDS[kind].color }} />{KINDS[kind].label}</span>
        ))}
      </p>
    </section>
  );
}

/** The month on a phone: a day to press, with a dot for what is on it. The list under it shows that day. */
export function MonthPicker({ days, month, plans, onPick }: { days: readonly Date[]; month: Date; plans: ReadonlyMap<string, DayPlan>; onPick: (date: Date) => void }) {
  return (
    <section aria-label={format(month, 'MMMM yyyy')} className="crm-card px-2 pb-2 pt-3">
      <div aria-hidden className="crm-cal__week crm-cal__week--names">{WEEKDAYS.map((d) => <span key={d}>{d[0]}</span>)}</div>
      <div className="crm-cal__week">
        {days.map((day) => {
          const { events, followUps } = planFor(plans, day);
          const kinds = [...new Set([...events.map((e) => e.event_type), ...(followUps.length > 0 ? (['follow_up'] as const) : [])])].slice(0, 3);
          const on = events.length + followUps.length;
          return (
            <Button key={day.toISOString()} variant="ghost" aria-pressed={isSameDay(day, month)} onClick={() => onPick(day)} data-outside={isSameMonth(day, month) ? undefined : ''} className="crm-cal__pick">
              <span aria-hidden className="crm-cal__date" data-today={isToday(day) ? '' : undefined}>{format(day, 'd')}</span>
              <span className="sr-only">{format(day, 'EEEE, MMMM d')}{on > 0 ? `, ${on} planned` : ''}</span>
              <span aria-hidden className="crm-cal__dots">{kinds.map((kind) => <i key={kind} style={{ background: KINDS[kind].color }} />)}</span>
            </Button>
          );
        })}
      </div>
    </section>
  );
}
