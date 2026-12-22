import { addDays, format, isSameDay, setHours, startOfDay } from 'date-fns';
import type { Coach } from '../../crm-config';

export type CRMEventType = 'demo' | 'follow_up' | 'call' | 'meeting' | 'email_reminder' | 'other';
export type CalendarViewMode = 'month' | 'week' | 'day';

export interface CRMEvent {
  id: string;
  title: string;
  description: string | null;
  event_type: CRMEventType;
  start_time: string;
  end_time: string;
  all_day: boolean;
  location: string | null;
  meeting_url: string | null;
  coach_id: string | null;
  coach_name: string | null;
  coach_school: string | null;
  status: string;
  google_event_id: string | null;
  /** 'google' when the coach booked it there. */
  source?: string | null;
}

export type FollowUp = Pick<Coach, 'id' | 'name' | 'school'>;
export interface DayPlan {
  events: CRMEvent[];
  /** Coaches whose next step is due that day. They have a date but no time. */
  followUps: FollowUp[];
}

export const KINDS: Record<CRMEventType, { label: string; color: string }> = {
  demo: { label: 'Demo', color: 'var(--fw-color-accent-700)' },
  meeting: { label: 'Meeting', color: '#6fa886' },
  call: { label: 'Call', color: '#5f7f96' },
  follow_up: { label: 'Follow-up', color: '#b7893a' },
  email_reminder: { label: 'Email', color: '#8a8371' },
  other: { label: 'Other', color: '#8a8371' },
};

/** When a new event starts: the hour that was pressed, or for a whole day 10 AM, or the next full hour once 10 has gone. */
export function startFor(pressed: Date | undefined, now = new Date()): Date {
  if (!pressed) return setHours(startOfDay(addDays(now, 1)), 10);
  if (pressed.getHours() > 0 || pressed.getMinutes() > 0) return pressed;
  const ten = setHours(startOfDay(pressed), 10);
  return isSameDay(pressed, now) && ten <= now ? setHours(startOfDay(now), now.getHours() + 1) : ten;
}

export const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');
const NOTHING: DayPlan = { events: [], followUps: [] };
export const planFor = (plans: ReadonlyMap<string, DayPlan>, date: Date) => plans.get(dayKey(date)) ?? NOTHING;

/** What happens on each day: events in order of time, and the follow-ups due. */
export function plansByDay(events: readonly CRMEvent[], coaches: readonly Coach[]): Map<string, DayPlan> {
  const plans = new Map<string, DayPlan>();
  const on = (iso: string) => {
    const key = dayKey(new Date(iso));
    const plan = plans.get(key) ?? { events: [], followUps: [] };
    plans.set(key, plan);
    return plan;
  };
  for (const event of [...events].sort((a, b) => a.start_time.localeCompare(b.start_time))) on(event.start_time).events.push(event);
  for (const coach of coaches) {
    if (!coach.next_follow_up_at || coach.status === 'won' || coach.status === 'lost') continue;
    const plan = on(coach.next_follow_up_at);
    // Booking a call also makes it their next step. The call is already on that day.
    if (!plan.events.some((e) => e.coach_id === coach.id && e.status !== 'cancelled')) plan.followUps.push(coach);
  }
  return plans;
}

/** The hours a day or week shows: 7 AM to 8 PM, stretched so that no event falls outside. */
export function hoursFor(events: readonly CRMEvent[]): number[] {
  let from = 7;
  let to = 20;
  for (const event of events) {
    if (event.all_day) continue;
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    from = Math.min(from, start.getHours());
    const sameDay = dayKey(start) === dayKey(end);
    to = Math.max(to, sameDay ? end.getHours() - (end.getMinutes() === 0 ? 1 : 0) : 23, start.getHours());
  }
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

/** Events that overlap stand side by side: each one's column, and how many columns its group needs. */
export function columnsOf(events: readonly CRMEvent[]): Map<string, { column: number; of: number; group: number }> {
  const placed = new Map<string, { column: number; of: number; group: number }>();
  let groups = 0;
  let group: CRMEvent[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const event of group) placed.get(event.id)!.of = ends.length;
    group = [];
    ends = [];
    groups += 1;
  };
  for (const event of [...events].sort((a, b) => a.start_time.localeCompare(b.start_time))) {
    const start = Date.parse(event.start_time);
    // Half an hour is the shortest an event is drawn.
    const end = Math.max(Date.parse(event.end_time), start + 30 * 60_000);
    if (group.length > 0 && ends.every((e) => e <= start)) close();
    const free = ends.findIndex((e) => e <= start);
    const column = free === -1 ? ends.length : free;
    ends[column] = end;
    placed.set(event.id, { column, of: 1, group: groups });
    group.push(event);
  }
  close();
  return placed;
}

/**
 * A day in the week has room for two side by side. When more overlap, the first column keeps its place and the others
 * become one "3 more" beside it, as long as they are.
 */
export function foldCrowded(events: readonly CRMEvent[]) {
  const columns = columnsOf(events);
  const more = new Map<number, { count: number; from: number; to: number }>();
  const shown = events.filter((event) => {
    const { column, of, group } = columns.get(event.id)!;
    if (of <= 2 || column === 0) return true;
    const from = Date.parse(event.start_time);
    const to = Date.parse(event.end_time);
    const fold = more.get(group);
    more.set(group, fold ? { count: fold.count + 1, from: Math.min(fold.from, from), to: Math.max(fold.to, to) } : { count: 1, from, to });
    return false;
  });
  return { shown, more: [...more.values()], place: (id: string) => ({ column: columns.get(id)!.column, of: Math.min(columns.get(id)!.of, 2) }) };
}

/** A title for a narrow cell. Its colour already says it's a demo or a call, so "Demo with Pat Lee" is "Pat Lee" there. */
export const shortTitle = (title: string): string => title.replace(/^(?:demo|call|meeting|follow-up)(?: with|:| ?[-–—]) +/i, '') || title;
