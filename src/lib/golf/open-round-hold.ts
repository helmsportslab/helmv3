import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

/**
 * REC-C22: the database refuses to make a player inactive while they have a round in progress, because a player who is
 * not active can no longer save a round that belongs to the team. The coach was told only that it failed.
 */
export function isOpenRoundHold(error: { code?: string; message?: string }): boolean {
  return error.code === '55000' && /in-progress round/i.test(error.message ?? '');
}

const NEXT = 'Have them finish or discard it first, so no score is lost.';
/** The longest reason a Clubhouse failure notice prints (`friendlyReason`). */
const LONGEST = 140;

/** The reason, naming the round's day and course where they can be read. */
export async function openRoundReason(supabase: SupabaseClient<Database>, playerId: string, teamId: string): Promise<string> {
  const { data, error } = await supabase
    .from('golf_rounds')
    .select('round_date, course_name')
    .eq('player_id', playerId)
    .eq('team_id', teamId)
    .eq('status', 'in_progress')
    .order('round_date', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    await logServerError(`open round hold: the round could not be named: ${describeError(error)}`, { action: 'openRoundHold.read', featureArea: 'roster' }, 'warning');
  }
  if (!data) return `They have a round in progress. ${NEXT}`;
  const day = new Date(`${data.round_date.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const full = `Their ${day} round at ${data.course_name?.trim()} is still open. ${NEXT}`;
  return data.course_name?.trim() && full.length <= LONGEST ? full : `Their ${day} round is still open. ${NEXT}`;
}
