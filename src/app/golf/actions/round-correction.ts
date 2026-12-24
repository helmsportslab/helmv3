'use server';

/**
 * RND-C18: a player corrects a hole of a posted round, and a coach answers the corrections that wait.
 *
 * A completed round refuses every direct shot change (guard_golf_round_lifecycle), so both writes go through the two functions of
 * 20261223170000_golf_round_corrections.sql as the signed-in user. The database decides which kind this is: a practice round
 * changes at once, one that counts in a team's qualifier or tournament waits and its score does not move until a coach says yes. Until the
 * migration is applied the functions are missing and each call answers "not available yet".
 *
 * The hole's par and yardage are the posted hole's own, and every figure is worked out here from the shots: the screen sends shots
 * and nothing else.
 */

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { NOT_APPLIED_CODES } from '@/lib/admin/server-codes';
import { invalidateOnRoundComplete } from '@/lib/cache/golf-stats-calculator';
import { markTeamStandingDirty } from '@/lib/coachhelm/v3/standing/refresh-queue';
import { isGolfDemoDatabaseRefusal } from '@/lib/demo/golf-read-only';
import { updateQualifierEntryStats } from '@/lib/golf/qualifier-standings';
import type { CorrectHoleInput, CorrectHoleResult, DecideCorrectionResult, LoadHoleResult } from '@/lib/golf/round-correction/types';
import { forgetUnknownDistances } from '@/lib/golf/round-correction/unknown-distances';
import { validateHole } from '@/lib/golf/round-entry-validation';
import { mapShotToRecord } from '@/lib/golf/shot-from-row';
import { logServerError } from '@/lib/server-error-logger';
import { heldTable } from '@/lib/supabase/held-table';
import { createClient } from '@/lib/supabase/server';
import type { ShotRecord } from '@/lib/types/golf';
import { calculateHoleStats } from '@/lib/utils/shot-helpers';
import { comprehensiveShotSchema, humanizeHoleFieldIssue } from './golf-action-shared';
import { approachDetailPayload, holeRowPayload, puttDetailPayload, shotGroupPayload } from './round-hole-payload';

const holeSchema = z.object({ roundId: z.string().uuid(), holeNumber: z.number().int().min(1).max(18) });
const correctSchema = holeSchema.extend({
  shots: z.array(comprehensiveShotSchema.extend({ puttEstimatedBreakInches: z.number().int().min(0).max(120).optional() })).min(1).max(20),
  seen: z.object({ shotIds: z.array(z.string().uuid()).min(1).max(60), corrections: z.number().int().min(0) }),
});
const decideSchema = z.object({ correctionId: z.string().uuid(), approve: z.boolean() });

const FAILED = 'Could not save. Try again';
const NOT_LOADED = 'Could not load the shots. Try again';
const SIGNED_OUT = 'You must be signed in';
const NO_ROUND = 'That round could not be found';
const NO_SHOTS = 'This hole has no shots to correct';
const NOT_YOURS = 'That correction is not yours to answer';

const ASK_REFUSED: Record<string, string> = {
  busy: 'This round is being saved somewhere else. Try again',
  not_yours: NO_ROUND,
  not_finished: 'Finish the round first',
  no_shots: NO_SHOTS,
  card_not_whole: 'This round is missing a hole score, so it can’t be corrected here',
  shots_missing: 'This hole has fewer shots saved than its score. Add the missing one first',
  hole_changed: 'This hole was changed somewhere else after you opened it. Open the newest version to correct it',
  not_whole: 'Every stroke on the hole has to be on the list, and the last one in the hole',
};

const ANSWERED: Record<string, string> = {
  applied: 'This correction was already approved',
  declined: 'This correction was already turned down',
  withdrawn: 'The player took this correction back',
};

const DECIDE_REFUSED: Record<string, string> = {
  busy: ASK_REFUSED.busy!,
  not_yours: NOT_YOURS,
  hole_changed: 'The hole changed after this was asked, so the player has to ask again',
};

