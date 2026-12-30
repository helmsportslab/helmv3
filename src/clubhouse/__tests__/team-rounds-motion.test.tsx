import { act, cleanup, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-004 Team rounds, motion and haptics (build step 8). The deliberate exception (owner, Nick, 2026-12-17; DESIGN_RULES, the
 * ninth): a staggered first-view entrance and the figures' count-up, once per session, never over a server-drawn page, a
 * Reduce Motion fade of 180 ms instead, nothing under Animations off. The allowance itself is pinned in motion-gate.test.ts and
 * motion-durations-pinned.test.ts; this file pins the behaviour.
 */
const env = vi.hoisted(() => ({ reduce: false }));
const haptic = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic }));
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
const page = (initial?: { player?: string | null }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <CrumbProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <TeamRounds data={data} teamId="t1" initial={initial} />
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
  haptic.mockClear();
  document.documentElement.removeAttribute('data-motion');
  window.matchMedia = ((query: string) => ({ matches: env.reduce && query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the Team rounds figures count up once per session', () => {
  it('count on the first client view, never on the next', () => {
    const first = render(page());
    expect(document.querySelectorAll('.ch-trb-figs .ch-count').length).toBeGreaterThan(0);
    first.unmount();
    // A later view: past the first one's marks beat, so the page is a revisit.
    resetFirstViews();
    render(page());
    expect(document.querySelectorAll('.ch-trb-figs .ch-count')).toHaveLength(0);
  });

  it('show final under Reduce Motion', () => {
    env.reduce = true;
    render(page());
    expect(document.querySelectorAll('.ch-trb-figs .ch-count')).toHaveLength(0);
  });
});

describe('haptics: the selection tick only, once per pick', () => {
  it('Clear (x) on the form card ticks once', () => {
    render(page({ player: data.players[0]!.id }));
    haptic.mockClear();
    act(() => screen.getByRole('button', { name: 'Show all players' }).click());
    expect(haptic.mock.calls).toEqual([['select']]);
  });
});
