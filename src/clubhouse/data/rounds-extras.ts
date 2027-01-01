import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { tourTable } from '@/lib/golf/tournaments/db';
import { chLogServer } from '../lib/track-server';
import { roundHoles, type ChRoundEvent, type ChRoundHoles, type ChRoundsExtras } from './rounds-story';

/**
 * What the player's Rounds page reads beside its list (data/rounds.ts): each round's holes by result, and the event it was
 * played in. Three reads that wait on nothing, beside the list's own, so the page is no deeper for them. Each fails alone: its part is
 * null and the page says so or leaves the name out, and the list still stands. The player's own rows only (row level security, and by id).
 */
const log = (what: string, err: unknown) => chLogServer('rounds', what, err);

type CountsRow = { round_id: string; eagles: number | null; birdies: number | null; pars: number | null; bogeys: number | null; double_bogeys: number | null; triple_plus: number | null };
type QualifierRow = { id: string; qualifier_round_number: number | null; qualifier: { name: string | null } | null };
type TourRow = { round_id: string | null; tround: { round_number: number | null; t: { name: string | null } | null } | null };

export async function loadRoundsExtras(playerId: string): Promise<ChRoundsExtras> {
  const supabase = await createClient();
  const [counts, qualifiers, tours] = await Promise.all([
    fetchAllRowsResult<CountsRow>(
      (from, to) => supabase.from('golf_round_stats_cache').select('round_id, eagles, birdies, pars, bogeys, double_bogeys, triple_plus').eq('player_id', playerId).order('round_id').range(from, to),
      undefined,
      { table: 'golf_round_stats_cache', action: 'clubhouse.rounds', feature: 'round_tracking', sport: 'golf' },
    ),
    fetchAllRowsResult<QualifierRow>(
      (from, to) =>
        supabase
          .from('golf_rounds')
          .select('id, qualifier_round_number, qualifier:golf_qualifiers(name)')
          .eq('player_id', playerId)
          .eq('is_test', false)
          .eq('status', 'completed')
          .not('qualifier_id', 'is', null)
          .order('id')
          .range(from, to),
      undefined,
      { table: 'golf_rounds', action: 'clubhouse.rounds', feature: 'round_tracking', sport: 'golf' },
    ),
    fetchAllRowsResult<TourRow>(
      // The held-table client doesn't know the joins (data/team-rounds.ts reads them the same way).
      (from, to) => tourTable(supabase, 'golf_tournament_player_rounds').select('round_id, tround:golf_tournament_rounds(round_number, t:golf_tournaments(name))').eq('player_id', playerId).not('round_id', 'is', null).order('round_id').range(from, to) as never,
      undefined,
      { table: 'golf_tournament_player_rounds', action: 'clubhouse.rounds', feature: 'round_tracking', sport: 'golf' },
    ),
  ]);
  if (counts.error) log('hole-counts', counts.error);
  if (qualifiers.error) log('qualifier-names', qualifiers.error);
  if (tours.error) log('tournament-names', tours.error);

  const holes: Record<string, ChRoundHoles> = {};
  for (const row of counts.data ?? []) {
    const h = roundHoles(row);
    if (h) holes[row.round_id] = h;
  }
  const events: Record<string, ChRoundEvent> = {};
  const put = (id: string | null, name: string | null | undefined, round: number | null | undefined) => {
    if (id && name?.trim()) events[id] = { name: name.trim(), round: round ?? null };
  };
  for (const r of qualifiers.data ?? []) put(r.id, r.qualifier?.name, r.qualifier_round_number);
  // A tournament names the round over a qualifier it also counted in, as Team rounds does.
  for (const r of tours.data ?? []) put(r.round_id, r.tround?.t?.name, r.tround?.round_number);
  return { holes: counts.error ? null : holes, events: qualifiers.error && tours.error ? null : events };
}
