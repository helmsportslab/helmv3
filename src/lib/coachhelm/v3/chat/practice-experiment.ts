import { MIN_SHOTS_PER_CELL, type ContrastRead } from './distance-influence';

/**
 * "Practice as an experiment" (Ask accuracy plan, section 8): what a steady finding turns into when the coach asks for practice,
 * and how it is read afterwards. This module only describes. It is pure, it imports nothing that writes, and it adds no tool: the
 * brief rides in the read the model already has, and the practice itself is made by the existing `draft_practice_plan` (a card
 * that saves nothing) and published by the existing `publish_practice_plan` (a task that waits for the coach's Confirm).
 *
 * Three promises it keeps:
 *   - Only a steady finding is a basis for practice. A tentative one gets the shots that would settle it instead.
 *   - Nothing here says why a lie costs strokes. The brief names where strokes were lost, never a swing fault.
 *   - Afterwards each measure is read on its own and a thin window says it is still waiting: no success story is made up.
 */

export const WAITING = 'Waiting for comparable shots.';

export interface ExperimentMeasure {
  id: 'green_hits' | 'strokes_to_finish' | 'all_finishes';
  label: string;
  /** Where the figure is read, so the later check uses the same definition as the baseline. */
  read: string;
}

export interface ExperimentBrief {
  eligible: boolean;
  /** Why this is not a basis for practice yet, and what would settle it. Null when eligible. */
  why_not: string | null;
  where: string;
  baseline: { strokes_gap: number; lie_mean: number; fairway_mean: number; n_lie: number; n_fairway: number; window: string };
  /** Each measured on its own: a gain on one is not a gain on the others. */
  measures: ExperimentMeasure[];
  /** A suggested split of one station, in the 5-minute steps a practice block uses. Null when not eligible. */
  station: { total: number; setup_and_log: number; paired_shots: number; finish_holes: number } | null;
  review: { min_comparable_shots: number; waiting: string; how: string };
  cautions: string[];
}

const MEASURES: ExperimentMeasure[] = [
  { id: 'green_hits', label: 'Feet left on green hits', read: 'get_distance_report, the green-hit column for this band' },
  { id: 'strokes_to_finish', label: 'Strokes to finish from this lie', read: 'get_distance_report, this band and lie' },
  { id: 'all_finishes', label: 'Where every finish ended, misses included', read: 'get_shots over the same band and rounds' },
];

const roundTo5 = (m: number): number => Math.round(m / 5) * 5;

/** A station of `total` minutes (a multiple of 5, 15 to 60) split into set-up and logging, paired shots from comparable positions and finishing holes. */
export function stationSplit(total: number): NonNullable<ExperimentBrief['station']> {
  const t = Math.min(60, Math.max(15, roundTo5(total)));
  const finish_holes = Math.max(5, roundTo5(t / 4));
  const setup_and_log = Math.max(5, roundTo5(t / 5));
  const paired_shots = t - finish_holes - setup_and_log;
  return { total: t, setup_and_log, paired_shots, finish_holes };
}

const lieWord = (l: ContrastRead['lie']): string => (l === 'rough' ? 'the rough' : 'the sand');

export function experimentFor(c: ContrastRead, windowLabel: string, minutes = 20): ExperimentBrief {
  const where = `${c.band} yards from ${lieWord(c.lie)}`;
  const baseline = { strokes_gap: c.diff, lie_mean: c.mean_lie, fairway_mean: c.mean_fairway, n_lie: c.n_lie, n_fairway: c.n_fairway, window: windowLabel };
  const review = {
    min_comparable_shots: MIN_SHOTS_PER_CELL,
    waiting: WAITING,
    how: `Ask for the Stats window that begins after the practice and read this comparison's lie_change: it sets this cell now against the rounds before. Read each measure on its own; with fewer than ${MIN_SHOTS_PER_CELL} shots in either window it says it is waiting.`,
  };
  const cautions = [
    'A range session cannot measure strokes to hole out; only recorded rounds or on-course holes can.',
    'The same player on different rounds is not proof the practice did it. Say so with any change.',
    'This names where strokes were lost, not why. Do not name a swing fault from shot outcomes.',
  ];
  if (c.verdict !== 'steady') {
    const need =
      c.verdict === 'thin' ? `at least ${MIN_SHOTS_PER_CELL} recorded shots in each cell` : c.verdict === 'not_supported' ? `a later window where ${c.lie} costs more than fairway` : `more comparable shots from ${where}`;
    return { eligible: false, why_not: `Not yet a basis for practice (${c.verdict}${c.reasons.length ? `: ${c.reasons.join('; ')}` : ''}). What would settle it: ${need}.`, where, baseline, measures: MEASURES, station: null, review, cautions };
  }
  return { eligible: true, why_not: null, where, baseline, measures: MEASURES, station: stationSplit(minutes), review, cautions };
}

/** The lines a steady or tentative contrast adds to the model's read: one line each, so the draft that follows carries the baseline and the way it will be measured. */
export function experimentLine(c: ContrastRead, brief: ExperimentBrief): string | null {
  if (c.verdict === 'thin' || c.verdict === 'not_supported') return null;
  if (!brief.eligible) return `  ${c.band} yd ${c.lie}: ${brief.why_not}`;
  const s = brief.station!;
  return `  If the coach asks for practice on ${c.band} yd ${c.lie}: baseline ${c.mean_lie.toFixed(2)} strokes against ${c.mean_fairway.toFixed(2)} from fairway (${c.n_lie} and ${c.n_fairway} shots, ${brief.baseline.window}). Draft it with draft_practice_plan and cite this read as the Because; a ${s.total}-minute station splits ${s.paired_shots} paired shots, ${s.finish_holes} finishing holes, ${s.setup_and_log} set-up and logging. Measure green hits, strokes to finish and all finishes separately; review after ${brief.review.min_comparable_shots} comparable shots. A range session cannot measure strokes to hole out.`;
}
