/**
 * The one check before a read is saved as a weakness (CH-C32).
 *
 * A weakness has to cost the player something: strokes a round, or a number
 * that is worse than the Tour's or the teammates' as the page prints it. A
 * player level with the Tour, an even split with no cost, and a check that
 * found nothing are not weaknesses, so nothing is written and the scope sweep
 * closes the old row. How sure we are is a separate question, answered by the
 * support pass.
 */
import type { InsightEvidence } from '@/lib/coachhelm/core/insights/types';
import { resolveInsightDirection, resolveInsightFraming, type InsightFraming } from './root-cause';

type GateEvidence = Pick<
  InsightEvidence,
  'metric' | 'unit' | 'polarity' | 'your_value' | 'comparison_value' | 'comparison_source' | 'strokes_impact' | 'feed_exempt'
> &
  Partial<Pick<InsightEvidence, 'your_value_display'>>;

/** Comparisons with other players. The rest are the player's own numbers or a target we set. */
const OTHER_PLAYERS: ReadonlySet<InsightEvidence['comparison_source']> = new Set(['pga_baseline', 'team_avg']);

/** How many decimals the card prints: read from its own words ("30 ft" none, "0.3 per round" one, "+0.20 per shot" two). */
function printedDecimals(unit: InsightEvidence['unit'], display: string | undefined): number {
  const number = display?.match(/\d+(?:\.(\d+))?/);
  if (number) return number[1]?.length ?? 0;
  return unit === 'strokes' ? 2 : 1;
}

/**
 * The gap as a reader sees it, both numbers rounded the way the card prints the player's own. Without the card's words,
 * strokes print to two decimals and everything else to one.
 */
export function printedGap(value: number, reference: number, unit: InsightEvidence['unit'], display?: string): number {
  const scale = 10 ** printedDecimals(unit, display);
  return (Math.round(value * scale) - Math.round(reference * scale)) / scale;
}

/** Should this read be written? A strength is; a weakness only when it costs something. */
export function isWorthSaving(declared: InsightFraming | undefined, evidence: GateEvidence): boolean {
  // Descriptive rows (scoring by par, the opening hole) make no claim of a weakness and stay out of the feed.
  if (evidence.feed_exempt) return true;
  const framing = resolveInsightFraming(declared, evidence);
  const gap = printedGap(Number(evidence.your_value), Number(evidence.comparison_value), evidence.unit, evidence.your_value_display);
  // `resolveInsightFraming` calls an exact tie a strength; a tie nobody claimed is nothing to say.
  if (framing === 'strength') return declared === 'strength' || gap !== 0;
  if (framing === 'neutral') return false;
  // The card prints the player's number beside the other players'. The same number twice is not a weakness, however small
  // a cost the hidden decimals add up to.
  if (OTHER_PLAYERS.has(evidence.comparison_source) && gap === 0) return false;
  if (Number(evidence.strokes_impact) > 0) return true;
  if (!OTHER_PLAYERS.has(evidence.comparison_source)) return false;
  const direction = resolveInsightDirection(evidence);
  // Which way is worse isn't known for this number: keep the read rather than hide a possible problem.
  if (!direction) return true;
  return direction === 'higher_better' ? gap < 0 : gap > 0;
}
