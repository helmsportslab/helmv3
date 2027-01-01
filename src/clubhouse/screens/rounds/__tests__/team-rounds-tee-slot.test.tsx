import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_TEAM_ROUNDS } from '../../../preview/fixtures-team-rounds';
import { CrumbProvider } from '../../../shell/crumbs';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { TeeSwatch } from '../parts';
import { TeamRounds } from '../TeamRounds';

afterEach(cleanup);

const show = () =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={PREVIEW_TEAM_ROUNDS} teamId="t1" initial={{ view: 'all' }} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );

/**
 * The tee on the coach's list (approved design A, 31 Dec 2026): desktop has a Tees column that prints the name alone, so every
 * name starts on the column's line; the phone's row leaves the tee to the round's own page.
 */
describe('Team rounds: every tee name starts on one line', () => {
  it('each row prints its tee first in the Tees column, a dash when none was recorded', () => {
    const { container } = show();
    const cells = [...container.querySelectorAll('.ch-trd-td--tee')];
    expect(cells.length).toBe(PREVIEW_TEAM_ROUNDS.rounds.list.length);
    for (const c of cells) expect(c.querySelector('.ch-rd-tee')).toBeNull();
    expect(cells.some((c) => c.firstElementChild!.textContent === 'Championship tees')).toBe(true);
  });

  it('elsewhere a tee with no colour still draws nothing', () => {
    const { container } = render(<TeeSwatch color={null} />);
    expect(container.firstChild).toBeNull();
  });
});
