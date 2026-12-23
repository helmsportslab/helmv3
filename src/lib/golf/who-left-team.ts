import 'server-only';

import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

type Person = { user_id: string | null } | null;
type Answer = PromiseLike<{ data: unknown; error: unknown }>;
/** Only the two reads below. The caller passes the service-role client, after its own check of who may ask. */
interface Reader {
  from(table: string): { select(columns: string): { eq(column: string, value: string): { eq(column: string, value: string): Answer } & Answer } };
}

/**
 * Of these people, the ones with no active place on the team any more: not an active player, not on its staff
 * (messages-40). A two-person chat keeps both seats after someone leaves, so a seat alone does not say who is still here.
 *
 * `onTeam` is someone known to be on the team now (the sender, the reader). Null is "can't say": a read failed, or the
 * team does not list even that person. Callers then carry on as if nobody had left.
 */
export async function whoLeftTeam(admin: unknown, teamId: string, userIds: readonly string[], onTeam: string): Promise<Set<string> | null> {
  if (userIds.length === 0) return new Set();
  try {
    const db = admin as Reader;
    const [players, staff] = await Promise.all([
      db.from('golf_team_members').select('player:golf_players(user_id)').eq('team_id', teamId).eq('status', 'active'),
      db.from('golf_team_coach_staff').select('coach:golf_coaches(user_id)').eq('team_id', teamId),
    ]);
    const error = players.error ?? staff.error;
    if (error) {
      await logServerError(`[whoLeftTeam] The team's people could not be read: ${describeError(error)}`, { action: 'golf.whoLeftTeam' });
      return null;
    }
    const here = new Set<string>();
    for (const row of (players.data ?? []) as { player?: Person }[]) if (row.player?.user_id) here.add(row.player.user_id);
    for (const row of (staff.data ?? []) as { coach?: Person }[]) if (row.coach?.user_id) here.add(row.coach.user_id);
    if (!here.has(onTeam)) return null;
    return new Set(userIds.filter((id) => !here.has(id)));
  } catch (thrown) {
    await logServerError(`[whoLeftTeam] ${describeError(thrown)}`, { action: 'golf.whoLeftTeam' });
    return null;
  }
}
