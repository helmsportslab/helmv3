'use client';

/** The calendar: demos, calls and meetings by month, week or day, with the follow-ups due on each day. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addDays, addMonths, addWeeks, eachDayOfInterval, endOfDay, endOfMonth, endOfWeek, format, isSameMonth, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import { IconChevronLeft, IconChevronRight, IconPlus } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { createClient } from '@/lib/supabase/client';
import { describeError } from '@/lib/utils/describe-error';
import { cn } from '@/lib/utils';
import type { Coach } from '../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { Agenda } from './calendar/Agenda';
import { plansByDay, type CalendarViewMode, type CRMEvent } from './calendar/calendar-items';
import { HourGrid } from './calendar/HourGrid';
import { MonthGrid, MonthPicker } from './calendar/MonthGrid';
import { CrmSegmented } from './shell/CrmSegmented';
import { CrmNotice } from './shell/CrmNotice';

export type { CalendarViewMode, CRMEvent, CRMEventType } from './calendar/calendar-items';

const VIEWS = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
] as const;

const MOVE = { month: addMonths, week: addWeeks, day: addDays } as const;

interface CalendarViewProps {
  /** For the follow-ups due. */
  coaches?: readonly Coach[];
  onOpenCoach?: (coachId: string) => void;
  onEventClick?: (event: CRMEvent) => void;
  /** Midnight when only a day was pressed. */
  onSlotClick?: (date: Date) => void;
  googleConnected?: boolean;
  onConnectGoogle?: () => void;
  /** Bump after an event is saved or deleted to reload the visible range. */
  refreshKey?: number;
}

const NO_COACHES: readonly Coach[] = [];

export function CalendarView({ coaches = NO_COACHES, onOpenCoach, onEventClick, onSlotClick, googleConnected, onConnectGoogle, refreshKey = 0 }: CalendarViewProps) {
  const [view, setView] = useState<CalendarViewMode>('month');
  const [date, setDate] = useState(() => new Date());
  const [events, setEvents] = useState<CRMEvent[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | string>('loading');
  const phone = useMediaQuery('(max-width: 767px)');
  const [db] = useState(() => createClient());

  const range = useMemo(() => {
    if (view === 'month') return { start: startOfWeek(startOfMonth(date)), end: endOfWeek(endOfMonth(date)) };
    if (view === 'week') return { start: startOfWeek(date), end: endOfWeek(date) };
    return { start: startOfDay(date), end: endOfDay(date) };
  }, [date, view]);
  const from = range.start.toISOString();
  const to = range.end.toISOString();

  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    setState('loading');
    const { data, error } = await db.rpc('get_crm_events_in_range', { p_start: from, p_end: to });
    // A slow answer for a month already left must not replace this one's.
    if (mine !== turn.current) return;
    if (error) {
      setState(describeError(error));
      return;
    }
    setEvents((data ?? []) as CRMEvent[]);
    setState('ready');
  }, [db, from, to]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const plans = useMemo(() => plansByDay(events, coaches), [events, coaches]);
  const days = useMemo(() => eachDayOfInterval({ start: from, end: to }), [from, to]);
  const failed = state !== 'loading' && state !== 'ready';
  const openDay = (day: Date) => { setDate(day); setView('day'); };
  const shared = { plans, onEvent: (event: CRMEvent) => onEventClick?.(event), onCoach: (id: string) => onOpenCoach?.(id) };
  const title =
    view === 'month' ? format(date, 'MMMM yyyy')
    : view === 'day' ? format(date, phone ? 'EEE, MMM d' : 'EEEE, MMMM d')
    : `${format(range.start, 'MMM d')} to ${format(range.end, isSameMonth(range.start, range.end) ? 'd' : 'MMM d')}`;

  const connect = !googleConnected && onConnectGoogle && (
    <Button variant="ghost" onClick={onConnectGoogle} className={CRM_SECONDARY_ACTION_CLASS}>Connect Google<span className="sr-only"> Calendar</span></Button>
  );

  return (
    <div className="space-y-4">
      <div className="crm-cal__bar">
        <div className="flex items-center gap-1">
          <h2 className="crm-section mr-2 max-md:flex-1" aria-live="polite">{title}</h2>
          <IconButton variant="default" aria-label={`Previous ${view}`} onClick={() => setDate((d) => MOVE[view](d, -1))} className={CRM_ICON_ACTION_CLASS}><IconChevronLeft size={18} aria-hidden /></IconButton>
          <Button variant="ghost" onClick={() => setDate(new Date())} className={CRM_SECONDARY_ACTION_CLASS}>Today</Button>
          <IconButton variant="default" aria-label={`Next ${view}`} onClick={() => setDate((d) => MOVE[view](d, 1))} className={CRM_ICON_ACTION_CLASS}><IconChevronRight size={18} aria-hidden /></IconButton>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CrmSegmented label="Show" value={view} options={VIEWS} onChange={setView} />
          {!phone && connect}
          <Button variant="primary" onClick={() => onSlotClick?.(startOfDay(view === 'day' || phone ? date : new Date()))} className={cn(CRM_PRIMARY_ACTION_CLASS, 'max-md:ml-auto')}>
            <IconPlus size={16} aria-hidden />
            Schedule
          </Button>
        </div>
      </div>

      {failed && (
        <CrmNotice tone="danger" title="Couldn’t load the events" action={<Button variant="ghost" onClick={() => void load()} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
          Only follow-ups are shown. {state}
        </CrmNotice>
      )}

      <div aria-busy={state === 'loading'}>
        {view === 'day' ? (
          <HourGrid days={[date]} onSlot={(at) => onSlotClick?.(at)} {...shared} />
        ) : view === 'week' ? (
          phone ? <Agenda days={days} {...shared} /> : <HourGrid days={days} onSlot={(at) => onSlotClick?.(at)} onDay={openDay} {...shared} />
        ) : phone ? (
          <div className="space-y-4">
            <MonthPicker days={days} month={date} plans={plans} onPick={setDate} />
            <Agenda days={[date]} {...shared} />
          </div>
        ) : (
          <MonthGrid days={days} month={date} onSlot={(at) => onSlotClick?.(at)} onDay={openDay} {...shared} />
        )}
      </div>
      {googleConnected && <p className="crm-card__note">Events here are also on your Google Calendar.</p>}
      {phone && connect}
    </div>
  );
}
