import 'server-only';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { readActiveTeamMembersForRequest } from '@/lib/golf/dashboard-request-cache';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { resolveClubhouseTeam } from '../routes/team';
import { shapeNext, shapeRound, shapeWeek, shiftDay, type ChArrival, type ChArrivalNext, type ChArrivalRound, type ChArrivalWeek } from './arrival-shape';
import { loadHomeWeek } from './home';
import { homeClock } from './home-clock';
import { toLibraryRound, type ChLibraryRound, type ChRoundListRow } from './rounds-shape';

type Supabase = Awaited<ReturnType<typeof createClient>>;

const ROUND_COLUMNS = 'id, course_name, tees_played, round_date, round_type, total_score, score_to_par, front_nine, back_nine, holes_played, total_putts, total_gir, total_gir_possible, total_fairways_hit, total_fairways';
/** The week counts what Rounds lists: a finished round with a score. */
const WEEK_COLUMNS = 'id, course_name, tees_played, round_date, round_type, total_score, score_to_par, front_nine, back_nine, holes_played, total_putts, total_gir, total_gir_possible, total_fairways_hit, total_fairways, player_id';
/** Enough to find a round of the same length before the newest one. */
const ROUNDS_LOOK = 12;

const log = (what: string, error: unknown) => chLogServer('auth', `welcome.${what}`, error, 'golf_auth');

/**
 * The next team event comes from Home's own week (`loadHomeWeek`), so the two name the same one and a player never sees a
 * meeting they aren't invited to here either.
 */
async function readNext(supabase: Supabase, team: { teamId: string; playerId?: string }, tz: Promise<string>, now: Date): Promise<ChArrivalNext> {
  try {
    return shapeNext(await loadHomeWeek(supabase, { teamId: team.teamId, tz, now, names: new Map(), viewer: team.playerId ? 'player' : 'coach', ...(team.playerId ? { playerId: team.playerId } : {}) }));
  } catch (error) {
    log('next', error);
    return { status: 'failed' };
  }
}

async function readRound(supabase: Supabase, playerId: string): Promise<ChArrivalRound> {
  try {
    const { data, error } = await supabase.from('golf_rounds').select(ROUND_COLUMNS).eq('player_id', playerId).eq('is_test', false).eq('status', 'completed').order('round_date', { ascending: false }).order('created_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(ROUNDS_LOOK);
    if (error) throw error;
    const rows = (data ?? []) as ChRoundListRow[];
    // Rounds with no score at all are finished rounds: Rounds lists them as unscored, so they are never "no rounds yet".
    return shapeRound(rows.map(toLibraryRound).filter((r): r is ChLibraryRound => r !== null), rows.length > 0);
  } catch (error) {
    log('round', error);
    return { status: 'failed' };
  }
}

async function readWeek(supabase: Supabase, teamId: string, day: Promise<string>): Promise<ChArrivalWeek> {
  try {
    const [members, today] = await Promise.all([readActiveTeamMembersForRequest(supabase, teamId), day]);
    if (members.error) throw members.error;
    // Test accounts are left out, as Roster leaves them out: the two say the same number of players.
    const ids = [...new Set((members.data ?? []).filter((m) => (m.player as { is_test?: boolean | null } | null)?.is_test !== true).map((m) => m.player_id))];
    const chunks = await Promise.all(
      chunkIds(ids).map((some) =>
        fetchAllRowsResult<ChRoundListRow & { player_id: string }>((from, to) =>
          supabase.from('golf_rounds').select(WEEK_COLUMNS).in('player_id', some).eq('is_test', false).eq('status', 'completed').gte('round_date', shiftDay(today, -6)).lte('round_date', today).order('id', { ascending: true }).range(from, to),
        ),
      ),
    );
    const failed = chunks.find((c) => c.error);
    if (failed) throw failed.error;
    return shapeWeek(chunks.flatMap((c) => c.data ?? []).filter((r) => toLibraryRound(r) !== null), ids.length, today);
  } catch (error) {
    log('week', error);
    return { status: 'failed' };
  }
}

/** The team the session works in, its clock on the way, and a client; null with no session or no team. */
async function teamNow() {
  const session = await getGolfSessionProfile();
  const team = session && (await resolveClubhouseTeam(session));
  if (!team) return null;
  const supabase = await createClient();
  const now = new Date();
  const clock = homeClock(supabase, team.teamId, now);
  const tz = clock.then((c) => c.tz);
  const day = clock.then((c) => c.day);
  // Each reader awaits these in its own try; a rejection before it does must not go unhandled.
  for (const p of [clock, tz, day]) p.catch(() => {});
  return { team, supabase, now, tz, day };
}

/** The next team event alone, for the end of sign-up. It never throws. */
export async function loadNextUp(): Promise<ChArrivalNext | null> {
  try {
    const at = await teamNow();
    return at && (await readNext(at.supabase, { teamId: at.team.teamId, ...(at.team.role === 'player' ? { playerId: at.team.playerId } : {}) }, at.tz, at.now));
  } catch (error) {
    log('firstUp', error);
    return null;
  }
}

/**
 * The welcome's two widgets, read beside the greeting and streamed in after it: nothing here may hold the name or Continue.
 * It never throws. Someone with no team yet, or whose team can't be told, gets the greeting alone (null).
 */
export async function loadArrival(): Promise<ChArrival | null> {
  try {
    const at = await teamNow();
    if (!at) return null;
    const { team, supabase, now, tz, day } = at;
    if (team.role === 'player') {
      const [next, round] = await Promise.all([readNext(supabase, team, tz, now), readRound(supabase, team.playerId)]);
      return { role: 'player', next, round };
    }
    const [next, week] = await Promise.all([readNext(supabase, { teamId: team.teamId }, tz, now), readWeek(supabase, team.teamId, day)]);
    return { role: 'coach', next, week };
  } catch (error) {
    log('arrival', error);
    return null;
  }
}
