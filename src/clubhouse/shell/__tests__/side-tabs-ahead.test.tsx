import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import type { ContextType } from 'react';

vi.mock('next/navigation', () => ({ useRouter: () => router }));
/** A page fetched ahead is there at once; that they come one at a time is tested in ahead-line.test.tsx (ALL-C24). */
vi.mock('../../lib/held-page', () => ({ pageHeld: () => true }));
import { PracticeTabs } from '../../screens/practice/PracticeTabs';
import { resetPrefetchTabsForTests } from '../use-prefetch-tabs';

/** EAR-C1: Drills, Groups and Templates are there before a coach asks for them, so a switch never draws the page's outline first. */
const prefetch = vi.fn();
const refresh = vi.fn();
const router = { prefetch, push: vi.fn(), replace: vi.fn(), refresh, back: vi.fn(), forward: vi.fn() } as unknown as NonNullable<ContextType<typeof AppRouterContext>>;
const page = (tab: 'plans' | 'drills', held = false) => (
  <AppRouterContext.Provider value={router}>
    <PracticeTabs active={tab} held={held} />
  </AppRouterContext.Provider>
);
const fetched = () => prefetch.mock.calls.map(([href]) => String(href).replace('/golf/dashboard/practice', '') || '/');
let idle: Array<() => void> = [];

beforeEach(() => {
  resetPrefetchTabsForTests();
  prefetch.mockClear();
  refresh.mockClear();
  idle = [];
  vi.stubGlobal('requestIdleCallback', (cb: () => void) => idle.push(cb));
  vi.stubGlobal('cancelIdleCallback', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const settle = () => idle.splice(0).forEach((run) => run());

describe('Practice’s own tabs', () => {
  it('fetches the other three whole once the page has settled', () => {
    render(page('plans'));
    expect(prefetch).not.toHaveBeenCalled();
    settle();
    expect(fetched()).toEqual(['/drills', '/groups', '/templates']);
    expect(prefetch.mock.calls.every(([, o]) => o?.kind === PrefetchKind.FULL)).toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });
  it('fetches the tab under a finger as the press starts, before the page has settled', () => {
    render(page('plans'));
    fireEvent.pointerDown(screen.getByRole('radio', { name: 'Drills' }));
    expect(fetched()).toEqual(['/drills']);
    fireEvent.pointerDown(screen.getByRole('radio', { name: 'Plans' }));
    expect(fetched()).toEqual(['/drills']);
  });
  it('brings a tab held for a while up to date where it stands', () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    render(page('plans'));
    settle();
    cleanup();
    vi.setSystemTime(1_000_000 + 90_000);
    render(page('drills'));
    expect(refresh).not.toHaveBeenCalled();
    settle();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it('a tab fetched a moment ago is not fetched again', () => {
    render(page('plans'));
    settle();
    cleanup();
    render(page('drills'));
    settle();
    expect(refresh).not.toHaveBeenCalled();
  });
  it('the held copy in a loading page fetches nothing', () => {
    render(page('drills', true));
    settle();
    expect(prefetch).not.toHaveBeenCalled();
  });
});
