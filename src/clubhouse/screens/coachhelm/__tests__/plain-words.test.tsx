import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/golf/dashboard/coachhelm',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => true, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ savePracticePlanDraft: vi.fn(), undoPracticePlanDraft: vi.fn(), listPlanFolders: async () => ({ folders: [] }) }));

import { PREVIEW_TEAM_BOARD } from '../../../preview/fixtures-coachhelm-team';
import { PP_PLAN_PART } from '../../../preview/fixtures-practice-plan';
import { ToastProvider } from '../../../ui/Toast';
import { PlanCard, type PlanPartData } from '../plan/PlanCard';
import { TeamBoard } from '../team/TeamBoard';

/** EAR-C47 (new-every-page-10): the wording leftovers on CoachHelm's own screens. */
beforeEach(() => {
  window.history.replaceState(null, '', '/golf/dashboard/coachhelm');
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('prefers-reduced-motion'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(cleanup);

describe('CoachHelm says it plainly (EAR-C47)', () => {
  it('the team card’s title never carries the team’s full name, which wrapped it', () => {
    const name = 'A University With A Very Long Name Men’s Golf';
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <TeamBoard data={{ ...PREVIEW_TEAM_BOARD, team: { ...PREVIEW_TEAM_BOARD.team, name } }} />
        </ToastProvider>
      </LazyMotion>,
    );
    const card = document.querySelector('[data-ch-team-card="hole"]')!;
    expect(card.getAttribute('aria-label')).toBe('Where the team gives back strokes');
    expect(card.querySelector('.hk')?.textContent).toBe('Where the team gives back strokes');
    expect(card.textContent).not.toContain(name);
  });

  it('a plan block with no read behind it says so in plain words', () => {
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <PlanCard plan={PP_PLAN_PART as unknown as PlanPartData} onSend={vi.fn()} />
        </div>
      </LazyMotion>,
    );
    const lines = [...document.querySelectorAll('.rout')].map((n) => n.textContent ?? '');
    expect(lines).toContain('Not based on a stat.');
    expect(document.body.textContent).not.toMatch(/No claim/i);
  });

  it('a plan that can’t be saved from its card says so, and names no tab', () => {
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <PlanCard plan={{ ...PP_PLAN_PART, saveOn: false } as unknown as PlanPartData} onSend={vi.fn()} />
        </div>
      </LazyMotion>,
    );
    expect(document.body.textContent).toContain('This plan can’t be saved here. Ask for it again.');
    expect(document.body.textContent).not.toMatch(/Comes with the Practice tab/);
  });
});
