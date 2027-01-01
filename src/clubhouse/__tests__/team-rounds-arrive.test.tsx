import { act, cleanup, render } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, the cards' arrival (Rounds plan, section 7). Its own file: the arrival plays on the first visit of a session only. */
const env = vi.hoisted(() => ({ reduce: false }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import './dialog-polyfill';
import { resetFirstViews } from '../lib/motion-glide';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { TeamRounds } from '../screens/rounds/TeamRounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';

const data = previewTeamRounds(undefined);
const page = () => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <CrumbProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamRounds data={data} teamId="t1" />
          </div>
        </PhoneChromeProvider>
      </CrumbProvider>
    </ToastProvider>
  </LazyMotion>
);

beforeEach(() => {
  env.reduce = false;
  sessionStorage.clear();
  resetFirstViews();
  document.documentElement.removeAttribute('data-motion');
  window.matchMedia = ((query: string) => ({ matches: env.reduce && query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the cards rise once, as the page lands', () => {
  it('drops the arrival once it is over, so a card that comes later is just there', () => {
    vi.useFakeTimers();
    render(page());
    const main = document.querySelector('main.ch-trl')!;
    expect(main.hasAttribute('data-arrive')).toBe(true);
    act(() => void vi.advanceTimersByTime(1000));
    expect(main.hasAttribute('data-arrive')).toBe(false);
  });
});
