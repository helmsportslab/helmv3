import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { recordInAppNotification } from '@/lib/notifications/in-app';
import { sendBulkPushNotification } from '@/lib/notifications/push';
import { logServerError } from '@/lib/server-error-logger';
import { heldTable } from '@/lib/supabase/held-table';
import { describeError } from '@/lib/utils/describe-error';
import type { TripNotice } from './trip-notice-words';

type Sb = SupabaseClient<Database>;

/** The replies that mean not traveling, as Team Hub counts a trip's travelers. */
const NOT_GOING = new Set(['declined', 'not_attending', 'excused', 'unexcused']);

/** A trip's own traveler list (20261223080100): the whole team, these players, or null where none was ever chosen. */
export type TripOwnList = { whole: true } | { whole: false; playerIds: string[] } | null;

/** A table or column that isn't in the database yet, as opposed to a read that failed. */
const NOT_THERE = new Set(['42703', '42P01', 'PGRST204', 'PGRST205']);

/** Reads a trip's own list; `'failed'` when it couldn't be told, so nobody is told about the trip by guesswork. */
export async function tripOwnList(sb: Sb, tripId: string): Promise<TripOwnList | 'failed'> {
  const fail = async (error: unknown) => {
    await logServerError(`trip notice: the traveler list read failed: ${describeError(error)}`, { action: 'travel.tripNotice', featureArea: 'travel' }, 'warning');
    return 'failed' as const;
  };
  const trip = await heldTable(sb, 'golf_travel_itineraries').select('whole_team').eq('id', tripId).maybeSingle();
  if (trip.error) return NOT_THERE.has(trip.error.code ?? '') ? null : fail(trip.error);
  const whole = trip.data?.whole_team ?? null;
  if (whole === null) return null;
  if (whole) return { whole: true };
  const rows = await heldTable(sb, 'golf_trip_travelers').select('player_id').eq('trip_id', tripId).limit(1000);
  if (rows.error) return fail(rows.error);
  return { whole: false, playerIds: (rows.data ?? []).flatMap((r) => (r.player_id ? [r.player_id] : [])) };
}

/** Who a notice is about: a trip, with either the players named for it or (not passed) whatever its saved list says. */
export type NoticeTrip = { id: string; teamId: string; eventId: string | null; playerIds?: readonly string[] | null; list?: TripOwnList };

/**
 * Who a trip notice reaches, as auth user ids: the players named; else the trip's own list (the whole team, or those on
 * it); else everyone invited to the trip's calendar event; else (a trip with no event) the whole team, the same people who
 * see the trip. A player who said no to the trip's event is never told. Always today's active roster only. Null when a
 * read failed, which is recorded: nobody is told, never the wrong people.
 */
async function travelerUserIds(sb: Sb, trip: NoticeTrip): Promise<string[] | null> {
  const fail = async (what: string, error: unknown) => {
    await logServerError(`trip notice: ${what} read failed, so no traveler was told: ${describeError(error)}`, { action: 'travel.tripNotice', featureArea: 'travel' }, 'warning');
    return null;
  };
  // `playerIds: null` is a trip being created, whose list is saved after it: no list is read for that one.
  const list = trip.list !== undefined ? trip.list : trip.playerIds === undefined ? await tripOwnList(sb, trip.id) : null;
  if (list === 'failed') return null;
  const roster = await sb.from('golf_team_members').select('player_id, player:golf_players(user_id)').eq('team_id', trip.teamId).eq('status', 'active').limit(1000);
  if (roster.error) return fail('roster', roster.error);
  let going: Set<string> | null = trip.playerIds ? new Set(trip.playerIds) : list && !list.whole ? new Set(list.playerIds) : null;
  if (!trip.playerIds && trip.eventId) {
    const invited = await sb.from('golf_event_attendance').select('player_id, status').eq('event_id', trip.eventId).limit(1000);
    if (invited.error) return fail('travelers', invited.error);
    const replies = invited.data ?? [];
    const declined = new Set(replies.filter((r) => NOT_GOING.has(r.status ?? '')).map((r) => r.player_id));
    // A trip nobody chose travelers for goes by the invitees; one with its own list keeps it, less whoever said no.
    if (!list) going = new Set(replies.map((r) => r.player_id));
    else if (list.whole) going = new Set((roster.data ?? []).map((r) => r.player_id));
    for (const id of declined) going?.delete(id);
  }
  return (roster.data ?? []).filter((r) => !going || going.has(r.player_id)).flatMap((r) => (r.player?.user_id ? [r.player.user_id] : []));
}

/**
 * Tells a trip's travelers about it: a line in the bell, and a push for those who take event pushes. No email. The trip
 * is already saved, so a failure is recorded and never undoes it.
 */
export async function notifyTrip(sb: Sb, trip: NoticeTrip, notice: TripNotice): Promise<void> {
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
