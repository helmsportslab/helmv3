/**
 * Daily push check: GET /api/cron/push-health
 *
 * Counts the notices made in the last two days for people with an active phone, and the phones that took a push in the
 * same two days (`device_tokens.last_push_at`, stamped only when a send is accepted). Plenty of notices and no phone at
 * all is one error in the log, so a push outage shows the next morning. Numbers only: no names, tokens or message text.
 *
 * Auth: Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`.
 * Schedule: `50 7 * * *` (see vercel.json).
 */
import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordJobRun } from '@/lib/admin/job-log';
import { logServerEvent } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { requireCronAuth } from '@/lib/cron/auth';
import { PUSH_HEALTH_HOURS, pushHealth } from '@/lib/notifications/push-health';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const PAGE = 1000;
const IDS_PER_READ = 100;

export async function GET(req: NextRequest) {
  const unauthorized = requireCronAuth(req);
  if (unauthorized) return unauthorized;

  return recordJobRun('push-health', async () => {
    const admin = createAdminClient();
    const since = new Date(Date.now() - PUSH_HEALTH_HOURS * 3_600_000).toISOString();

    const took = await admin.from('device_tokens').select('id', { count: 'exact', head: true }).gte('last_push_at', since);
    if (took.error) throw new Error(`push-health: accepted pushes unread: ${describeError(took.error)}`);
    const accepted = took.count ?? 0;

    const people = new Set<string>();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin
        .from('device_tokens')
        .select('user_id')
        .eq('active', true)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw new Error(`push-health: phones unread: ${describeError(error)}`);
      for (const row of data ?? []) people.add(row.user_id);
      if ((data ?? []).length < PAGE) break;
    }

    let notices = 0;
    const ids = [...people];
    for (let i = 0; i < ids.length; i += IDS_PER_READ) {
      const { count, error } = await admin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .in('user_id', ids.slice(i, i + IDS_PER_READ))
        .gte('created_at', since);
      if (error) throw new Error(`push-health: notices unread: ${describeError(error)}`);
      notices += count ?? 0;
    }

    const health = pushHealth(notices, accepted);
    if (health === 'silent') {
      // The counts stay out of the title, so the same outage groups as one incident however long it lasts.
      await logServerEvent(
        `No phone took a push in ${PUSH_HEALTH_HOURS} hours`,
        { action: 'push.health', source: 'cron', featureArea: 'notifications', metadata: { notices, accepted, people: people.size } },
        'error',
      );
    }

    return NextResponse.json({ ok: true, health, notices, accepted, people: people.size });
  });
}
