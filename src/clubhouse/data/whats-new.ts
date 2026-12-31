import 'server-only';
import { getWhatsNewForCoach } from '@/app/golf/actions/whats-new';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { loadTeamZone } from './season';
import { toWhatsNew, WHATS_NEW_FAILED, WHATS_NEW_NO_TEAM, type ChWhatsNew } from './whats-new-shape';

/** Who the page is read for: the signed-in coach, never one named in the address. */
type Coach = { id: string; organization_id: string | null };

/**
 * The coach's active team now: its players (null when they couldn't be read, so no row loses its link over it) and its
 * clock, the zone set in Settings that every Clubhouse page reads (`loadTeamZone`; DF-C-07, never `golf_teams.timezone`,
 * which the feed itself carries).
 */
async function teamNow(coach: Coach): Promise<{ players: ReadonlySet<string> | null; zone: string | null }> {
  const team = await resolveCoachActiveTeamForRequest(coach.organization_id, coach.id).catch((err: unknown) => {
    chLogServer('whats-new', 'team', err, 'teams');
    return null;
  });
  if (team?.status !== 'ok') return { players: null, zone: null };
  const supabase = await createClient();
  const [players, zone] = await Promise.all([playersOn(supabase, team.teamId), loadTeamZone(supabase, team.teamId, 'whats-new')]);
  return { players, zone };
}

async function playersOn(supabase: Awaited<ReturnType<typeof createClient>>, teamId: string): Promise<ReadonlySet<string> | null> {
  try {
    const { data, error } = await supabase.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('status', 'active');
    if (error) throw error;
    return new Set((data ?? []).map((r) => r.player_id));
  } catch (err) {
    chLogServer('whats-new', 'roster', err, 'golf_team_members');
    return null;
  }
}

/**
 * The coach's What's new: `getWhatsNewForCoach`, the Fairway feed's own read (the team's insights, patterns and focus
 * areas of the past seven days, with the product-visibility rules on insights), shaped for the page. The action already
 * resolves the coach's active team and logs each branch that fails; a failure of the whole read is one more line here. A coach with no team gets NoTeam and
 * a feed where some kinds failed carries them in `failed`, so neither is drawn as an empty week (GAP-S-02, GAP-S-36).
 */
export async function loadWhatsNew(coach: Coach): Promise<ChWhatsNew> {
  const [res, team] = await Promise.all([getWhatsNewForCoach(), teamNow(coach)]);
  if (!res.success) {
    chLogServer('whats-new', 'feed', { message: res.error ?? 'feed failed' }, 'teams');
    return WHATS_NEW_FAILED;
  }
  if (res.noTeam) return WHATS_NEW_NO_TEAM;
  if (res.failed?.length) chLogServer('whats-new', 'feed', { message: `part of the feed failed: ${res.failed.join(', ')}` }, 'teams');
  return toWhatsNew(res.items ?? [], { nowMs: Date.now(), zone: team.zone ?? res.timeZone, truncated: res.truncated, failed: res.failed, team: team.players });
}
