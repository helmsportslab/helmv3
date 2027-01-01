import 'server-only';
import { getWhatsNewForCoach } from '@/app/golf/actions/whats-new';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { loadTeamZone } from './season';
import { openFocus, toWhatsNew, WHATS_NEW_FAILED, WHATS_NEW_NO_TEAM, type ChWhatsNew, type ChWhatsNewFocusRow } from './whats-new-shape';

/** Who the page is read for: the signed-in coach, never one named in the address. */
type Coach = { id: string; organization_id: string | null };

type Client = Awaited<ReturnType<typeof createClient>>;
/** The players on the team now, by id. */
type Names = ReadonlyMap<string, string>;
interface TeamNow {
  players: Names | null;
  focus: ChWhatsNewFocusRow[] | null;
  zone: string | null;
}

/**
 * The coach's active team now: its players (null when they couldn't be read, so no row loses its link over it), their focus
 * areas, and its clock, the zone set in Settings that every Clubhouse page reads (`loadTeamZone`; DF-C-07, never
 * `golf_teams.timezone`, which the feed itself carries). Each part can fail without the others.
 */
async function teamNow(coach: Coach): Promise<TeamNow> {
  const team = await resolveCoachActiveTeamForRequest(coach.organization_id, coach.id).catch((err: unknown) => {
    chLogServer('whats-new', 'team', err, 'teams');
    return null;
  });
  if (team?.status !== 'ok') return { players: null, focus: null, zone: null };
  const supabase = await createClient();
  const roster = playersOn(supabase, team.teamId);
  const [players, focus, zone] = await Promise.all([roster, roster.then((on) => (on ? focusOf(supabase, team.teamId, [...on.keys()]) : null)), loadTeamZone(supabase, team.teamId, 'whats-new')]);
  return { players, focus, zone };
}

async function playersOn(supabase: Client, teamId: string): Promise<Names | null> {
  try {
    const { data, error } = await supabase.from('golf_team_members').select('player_id, player:golf_players(first_name, last_name)').eq('team_id', teamId).eq('status', 'active');
    if (error) throw error;
    return new Map((data ?? []).map((r) => [r.player_id, [r.player?.first_name, r.player?.last_name].filter(Boolean).join(' ') || 'A player']));
  } catch (err) {
    chLogServer('whats-new', 'roster', err, 'golf_team_members');
    return null;
  }
}

/** More than a season of focus areas for a full roster; the newest are read first. */
const FOCUS_CAP = 500;

/** The players' focus areas on this team, or on none: open, finished and declined ones, since each one is an answer to the insight it came from. */
async function focusOf(supabase: Client, teamId: string, playerIds: string[]): Promise<ChWhatsNewFocusRow[] | null> {
  if (playerIds.length === 0) return [];
  try {
    const { data, error } = await supabase
      .from('golf_player_focus_areas')
      .select('id, player_id, title, status, created_at, started_at, target_date, from_insight_id')
      .in('player_id', playerIds)
      .or(`team_id.is.null,team_id.eq.${teamId}`)
      .in('status', ['active', 'in_progress', 'proposed', 'paused', 'completed', 'declined'])
      .order('created_at', { ascending: false })
      .limit(FOCUS_CAP);
    if (error) throw error;
    return data ?? [];
  } catch (err) {
    chLogServer('whats-new', 'focus', err, 'golf_player_focus_areas');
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
  const nowMs = Date.now();
  const zone = team.zone ?? res.timeZone;
  const week = toWhatsNew(res.items ?? [], { nowMs, zone, truncated: res.truncated, failed: res.failed, team: team.players && new Set(team.players.keys()) });
  const going = team.focus?.filter((f) => f.status === 'active' || f.status === 'in_progress' || f.status === 'proposed');
  const madeFrom = (declined: boolean) => (team.focus ?? []).flatMap((f) => (f.from_insight_id && (f.status === 'declined') === declined ? [f.from_insight_id] : []));
  return {
    ...week,
    side: {
      roster: team.players?.size ?? null,
      focus: going && team.players ? { open: openFocus(going, team.players, { nowMs, zone }), madeFrom: madeFrom(false), declined: madeFrom(true) } : null,
    },
  };
}
