import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { recordInAppNotification } from '@/lib/notifications/in-app';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

/**
 * MSG-C20: taking a player off the team, or marking them inactive, closes the team's chats, calendar and Hub for them on
 * the next open. Until now nothing told them why. One plain row in their bell says so, and Messages reads the same row
 * to say it where the chats were. No email and no push.
 */

/** Read by `categorizeNotificationRow`, so the bell files the row under Team. */
export const TEAM_REMOVAL_NOTICE = 'off_team';

/** Everything the notice needs. Read it BEFORE the change: a coach may not be able to read the player after it. */
export async function readTeamRemovalSubject(
  supabase: SupabaseClient<Database>,
  playerId: string,
  teamId: string,
): Promise<{ userId: string | null; teamName: string | null }> {
  const [player, team] = await Promise.all([
    supabase.from('golf_players').select('user_id').eq('id', playerId).maybeSingle(),
    supabase.from('golf_teams').select('name').eq('id', teamId).maybeSingle(),
  ]);
  if (player.error) {
    await logServerError(
      `team removal notice: the player's account could not be read, so they will not be told: ${describeError(player.error)}`,
      { action: 'teamRemovalNotice.read', featureArea: 'roster' },
      'warning',
    );
  }
  if (team.error) {
    await logServerError(
      `team removal notice: the team's name could not be read, so the notice says "this team": ${describeError(team.error)}`,
      { action: 'teamRemovalNotice.read', featureArea: 'roster' },
      'warning',
    );
  }
  return { userId: player.data?.user_id ?? null, teamName: team.data?.name ?? null };
}

/** Tell the player, once, after the change is saved. Never throws: the roster change stands either way. */
export async function tellPlayerOffTeam(input: { userId: string | null; teamId: string; teamName: string | null }): Promise<boolean> {
  if (!input.userId) return false;
  return recordInAppNotification({
    userIds: [input.userId],
    type: 'event_reminder',
    title: input.teamName ? `You’re no longer on ${input.teamName}` : 'You’re no longer on this team',
    body: 'The team’s messages, calendar and Hub are closed for you. Your own rounds and stats stay yours.',
    actionUrl: '/golf/dashboard/messages',
    data: { team_notice: TEAM_REMOVAL_NOTICE, team_id: input.teamId, team_name: input.teamName },
    context: 'roster.tellPlayerOffTeam',
  });
}

/** The name of the team this person was last taken off, or null when no notice says so. Their own rows only. */
export async function readTeamRemovalNotice(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ teamName: string | null } | null> {
  const { data, error } = await supabase
    .from('notifications')
    .select('data')
    .eq('user_id', userId)
    .eq('type', 'event_reminder')
    .eq('data->>team_notice', TEAM_REMOVAL_NOTICE)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  const name = (data.data as { team_name?: unknown } | null)?.team_name;
  return { teamName: typeof name === 'string' && name ? name : null };
}
