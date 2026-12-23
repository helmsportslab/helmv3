import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { recordInAppNotification } from '@/lib/notifications/in-app';
import { sendBulkPushNotification } from '@/lib/notifications/push';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import type { TripNotice } from './trip-notice-words';

type Sb = SupabaseClient<Database>;

/** The replies that mean not traveling, as Team Hub counts a trip's travelers. */
const NOT_GOING = new Set(['declined', 'not_attending', 'excused', 'unexcused']);

/**
 * Who a trip notice reaches, as auth user ids: the players named, else everyone invited to the trip's calendar event who
 * hasn't said no, else (a trip with no event) the whole team, the same people who see the trip. Always today's active
 * roster only. Null when a read failed, which is recorded: nobody is told, never the wrong people.
 */
async function travelerUserIds(sb: Sb, trip: { teamId: string; eventId: string | null; playerIds?: readonly string[] | null }): Promise<string[] | null> {
  const fail = async (what: string, error: unknown) => {
    await logServerError(`trip notice: ${what} read failed, so no traveler was told: ${describeError(error)}`, { action: 'travel.tripNotice', featureArea: 'travel' }, 'warning');
    return null;
  };
  const roster = await sb.from('golf_team_members').select('player_id, player:golf_players(user_id)').eq('team_id', trip.teamId).eq('status', 'active').limit(1000);
  if (roster.error) return fail('roster', roster.error);
  let going: ReadonlySet<string> | null = trip.playerIds ? new Set(trip.playerIds) : null;
  if (!going && trip.eventId) {
    const invited = await sb.from('golf_event_attendance').select('player_id, status').eq('event_id', trip.eventId).limit(1000);
    if (invited.error) return fail('travelers', invited.error);
    going = new Set((invited.data ?? []).filter((r) => !NOT_GOING.has(r.status ?? '')).map((r) => r.player_id));
  }
  return (roster.data ?? []).filter((r) => !going || going.has(r.player_id)).flatMap((r) => (r.player?.user_id ? [r.player.user_id] : []));
}

/**
 * Tells a trip's travelers about it: a line in the bell, and a push for those who take event pushes. No email. The trip
 * is already saved, so a failure is recorded and never undoes it.
 */
export async function notifyTrip(sb: Sb, trip: { id: string; teamId: string; eventId: string | null; playerIds?: readonly string[] | null }, notice: TripNotice): Promise<void> {
  try {
    const ids = await travelerUserIds(sb, trip);
    if (!ids?.length) return;
    const url = notice.action === 'removed' ? '/golf/dashboard/team-hub?tab=travel' : `/golf/dashboard/team-hub?tab=travel&trip=${trip.id}`;
    await recordInAppNotification({ userIds: ids, type: 'event_reminder', title: notice.title, body: notice.body, actionUrl: url, data: { kind: 'trip', trip_id: trip.id, action: notice.action }, context: 'travel.tripNotice' });
    const { failed } = await sendBulkPushNotification('trip_changed', ids, { title: notice.title, body: notice.body, url });
    if (failed) await logServerError(`trip notice push: ${failed} failed`, { action: 'travel.tripNotice', featureArea: 'travel' }, 'warning');
  } catch (err) {
    await logServerError(`trip notice failed: ${describeError(err)}`, { action: 'travel.tripNotice', featureArea: 'travel' }, 'warning');
  }
}
