/**
 * CoachHelm chat: what a turn's cost figure rests on, written down where the ledger and the logs can read it.
 *
 * A turn is billed from the tokens the API reports, on the rate table in `engine/model.ts`. When that table has no price for a model, or
 * the API names an iteration type this code has no name for, the turn is still billed (at the dearest card, never as free and never as
 * Sonnet) and it is said aloud, so the table is corrected before a premium model is read as a cheap one. Everything here is a model id
 * or an API type name: no prompt, answer, player name or figure.
 */
import { logServerError } from '@/lib/server-error-logger';
import { RATE_CARD_VERSION, unpricedOf, type UsageTotals } from './engine/model';

export interface CostNotes {
  /** `model:<id>` or `iteration:<type>`, for each thing the turn was billed without a real price for. Empty when the table explains the turn. */
  unpriced: string[];
  /** The rate table the figure was computed on. */
  rateCard: string;
}

export const costNotesOf = (usage: UsageTotals): CostNotes => ({ unpriced: unpricedOf(usage), rateCard: RATE_CARD_VERSION });

/** Say it, once per turn, when the turn was billed without a real price for something. Reaches Sentry: it means the rate table is behind the provider. */
export function reportUnpriced(notes: CostNotes, where: { feature: string; action: string; conversationId: string }): void {
  if (notes.unpriced.length === 0) return;
  void logServerError(
    `${where.feature}: a turn was billed without a rate for ${notes.unpriced.join(', ')}; it was charged at the dearest card`,
    { action: where.action, feature: where.feature, handled: true, extra: { conversationId: where.conversationId, unpriced: notes.unpriced, rateCard: notes.rateCard } },
    'warning',
  );
}
