/**
 * Keeps coach details current: reads a few schools' public staff pages every 15 minutes and saves what differs from the CRM as
 * suggestions. It never changes a coach; an admin approves each suggestion in Coaches → Updates.
 *
 * Schedule: `*/15 * * * *` in vercel.json. A school is read about once a month, so most runs find nothing due and stop.
 * How it reads politely is in src/lib/crm/coach-pages/polite-fetch.ts.
 */
import { NextResponse } from 'next/server';
import { recordJobRun } from '@/lib/admin/job-log';
import { requireCronAuth } from '@/lib/cron/auth';
import { refreshCoachPages } from '@/lib/crm/coach-pages/refresh';
import { logServerException } from '@/lib/server-error-logger';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: Request) {
  const unauthorized = requireCronAuth(request);
  if (unauthorized) return unauthorized;
  return recordJobRun('refresh-coach-pages', async () => {
    try {
      return NextResponse.json({ ok: true, ...(await refreshCoachPages(createAdminClient())) });
    } catch (err) {
      await logServerException(err, { action: 'cron.refresh-coach-pages', featureArea: 'crm' });
      return NextResponse.json({ error: 'The coach pages could not be read' }, { status: 500 });
    }
  });
}
