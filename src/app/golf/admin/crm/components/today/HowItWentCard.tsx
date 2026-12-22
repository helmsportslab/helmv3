'use client';

import { useEffect, useState } from 'react';
import { format, isToday, isYesterday } from 'date-fns';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import type { CRMEvent } from '../CalendarView';
import { saveNoShow } from '../calendar/no-show';
import { errorText } from '../error-text';
import { CrmCard } from '../shell/parts';

const DAYS = 14;
/** The rest wait behind "Show all", so a busy week doesn't push the follow-ups off the page. */
const SHOWN = 3;
const MEETINGS = new Set(['demo', 'meeting', 'call']);
const day = (d: Date) => (isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : format(d, 'EEE, MMM d'));

/** Meetings that are over, which nobody has said a word about. Without this the CRM can't tell who we met. */
export function HowItWentCard({ refreshKey, onFinish, onNoShow }: {
  refreshKey: number;
  /** Opens the event at "How did it go?". */
  onFinish: (event: CRMEvent) => void;
  onNoShow: (coachId: string | null, followUpAt: string | null) => void;
}) {
  const [events, setEvents] = useState<CRMEvent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    const now = new Date();
    createClient()
      .rpc('get_crm_events_in_range', { p_start: new Date(now.getTime() - DAYS * 86_400_000).toISOString(), p_end: now.toISOString() })
      .then(({ data, error }) => {
        // "Coming up" reads the same calendar, and says so when it can't.
        if (!live || error) return;
        setEvents(((data ?? []) as CRMEvent[])
          .filter((e) => MEETINGS.has(e.event_type) && (e.status === 'scheduled' || e.status === 'rescheduled') && Date.parse(e.end_time) <= now.getTime())
          .sort((a, b) => b.start_time.localeCompare(a.start_time)));
      });
    return () => { live = false; };
  }, [refreshKey]);

  const missed = async (event: CRMEvent) => {
    setBusy(event.id);
    try {
      const { next } = await saveNoShow(event);
      setEvents((prev) => prev.filter((e) => e.id !== event.id));
      toast.success('Marked as a no-show', next ? `Finding another time with ${event.coach_name ?? 'them'} is on Today tomorrow.` : undefined);
      onNoShow(event.coach_id, next);
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(null);
    }
  };

  if (events.length === 0) return null;
  return (
    <CrmCard title="How did it go?" note={events.length === 1 ? 'One meeting is over' : `${events.length} meetings are over`}>
      <ul className="crm-rows">
        {(all ? events : events.slice(0, SHOWN)).map((event) => {
          const at = new Date(event.start_time);
          return (
            <li key={event.id} className="flex flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3">
              <span className="min-w-0 flex-1 max-md:basis-full">
                <span className="crm-row-name">{event.title}</span>
                <span className="crm-row-line">{[event.all_day ? day(at) : `${day(at)}, ${format(at, 'h:mm a')}`, [event.coach_name, event.coach_school].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</span>
              </span>
              <Button variant="ghost" disabled={busy !== null} onClick={() => onFinish(event)} aria-label={`${event.title} happened`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'px-3 max-md:flex-1')}>It happened</Button>
              <Button variant="ghost" disabled={busy !== null} onClick={() => void missed(event)} aria-label={`${event.title}: they didn’t come`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'px-3 max-md:flex-1')}>No-show</Button>
            </li>
          );
        })}
      </ul>
      {events.length > SHOWN && (
        <Button variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-more">{all ? 'Show fewer' : `Show all ${events.length}`}</Button>
      )}
    </CrmCard>
  );
}
