import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { deriveRoundTotal } from '@/lib/golf/round-total';
import { chLogServer } from '../lib/track-server';
import { HISTORY_FAILED, historyHoleIds, toReviewHistory, type ChHistoryRound, type ChHistoryRoundRow, type ChReviewHistory } from './round-history-shape';
import { loadCourseNames } from '@/lib/golf/course-same-names';
import { underSameCourse } from './same-course';
import { loadTeamZone, SEASON_DEFAULT_TZ, seasonStartDate } from './season';
import { loadMeasuredRounds } from './stats-common';
import type { ChPlayHole } from './stats-extra';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/*
 * P-7: the review's stage 3: the player's light list of rounds (as the Rounds library reads it) and the holes of the few
 * the history needs, then `toReviewHistory`. The list and the team's zone need only the player, so they are started
 * beside the round's parts (one wave); the holes follow once the list is in. A failure returns null and is logged; the
 * review still shows the round's own figures and says nothing about an error (P-7 4.8).
 */

const LIST_COLUMNS = 'id, course_id, course_name, tees_played, tee_id, round_date, round_type, holes_played, total_score, front_nine, back_nine, total_putts, qualifier_round_number, created_at, strokes_gained_total, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting';
const HOLE_COLUMNS = 'round_id, hole_number, par, score, putts, gir, fairway_hit';

type HoleRow = { round_id: string; hole_number: number; par: number | null; score: number | null; putts: number | null; gir: boolean | null; fairway_hit: boolean | null };

const log = (what: string, err: unknown) => chLogServer('rounds.review', what, err);

/** What the history needs from the review's own read: whose rounds, whose (coach) team they were posted for, the zone's team, the round. */
export type ChReviewHistoryInput = { playerId: string; coachTeamId: string | null; zoneTeamId: string | null; round: ChHistoryRound };

/**
 * The team whose rounds a review compares with. For a coach it is the reviewed round's own team, then the coach's: a coach of two
 * teams reviewing a round posted for the other one compared it with this team's few rounds, and called the player's most putts
 * "Ties fewest putts this season · 37" (owner's preview, 11 Nov 2026; staging: 17 rounds on one team, 5 on the other). A player
 * reads all of their own rounds.
 */
export function historyTeam(viewer: { role: string; teamId?: string | null }, roundTeamId: string | null | undefined): string | null {
  return viewer.role === 'coach' ? (roundTeamId ?? viewer.teamId ?? null) : null;
}

/**
 * The route's streamed read (P-7 4.8): the history for a review already drawn. It never rejects: a failure is logged and comes back
 * as HISTORY_FAILED, which the review names once (GAP-S-27); null stays "no history".
 */
export async function loadReviewHistory(input: ChReviewHistoryInput): Promise<ChReviewHistory | null> {
  try {
    const supabase = await createClient();
    return await startReviewHistory(supabase, input)(input.round);
  } catch (err) {
    log('history', err);
    return HISTORY_FAILED;
  }
}

/** Sends the list and zone reads now; the returned function finishes the history once the round's own figures are known. */
export function startReviewHistory(
  supabase: Supabase,
  input: { playerId: string; coachTeamId: string | null; zoneTeamId: string | null },
): (round: ChHistoryRound) => Promise<ChReviewHistory | null> {
  const zoneRead = input.zoneTeamId ? loadTeamZone(supabase, input.zoneTeamId, 'rounds.review') : Promise.resolve(SEASON_DEFAULT_TZ);
  const namesRead = loadCourseNames(supabase, input.coachTeamId ?? input.zoneTeamId, (err) => log('course-names', err));
  const listRead = fetchAllRowsResult<ChHistoryRoundRow>(
    (from, to) => {
      let q = supabase.from('golf_rounds').select(LIST_COLUMNS).eq('player_id', input.playerId).eq('is_test', false).eq('status', 'completed');
      // A coach reads the rounds the player posted for this team, as the coach's other reads do.
      if (input.coachTeamId) q = q.eq('team_id', input.coachTeamId);
      return q.order('round_date', { ascending: false }).order('id', { ascending: false }).range(from, to);
    },
    undefined,
    { table: 'golf_rounds', action: 'clubhouse.rounds.review.history', feature: 'round_tracking', sport: 'golf' },
  );
  // Held as settled values: the review may return before it asks for the history, and a read nobody awaits must not reject.
  const zone = zoneRead.then((tz) => ({ tz }), (err: unknown) => ({ err }));
  const listed = listRead.then((res) => ({ res }), (err: unknown) => ({ err }));
  return async (asLogged) => {
    try {
      const l = await listed;
      if ('err' in l) throw l.err;
      const listRes = l.res;
      if (listRes.error) {
        log('history-list', listRes.error);
        return HISTORY_FAILED;
      }
      // The record chips compare this round's canonical total (the review draws it) with the others', so the others use the same
      // total: front plus back where both are stored, as the library and the course page do (round-total.ts: ~5% drift by one).
      const { lines } = await namesRead;
      const list = underSameCourse(
        (listRes.data ?? []).map((r) => ({ ...r, total_score: deriveRoundTotal(r).total })),
        lines,
      );
      const [round] = underSameCourse([asLogged], lines) as [ChHistoryRound];
      const ids = historyHoleIds(round, list);
      // Only rounds measured from their shots have a usual strokes gained, as on My stats and the course page; none when that can't be read.
      const measuredRead = loadMeasuredRounds(supabase, list.filter((r) => ids.includes(r.id)), 'rounds.review');
      const holes = new Map<string, ChPlayHole[]>();
      for (const chunk of chunkIds(ids)) {
        const res = await fetchAllRowsResult<HoleRow>(
          (from, to) => supabase.from('golf_holes').select(HOLE_COLUMNS).in('round_id', chunk).order('round_id').order('hole_number').range(from, to),
          undefined,
          { table: 'golf_holes', action: 'clubhouse.rounds.review.history', feature: 'round_tracking', sport: 'golf' },
        );
        if (res.error) {
          log('history-holes', res.error);
          return HISTORY_FAILED;
        }
        for (const h of res.data ?? []) {
          if (h.par == null) continue;
          const arr = holes.get(h.round_id) ?? [];
          arr.push({ n: h.hole_number, par: h.par, score: h.score, putts: h.putts, gir: h.gir, fairway: h.fairway_hit });
          holes.set(h.round_id, arr);
        }
      }
      const z = await zone;
      if ('err' in z) throw z.err;
      return toReviewHistory({ round, list, holes, measured: (await measuredRead).ids, seasonStart: seasonStartDate(new Date(), z.tz) });
    } catch (err) {
      log('history', err);
      return HISTORY_FAILED;
    }
  };
}
