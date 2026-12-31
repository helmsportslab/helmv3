'use server';

/**
 * v3 Qualifying-workspace server actions (W29).
 *
 * Wraps the service module with: auth check → coach-of-team check →
 * service call → revalidatePath. RLS on golf_qualifier_selections also
 * enforces coach-of-team at the DB level.
 */

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { verifyTeamAccess, verifyPlayersOnTeam } from '@/lib/auth/verify-player-access';
import {
  transitionSelectionState,
  setCoachPick,
  removeCoachPick,
  confirmSelection,
  chooseTiePlace,
  reopenSelection,
  SQUAD_FROZEN,
} from '@/lib/coachhelm/v3/qualifying/service';
import { notifyScoreCorrected } from '@/lib/coachhelm/v3/qualifying/player-notify';
import { adjustmentStore, isAdjustmentStoreMissing, placeCorrection, type StoredCorrection } from '@/lib/golf/qualifier-adjustments';
import type { QualifierSelectionState } from '@/lib/coachhelm/v3/qualifying/types';
import { describeError } from '@/lib/utils/describe-error';

export interface QualifyingActionResult {
  ok: boolean;
  error?: string;
  /** Confirm, reopen and a score correction: false when the write landed but telling the players failed (Q-116). */
  notified?: boolean;
  /** Closing selection: exempt players left without a coach's pick; null when that couldn't be checked. Left out, none. */
  exempt_not_placed?: number | null;
}

/** Why a level player got the place at the cut: one line, as a player's exemption is. */
const TIE_REASON_MAX = 280;

/** What a coach is told when the store a write needs isn't there yet (its migration is held). */
const NOT_YET = 'This isn’t available yet. Try again after the next update.';

async function getAuthedCoachContext(qualifier_id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: 'Unauthorized' };

  const { data: q } = await supabase
    .from('golf_qualifiers')
    .select('team_id')
    .eq('id', qualifier_id)
    .maybeSingle();
  if (!q) return { ok: false as const, error: 'Qualifier not found' };

  const team = await verifyTeamAccess(q.team_id, user.id, supabase);
  if (!team.allowed) return { ok: false as const, error: 'Not a coach of this team' };

  return { ok: true as const, supabase, user, team_id: q.team_id };
}

function pathsToRevalidate(qualifier_id: string): string[] {
  return [
    `/golf/dashboard/coachhelm/qualifying/${qualifier_id}`,
    `/golf/dashboard/qualifiers/${qualifier_id}`,
    '/golf/dashboard/qualifiers',
  ];
}

async function advanceSelectionStateImpl(
  qualifier_id: string,
  target: QualifierSelectionState,
): Promise<QualifyingActionResult> {
  try {
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;

    const r = await transitionSelectionState(ctx.supabase, qualifier_id, target, ctx.user.id);
    if (!r.ok) return r;

    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true, ...(r.data.exempt_not_placed === 0 ? {} : { exempt_not_placed: r.data.exempt_not_placed }) };
  } catch (err) {
    await logServerError(
      `advanceSelectionState failed: ${describeError(err)}`,
      { action: 'v3.qualifying.advanceSelectionState' },
    );
    return { ok: false, error: 'Internal error' };
  }
}

const observedAdvanceSelectionState = withAdminObserved(
  'advanceSelectionState',
  { sport: 'golf', feature: 'qualifiers' },
  advanceSelectionStateImpl,
);

export async function advanceSelectionState(
  qualifier_id: string,
  target: QualifierSelectionState,
): Promise<QualifyingActionResult> {
  return observedAdvanceSelectionState(qualifier_id, target);
}

