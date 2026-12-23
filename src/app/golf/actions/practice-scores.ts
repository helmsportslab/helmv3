'use server';

/**
 * Practice F5, scored drills: record a score, clear one, set a drill's score format. Who may do what is the database's
 * (`20261201140000`): the record function resolves the plan's live version and team itself, and RLS holds the rest. These actions
 * check the caller is signed in and the input is whole before anything is sent. Only async functions are exported: a type
 * exported from a 'use server' module is registered as an action and breaks at run time (the types live in lib/golf/practice-scores).
 */
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { keptAtOnServerClock, notWriterWords } from '@/lib/golf/kept-clock';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { checkScoreFormat, parseScoreFormat, sameFormat, scoreErrorOf, toStoredFormat, type ScoreFormat } from '@/lib/golf/practice-scores';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { isUuid } from '@/lib/utils/uuid';
import type { PracticeResult } from './practice-plans';

/** A block id is the plan's own text; the database checks the block is in the live version and carries the drill. */
const BLOCK_RE = /^[^\s]{1,64}$/;
const NOT_CHANGED = 'Nothing changed. It may have been removed, or it isn’t your team’s.';

async function who() {
  const sb = await createClient();
  const { data, error } = await sb.auth.getUser();
  return { sb, userId: error ? null : (data.user?.id ?? null) };
}

/** A score kept on a phone that reaches the server after someone entered a newer one for the same player and drill. */
const NEWER_SCORE = 'A newer score was saved for this player.';
/** A kept score that couldn't be checked: CH-17006, so the phone keeps it and sends it again. */
const UNREAD = { success: false, error: 'Couldn’t save the score. Try again.', code: 'CH-17006' } as const;

/**
 * A score kept on a phone (PRAC-5) carries `keptAt`, when it was kept. If the saved score for that player and drill was
 * entered after it (another coach, or this coach on another phone), the kept one is older news and writes nothing. A
 * read that fails is 'unread', and the kept score waits for the next try. `keptAt` is read on the phone's clock and
 * `entered_at` on the database's, so the caller moves `keptAt` onto the server clock first.
 * A newer row with the same value from the same person is this kept score, saved by a send whose answer never came back:
 * its id is answered, so the phone reads it as saved.
 */
async function newerScoreSaved(sb: Awaited<ReturnType<typeof createClient>>, input: { planId: string; blockId: string; drillId: string; playerId: string; value: number }, keptAt: number, userId: string): Promise<'none' | 'newer' | 'unread' | { landed: string }> {
  const { data, error } = await practiceTables(sb).from('golf_practice_drill_results').select('id, entered_at, entered_by, value').eq('plan_id', input.planId).eq('block_id', input.blockId).eq('drill_id', input.drillId).eq('player_id', input.playerId);
  if (error || !Array.isArray(data)) return 'unread';
  const newer = data.find((row: { entered_at?: string | null }) => {
    const at = row.entered_at ? Date.parse(row.entered_at) : Number.NaN;
    return Number.isFinite(at) && at > keptAt;
  }) as { id?: string; entered_by?: string | null; value?: number } | undefined;
  if (!newer) return 'none';
  return newer.id && newer.entered_by === userId && newer.value === input.value ? { landed: newer.id } : 'newer';
}

/** The scoring a kept score was entered under: 7 means one thing out of 10 and another out of 20. */
type KeptFormat = { type: ScoreFormat['type']; attempts: number | null };

/**
 * Whether the drill is still scored the way a kept score was entered. A drill the live plan doesn't list answers 'same':
 * the record function says what is wrong with it, in its own words.
 */
async function scoredAs(sb: Awaited<ReturnType<typeof createClient>>, input: { planId: string; blockId: string; drillId: string }, format: KeptFormat): Promise<'same' | 'changed' | 'unread'> {
  const { data, error } = await practiceRpc(sb, 'golf_practice_plan_scored_drills', { p_plan: input.planId });
  if (error || !Array.isArray(data)) return 'unread';
  const row = (data as Array<{ block_id: string; drill_id: string; score_format: unknown }>).find((r) => r.block_id === input.blockId && r.drill_id === input.drillId);
  if (!row) return 'same';
  const live = parseScoreFormat(row.score_format);
  return live && sameFormat({ format: format.type, attempts: format.attempts }, live) ? 'same' : 'changed';
}