type DbError = { code?: string; message?: string; details?: string | null } | null;
type Answer = {
  result?: string;
  reason?: string;
  status?: string;
  round_id?: string;
  player_id?: string;
  qualifier_id?: string | null;
  score_before?: number;
  score_after?: number;
};
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: Answer | null; error: DbError }>;
type Client = Awaited<ReturnType<typeof createClient>>;

/** The two functions are not in the generated types until the migration is applied. `bind` matters: rpc reads `this.rest`. */
const correctionRpc = (supabase: Client) => supabase.rpc.bind(supabase) as unknown as Rpc;

/** The sentence for an error the database raised on purpose, or null for one it did not. */
function expected(error: NonNullable<DbError>): string | null {
  if (NOT_APPLIED_CODES.has(error.code ?? '')) return 'Correcting a posted round is not available yet';
  if (isGolfDemoDatabaseRefusal(error)) return 'This is a shared demo team: changes are not saved.';
  // The tournament guard (helm_private.guard_golf_tournament_round), whoever is asking.
  if (error.code === 'P0001' && error.message === 'official') return 'This tournament’s result is official, so its scores can’t change';
  if (error.code === 'P0001' && error.message === 'round_closed') return 'This tournament round is closed. A coach has to open it again first';
  return null;
}

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const said = (err: unknown) => (err instanceof Error ? err.message : JSON.stringify(err));

/** The signed-in player's own round, or null: someone else's answers as a missing one does. */
async function ownRound(supabase: Client, roundId: string, userId: string) {
  const { data: round, error } = await supabase.from('golf_rounds').select('id, player_id, qualifier_id').eq('id', roundId).maybeSingle();
  if (error) throw error;
  if (!round) return null;
  const { data: player, error: playerError } = await supabase.from('golf_players').select('id').eq('id', round.player_id).eq('user_id', userId).maybeSingle();
  if (playerError) throw playerError;
  return player ? round : null;
}

async function postedHole(supabase: Client, roundId: string, holeNumber: number) {
  const { data, error } = await supabase.from('golf_holes').select('hole_number, par, yardage, score').eq('round_id', roundId).eq('hole_number', holeNumber).maybeSingle();
  if (error) throw error;
  return data;
}

/** A round's score moved: redo what is worked out from it. None of it can undo the save, so none of it fails the call. */
async function afterScoreMoved(moved: { roundId: string; playerId: string; qualifierId: string | null | undefined }, log: (what: string) => unknown) {
  const { roundId, playerId, qualifierId } = moved;
  if (qualifierId) {
    try {
      await updateQualifierEntryStats(qualifierId, playerId);
    } catch (err) {
      await log(`saved, but the qualifier's figures were not redone: ${said(err)}`);
    }
  }
  after(async () => {
    try {
      const { warnings } = await invalidateOnRoundComplete(playerId, roundId);
      if (warnings.length > 0) await log(`saved, but some stats were not redone: ${warnings.join('; ')}`);
      await markTeamStandingDirty(playerId);
    } catch (err) {
      await log(`saved, but the stats were not redone: ${said(err)}`);
    }
  });
}

function refresh(roundId: string) {
  revalidatePath(`/golf/dashboard/rounds/${roundId}`);
  revalidatePath('/golf/dashboard/rounds');
  revalidatePath('/golf/dashboard/qualifiers');
  revalidatePath('/golf/dashboard/stats');
}

