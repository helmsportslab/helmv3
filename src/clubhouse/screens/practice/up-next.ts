import type { ChPracticeUpNext } from '../../data/practice-home-shape';
import type { RunPhase } from './PlanRun';

/**
 * PRAC-7 (owner pick A, 3 Dec 2026): Up next's lead key is the step the plan is waiting for, in the plan page's words
 * (CoachPlanBar): a draft gives Review and publish, unpublished edits give Publish edits, no plan gives Build plan, the day itself
 * gives Open Run (PRAC-1), and a published plan with nothing pending keeps Open plan. Review and publish and Publish edits go to
 * the builder's Review (R9, R11): Home never publishes. The lead is filled on the phone and the desk (owner, 3 Dec 2026); the
 * other keys step down to text buttons.
 */
export type UpNextLead = 'review' | 'publishEdits' | 'build' | 'run' | 'open' | null;

export interface UpNextKeys {
  lead: UpNextLead;
  /** Open plan as a text button beside the lead. */
  open: boolean;
  /** Edit (or Keep building, for a draft) as a text button beside the lead. */
  edit: boolean;
}

export function upNextKeys(up: Pick<ChPracticeUpNext, 'state' | 'planHref' | 'editHref' | 'eventId'>, phase: RunPhase = 'none'): UpNextKeys {
  if (!up.state || up.eventId) return { lead: up.eventId ? 'build' : null, open: false, edit: !!up.editHref };
  if (up.state === 'Draft') return { lead: up.editHref ? 'review' : null, open: false, edit: !!up.editHref };
  if (up.state === 'Edits not published') return { lead: up.editHref ? 'publishEdits' : 'open', open: !!up.planHref && !!up.editHref, edit: false };
  if (up.planHref && (phase === 'before' || phase === 'live')) return { lead: 'run', open: false, edit: !!up.editHref };
  return { lead: up.planHref ? 'open' : null, open: false, edit: !!up.editHref };
}

/** The builder's Review step, where a coach publishes (R9, R11). */
export const reviewHref = (editHref: string): string => `${editHref}?step=review`;
/** The plan page, landed on Run. */
export const runHref = (planHref: string): string => `${planHref}#run`;
