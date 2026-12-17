import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PracticeLoading } from '../PracticeLoading';

vi.mock('../../../shell/context', () => ({ useInClubhouse: () => true, useClubhouseRole: () => 'coach' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

/**
 * While clubhouse_practice_call_sheet is off the edit route renders today's step builder (LegacyBuilder), so its loading state
 * is today's skeleton too: the steps and blocks, not the call sheet's title and card (RD-001, flag off).
 */
describe('the builder in waiting follows the call sheet flag', () => {
  it('flag off: the step builder skeleton, as on main', () => {
    const { container } = render(<PracticeLoading page="builder-legacy" />);
    const main = container.querySelector('main[data-ch="practice-builder"]');
    expect(main?.classList.contains('ch-prb')).toBe(true);
    expect(container.querySelector('.ch-prc-blocks')).not.toBeNull();
    expect(container.querySelector('.ch-prb-hd-root')).toBeNull();
  });
  it('flag on: the call sheet skeleton', () => {
    const { container } = render(<PracticeLoading page="builder" />);
    expect(container.querySelector('.ch-prb-hd-root')).not.toBeNull();
    expect(container.querySelector('.ch-prc-blocks')).toBeNull();
  });
});