async function loadHoleImpl(input: z.input<typeof holeSchema>): Promise<LoadHoleResult> {
  const parsed = holeSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: NO_SHOTS };
  const { roundId, holeNumber } = parsed.data;
  try {
    const { supabase, user } = await signedIn();
    if (!user) return { success: false, error: SIGNED_OUT };
    if (!(await ownRound(supabase, roundId, user.id))) return { success: false, error: NO_ROUND };
    // Counted before the shots are read: a correction that lands in between is then one this sheet has not seen.
    const corrections = await heldTable(supabase, 'golf_round_corrections').select('id').eq('round_id', roundId).eq('hole_number', holeNumber);
    if (corrections.error) {
      const why = expected(corrections.error);
      if (why) return { success: false, error: why };
      throw corrections.error;
    }
    const [hole, shots] = await Promise.all([
      postedHole(supabase, roundId, holeNumber),
      supabase.from('golf_shots').select('*').eq('round_id', roundId).eq('hole_number', holeNumber).order('shot_number', { ascending: true }),
    ]);
    if (shots.error) throw shots.error;
    const rows = shots.data ?? [];
    if (!hole || rows.length === 0) return { success: false, error: NO_SHOTS };
    if (hole.score == null) return { success: false, error: ASK_REFUSED.card_not_whole! };
    const ids = rows.map((r) => r.id);
    const [putts, approaches] = await Promise.all([
      supabase.from('putt_details').select('shot_id, miss_tags, break_direction, estimated_break_inches').in('shot_id', ids),
      supabase.from('approach_miss_details').select('shot_id, miss_direction, lie_type, distance_from_green_yards').in('shot_id', ids),
    ]);
    // A correction replaces the details with the shots, so a detail that was not read would be a detail lost.
    if (putts.error) throw putts.error;
    if (approaches.error) throw approaches.error;
    const puttOf = new Map((putts.data ?? []).map((d) => [d.shot_id, d]));
    const approachOf = new Map((approaches.data ?? []).map((d) => [d.shot_id, d]));
    return {
      success: true,
      hole: {
        number: hole.hole_number,
        par: hole.par,
        yardage: hole.yardage,
        score: hole.score,
        shots: rows.map((row) => {
          // Without its row id: the edit sheet writes a shot that has one straight away.
          const { id: _id, ...shot } = mapShotToRecord(row, puttOf.get(row.id), approachOf.get(row.id));
          return shot;
        }),
        seen: { shotIds: ids, corrections: corrections.data?.length ?? 0 },
      },
    };
  } catch (err) {
    await logServerError(`loadHoleForCorrection failed: ${said(err)}`, { action: 'rounds.loadHoleForCorrection', roundId });
    return { success: false, error: NOT_LOADED };
  }
}

async function correctHoleImpl(input: CorrectHoleInput): Promise<CorrectHoleResult> {
  const parsed = correctSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue && issue.path[0] === 'shots' && issue.path.length > 2 && Number.isInteger(input?.holeNumber)) {
      return { success: false, error: humanizeHoleFieldIssue(['holes', input.holeNumber - 1, ...issue.path], issue).message };
    }
    return { success: false, error: ASK_REFUSED.not_whole! };
  }
  const { roundId, holeNumber, seen } = parsed.data;
  const shots = parsed.data.shots as ShotRecord[];
  const log = (what: string) => logServerError(`correctPostedHole ${what}`, { action: 'rounds.correctPostedHole', roundId });
  try {
    const { supabase, user } = await signedIn();
    if (!user) return { success: false, error: SIGNED_OUT };
    const round = await ownRound(supabase, roundId, user.id);
    if (!round) return { success: false, error: NO_ROUND };
    const posted = await postedHole(supabase, roundId, holeNumber);
    if (!posted) return { success: false, error: NO_SHOTS };

    // The database holds the list to the same shape; saying it here saves a trip and names no code.
    if (shots.some((s, i) => s.shotNumber !== i + 1 || (s.result === 'hole') !== (i === shots.length - 1))) {
      return { success: false, error: ASK_REFUSED.not_whole! };
    }
    const stats = calculateHoleStats(shots, { number: holeNumber, par: posted.par, yardage: posted.yardage ?? 0 });
    const hole = { ...stats, holeNumber, par: posted.par, yardage: posted.yardage, shots };
    const wrong = validateHole(hole).find((i) => i.severity === 'block');
    if (wrong) return { success: false, error: wrong.message };

    const { data, error } = await correctionRpc(supabase)('request_golf_round_correction', {
      p_round_id: roundId,
      p_hole_number: holeNumber,
      p_after: {
        hole: holeRowPayload(hole),
        shots: shotGroupPayload(hole).shots.map(forgetUnknownDistances),
        putt_details: puttDetailPayload(hole).map((d) => ({ ...d, distance_feet: d.distance_feet || null })),
        // Only shots that missed the green are here, so a 0 is a distance nobody recorded.
        approach_details: approachDetailPayload(hole).map((d) => ({ ...d, distance_from_green_yards: d.distance_from_green_yards || null })),
      },
      p_seen_shots: seen.shotIds,
      p_seen_corrections: seen.corrections,
    });
    if (error) {
      const why = expected(error);
      if (!why) await log(`failed: ${error.message}`);
      return { success: false, error: why ?? FAILED };
    }
    if (data?.result === 'refused') {
      return { success: false, error: ASK_REFUSED[data.reason ?? ''] ?? FAILED, ...(data.reason === 'hole_changed' ? { changed: true as const } : {}) };
    }
    if ((data?.result !== 'applied' && data?.result !== 'waiting') || data.score_before == null || data.score_after == null) {
      await log(`could not read the answer: ${JSON.stringify(data)}`);
      return { success: false, error: FAILED };
    }
    if (data.result === 'applied') await afterScoreMoved({ roundId, playerId: round.player_id, qualifierId: round.qualifier_id }, log);
    refresh(roundId);
    return { success: true, status: data.result, scoreBefore: data.score_before, scoreAfter: data.score_after };
  } catch (err) {
    await log(`threw: ${said(err)}`);
    return { success: false, error: FAILED };
  }
}

