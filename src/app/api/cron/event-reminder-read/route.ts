/**
 * Event-reminder read — GET /api/cron/event-reminder-read
 *
 * A reminder for an event that has ended has nothing left to say, but its bell row stayed unread ("new") for 30 days.
 * Once a night this marks those rows read. It only ever sets `read_at`: nothing is sent and nothing is deleted. Reminder
 * de-duplication goes by whether a row exists, not by whether it was read, so no reminder is sent again because of this.
 *
 * "Ended": the saved end, else twelve hours after the start when no end was saved. An all-day event ends a day after its
 * last day's stored start, the rule Team Hub uses.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`. Schedule: `12 6 * * *` (see vercel.json).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordJobRun } from '@/lib/admin/job-log';
import { requireCronAuth } from '@/lib/cron/auth';
import { logServerException } from '@/lib/server-error-logger';
import { chunkIds } from '@/lib/supabase/chunk-ids';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

const REMINDER_TYPES = ['event_reminder', 'event_reminder_24h', 'event_reminder_1h', 'event_reminder_manual', 'reminder', 'rsvp_reminder'];
/** PostgREST returns at most 1,000 rows a request. */
const PAGE = 1000;
const MAX_PAGES = 200;
const HOUR = 3_600_000;

type EventTimes = { id: string; start_time: string; end_time: string | null; all_day: boolean | null };

function ended(e: EventTimes, now: number): boolean {
  const start = Date.parse(e.start_time);
  const end = e.end_time ? Date.parse(e.end_time) : null;
  if (e.all_day) return Math.max(start, end ?? start) + 24 * HOUR <= now;
  return (end ?? start + 12 * HOUR) <= now;
}

async function markEndedReminders(): Promise<{ marked: number }> {
  const admin = createAdminClient();
  const now = Date.now();
  let marked = 0;
  let after: string | null = null;
  // Keyset paging by id: marking rows read takes them out of the filter, so an offset would skip some.
  for (let page = 0; page < MAX_PAGES; page++) {
    let query = admin
      .from('golf_calendar_notifications')
      .select('id, event_id')
      .is('read_at', null)
      .in('notification_type', REMINDER_TYPES)
      .order('id', { ascending: true })
      .limit(PAGE);
    if (after) query = query.gt('id', after);
    const { data: rows, error } = await query;
    if (error) throw new Error(`reminder rows: ${error.message}`);
    if (!rows?.length) break;
    after = rows[rows.length - 1]!.id;

    const over = new Set<string>();
    for (const ids of chunkIds([...new Set(rows.flatMap((r) => (r.event_id ? [r.event_id] : [])))])) {
      const { data: events, error: eventsError } = await admin.from('golf_events').select('id, start_time, end_time, all_day').in('id', ids);
      if (eventsError) throw new Error(`events: ${eventsError.message}`);
      for (const e of events ?? []) if (ended(e, now)) over.add(e.id);
    }
    for (const ids of chunkIds(rows.flatMap((r) => (r.event_id && over.has(r.event_id) ? [r.id] : [])))) {
      const { error: updateError } = await admin
        .from('golf_calendar_notifications')
        .update({ read_at: new Date(now).toISOString() })
        .in('id', ids)
        .is('read_at', null);
      if (updateError) throw new Error(`marking read: ${updateError.message}`);
      marked += ids.length;
    }
    if (rows.length < PAGE) break;
  }
  return { marked };
}

export async function GET(request: NextRequest) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;
  return recordJobRun('event-reminder-read', async () => {
    try {
      return NextResponse.json(await markEndedReminders());
    } catch (err) {
      await logServerException(err, { action: 'cron.event-reminder-read', source: 'cron' });
      return NextResponse.json({ error: err instanceof Error ? err.message : 'failed' }, { status: 500 });
    }
  });
}
