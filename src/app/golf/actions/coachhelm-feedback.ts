'use server';

import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { fromUntyped } from '@/lib/supabase/untyped';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { feedbackTableMissing, isFeedbackRating, isFeedbackReason, reasonFits, REPORTED_ANSWER_MAX, type FeedbackRating, type FeedbackReason, type RateOutcome } from '@/lib/coachhelm/v3/chat/feedback';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { alertOpsOfReport } from '@/lib/golf/report-alert';
import { isSafetySchemaMissing, loose } from '@/lib/golf/user-blocks';

// No `export type` here: a type exported from a 'use server' module is registered as a server action and throws at runtime.
// The shared types live in `src/lib/coachhelm/v3/chat/feedback.ts`.

const TABLE = 'golf_coachhelm_chat_feedback';
// A player's rating names no stored row (their Ask keeps no history), so nothing but this bounds how many they write.
// 120 an hour per user is far above a real thread's thumbs (security review, 12 Dec 2026).
const PLAYER_RATINGS = { maxAttempts: 120, windowMs: 60 * 60 * 1000 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A coach's or player's thumbs on one Ask answer. Written with the signed-in session (row-level security: a rater writes and
 * reads only their own rows, and a coach rates only an answer in one of their own conversations), never the service role.
 *
 * A coach's answer is a stored row: its conversation is read through RLS, so a message id that is not theirs rates nothing. A
 * player's answer is not stored (their Ask keeps no history yet), so it is rated by the id its stream was given, with no
 * conversation. `rating: null` takes the rating back.
 *
 * Where the table is not there yet (the held migration 20261211120000), nothing fails: the answer is `unavailable`, the thread
 * keeps the choice on screen, and one log line records the rating and reason (no id, no name, no words) so the signal is not lost.
 *
 * The reason `harmful` goes down the reported-message path: `golf_report_coachhelm_answer` files it for /admin/reports and ops
 * is told. The rating is then kept as a plain thumbs down (the report row holds the reason). The report comes first and decides
 * the outcome: a rating that isn't kept must not hide a report that was sent, or the other way round.
 */
async function rateAnswerImpl(input: { messageId: string; rating: FeedbackRating | null; reason: FeedbackReason | null; answer?: string }): Promise<RateOutcome> {
  const rating = input.rating === null ? null : isFeedbackRating(input.rating) ? input.rating : undefined;
  const reason = input.reason === null || input.reason === undefined ? null : isFeedbackReason(input.reason) ? input.reason : undefined;
  if (typeof input.messageId !== 'string' || !UUID.test(input.messageId) || rating === undefined || reason === undefined) return 'failed';
  if (rating !== null && !reasonFits(rating, reason)) return 'failed';

  const sb = await createClient();
  const { data: auth } = await sb.auth.getUser();
  const user = auth.user;
  if (!user) return 'failed';

  const coach = await sb.from('golf_coaches').select('id').eq('user_id', user.id).maybeSingle();
  if (coach.error) return 'failed';
  let owner: Owner;
  if (coach.data) {
    // The answer must be an assistant row the coach can see (RLS: their own conversations only).
    const message = await fromUntyped(sb, 'golf_coachhelm_chat_messages').select('id, conversation_id, role').eq('id', input.messageId).maybeSingle();
    const row = message.data as { conversation_id?: string; role?: string } | null;
    if (message.error || !row || row.role !== 'assistant' || typeof row.conversation_id !== 'string') return 'failed';
    owner = { coach_id: coach.data.id, player_id: null, conversation_id: row.conversation_id };
  } else {
    const player = await sb.from('golf_players').select('id').eq('user_id', user.id).maybeSingle();
    if (player.error || !player.data) return 'failed';
    if (!(await checkRateLimit(`coachhelm-rating:player:${user.id}`, PLAYER_RATINGS)).allowed) return 'failed';
    owner = { coach_id: null, player_id: player.data.id, conversation_id: null };
  }

  if (reason === 'harmful') {
    const reported = await reportAnswer(sb, input.messageId, typeof input.answer === 'string' ? input.answer : null);
    await keepRating(sb, user.id, input.messageId, owner, rating, null);
    return reported ? 'reported' : 'unreported';
  }
  return keepRating(sb, user.id, input.messageId, owner, rating, reason);
}

type Client = Awaited<ReturnType<typeof createClient>>;
type Owner = { coach_id: string; player_id: null; conversation_id: string } | { coach_id: null; player_id: string; conversation_id: null };

/** Files the report; true once it is in the list. A second report of the same answer is the first one again. */
async function reportAnswer(sb: Client, messageId: string, answer: string | null): Promise<boolean> {
  const { data, error } = await loose(sb).rpc('golf_report_coachhelm_answer', { p_message_id: messageId, p_answer: answer?.slice(0, REPORTED_ANSWER_MAX) ?? null });
  if (error || typeof data !== 'string') {
    // The function is not there yet (held migration 20261223230000), or the database refused: the person is told either way.
    const missing = isSafetySchemaMissing(error);
    await logServerError(`coachhelm ask: report not sent: ${missing ? 'not set up yet' : (error?.message ?? 'no report id')}`, { action: 'coachhelm.ask.report', handled: true }, 'warning');
    return false;
  }
  after(() => alertOpsOfReport({ reportId: data, reason: 'offensive or harmful', what: 'answer' }));
  return true;
}

async function keepRating(sb: Client, userId: string, messageId: string, owner: Owner, rating: FeedbackRating | null, reason: FeedbackReason | null): Promise<RateOutcome> {
  const write =
    rating === null
      ? fromUntyped(sb, TABLE).delete().eq('rater_user_id', userId).eq('message_id', messageId)
      : fromUntyped(sb, TABLE).upsert({ rater_user_id: userId, message_id: messageId, ...owner, rating, reason, updated_at: new Date().toISOString() }, { onConflict: 'rater_user_id,message_id' });
  const { error } = await write;
  if (!error) return 'saved';
  if (feedbackTableMissing(error)) {
    await logServerEvent('coachhelm ask: answer rated (feedback table not applied yet)', { action: 'coachhelm.ask.feedback', featureArea: 'coachhelm', skipSentry: true, extra: { rating, reason, role: owner.coach_id ? 'coach' : 'player' } }, 'info').catch(() => undefined);
    return 'unavailable';
  }
  await logServerError(`coachhelm ask: rating not saved: ${error.message}`, { action: 'coachhelm.ask.feedback', handled: true }, 'warning');
  return 'failed';
}

const observedRateAnswer = withAdminObserved('rateAnswer', { sport: 'golf', feature: 'coachhelm_ai_engine' }, rateAnswerImpl);

export async function rateAnswer(input: { messageId: string; rating: FeedbackRating | null; reason: FeedbackReason | null; answer?: string }): Promise<RateOutcome> {
  return observedRateAnswer(input);
}