async function decideImpl(input: z.input<typeof decideSchema>): Promise<DecideCorrectionResult> {
  const parsed = decideSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: NOT_YOURS };
  const { correctionId, approve } = parsed.data;
  const log = (what: string) => logServerError(`decideHoleCorrection ${what}`, { action: 'rounds.decideHoleCorrection', metadata: { correctionId } });
  try {
    const { supabase, user } = await signedIn();
    if (!user) return { success: false, error: SIGNED_OUT };
    const { data, error } = await correctionRpc(supabase)('decide_golf_round_correction', { p_correction_id: correctionId, p_approve: approve });
    if (error) {
      const why = expected(error);
      if (!why) await log(`failed: ${error.message}`);
      return { success: false, error: why ?? FAILED };
    }
    if (data?.result === 'refused') {
      const why = data.reason === 'already_decided' ? ANSWERED[data.status ?? ''] : DECIDE_REFUSED[data.reason ?? ''];
      return { success: false, error: why ?? FAILED };
    }
    if ((data?.result !== 'applied' && data?.result !== 'declined' && data?.result !== 'withdrawn') || !data.round_id || !data.player_id) {
      await log(`could not read the answer: ${JSON.stringify(data)}`);
      return { success: false, error: FAILED };
    }
    if (data.result === 'applied') await afterScoreMoved({ roundId: data.round_id, playerId: data.player_id, qualifierId: data.qualifier_id }, log);
    refresh(data.round_id);
    return { success: true, status: data.result };
  } catch (err) {
    await log(`threw: ${said(err)}`);
    return { success: false, error: FAILED };
  }
}

const observedLoad = withAdminObserved('loadHoleForCorrection', { sport: 'golf', feature: 'round_tracking', observeSoftFailures: false, contextFrom: ([i]) => ({ roundId: i?.roundId }) }, loadHoleImpl);
const observedCorrect = withAdminObserved('correctPostedHole', { demoSafe: true, sport: 'golf', feature: 'round_tracking', observeSoftFailures: false, contextFrom: ([i]) => ({ roundId: i?.roundId }) }, correctHoleImpl);
const observedDecide = withAdminObserved('decideHoleCorrection', { demoSafe: true, sport: 'golf', feature: 'round_tracking', observeSoftFailures: false }, decideImpl);

/** One hole of the player's own posted round, as the shot tracker holds it. */
export async function loadHoleForCorrection(input: z.input<typeof holeSchema>): Promise<LoadHoleResult> {
  return observedLoad(input);
}

/** Change a hole of the player's own posted round, or send the change to the coach when the round counts in an event. */
export async function correctPostedHole(input: CorrectHoleInput): Promise<CorrectHoleResult> {
  return observedCorrect(input);
}

/** A coach's yes or no to a waiting correction. A no from the player who asked takes it back. */
export async function decideHoleCorrection(input: z.input<typeof decideSchema>): Promise<DecideCorrectionResult> {
  return observedDecide(input);
}
