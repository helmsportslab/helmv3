// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/practice/format', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/coachhelm-plan-format', () => ({ readPlanFormat: vi.fn(), setPlanFormat: vi.fn(), undoPlanFormat: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ createGolfDocument: vi.fn(), deleteGolfDocument: vi.fn(), uploadGolfDocument: vi.fn() }));

import { PlanFormatSkeleton } from '../../screens/practice/PracticeSkeletons';
import { PreviewPracticeFormat } from '../PreviewPracticeOther';

afterEach(cleanup);

/**
 * PRAC-C28: a fixed "It learns as you go" card named three things nobody could see or change, for every team alike. It is
 * gone from the page and from what stands in for it while it loads (G15's count of published plans went with it).
 */
describe('Plan format', () => {
  it.each(['empty', undefined])('is the format card alone (%s)', (state) => {
    const c = render(<PreviewPracticeFormat state={state} />).container;
    expect(c.textContent).not.toMatch(/learns as you go|plans you’ve published|plans you publish/);
    expect(c.querySelectorAll('.ch-cpv-fmt__cols > .art')).toHaveLength(1);
    expect(c.textContent).toContain('Current format');
  });

  it('loads as the one card it becomes', () => {
    expect(render(<PlanFormatSkeleton />).container.querySelectorAll('.ch-cpv-fmt__cols > .art')).toHaveLength(1);
  });
});
