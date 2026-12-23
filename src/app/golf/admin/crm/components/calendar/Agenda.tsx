'use client';

import { format, isToday, isTomorrow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { CrmCard } from '../shell/parts';
import { KINDS, planFor, type CRMEvent, type DayPlan } from './calendar-items';

const dayWords = (day: Date) => (isToday(day) ? 'Today' : isTomorrow(day) ? 'Tomorrow' : format(day, 'EEEE, MMMM d'));

/** Days as lists, for a phone. */
export function Agenda({ days, plans, onEvent, onCoach }: {
  days: readonly Date[];
  plans: ReadonlyMap<string, DayPlan>;
  onEvent: (event: CRMEvent) => void;
  onCoach: (coachId: string) => void;
}) {
  return (
    <div className="space-y-4">
      {days.map((day) => {
        const { events, followUps } = planFor(plans, day);
        return (
          <CrmCard key={day.toISOString()} title={dayWords(day)} note={isToday(day) || isTomorrow(day) ? format(day, 'EEEE, MMMM d') : undefined}>
            {events.length + followUps.length === 0 ? <p className="crm-card__empty">Nothing planned.</p> : (
              <ul className="crm-rows">
                {events.map((event) => (
                  <li key={event.id}>
                    <Button variant="ghost" onClick={() => onEvent(event)} className="crm-person">
                      <i aria-hidden className="crm-dot" style={{ background: KINDS[event.event_type].color }} />
                      <span className="min-w-0 flex-1">
                        <span className="crm-row-name">{event.title}</span>
                        <span className="crm-row-line">{[event.coach_school, event.location].filter(Boolean).join(', ') || KINDS[event.event_type].label}</span>
                      </span>
                      <span className="crm-row-when self-center">{event.status === 'cancelled' ? 'Cancelled' : event.all_day ? 'All day' : format(new Date(event.start_time), 'h:mm a')}</span>
                    </Button>
                  </li>
                ))}
                {followUps.map((coach) => (
                  <li key={coach.id}>
                    <Button variant="ghost" onClick={() => onCoach(coach.id)} className="crm-person">
                      <i aria-hidden className="crm-dot" style={{ background: KINDS.follow_up.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="crm-row-name">Follow up: {coach.name}</span>
                        <span className="crm-row-line">{coach.school}</span>
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CrmCard>
        );
      })}
    </div>
  );
}
