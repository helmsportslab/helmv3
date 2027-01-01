import type { ComponentProps, ReactNode } from 'react';
import { PlanPageActions } from '../coachhelm/plan/PlanPageActions';
import { PracticePlanSheet } from '../coachhelm/plan/sheet/PracticePlanSheet';
import type { PlanSheetModel } from '../coachhelm/plan/sheet/plan-sheet-model';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { CoachPlanBar, type ChPlanStatus } from './CoachPlanBar';
import { PlanAlerts, type PlanAlertsData } from './PlanAlerts';
import { PlanRun } from './PlanRun';

/**
 * A coach's plan page (N-00 4.11, RULES R12, R15, R18, R19): the head, then the state line with its one primary action and who
 * published it, Run on the day, the banners, then the groups and stops. On a phone that is one column; on a desk the sheet (the
 * timeline) and the coach's pane sit side by side. The route and the preview draw this one markup.
 */
export function CoachPlanPage({ plan, status, run, alerts, printHref, notice = null, beside = null, parts = null }: { /** What a published plan trains, streamed in under the banners. */ parts?: ReactNode; plan: PlanSheetModel; status: ChPlanStatus; run: ComponentProps<typeof PlanRun> | null; /** Null when the practice was called off: nothing about its plan needs fixing. */ alerts: PlanAlertsData | null; printHref: string; notice?: ReactNode; /** RULES F3: own work done, beside Seen by on a published plan. */ beside?: ReactNode }) {
  const page = (
    <div className="ch-prc-plangrid">
      <div className="ch-prc-planside">
        {/* Each part fails on its own (GAP-S-10, CH-13204): the bar crashing keeps the sheet, and the sheet crashing keeps the bar. */}
        <SectionBoundary surface="practice.plan.bar" label="Status and sharing" code="CH-13204">
          <CoachPlanBar status={status} beside={beside} after={run ? <PlanRun {...run} /> : null} />
        </SectionBoundary>
        {alerts && <PlanAlerts data={alerts} />}
        {/* On a phone the plan itself comes first, and this after it (practice-widgets.css). */}
        {parts && <div className="ch-prw-planparts">{parts}</div>}
      </div>
      <div className="ch-prc-planmain">
        <SectionBoundary surface="practice.plan.sheet" label="The plan" code="CH-13204">
          <PracticePlanSheet plan={plan} />
        </SectionBoundary>
      </div>
    </div>
  );
  return (
    <main className="ch-page ch-prc-planpage is-coach" data-ch="practice-plan" aria-labelledby="ch-prc-plan-title">
      {notice}
      <PlanPageActions plan={plan} playerPlanId={null} printHref={printHref} coachBar={page} />
    </main>
  );
}
