'use server';

import { moveCoachOn } from '@/lib/crm/calendar-bookings';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import type { MeetingPath, MeetingStep } from '@/lib/crm/meeting-path';
import { logServerException } from '@/lib/server-error-logger';
import { createAdminClient } from '@/lib/supabase/admin';
import { isUuid } from '@/lib/utils/uuid';

/** Who got to each step on the way to a meeting since then, or ever. It throws, so a failed read is never "nobody". */
export async function getMeetingPath(since: string | null = null): Promise<MeetingPath> {
  await requireAdmin();
  try {
    // Service role: it reads demo visits, which signed-in users can't.
    const admin = createAdminClient();
    const [path, calendars] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the function isn't in the generated types yet
      (admin as any).rpc('get_crm_meeting_path', { p_since: since }) as PromiseLike<{ data: Array<{ step: MeetingStep; coach_ids: string[] }> | null; error: { message: string } | null }>,
      admin.from('crm_google_calendar_tokens').select('id', { count: 'exact', head: true }).eq('is_active', true),
    ]);
    const error = path.error ?? calendars.error;
    if (error) throw new Error(`The way to a meeting couldn’t be read: ${error.message}`);
    return { steps: Object.fromEntries((path.data ?? []).map((row) => [row.step, row.coach_ids])), calendarConnected: (calendars.count ?? 0) > 0 };
  } catch (err) {
    await logServerException(err, { action: 'crm_meeting_path.get', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    throw err;
  }
}

/**
 * After choosing the coach of a meeting that had none: they move on as they would have when they booked. That is their
 * next step, their stage and their sequences.
 */
export async function linkMeeting(eventId: string): Promise<void> {
  await requireAdmin();
  if (!isUuid(eventId)) throw new Error('That is no event');
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from('crm_events').select('coach_id, start_time, status').eq('id', eventId).single();
    if (error) throw new Error(`The meeting couldn’t be read: ${error.message}`);
    if (data.coach_id && data.status !== 'cancelled' && Date.parse(data.start_time) > Date.now()) await moveCoachOn(admin, data.coach_id, data.start_time);
  } catch (err) {
    await logServerException(err, { action: 'crm_meeting_path.link', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    throw err;
  }
}
