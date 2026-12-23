'use server';

import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { isUuid } from '@/lib/utils/uuid';
import { tourTable } from '@/lib/golf/tournaments-tables';
import { isTourSchemaMissing } from '@/lib/golf/tournament-refusals';

/**
 * Launch readiness F-02: the holes behind an export of rounds (the player's own Rounds, the coach's Team rounds). The page
 * already holds each round's totals; this reads only their holes, by round id, with the caller's own client, so row-level
 * security decides (`golf_holes_select`: the rounds the caller may read, `golf_readable_round_ids`). A round the caller may
 * not read comes back with no holes, as one posted without them does. A read, so the demo account may run it.
 *
 * Beside the holes it reads what else a coach would add by hand (RND-C41): the event a round belongs to and which round of it,
 * and its strokes gained. A tournament a round is linked to wins over the qualifier it was posted for, as Team rounds has it.
 */

export interface ChExportHole {
  n: number;
  par: number;
  score: number | null;
  penalties?: number | null;
}

/** What an exported round says beyond its card. */
export interface ChExportDetails {
  event: string | null;
  eventRound: number | null;
  sg: { total: number | null; tee: number | null; approach: number | null; around: number | null; putting: number | null };
}

/** Up to a decade of a full roster's rounds in one export. */
const MAX_ROUNDS = 5000;
const input = z
  .array(z.string().refine((v) => isUuid(v), 'not an id'))
  .min(1)
  .max(MAX_ROUNDS);

type HoleRow = { round_id: string; hole_number: number; par: number; score: number | null; penalty_strokes: number | null };
type Named = { name: string | null };
type RoundRow = {
  id: string;
  qualifier_round_number: number | null;
  strokes_gained_total: number | null;
  strokes_gained_tee: number | null;
  strokes_gained_approach: number | null;
  strokes_gained_around_green: number | null;
  strokes_gained_putting: number | null;
  qualifier: Named | Named[] | null;
};
type TourRow = { round_id: string | null; tround: TourRound | TourRound[] | null };
type TourRound = { round_number: number | null; t: Named | Named[] | null };

const ROUND_COLUMNS =
  'id, qualifier_round_number, strokes_gained_total, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting, qualifier:golf_qualifiers(name)';
const one = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

type ReadError = { message: string; code?: string | null };
async function failed(error: ReadError, what: string) {
  await logServerError(`[rounds] readRoundHolesForExport failed: ${error.message}`, {
    action: 'readRoundHolesForExport',
    featureArea: 'round_tracking',
    errorCode: error.code ?? undefined,
  });
  return { success: false as const, error: `The ${what} didn’t load.`, code: 'failed' };
}

/** Each round's event and strokes gained, for one chunk of ids. */
async function readDetails(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]): Promise<{ data: Record<string, ChExportDetails>; error: ReadError | null }> {
  const [rounds, links] = await Promise.all([
    supabase.from('golf_rounds').select(ROUND_COLUMNS).in('id', ids),
    tourTable(supabase, 'golf_tournament_player_rounds').select('round_id, tround:golf_tournament_rounds(round_number, t:golf_tournaments(name))').in('round_id', ids),
  ]);
  if (rounds.error) return { data: {}, error: rounds.error };
  // A tournament schema that isn't there is no tournaments, not a failure (as Team rounds reads it).
  if (links.error && !isTourSchemaMissing(links.error)) return { data: {}, error: links.error };
  const tours = new Map<string, { name: string; n: number | null }>();
  for (const l of links.error ? [] : ((links.data ?? []) as unknown as TourRow[])) {
    const tround = one(l.tround);
    const name = one(tround?.t)?.name;
    if (l.round_id && name) tours.set(l.round_id, { name, n: tround?.round_number ?? null });
  }
  const data: Record<string, ChExportDetails> = {};
  for (const r of (rounds.data ?? []) as unknown as RoundRow[]) {
    const tour = tours.get(r.id);
    const qualifier = one(r.qualifier)?.name ?? null;
    data[r.id] = {
      event: tour?.name ?? qualifier,
      eventRound: tour ? tour.n : qualifier ? r.qualifier_round_number : null,
      sg: {
        total: r.strokes_gained_total,
        tee: r.strokes_gained_tee,
        approach: r.strokes_gained_approach,
        around: r.strokes_gained_around_green,
        putting: r.strokes_gained_putting,
      },
    };
  }
  return { data, error: null };
}

export type ChRoundsForExport = { success: true; data: Record<string, ChExportHole[]>; details: Record<string, ChExportDetails> } | { success: false; error: string; code?: string };

async function readRoundHolesImpl(roundIds: string[]): Promise<ChRoundsForExport> {
  const parsed = input.safeParse(roundIds);
  if (!parsed.success) return { success: false, error: 'Those rounds can’t be exported.', code: 'invalid' };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Sign in to export rounds.', code: 'unauthorized' };

  const out: Record<string, ChExportHole[]> = {};
  const details: Record<string, ChExportDetails> = {};
  for (const ids of chunkIds([...new Set(parsed.data)])) {
    const [res, more] = await Promise.all([
      fetchAllRowsResult<HoleRow>(
        (from, to) =>
          supabase
            .from('golf_holes')
            .select('round_id, hole_number, par, score, penalty_strokes')
            .in('round_id', ids)
            .order('round_id', { ascending: true })
            .order('hole_number', { ascending: true })
            .range(from, to),
        undefined,
        { table: 'golf_holes', action: 'clubhouse.rounds.export', feature: 'round_tracking', sport: 'golf' },
      ),
      readDetails(supabase, ids),
    ]);
    if (res.error) return failed(res.error, 'holes');
    if (more.error) return failed(more.error, 'events and strokes gained');
    Object.assign(details, more.data);
    for (const h of res.data ?? []) {
      (out[h.round_id] ??= []).push({ n: h.hole_number, par: h.par, score: h.score, penalties: h.penalty_strokes });
    }
  }
  return { success: true, data: out, details };
}

const observed = withAdminObserved('readRoundHolesForExport', { sport: 'golf', feature: 'round_tracking', observeSoftFailures: false }, readRoundHolesImpl);
export async function readRoundHolesForExport(roundIds: string[]) {
  return observed(roundIds);
}
