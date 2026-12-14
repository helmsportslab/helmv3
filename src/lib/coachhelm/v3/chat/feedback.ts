/**
 * CoachHelm Ask: a coach's or player's thumbs on one answer (`golf_coachhelm_chat_feedback`, the held migration
 * 20261211120000). Shared by the server action that writes it, the loader that reads a thread's own ratings back and the
 * thread that draws them. This file is imported by client code: no server imports here.
 *
 * A rating is up or down. A reason is optional and comes from a small fixed set, the same set the table's CHECK lists:
 * `great` goes with up, every other reason with down.
 */

export const FEEDBACK_RATINGS = ['up', 'down'] as const;
export type FeedbackRating = (typeof FEEDBACK_RATINGS)[number];

export const FEEDBACK_REASONS = ['wrong_numbers', 'didnt_answer', 'too_long', 'chart_unclear', 'great'] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];

/** The reasons offered after each thumb, in the order they are shown. */
export const REASONS_FOR: Record<FeedbackRating, readonly FeedbackReason[]> = {
  up: ['great'],
  down: ['wrong_numbers', 'didnt_answer', 'too_long', 'chart_unclear'],
};

/** The words for each reason, as the chip reads. */
export const REASON_LABEL: Record<FeedbackReason, string> = {
  wrong_numbers: 'Wrong numbers',
  didnt_answer: 'Didn’t answer my question',
  too_long: 'Too long',
  chart_unclear: 'Chart was unclear',
  great: 'Great answer',
};

export interface AnswerRatingValue {
  rating: FeedbackRating;
  reason: FeedbackReason | null;
}

export const isFeedbackRating = (value: unknown): value is FeedbackRating => typeof value === 'string' && (FEEDBACK_RATINGS as readonly string[]).includes(value);
export const isFeedbackReason = (value: unknown): value is FeedbackReason => typeof value === 'string' && (FEEDBACK_REASONS as readonly string[]).includes(value);

/** True when the reason may go with the rating (`great` with up, the rest with down). A missing reason goes with either. */
export const reasonFits = (rating: FeedbackRating, reason: FeedbackReason | null): boolean => reason === null || REASONS_FOR[rating].includes(reason);

/**
 * What saving a rating came to. `saved`: it is in the table. `unavailable`: the table is not there yet (the migration is held);
 * the thread keeps the coach's choice on screen and nothing is said. `failed`: it was not saved and the thread puts the choice back.
 */
export type RateOutcome = 'saved' | 'unavailable' | 'failed';

/** Saves (or, with `rating: null`, clears) a rating. The server action in production; a stand-in in the preview and the tests. */
export type RateAnswer = (input: { messageId: string; rating: FeedbackRating | null; reason: FeedbackReason | null }) => Promise<RateOutcome>;

/** Postgres "relation does not exist" and PostgREST's "table not in the schema cache": the held table is not applied yet. */
export const feedbackTableMissing = (error: { code?: string | null } | null | undefined): boolean => error?.code === '42P01' || error?.code === 'PGRST205';
