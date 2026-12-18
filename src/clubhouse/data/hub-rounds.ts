import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { chLogServer } from '../lib/track-server';
import {
  HUB_ROUNDS_FAILED,
  HUB_ROUNDS_LIMIT,
  newestHubRound,
  toHubRounds,
  type ChHubHoleRow,
  type ChHubRounds,
  type ChHubRoundRow,
} from './hub-rounds-shape';

export type * from './hub-rounds-shape';

/**
 * Team Hub's Recent rounds (RD-003): the newest completed rounds on the board, for the tile and its workspace.
 *
 * A coach reads the team's active players, a player reads their own. The rows are the same completed, non-test rounds Team rounds
 * and the player's Rounds page list; the strip reads golf_holes for those rounds only. Three reads and no RPC: the newest rounds,
 * one `player_id` column since the season started (its length is the head line's total, grouped it is each slip's Posted), and
 * the holes. Any read failing is `error: true` with no rows, never an empty list (a team that posted nothing is `error: false`).
 */

const COLUMNS = 'id, player_id, course_name, tees_played, round_date, holes_played, total_score, score_to_par, front_nine, back_nine, total_putts, total_gir, total_gir_possible, strokes_gained_total';

type Supabase = Awaited<ReturnType<typeof createClient>>;

const log = (what: string, err: unknown) => chLogServer('hub', `rounds.${what}`, err);

export async function loadHubRounds(
  supabase: Supabase,
  input: {
    teamId: string;
    role: 'coach' | 'player';
    viewerPlayerId: string | null;
    roster: ReadonlyArray<{ id: string; name: string }>;
    /** yyyy-mm-dd, the team's season start (`seasonStartDate`). */
    seasonStart: string;
  },
): Promise<ChHubRounds> {
  const people = input.role === 'player' ? (input.viewerPlayerId ? [input.viewerPlayerId] : []) : input.roster.map((p) => p.id);
  if (!people.length) return { rows: [], total: 0, error: false };
  const names = new Map(input.roster.map((p) => [p.id, p.name]));

  const newest: ChHubRoundRow[] = [];
  const seasonPlayers: string[] = [];
  // Chunked: a long roster would overrun the URL. The count read pages past PostgREST's 1,000-row cap.
  for (const ids of chunkIds(people)) {
    const [listRes, countRes] = await Promise.all([
      supabase
        .from('golf_rounds')
        .select(COLUMNS)
        .in('player_id', ids)
        .eq('is_test', false)
        .eq('status', 'completed')
        .order('round_date', { ascending: false })
        .order('id', { ascending: false })
        .limit(HUB_ROUNDS_LIMIT),
      fetchAllRowsResult<{ player_id: string }>(
        (from, to) =>
          supabase
            .from('golf_rounds')
            .select('player_id')
            .in('player_id', ids)
            .eq('is_test', false)
            .eq('status', 'completed')
            .gte('round_date', input.seasonStart)
            .order('id', { ascending: true })
            .range(from, to),
        undefined,
        { table: 'golf_rounds', action: 'clubhouse.hub.rounds', feature: 'coach_dashboard', sport: 'golf' },
      ),
    ]);
    if (listRes.error || countRes.error) {
      log('list', listRes.error ?? countRes.error);
      return HUB_ROUNDS_FAILED;
    }
    newest.push(...((listRes.data ?? []) as unknown as ChHubRoundRow[]));
    seasonPlayers.push(...(countRes.data ?? []).map((r) => r.player_id));
  }

  const rows = newest.sort(newestHubRound).slice(0, HUB_ROUNDS_LIMIT);
  let holes: ChHubHoleRow[] = [];
  if (rows.length) {
    const holesRes = await supabase
      .from('golf_holes')
      .select('round_id, hole_number, gir')
      .in('round_id', rows.map((r) => r.id))
      .order('round_id', { ascending: true })
      .order('hole_number', { ascending: true });
    if (holesRes.error) {
      log('holes', holesRes.error);
      return HUB_ROUNDS_FAILED;
    }
    holes = (holesRes.data ?? []) as ChHubHoleRow[];
  }

  const postedBy = new Map<string, number>();
  for (const id of seasonPlayers) postedBy.set(id, (postedBy.get(id) ?? 0) + 1);
  return { rows: toHubRounds(rows, holes, names, postedBy), total: seasonPlayers.length, error: false };
}
