'use client';

import { useEffect, useState } from 'react';
import { format, isToday, isTomorrow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { describeError } from '@/lib/utils/describe-error';
import type { CRMEvent } from '../CalendarView';
import { CrmCard } from '../shell/parts';

const day = (d: Date) => (isToday(d) ? 'Today' : isTomorrow(d) ? 'Tomorrow' : format(d, 'EEE, MMM d'));

/** The next three things on the calendar. */
export function ComingUpCard({ refreshKey, onOpenEvent, onOpenCalendar }: {
  refreshKey: number;
  onOpenEvent: (event: CRMEvent) => void;
  onOpenCalendar: () => void;
}) {
  const [events, setEvents] = useState<CRMEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const from = new Date();
    const to = new Date(from.getTime() + 60 * 86_400_000);
    createClient()
      .rpc('get_crm_events_in_range', { p_start: from.toISOString(), p_end: to.toISOString() })
      .then(({ data, error: failed }) => {
        if (!live) return;
        if (failed) return setError(describeError(failed));
        setError(null);
        const next = ((data ?? []) as CRMEvent[]).filter((e) => e.status !== 'cancelled');
        setEvents(next.sort((a, b) => a.start_time.localeCompare(b.start_time)).slice(0, 3));
      });
    return () => { live = false; };
  }, [refreshKey]);

  return (
    <CrmCard title="Coming up">
      {error ? (
        <p className="crm-card__empty text-fw-danger-ink!">Couldn&rsquo;t load the calendar.</p>
      ) : !events || events.length === 0 ? (
        <p className="crm-card__empty">{events ? 'Nothing booked in the next 60 days.' : 'Loading the calendar'}</p>
      ) : (
        <ul className="crm-rows">
          {events.map((event) => {
            const at = new Date(event.start_time);
            return (
              <li key={event.id}>
                <Button variant="ghost" onClick={() => onOpenEvent(event)} className="crm-person">
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{event.title}</span>
                    <span className="crm-row-line">
                      {[event.all_day ? day(at) : `${day(at)}, ${format(at, 'h:mm a')}`, event.coach_school].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="ghost" onClick={onOpenCalendar} className="crm-more">Open calendar</Button>
    </CrmCard>
  );
}
