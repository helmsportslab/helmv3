/**
 * What a read said when the lifecycle step first saw it (`metadata.coachhelm_lifecycle.first_claim`), and which of the two rechecks
 * applies to it. Pure: data in, value out.
 *
 * The claim is saved the first night a recheckable read names a weakness and stays as it was. The recheck then asks whether rounds
 * played since still say the same, which it can't do against a number that the same rounds keep moving.
 */
import { PAR_BY_METRIC, PUTT_BAND_BY_METRIC, isWeaknessTarget, type PuttBand, type RecheckRecord } from '../engine/recent-recheck';
import { readLifecycleMeta, type FirstClaim, type LifecycleReadRow } from './types';

export type RecheckKind = { family: 'putts'; band: PuttBand } | { family: 'par'; par: number };

/** The recheck a read's family has, or null for a family that is never rechecked. */
export function recheckKindOf(read: LifecycleReadRow): RecheckKind | null {
  const metric = read.evidence?.metric ?? '';
  const band = PUTT_BAND_BY_METRIC[metric];
  if (read.insight_type === 'putt_distance' && band) return { family: 'putts', band };
  const par = PAR_BY_METRIC[metric];
  if (read.insight_type === 'par_scoring' && par) return { family: 'par', par };
  return null;
}

function polarityOf(kind: RecheckKind): RecheckRecord['polarity'] {
  return kind.family === 'putts' ? 'higher_better' : 'lower_better';
}

/** The claim saved for this read, or null when none is saved (or it doesn't parse). */
export function savedClaim(read: LifecycleReadRow): FirstClaim | null {
  const c = readLifecycleMeta(read.metadata).first_claim;
  if (!c || typeof c.at !== 'string' || Number.isNaN(Date.parse(c.at))) return null;
  return typeof c.value === 'number' && typeof c.benchmark === 'number' ? c : null;
}

/** The saved claim, or tonight's number as the claim when a recheckable weakness has none yet. */
export function firstClaim(read: LifecycleReadRow, nowIso: string): FirstClaim | null {
  const saved = savedClaim(read);
  if (saved) return saved;
  const kind = recheckKindOf(read);
  const value = read.evidence?.your_value;
  const benchmark = read.evidence?.comparison_value;
  if (!kind || typeof value !== 'number' || typeof benchmark !== 'number') return null;
  const n = read.evidence?.sample_n ?? 0;
  return isWeaknessTarget({ benchmark, oldValue: value, oldN: n }, polarityOf(kind)) ? { at: nowIso, value, n, benchmark } : null;
}
