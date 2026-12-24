import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_TEAM_LIVE_NOW, PREVIEW_TEAM_ROUNDS_LIVE, previewTeamRounds } from '../../../preview/fixtures-team-rounds';
import { PreviewTeamRounds } from '../../../preview/PreviewRounds';
import { CrumbProvider } from '../../../shell/crumbs';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';

/** The preview still draws today's screen over the demo season, in every state the page opens. */
const draw = (state: string | undefined, extra: { live?: boolean; stale?: boolean } = {}) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <PreviewTeamRounds data={previewTeamRounds(state)} live={extra.live ? PREVIEW_TEAM_ROUNDS_LIVE : undefined} liveNow={extra.live ? PREVIEW_TEAM_LIVE_NOW : undefined} stale={extra.stale} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );

describe('Team rounds preview renders', () => {
  afterEach(cleanup);
  it.each([undefined, 'player', 'pnone', 'wd', 'one', 'long', 'earlier', 'unscored', 'eventserror', 'empty', 'error', 'rosterfailed', 'noroster'])('state %s draws the page', (state) => {
    draw(state);
    expect(screen.getByRole('heading', { name: 'Team rounds' })).toBeTruthy();
  });
  it('draws the live band and the stale notice', async () => {
    draw('live', { live: true });
    expect(screen.getByRole('heading', { name: 'Team rounds' })).toBeTruthy();
    cleanup();
    draw('stale', { stale: true });
    expect(await screen.findByText('The team’s rounds may be out of date')).toBeTruthy();
  });
});
