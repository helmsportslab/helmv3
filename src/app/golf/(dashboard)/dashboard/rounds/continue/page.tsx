import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { getGolfDashboardRole } from '@/lib/auth/get-golf-dashboard-role';
import { createClient } from '@/lib/supabase/server';
import { logServerError } from '@/lib/server-error-logger';

export const metadata: Metadata = {
  title: 'Continue round',
  description: 'Resume your unfinished golf round.',
};

export const dynamic = 'force-dynamic';

const LIBRARY = '/golf/dashboard/rounds';

/**
 * "Continue my round" from Siri, Shortcuts or Spotlight (ios/App/App/App.swift), which doesn't know which round that is:
 * the player's unfinished round, the one last written to, or the rounds library when there is none.
 */
export default async function ContinueMyRoundPage() {
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/login');

  const { player } = session;
  if (!player || (await getGolfDashboardRole()) !== 'player') redirect(LIBRARY);

  const supabase = await createClient();
  // RLS: a player reads their own rounds.
  const { data: round, error } = await supabase
    .from('golf_rounds')
    .select('id')
    .eq('player_id', player.id)
    .eq('status', 'in_progress')
    .eq('is_test', false)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    await logServerError(`Continue my round lookup failed: ${error.message}`, {
      action: 'continueMyRoundPage',
      source: 'server_component',
      featureArea: 'shot_tracking',
      route: `${LIBRARY}/continue`,
      playerId: player.id,
      userId: session.userId,
      errorCode: error.code,
    });
    // A failed read is not "no round": the route boundary offers a real retry.
    throw new Error("Couldn't find your round. Nothing was changed; please try again.");
  }

  redirect(round ? `${LIBRARY}/continue/${round.id}` : LIBRARY);
}
