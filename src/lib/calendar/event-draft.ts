import type { CalendarEventDraft } from '@/lib/native/helm-bridge';

/** One team event as the calendar file gives it (src/app/api/calendar/events/[id]/ics). */
export interface CalendarDraftSource {
  id: string;
  title: string;
  location?: string | null;
  start: Date;
  end?: Date | null;
  allDay: boolean;
}

function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * The same event as the calendar file (ical.ts), as the iPhone app's Add to Calendar takes it (`calendar.addEvent`,
 * native premium pass 2026-12-16). Nothing the file leaves out: title, place, times, and a link back to the event.
 *
 * All-day: the file's days, read the way the file reads them (UTC date fields, ical.ts `nextUtcDay`), but inclusive:
 * the last day the event covers, not the day after. Timed: the instants, ISO in UTC; the phone shows them in its own
 * time zone, as Calendar does with the file.
 */
export function calendarDraftFor(e: CalendarDraftSource): CalendarEventDraft {
  const base = {
    title: e.title,
    location: e.location?.trim() ? e.location : null,
    url: `/golf/dashboard/calendar?event=${encodeURIComponent(e.id)}`,
  };
  if (e.allDay) {
    const last = e.end && e.end.getTime() >= e.start.getTime() ? e.end : e.start;
    return { ...base, allDay: true, startDay: utcDay(e.start), endDay: utcDay(last) };
  }
  const end = e.end && e.end.getTime() >= e.start.getTime() ? e.end.toISOString() : null;
  return { ...base, allDay: false, start: e.start.toISOString(), end };
}