async function setQualifierCoachPickImpl(
  qualifier_id: string,
  player_id: string,
  reasoning: string,
): Promise<QualifyingActionResult> {
  try {
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;

    // getAuthedCoachContext resolves the team from the QUALIFIER and proves the
    // caller staffs it — but `player_id` is the caller's own argument and went
    // into golf_qualifier_selections unchecked. A coach could forge a selection
    // for a player on another team, or burn coach-pick capacity on one, and the
    // workspace renders selections by qualifier ENTRY, so the forged row stayed
    // invisible in the candidate list while still moving selection state. That
    // is also what made the confirm step exploitable downstream.
    const roster = await verifyPlayersOnTeam(ctx.team_id, [player_id], ctx.supabase);
    if (!roster.ok) {
      return {
        ok: false,
        error: roster.reason === 'unavailable'
          ? "Couldn't confirm your roster just now. Please try again."
          : 'That player is not on this team',
      };
    }

    const r = await setCoachPick(ctx.supabase, {
      qualifier_id,
      player_id,
      reasoning,
      user_id: ctx.user.id,
    });
    if (!r.ok) return r;

    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true };
  } catch (err) {
    await logServerError(
      `setQualifierCoachPick failed: ${describeError(err)}`,
      { action: 'v3.qualifying.setCoachPick' },
    );
    return { ok: false, error: 'Internal error' };
  }
}

const observedSetQualifierCoachPick = withAdminObserved(
  'setQualifierCoachPick',
  { sport: 'golf', feature: 'qualifiers' },
  setQualifierCoachPickImpl,
);

export async function setQualifierCoachPick(
  qualifier_id: string,
  player_id: string,
  reasoning: string,
): Promise<QualifyingActionResult> {
  return observedSetQualifierCoachPick(qualifier_id, player_id, reasoning);
}

async function removeQualifierCoachPickImpl(
  qualifier_id: string,
  player_id: string,
): Promise<QualifyingActionResult> {
  try {
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;

    const r = await removeCoachPick(ctx.supabase, qualifier_id, player_id);
    if (!r.ok) return r;

    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true };
  } catch (err) {
    await logServerError(
      `removeQualifierCoachPick failed: ${describeError(err)}`,
      { action: 'v3.qualifying.removeCoachPick' },
    );
    return { ok: false, error: 'Internal error' };
  }
}

const observedRemoveQualifierCoachPick = withAdminObserved(
  'removeQualifierCoachPick',
  { sport: 'golf', feature: 'qualifiers' },
  removeQualifierCoachPickImpl,
);

export async function removeQualifierCoachPick(
  qualifier_id: string,
  player_id: string,
): Promise<QualifyingActionResult> {
  return observedRemoveQualifierCoachPick(qualifier_id, player_id);
}

async function confirmQualifierSelectionImpl(
  qualifier_id: string,
  expected_squad?: string[],
  allow_outstanding?: boolean,
): Promise<QualifyingActionResult> {
  try {
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;

    // The travel brief goes into the PRIMARY coach's CoachHelm chat (W32),
    // which only that coach's session may write. An assistant confirming
    // lost it (P009), so the brief is written with the service role. That is
    // safe here because getAuthedCoachContext has already verified, via
    // verifyTeamAccess → coach_id_for_team, that the caller is on
    // golf_team_coach_staff for this qualifier's team (team_id read
    // server-side from the qualifier). Everything else in the confirm still
    // runs under the caller's session and RLS.
    const r = await confirmSelection(
      ctx.supabase,
      {
        qualifier_id,
        user_id: ctx.user.id,
        ...(Array.isArray(expected_squad) ? { expected_squad: expected_squad.filter((x) => typeof x === 'string') } : {}),
        // Q7: the coach said "confirm anyway" to the rounds still owed.
        ...(allow_outstanding === true ? { allow_outstanding: true } : {}),
      },
      { briefClient: () => createAdminClient() },
    );
    if (!r.ok) return r;

    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true, notified: r.data.notified };
  } catch (err) {
    await logServerError(
      `confirmQualifierSelection failed: ${describeError(err)}`,
      { action: 'v3.qualifying.confirmSelection' },
    );
    return { ok: false, error: 'Internal error' };
  }
}

/**
 * Q-114: give a place at a tied cut to a level player, or take it back.
 * Same coach and roster checks as a coach's pick.
 */
