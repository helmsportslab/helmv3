/**
 * Telling players they were taken off an event (CAL-C44). A player taken off found out by turning up; the coach now
 * chooses "Save and tell" or a plain "Save", and only the first calls this.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { resolveTeamTimeZone } from './availability';
import { activeRosterPlayerIds } from './active-roster';
import { formatNoticeWhen } from './timezone';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The coach picked `asked` players to take off and tell; `removed` are the attendance rows the delete really took. */
export interface RemovedPlayers {
  asked: string[];
  removed: ReadonlyArray<{ event_id: string; player_id: string }>;
}

type EventRow = { id: string; team_id: string | null; title: string | null; start_time: string | null; end_time: string | null; all_day: boolean | null; location: string | null };

/**
 * One Bell row per player, over every date they came off, however many there are. Whether the event asks for replies
 * doesn't matter: the coach asked for this one by name. An event that is over tells no one, nor does a player who has
 * left the team. Resolves with the sentence for the coach when someone they chose wasn't told; it never throws, since
 * the save itself stands.
 */
export async function tellRemovedPlayers({ asked, removed }: RemovedPlayers, now: number = Date.now()): Promise<string | undefined> {
  let told = 0;
  try {
    told = await writeNotices(removed, now);
  } catch (error) {
    await logServerError(`[removedPlayers] notices failed: ${describeError(error)}`, { action: 'golf.calendar.tellRemovedPlayers', featureArea: 'calendar' });
  }
  const missed = asked.length - told;
  if (missed <= 0) return undefined;
  if (asked.length === 1) return 'The changes were saved, but the player you took off wasn’t told.';
  return `The changes were saved, but ${missed} of the ${asked.length} players you took off ${missed === 1 ? 'wasn’t' : 'weren’t'} told.`;
}

async function writeNotices(removed: RemovedPlayers['removed'], now: number): Promise<number> {
  if (removed.length === 0) return 0;
  // Notices go to other people, so they are written with the admin client, as every other calendar notice is.
  const admin = createAdminClient() as unknown as SupabaseClient;
  const events: EventRow[] = [];
  for (const ids of chunkIds([...new Set(removed.map((r) => r.event_id))])) {
    const { data, error } = await admin.from('golf_events').select('id, team_id, title, start_time, end_time, all_day, location').in('id', ids);
    if (error) throw error;
    events.push(...((data ?? []) as EventRow[]));
  }
  // An all-day event is written at midnight and lasts its day.
  const over = (e: EventRow) => Date.parse(e.end_time ?? e.start_time ?? '') + (e.all_day ? DAY_MS : 0) <= now;
  const coming = events.filter((e) => e.start_time && !over(e)).sort((a, b) => Date.parse(a.start_time!) - Date.parse(b.start_time!));
  const teamId = coming[0]?.team_id;
  if (!teamId) return 0;

  const roster = await activeRosterPlayerIds(admin, teamId);
  if (!roster) throw new Error('the roster could not be read');
  const playerIds = [...new Set(removed.map((r) => r.player_id))].filter((id) => roster.has(id));
  const { data: players, error: playersError } = await admin.from('golf_players').select('id, user_id').in('id', playerIds);
  if (playersError) throw playersError;
  const timeZone = await resolveTeamTimeZone([teamId], admin, 'golf.calendar.tellRemovedPlayers');

  const rows = ((players ?? []) as Array<{ id: string; user_id: string | null }>).flatMap((player) => {
    const off = new Set(removed.filter((r) => r.player_id === player.id).map((r) => r.event_id));
    const dates = coming.filter((e) => off.has(e.id));
    const first = dates[0];
    if (!player.user_id || !first) return [];
    const when = formatNoticeWhen(first.start_time, first.all_day, timeZone);
    return [
      {
        user_id: player.user_id,
        event_id: first.id,
        // Under 'event_updated:' because the table admits only its listed types, 'rsvp_response:%' and
        // 'event_updated:%'. The time makes each removal its own row: a player added back and taken off again hears it.
        notification_type: `event_updated:removed:${now}`,
        title: `You're no longer invited: ${first.title ?? 'Event'}`,
        message: dates.length > 1 ? `${when} and ${dates.length - 1} later` : first.location ? `${when} at ${first.location}` : when,
        // The calendar, not the event: a meeting no longer opens for them.
        action_url: '/golf/dashboard/calendar',
      },
    ];
  });
  if (rows.length === 0) return 0;
  const { error } = await admin.from('golf_calendar_notifications').insert(rows);
  if (error) throw error;
  return rows.length;
}
