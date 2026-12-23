/**
 * CRON: every 15 minutes, brings the meetings coaches booked on Google into the CRM (`src/lib/crm/calendar-bookings.ts`).
 * Reads the calendar of each admin who connected one in the CRM's Settings, and of nobody who is no longer an admin. With
 * none connected it says so and does nothing.
 */
import { NextResponse } from 'next/server';
import { recordJobRun } from '@/lib/admin/job-log';
import { requireCronAuth } from '@/lib/cron/auth';
import { readBookings, type BookingsRead } from '@/lib/crm/calendar-bookings';
import { logServerException } from '@/lib/server-error-logger';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const JOB_TYPE = 'crm-bookings';

export async function GET(request: Request) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;
  return recordJobRun(JOB_TYPE, async () => {
    try {
      const admin = createAdminClient();
      const { data, error } = await admin.from('crm_google_calendar_tokens').select('user_id, users!inner(role)').eq('is_active', true).eq('users.role', 'admin');
      if (error) throw new Error(`The connected calendars couldn’t be read: ${error.message}`);
      if (data.length === 0) return NextResponse.json({ skipped: 'not-connected', detail: 'No Google Calendar is connected in the CRM’s Settings.' });
      const total: BookingsRead = { added: 0, moved: 0, cancelled: 0, strangers: 0 };
      // One calendar that can't be read doesn't keep the others from being read.
      const failures: unknown[] = [];
      for (const { user_id: userId } of data) {
        const read = await readBookings(admin, userId).catch((error: unknown) => void failures.push(error));
        for (const key of Object.keys(total) as Array<keyof BookingsRead>) total[key] += read?.[key] ?? 0;
      }
      if (failures.length > 0) throw failures[0];
      return NextResponse.json({ success: true, ...total });
    } catch (err) {
      await logServerException(err, { action: 'crm_bookings.read', source: 'cron', sport: 'golf', featureArea: 'crm' });
      return NextResponse.json({ error: 'The booked meetings couldn’t be read' }, { status: 500 });
    }
  });
}