async function chooseQualifierTiePlaceImpl(
  qualifier_id: string,
  player_id: string,
  give: boolean,
  reason?: string,
): Promise<QualifyingActionResult> {
  try {
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;
    const roster = await verifyPlayersOnTeam(ctx.team_id, [player_id], ctx.supabase);
    if (!roster.ok) {
      return {
        ok: false,
        error: roster.reason === 'unavailable'
          ? "Couldn't confirm your roster just now. Please try again."
          : 'That player is not on this team',
      };
    }
    if ((reason ?? '').length > TIE_REASON_MAX) return { ok: false, error: `Keep the reason to ${TIE_REASON_MAX} characters` };
    const r = await chooseTiePlace(ctx.supabase, { qualifier_id, player_id, user_id: ctx.user.id, give, reason });
    if (!r.ok) return r;
    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true };
  } catch (err) {
    await logServerError(`chooseQualifierTiePlace failed: ${describeError(err)}`, { action: 'v3.qualifying.chooseTiePlace' });
    return { ok: false, error: 'Internal error' };
  }
}

const observedChooseQualifierTiePlace = withAdminObserved(
  'chooseQualifierTiePlace',
  { sport: 'golf', feature: 'qualifiers' },
  chooseQualifierTiePlaceImpl,
);

/**
 * Which players are level at the cut is the server's call (the one order,
 * ranking.ts rankStandings); the caller only says who gets the place, and may say why.
 */
export async function chooseQualifierTiePlace(
  qualifier_id: string,
  player_id: string,
  give: boolean,
  reason?: string,
): Promise<QualifyingActionResult> {
  return observedChooseQualifierTiePlace(qualifier_id, player_id, give, reason);
}

const observedConfirmQualifierSelection = withAdminObserved(
  'confirmQualifierSelection',
  { demoSafe: true, sport: 'golf', feature: 'qualifiers' },
  confirmQualifierSelectionImpl,
);

/**
 * The squad written is the one the server's order puts above the line, whichever surface confirms. With rounds still
 * owed it is refused ("rounds outstanding (N)") unless `allow_outstanding` says the coach chose to confirm anyway (Q7).
 */
export async function confirmQualifierSelection(
  qualifier_id: string,
  expected_squad?: string[],
  allow_outstanding?: boolean,
): Promise<QualifyingActionResult> {
  return observedConfirmQualifierSelection(qualifier_id, expected_squad, allow_outstanding);
}

async function reopenQualifierSelectionImpl(qualifier_id: string): Promise<QualifyingActionResult> {
  try {
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;
    const r = await reopenSelection(ctx.supabase, { qualifier_id });
    if (!r.ok) return r;
    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true, notified: r.data.notified };
  } catch (err) {
    await logServerError(`reopenQualifierSelection failed: ${describeError(err)}`, { action: 'v3.qualifying.reopenSelection' });
    return { ok: false, error: 'Internal error' };
  }
}

const observedReopenQualifierSelection = withAdminObserved('reopenQualifierSelection', { sport: 'golf', feature: 'qualifiers' }, reopenQualifierSelectionImpl);

/** Reopen squad (qualifiers audit 2026-12-02): a confirmed squad back to closed, its players told it is under review. */
export async function reopenQualifierSelection(qualifier_id: string): Promise<QualifyingActionResult> {
  return observedReopenQualifierSelection(qualifier_id);
}

export type QualifierEntryStatus = 'entered' | 'withdrawn' | 'disqualified';

/**
 * Q10: a player withdrew (WD) or was disqualified (DQ), with the coach's reason; or back in the field ('entered').
 * One call to `golf_set_qualifier_entry_status`, which checks the caller coaches the team, refuses while the squad is
 * confirmed or while the player is a coach's pick, and writes the status and the reason together. On a reopened squad a
 * WD/DQ drops the player's stale place on score (top_score row) in the same transaction: that arrives when the held
 * migration 20261203090200 is applied. Until then the function refuses a WD/DQ while the player holds any place on the
 * squad (55000, its message passed through below), so this code is the same either way.
 */
