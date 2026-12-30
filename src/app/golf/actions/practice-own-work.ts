'use server';

import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { keptAtOnServerClock, notWriterWords } from '@/lib/golf/kept-clock';
import { practiceRpc, practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing, practiceErrorOf } from '@/lib/golf/practice-errors';
import type { PracticeResult } from './practice-plans';

/**
 * Practice follow-up (RULES F3): a player marks own work done. The action checks who is signed in and that the line is on
 * their plan before the database function, which checks again (golf_practice_line_done_set).
 */

const DONE_FAILED = 'Couldn’t mark it done. Try again.';

async function signedIn(sb: Awaited<ReturnType<typeof createClient>>): Promise<string | null> {
  const { data, error } = await sb.auth.getUser();
  if (error) return null;
  return data.user?.id ?? null;
}

/**
 * A tick names who marked it: it is saved only while that person is signed in, so it never lands as someone else's, and a
 * kept one stays on the phone for them (`notWriter`). `retry`: the failure may pass, so the phone tries again later.
 */
type TickResult<T> = PracticeResult<T> & { notWriter?: true; retry?: true };
const notWriter = (userId: string | null) => ({ success: false, error: notWriterWords(userId), code: 'CH-17010', notWriter: true }) as const;

/** A tick, and for one kept on a phone when it was kept (`keptAt`) and the phone's clock as it sends (`sentAt`). */
interface Tick {
  planId: string;
  done: boolean;
  writerId?: string;
  keptAt?: number;
  sentAt?: number;
}
const whole = (t: Tick) => [t.keptAt, t.sentAt].every((n) => n === undefined || Number.isFinite(n));
const DONE_SINCE = { success: false, error: 'This was marked done since, so it stays done.', code: 'CH-17010' } as const;

/**
 * A kept "not done" that is older than the done mark now saved writes nothing, or a tap from last week would take off
 * yesterday's work. Only that way round can be told: a mark that was taken off leaves no time behind, so a kept "done"
 * goes as it is. Times are compared on the server's clock.
 */
const doneSince = (t: Tick, doneAt: string | null | undefined): boolean => {
  const at = doneAt ? Date.parse(doneAt) : Number.NaN;
  return t.keptAt !== undefined && Number.isFinite(at) && at > keptAtOnServerClock(t.keptAt, t.sentAt, Date.now());
};

/** The signed-in player's own player id; null: not a player; undefined: the read failed. */
async function ownPlayerId(sb: Awaited<ReturnType<typeof createClient>>, userId: string): Promise<string | null | undefined> {
  const { data, error } = await sb.from('golf_players').select('id').eq('user_id', userId).limit(1).maybeSingle();
  if (error) {
    await logServerError(`practice own player: ${error.message}`, { action: 'practice.ownWorkDone', errorCode: 'CH-17010' }, 'warning');
    return undefined;
  }
  return (data as { id: string } | null)?.id ?? null;
}

async function setOwnWorkDoneImpl(input: Tick & { blockId: string }): Promise<TickResult<{ doneAt: string | null }>> {
  const sb = await createClient();
  const userId = await signedIn(sb);
  if (input.writerId !== undefined && input.writerId !== userId) return notWriter(userId);
  if (!userId) return { success: false, error: 'Sign in to mark your work.', code: 'CH-17010' };
  if (!whole(input)) return { success: false, error: DONE_FAILED, code: 'CH-17010' };
  const playerId = await ownPlayerId(sb, userId);
  if (playerId === undefined) return { success: false, error: DONE_FAILED, code: 'CH-17010', retry: true };
  if (!playerId) return { success: false, error: DONE_FAILED, code: 'CH-17010' };
  // The player's own line on this plan: RLS answers only their own lines, in the live version, on their team.
  const { data: line, error: lineError } = await practiceTables(sb).from('golf_practice_plan_lines').select('block_id').eq('plan_id', input.planId).eq('player_id', playerId).eq('block_id', input.blockId).limit(1).maybeSingle();
  if (lineError) return { success: false, error: DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(lineError.code), retry: true };
  if (!line) return { success: false, error: 'That isn’t on your plan any more.', code: 'CH-17010' };
  if (!input.done && input.keptAt !== undefined) {
    const { data: mark, error: markError } = await practiceTables(sb).from('golf_practice_plan_line_done').select('done_at').eq('plan_id', input.planId).eq('player_id', playerId).eq('block_id', input.blockId).maybeSingle();
    if (markError) return { success: false, error: DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(markError.code), retry: true };
    if (doneSince(input, (mark as { done_at: string | null } | null)?.done_at)) return DONE_SINCE;
  }
  const { data, error } = await practiceRpc(sb, 'golf_practice_line_done_set', { p_plan_id: input.planId, p_block_id: input.blockId, p_done: input.done });
  if (error) {
    if (!isPracticeMissing(error.code)) await logServerError(`practice own work done: ${error.message}`, { action: 'practice.ownWorkDone', errorCode: 'CH-17010' }, 'warning');
    return { success: false, error: DONE_FAILED, code: 'CH-17010', unavailable: isPracticeMissing(error.code), ...(practiceErrorOf(error.message).token ? {} : { retry: true as const }) };
  }
  return { success: true, doneAt: typeof data === 'string' ? data : null };
}

const observedDone = withAdminObserved('setOwnWorkDone', { sport: 'golf', feature: 'practice_plans' }, setOwnWorkDoneImpl);

export async function setOwnWorkDone(input: Tick & { blockId: string }) {
  return observedDone(input);
}
