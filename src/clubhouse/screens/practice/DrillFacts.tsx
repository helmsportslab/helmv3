import type { ChDrillDetail } from '../../data/practice-library-shape';

/** What the column reads: a bank drill, or a published plan's own copy of one (which carries no tags). */
export type DrillFactsOf = Pick<ChDrillDetail, 'levels' | 'setup' | 'equipment' | 'scoring'> & { goal: string | null; tags?: string[] };

/** A drill's written fields, as a column at the reading measure. Nothing written draws nothing. */
export function DrillFacts({ drill }: { drill: DrillFactsOf }) {
  return (
    <dl className="ch-prc-dfacts">
      {drill.setup && (
        <div>
          <dt>Set-up</dt>
          <dd>{drill.setup}</dd>
        </div>
      )}
      {drill.goal && (
        <div>
          <dt>Goal</dt>
          <dd>{drill.goal}</dd>
        </div>
      )}
      {drill.levels && (
        <div>
          <dt>Levels</dt>
          <dd className="ch-num">{drill.levels}</dd>
        </div>
      )}
      {drill.equipment.length > 0 && (
        <div>
          <dt>Bring</dt>
          <dd className="ch-num">{drill.equipment.map((e) => `${e.item} (${e.qty})`).join(', ')}</dd>
        </div>
      )}
      {drill.scoring.length > 0 && (
        <div>
          <dt>Scoring</dt>
          <dd className="ch-num">{drill.scoring.map((s) => `${s.label}: ${s.points}`).join(' · ')}</dd>
        </div>
      )}
      {!!drill.tags?.length && (
        <div>
          <dt>Tags</dt>
          <dd>{drill.tags.join(', ')}</dd>
        </div>
      )}
    </dl>
  );
}
export const hasFacts = (d: DrillFactsOf) => !!(d.setup || d.goal || d.levels || d.equipment.length || d.scoring.length || d.tags?.length);