async function setQualifierEntryStatusImpl(qualifier_id: string, player_id: string, status: QualifierEntryStatus, reason: string | null): Promise<QualifyingActionResult> {
  try {
    if (status !== 'entered' && status !== 'withdrawn' && status !== 'disqualified') return { ok: false, error: 'Unknown entry status' };
    const why = typeof reason === 'string' ? reason.trim() : '';
    if (status !== 'entered' && (why.length === 0 || why.length > 300)) return { ok: false, error: 'Give a reason (up to 300 characters)' };
    const ctx = await getAuthedCoachContext(qualifier_id);
    if (!ctx.ok) return ctx;
    const { error } = await adjustmentStore(ctx.supabase).rpc('golf_set_qualifier_entry_status', {
      p_qualifier_id: qualifier_id,
      p_player_id: player_id,
      p_status: status,
      p_reason: status === 'entered' ? null : why,
    });
    if (error) {
      const code = (error as { code?: string }).code ?? null;
      if (isAdjustmentStoreMissing(code)) return { ok: false, error: NOT_YET };
      // The function's own refusals carry their reason in the message (ERRCODE 22023 / 55000 / 42501).
      if (code === '22023' || code === '55000' || code === '42501') return { ok: false, error: error.message };
      await logServerError(`setQualifierEntryStatus failed: ${describeError(error)}`, { action: 'v3.qualifying.setEntryStatus', featureArea: 'qualifiers' });
      return { ok: false, error: 'Internal error' };
    }
    pathsToRevalidate(qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true };
  } catch (err) {
    await logServerError(`setQualifierEntryStatus failed: ${describeError(err)}`, { action: 'v3.qualifying.setEntryStatus' });
    return { ok: false, error: 'Internal error' };
  }
}

const observedSetQualifierEntryStatus = withAdminObserved('setQualifierEntryStatus', { sport: 'golf', feature: 'qualifiers' }, setQualifierEntryStatusImpl);

export async function setQualifierEntryStatus(qualifier_id: string, player_id: string, status: QualifierEntryStatus, reason: string | null): Promise<QualifyingActionResult> {
  return observedSetQualifierEntryStatus(qualifier_id, player_id, status, reason);
}

export interface QualifierScoreCorrectionInput {
  qualifier_id: string;
  player_id: string;
  round_number: number;
  total_score: number;
  score_to_par: number;
  note: string;
}

const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/**
 * Q1: a coach corrects (or enters) a player's qualifier round, with a note. Appended to
 * golf_qualifier_score_corrections (who and when are the row's); the round itself is never edited (a completed round is
 * locked, and the player's stats stay as played). Refused while the squad is confirmed: reopen it first. The player is
 * told their score was corrected; `notified` false when that failed.
 *
 * The answer can be lost after the correction was stored, and the coach sends it again: a repeat of the round's latest
 * correction (same coach, numbers and note) is not stored again, and the player is told only if they weren't.
 */
