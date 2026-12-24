'use server';

import { revalidatePath } from 'next/cache';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { comingEventsWithoutPlayer } from '@/lib/golf/new-player-events';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { logServerError } from '@/lib/server-error-logger';
import { createClient } from '@/lib/supabase/server';
import { describeError } from '@/lib/utils/describe-error';

type Answer<T> = { success: true; data: T } | { success: false; error: string };
type Supabase = Awaited<ReturnType<typeof createClient>>;

const COULDNT_CHECK = 'Couldn’t check the calendar. Please try again.';

/** The signed-in coach's active team, and this player on it. Anything else is refused before an event is read. */
async function coachAndPlayer(supabase: Supabase, playerId: string): Promise<Answer<{ teamId: string; firstName: string }>> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return { success: false, error: 'Not authenticated' };

  const coach = await supabase.from('golf_coaches').select('id, organization_id').eq('user_id', user.id).maybeSingle();
  if (coach.error) return { success: false, error: COULDNT_CHECK };
  if (!coach.data) return { success: false, error: 'Only coaches can add players to events' };

  const teamId = await resolveCoachTeamIdWithCookie(supabase, coach.data.organization_id, coach.data.id);
  if (!teamId) return { success: false, error: 'No team found' };

  const member = await supabase
    .from('golf_team_members')
    .select('player:golf_players(first_name)')
    .eq('team_id', teamId)
    .eq('player_id', playerId)
    .eq('status', 'active')
    .maybeSingle();
  if (member.error) return { success: false, error: COULDNT_CHECK };
  if (!member.data) return { success: false, error: 'This player isn’t on your team' };
  return { success: true, data: { teamId, firstName: member.data.player?.first_name?.trim() || 'this player' } };
}

async function newPlayerEventsImpl(playerId: string): Promise<Answer<{ firstName: string; count: number }>> {
  const supabase = await createClient();
  const who = await coachAndPlayer(supabase, playerId);
  if (!who.success) return who;
  const events = await comingEventsWithoutPlayer(supabase, { teamId: who.data.teamId, playerId });
  if (events.error) {
    await logServerError(`[newPlayerEvents] coming events unread: ${describeError(events.error)}`, { action: 'newPlayerEvents', featureArea: 'calendar' });
    return { success: false, error: COULDNT_CHECK };
  }
  return { success: true, data: { firstName: who.data.firstName, count: events.data.length } };
}

const observedNewPlayerEvents = withAdminObserved('newPlayerEvents', { sport: 'golf', feature: 'calendar_events' }, newPlayerEventsImpl);

/** How many coming events a new player isn't on. Reads only. */
export async function newPlayerEvents(playerId: string) {
  return observedNewPlayerEvents(playerId);
}

/**
 * The coach said yes: put the player on those events. The list is worked out again here, never taken from the screen.
 * One write, so it lands whole or not at all, and a reply the player gave meanwhile is left alone. It sends nothing.
 */
async function addPlayerToComingEventsImpl(playerId: string): Promise<Answer<{ added: number }>> {
  const supabase = await createClient();
  const who = await coachAndPlayer(supabase, playerId);
  if (!who.success) return who;
  const events = await comingEventsWithoutPlayer(supabase, { teamId: who.data.teamId, playerId });
  if (events.error) {
    await logServerError(`[addPlayerToComingEvents] coming events unread: ${describeError(events.error)}`, { action: 'addPlayerToComingEvents', featureArea: 'calendar' });
    return { success: false, error: COULDNT_CHECK };
  }
  if (events.data.length === 0) return { success: true, data: { added: 0 } };

  const invitedAt = new Date().toISOString();
  const saved = await supabase
    .from('golf_event_attendance')
    .upsert(
      events.data.map((eventId) => ({ event_id: eventId, player_id: playerId, status: 'pending', notified_at: invitedAt })),
      { onConflict: 'event_id,player_id', ignoreDuplicates: true },
    )
    .select('event_id');
  if (saved.error) {
    await logServerError(`[addPlayerToComingEvents] invite rows not saved: ${describeError(saved.error)}`, { action: 'addPlayerToComingEvents', featureArea: 'calendar' });
    return { success: false, error: 'Couldn’t add this player to your events. Nothing was changed. Please try again.' };
  }

  revalidatePath('/golf/dashboard');
  revalidatePath('/golf/dashboard/calendar');
  return { success: true, data: { added: saved.data?.length ?? 0 } };
}

const observedAddPlayerToComingEvents = withAdminObserved(
  'addPlayerToComingEvents',
  { demoSafe: true, sport: 'golf', feature: 'calendar_events' },
  addPlayerToComingEventsImpl,
);

export async function addPlayerToComingEvents(playerId: string) {
  return observedAddPlayerToComingEvents(playerId);
}