async function recordDrillScoreImpl(input: { planId: string; blockId: string; drillId: string; playerId: string; value: number; keptAt?: number; sentAt?: number; writerId?: string; format?: KeptFormat }): Promise<PracticeResult<{ id: string }> & { notWriter?: true }> {
  if (!isUuid(input.planId) || !isUuid(input.drillId) || !isUuid(input.playerId) || !BLOCK_RE.test(input.blockId)) return { success: false, error: 'Couldn’t save the score.', code: 'CH-17112' };
  if (!Number.isInteger(input.value)) return { success: false, error: 'Enter a whole number.', code: 'CH-17112' };
  if (input.keptAt !== undefined && !Number.isFinite(input.keptAt)) return { success: false, error: 'Couldn’t save the score.', code: 'CH-17112' };
  if (input.sentAt !== undefined && !Number.isFinite(input.sentAt)) return { success: false, error: 'Couldn’t save the score.', code: 'CH-17112' };
  const { sb, userId } = await who();
  // A score goes as the person who entered it. Anyone else signed in by now, or nobody, writes nothing.
  if (input.writerId !== undefined && input.writerId !== userId) return { success: false, error: notWriterWords(userId), notWriter: true };
  if (!userId) return { success: false, error: 'Not signed in.' };
  if (input.keptAt !== undefined) {
    const since = await newerScoreSaved(sb, input, keptAtOnServerClock(input.keptAt, input.sentAt, Date.now()), userId);
    if (since === 'newer') return { success: false, error: NEWER_SCORE, code: 'CH-17112' };
    if (since === 'unread') return UNREAD;
    if (since !== 'none') return { success: true, id: since.landed };
    const scoring = input.format ? await scoredAs(sb, input, input.format) : 'same';
    if (scoring === 'unread') return UNREAD;
    if (scoring === 'changed') return { success: false, error: 'The drill is scored differently now. Enter it again.', code: 'CH-17112' };
  }
  const { data, error } = await practiceRpc(sb, 'golf_practice_drill_result_record', { p_plan: input.planId, p_block: input.blockId, p_drill: input.drillId, p_player: input.playerId, p_value: input.value });
  if (error) {
    const known = /practice_score_/.test(error.message);
    if (!known && !isPracticeMissing(error.code)) await logServerError(`practice scores: record failed: ${describeError(error)}`, { action: 'practiceScores.record', featureArea: 'practice' }, 'warning');
    return { success: false, error: scoreErrorOf(error.message), code: known ? 'CH-17112' : 'CH-17006', unavailable: isPracticeMissing(error.code) };
  }
  if (typeof data !== 'string') return { success: false, error: 'Couldn’t save the score.', code: 'CH-17006' };
  return { success: true, id: data };
}

/** A coach clears a wrong entry (RLS: coaches of the team only). A delete that removed nothing is said, never a quiet success. */
async function clearDrillScoreImpl(input: { resultId: string }): Promise<PracticeResult<object>> {
  if (!isUuid(input.resultId)) return { success: false, error: NOT_CHANGED, code: 'CH-17006' };
  const { sb, userId } = await who();
  if (!userId) return { success: false, error: 'Not signed in.' };
  const { data, error } = await practiceTables(sb).from('golf_practice_drill_results').delete().eq('id', input.resultId).select('id');
  if (error) return { success: false, error: 'Couldn’t clear the score.', code: 'CH-17006', unavailable: isPracticeMissing(error.code) };
  return data?.length ? { success: true } : { success: false, error: NOT_CHANGED, code: 'CH-17006' };
}

/** A team drill's score format; null makes it unscored. Results already entered keep the format they were entered under. */
async function setDrillScoreFormatImpl(input: { teamId: string; drillId: string; format: ScoreFormat | null }): Promise<PracticeResult<object>> {
  if (!isUuid(input.teamId) || !isUuid(input.drillId)) return { success: false, error: NOT_CHANGED, code: 'CH-17006' };
  if (input.format && input.format.type !== 'makes' && input.format.type !== 'points') return { success: false, error: 'Pick makes or points.', code: 'CH-17112' };
  const format = input.format ? toStoredFormat(input.format) : null;
  const bad = format ? checkScoreFormat(format) : null;
  if (bad) return { success: false, error: bad, code: 'CH-17112' };
  const { sb, userId } = await who();
  if (!userId) return { success: false, error: 'Not signed in.' };
  const { data, error } = await practiceTables(sb).from('golf_team_drills').update({ score_format: format, updated_by: userId }).eq('id', input.drillId).eq('team_id', input.teamId).select('id');
  if (error) return { success: false, error: 'Couldn’t save the scoring.', code: 'CH-17006', unavailable: isPracticeMissing(error.code) };
  return data?.length ? { success: true } : { success: false, error: NOT_CHANGED, code: 'CH-17006' };
}

const observedRecord = withAdminObserved('recordDrillScore', { sport: 'golf', feature: 'practice_plans' }, recordDrillScoreImpl);
const observedClear = withAdminObserved('clearDrillScore', { sport: 'golf', feature: 'practice_plans' }, clearDrillScoreImpl);
const observedFormat = withAdminObserved('setDrillScoreFormat', { sport: 'golf', feature: 'practice_plans' }, setDrillScoreFormatImpl);

export async function recordDrillScore(input: { planId: string; blockId: string; drillId: string; playerId: string; value: number; keptAt?: number; sentAt?: number; writerId?: string; format?: KeptFormat }) {
  return observedRecord(input);
}
export async function clearDrillScore(input: { resultId: string }) {
  return observedClear(input);
}
export async function setDrillScoreFormat(input: { teamId: string; drillId: string; format: ScoreFormat | null }) {
  return observedFormat(input);
}