async function correctQualifierScoreImpl(input: QualifierScoreCorrectionInput): Promise<QualifyingActionResult> {
  try {
    const note = typeof input?.note === 'string' ? input.note.trim() : '';
    if (note.length === 0 || note.length > 500) return { ok: false, error: 'Add a note saying why (up to 500 characters)' };
    if (!isInt(input.total_score, 18, 200)) return { ok: false, error: 'Strokes must be a whole number from 18 to 200' };
    if (!isInt(input.score_to_par, -40, 130)) return { ok: false, error: 'To par must be a whole number' };
    const ctx = await getAuthedCoachContext(input.qualifier_id);
    if (!ctx.ok) return ctx;

    const [{ data: q, error: qErr }, { data: entry, error: eErr }] = await Promise.all([
      ctx.supabase.from('golf_qualifiers').select('name, num_rounds, selection_state').eq('id', input.qualifier_id).maybeSingle(),
      ctx.supabase.from('golf_qualifier_entries').select('player_id').eq('qualifier_id', input.qualifier_id).eq('player_id', input.player_id).maybeSingle(),
    ]);
    if (qErr || eErr) return { ok: false, error: 'Couldn’t read the qualifier just now. Please try again.' };
    if (!q) return { ok: false, error: 'Qualifier not found' };
    if (!entry) return { ok: false, error: 'player is not entered in this qualifier' };
    if (!isInt(input.round_number, 1, Math.max(1, q.num_rounds))) return { ok: false, error: `Round must be 1 to ${q.num_rounds}` };

    // What the board showed for that round before: the latest correction, else the first scored round in the slot.
    const store = adjustmentStore(ctx.supabase);
    const [{ data: prior, error: priorErr }, { data: played, error: playedErr }] = await Promise.all([
      store
        .from('golf_qualifier_score_corrections')
        .select('id, qualifier_id, player_id, round_number, total_score, score_to_par, note, corrected_by, corrected_at')
        .eq('qualifier_id', input.qualifier_id)
        .eq('player_id', input.player_id)
        .eq('round_number', input.round_number),
      ctx.supabase
        .from('golf_rounds')
        .select('total_score, created_at')
        .eq('qualifier_id', input.qualifier_id)
        .eq('player_id', input.player_id)
        .eq('qualifier_round_number', input.round_number)
        .eq('status', 'completed')
        .eq('is_test', false)
        .not('total_score', 'is', null)
        .order('created_at', { ascending: true })
        .limit(1),
    ]);
    if (priorErr) {
      const code = (priorErr as { code?: string }).code ?? null;
      return isAdjustmentStoreMissing(code) ? { ok: false, error: NOT_YET } : { ok: false, error: 'Couldn’t read the round just now. Please try again.' };
    }
    if (playedErr) return { ok: false, error: 'Couldn’t read the round just now. Please try again.' };
    const sent = { total_score: input.total_score, score_to_par: input.score_to_par, note, corrected_by: ctx.user.id };
    const { latest, repeat, after } = placeCorrection((prior ?? []) as StoredCorrection[], sent);
    // Only a new correction is refused: a repeat is already on the board the squad was confirmed from.
    if (!repeat && q.selection_state === 'selected') return { ok: false, error: SQUAD_FROZEN };
    const previous_total = latest ? latest.total_score : (played?.[0]?.total_score ?? null);

    const { error: insErr } = repeat
      ? { error: null }
      : await store.from('golf_qualifier_score_corrections').insert({
          qualifier_id: input.qualifier_id,
          team_id: ctx.team_id,
          player_id: input.player_id,
          round_number: input.round_number,
          previous_total,
          ...sent,
        });
    if (insErr) {
      const code = (insErr as { code?: string }).code ?? null;
      if (isAdjustmentStoreMissing(code)) return { ok: false, error: NOT_YET };
      await logServerError(`correctQualifierScore failed: ${describeError(insErr)}`, { action: 'v3.qualifying.correctScore', featureArea: 'qualifiers' });
      return { ok: false, error: 'Internal error' };
    }

    // The correction stands either way; `notified` false asks the coach to tell the player (CH-09014).
    let notified: boolean;
    try {
      notified = await notifyScoreCorrected(ctx.supabase, {
        qualifierId: input.qualifier_id,
        qualifierName: q.name,
        playerId: input.player_id,
        roundNumber: input.round_number,
        total: input.total_score,
        once: { key: [input.qualifier_id, input.player_id, input.round_number, sent.total_score, sent.score_to_par, note, sent.corrected_by, after], repeat },
      });
      if (!notified) await logServerError('correctQualifierScore notice reached neither the bell nor a device', { action: 'v3.qualifying.correctScore.notify', featureArea: 'qualifiers' });
    } catch (err) {
      notified = false;
      await logServerError(`correctQualifierScore notice failed: ${describeError(err)}`, { action: 'v3.qualifying.correctScore.notify', featureArea: 'qualifiers' });
    }
    pathsToRevalidate(input.qualifier_id).forEach((p) => revalidatePath(p));
    return { ok: true, notified };
  } catch (err) {
    await logServerError(`correctQualifierScore failed: ${describeError(err)}`, { action: 'v3.qualifying.correctScore' });
    return { ok: false, error: 'Internal error' };
  }
}

const observedCorrectQualifierScore = withAdminObserved('correctQualifierScore', { sport: 'golf', feature: 'qualifiers' }, correctQualifierScoreImpl);

export async function correctQualifierScore(input: QualifierScoreCorrectionInput): Promise<QualifyingActionResult> {
  return observedCorrectQualifierScore(input);
}
