import { act, cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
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
import { cascadeDelayMs, TEAM_CASCADE } from '../screens/rounds/team-motion';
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
const main = () => document.querySelector<HTMLElement>('main.ch-trd')!;
const blocks = () => [...document.querySelectorAll<HTMLElement>('[data-ch-blk]')];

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

describe('the Team rounds entrance (the deliberate exception)', () => {
  it('rises block by block, 40 ms apart, delays capped at 200 ms, the first with none', () => {
    expect(TEAM_CASCADE).toEqual({ stepMs: 40, capMs: 200 });
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(cascadeDelayMs)).toEqual([0, 40, 80, 120, 160, 200, 200, 200]);
    render(page());
    expect(main().getAttribute('data-ch-cascade')).toBe('rise');
    const delays = blocks().map((b) => b.style.animationDelay);
    expect(delays.length).toBeGreaterThanOrEqual(4);
    expect(delays[0]).toBe('0ms');
    expect(delays).toEqual(delays.map((_, i) => `${cascadeDelayMs(i)}ms`));
    // The title is the first block and the tools sit under the figures.
    expect(blocks()[0]!.classList.contains('ch-rd-h')).toBe(true);
    expect(blocks().some((b) => b.classList.contains('ch-trb-tools'))).toBe(true);
  });

  it('under Reduce Motion is one opacity fade with no delay, and Animations off plays nothing', () => {
    env.reduce = true;
    render(page());
    expect(main().getAttribute('data-ch-cascade')).toBe('fade');
    expect(new Set(blocks().map((b) => b.style.animationDelay))).toEqual(new Set(['0ms']));
    cleanup();
    resetFirstViews();
    sessionStorage.clear();
    env.reduce = false;
    document.documentElement.setAttribute('data-motion', 'off');
    render(page());
    expect(main().hasAttribute('data-ch-cascade')).toBe(false);
    expect(blocks()).toHaveLength(0);
  });

  it('plays once per session, ends when it has played, and never replays on a tab change', () => {
    vi.useFakeTimers();
    const first = render(page());
    expect(main().getAttribute('data-ch-cascade')).toBe('rise');
    // A tab change inside the entrance: what mounts is not a block of it.
    const before = blocks().length;
    act(() => screen.getByRole('radio', { name: 'Practice' }).click());
    expect(blocks().every((b) => document.body.contains(b))).toBe(true);
    expect(document.querySelectorAll('[data-ch-blk]').length).toBeLessThanOrEqual(before);
    act(() => void vi.advanceTimersByTime(600));
    expect(main().hasAttribute('data-ch-cascade')).toBe(false);
    expect(blocks()).toHaveLength(0);
    first.unmount();
    resetFirstViews();
    render(page());
    // The next view in the same session (a revisit) is still.
    expect(main().hasAttribute('data-ch-cascade')).toBe(false);
  });

  it('never over a page the server drew', () => {
    const container = document.createElement('div');
    document.body.append(container);
    container.innerHTML = renderToString(page());
    render(page(), { container, hydrate: true });
    expect(main().hasAttribute('data-ch-cascade')).toBe(false);
    expect(blocks()).toHaveLength(0);
    container.remove();
  });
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
  it('a rail pick ticks once and Clear (x) ticks once', () => {
    render(page());
    haptic.mockClear();
    act(() => screen.getAllByRole('button').find((b) => b.getAttribute('data-ctl') === 'CTL-P011-189')!.click());
    expect(haptic.mock.calls).toEqual([['select']]);
    haptic.mockClear();
    act(() => screen.getByRole('button', { name: 'Show all players' }).click());
    expect(haptic.mock.calls).toEqual([['select']]);
  });

  it('a pick from the All players row ticks once as well', () => {
    render(page({ player: data.players[0]!.id }));
    haptic.mockClear();
    act(() => document.querySelector<HTMLElement>('[data-ctl="CTL-P011-188"]')!.click());
    expect(haptic.mock.calls).toEqual([['select']]);
  });
});
