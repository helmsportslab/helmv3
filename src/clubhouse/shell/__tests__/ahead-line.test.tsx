import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ prefetch: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
/** What Next holds whole. A page asked for lands here only when the test says so. */
const landed = vi.hoisted(() => new Set<string>());
vi.mock('../../lib/held-page', () => ({ pageHeld: (href: string) => landed.has(href) }));

import { CH_AHEAD_LOOK_MS, CH_AHEAD_WAIT_MS, joinAheadLine } from '../ahead-line';
import { resetPrefetchTabsForTests, usePrefetchTabs } from '../use-prefetch-tabs';

/** ALL-C24: pages fetched ahead of a tap come one at a time, and none while the page on screen is still coming. */

const D = '/golf/dashboard';
const TABS = [D, `${D}/calendar`, `${D}/stats`, `${D}/messages`, `${D}/rounds`];
const SECTIONS = [...TABS, `${D}/roster`, `${D}/settings`];
const asked = () => router.prefetch.mock.calls.map(([href]) => href as string);
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const land = (href: string) => {
  landed.add(href);
  advance(CH_AHEAD_LOOK_MS);
};
let ready: DocumentReadyState = 'complete';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
  resetPrefetchTabsForTests();
  router.prefetch.mockClear();
  landed.clear();
  document.body.innerHTML = '';
  ready = 'complete';
  Object.defineProperty(document, 'readyState', { configurable: true, get: () => ready });
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
});
afterEach(() => vi.useRealTimers());

describe('pages fetched ahead (ALL-C24)', () => {
  it('never more than one in flight: the next tab is asked for once the last one has come', () => {
    renderHook(() => usePrefetchTabs(TABS, D, SECTIONS));
    advance(40);
    expect(asked()).toEqual([TABS[1]]);
    advance(3000);
    expect(asked()).toHaveLength(1);
    for (let i = 1; i < TABS.length; i++) {
      land(TABS[i]!);
      expect(asked().filter((href) => !landed.has(href)).length).toBeLessThanOrEqual(1);
    }
    expect(asked().slice(0, 4)).toEqual(TABS.slice(1));
    // Then the other sections, each at an idle moment.
    advance(400);
    expect(asked().slice(4)).toEqual([`${D}/roster`]);
    advance(2000);
    expect(asked()).toHaveLength(5);
  });

  it('none while the page on screen is loading: the document streaming in, or a loading screen up', () => {
    ready = 'loading';
    renderHook(() => usePrefetchTabs(TABS, D));
    advance(3000);
    expect(asked()).toEqual([]);
    ready = 'interactive';
    document.body.innerHTML = '<main aria-busy="true" aria-label="Loading home"></main>';
    advance(3000);
    expect(asked()).toEqual([]);
    document.body.innerHTML = '<main></main>';
    advance(CH_AHEAD_LOOK_MS);
    expect(asked()).toEqual([TABS[1]]);
  });

  it('a page that never comes gives up its turn', () => {
    renderHook(() => usePrefetchTabs(TABS, D));
    advance(40);
    advance(CH_AHEAD_WAIT_MS + CH_AHEAD_LOOK_MS);
    expect(asked()).toEqual([TABS[1], TABS[2]]);
  });

  it('rows on screen go before the later tabs, and what leaves the line asks for nothing more', () => {
    const got: string[] = [];
    const ask = (href: string) => void got.push(href);
    joinAheadLine({ rank: 1, idle: false, wants: () => ['late-1', 'late-2'], ask });
    const leave = joinAheadLine({ rank: 0, idle: false, wants: () => ['row-1', 'row-2'], ask });
    land('late-1');
    expect(got).toEqual(['late-1', 'row-1']);
    leave();
    land('row-1');
    expect(got).toEqual(['late-1', 'row-1', 'late-2']);
  });

  it('a page fetched before the reader moved on still holds the line until it comes', () => {
    const view = renderHook(({ at }) => usePrefetchTabs(TABS, at), { initialProps: { at: D } });
    advance(40);
    expect(asked()).toEqual([TABS[1]]);
    view.rerender({ at: TABS[2]! });
    advance(1000);
    expect(asked()).toEqual([TABS[1]]);
    land(TABS[1]!);
    expect(asked()).toEqual([TABS[1], D]);
  });

  it('an empty line sets no timer, and the page it was waiting for still goes first when someone joins again', () => {
    const got: string[] = [];
    const who = (href: string) => ({ rank: 0 as const, idle: false, wants: () => [href], ask: (h: string) => void got.push(h) });
    const leave = joinAheadLine(who('first'));
    expect(got).toEqual(['first']);
    leave();
    expect(vi.getTimerCount()).toBe(0);
    joinAheadLine(who('second'));
    expect(got).toEqual(['first']);
    land('first');
    expect(got).toEqual(['first', 'second']);
  });

  it('one that leaves while it is being asked sets no more timers either', () => {
    ready = 'loading';
    const leave = joinAheadLine({ rank: 0, idle: false, wants: () => ['row-1'], ask: () => leave() });
    ready = 'complete';
    advance(CH_AHEAD_LOOK_MS);
    advance(CH_AHEAD_LOOK_MS);
    expect(vi.getTimerCount()).toBe(0);
  });
});
