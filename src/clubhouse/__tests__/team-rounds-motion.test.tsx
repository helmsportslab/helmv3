import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Team rounds, motion and haptics. Approved design A (31 Dec 2026), Rounds plan section 7: the masthead's lead number settles
 * once as the page lands (screens/rounds/frame/lead-count.ts), never on a later change, and is simply there under Reduce Motion or
 * with Animations off.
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
const page = (initial?: { player?: string | null; q?: string }) => (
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

describe('the season’s lead number settles once, as the page lands', () => {
  it('counts on landing, and shows a picked player’s number at once', async () => {
    render(page());
    expect(document.querySelectorAll('.ch-rf .ch-count')).toHaveLength(1);
    // The final number is what VoiceOver reads from the first frame.
    expect(document.querySelector('.ch-rf .ch-count .ch-sr-only')!.textContent).toBe('75.6');
    await waitFor(() => expect(document.querySelector('.ch-rf .ch-count')).toBeNull(), { timeout: 3000 });
    fireEvent.change(screen.getByLabelText('Show rounds for'), { target: { value: 'theo' } });
    expect(document.querySelector('.ch-rf .ch-count')).toBeNull();
    expect(document.querySelector('.ch-rf__n')!.textContent).toBe('72.2');
  });

  it('is final at once under Reduce Motion, and with Animations off', () => {
    env.reduce = true;
    const { unmount } = render(page());
    expect(document.querySelector('.ch-rf .ch-count')).toBeNull();
    unmount();
    env.reduce = false;
    document.documentElement.setAttribute('data-motion', 'off');
    render(page());
    expect(document.querySelector('.ch-rf .ch-count')).toBeNull();
  });
});

describe('haptics: a pick is the system picker’s own tick, and a plain button is silent (haptics pass 2026-12-13)', () => {
  it('picking a player and clearing the filters add none of their own', () => {
    render(page({ player: data.players[0]!.id, q: 'zzzz' }));
    haptic.mockClear();
    act(() => screen.getByRole('button', { name: 'Clear all filters' }).click());
    fireEvent.change(screen.getByLabelText('Show rounds for'), { target: { value: 'theo' } });
    expect(haptic).not.toHaveBeenCalled();
  });
});
