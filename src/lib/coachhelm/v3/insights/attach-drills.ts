/**
 * Puts the library's matching drills on a read as it is saved (CH-C33).
 *
 * A drill matches when it practises the number the read is about
 * (`golf_drills.impacts_metric_id`). A read with no such drill gets none:
 * a drill that is only near the subject would claim a cause nobody checked.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { InsightEvidence } from '@/lib/coachhelm/core/insights/types';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

/** Reads measured by a number of their own, and the library's number for the same skill. */
export const DRILL_METRIC_FOR: Readonly<Record<string, string>> = {
  approach_sg_per_shot_50_125: 'approach_proximity_50_125ft',
  approach_sg_per_shot_125_175: 'approach_proximity_125_175ft',
  approach_sg_per_shot_175_plus: 'approach_proximity_175_plus_ft',
  par3_tee_sg_per_shot: 'scoring_par_3',
  driver_sg_per_shot: 'sg_ott',
  tee_miss_next_shot_cost: 'sg_ott',
  tee_fairway_rough_exposure: 'sg_ott',
  three_putts_per_18: 'putts_made_25_plus_ft_pct',
  three_putt_chain: 'putts_made_25_plus_ft_pct',
  lag_leave_inside_5ft_pct: 'putts_made_25_plus_ft_pct',
  // Misses on the low side are cured by the drill that sends the ball in from the high side.
  putt_break_low_side_miss_pct: 'putt_miss_bias_high_pct',
};

const MAX_DRILLS = 3;

/**
 * Attaches up to three drills. Never throws: the read is already saved, and a
 * missing drill must not cost the player the read. A read that has drills keeps
 * them, so a drill the player added stays first (it is saved at rank 0).
 */
export async function attachMatchingDrills(
  supabase: SupabaseClient,
  insightId: string,
  evidence: Pick<InsightEvidence, 'metric' | 'feed_exempt'>,
): Promise<void> {
  if (evidence.feed_exempt) return;
  try {
    const { data: held, error: heldError } = await supabase
      .from('golf_insight_drill_attachments')
      .select('drill_id')
      .eq('insight_id', insightId)
      .limit(1);
    if (heldError) throw heldError;
    if (held && held.length > 0) return;

    const { data: drills, error: drillsError } = await supabase
      .from('golf_drills')
      .select('id')
      .eq('impacts_metric_id', DRILL_METRIC_FOR[evidence.metric] ?? evidence.metric)
      .order('slug', { ascending: true })
      .limit(MAX_DRILLS);
    if (drillsError) throw drillsError;
    if (!drills || drills.length === 0) return;

    const { error } = await supabase
      .from('golf_insight_drill_attachments')
      .upsert(
        (drills as Array<{ id: string }>).map((drill, i) => ({ insight_id: insightId, drill_id: drill.id, rank: i + 1 })),
        { onConflict: 'insight_id,drill_id', ignoreDuplicates: true },
      );
    if (error) throw error;
  } catch (err) {
    await logServerError(`attachMatchingDrills failed for ${insightId}: ${describeError(err)}`, {
      action: 'v3.insights.attach_drills',
      featureArea: 'coachhelm',
    });
  }
}
