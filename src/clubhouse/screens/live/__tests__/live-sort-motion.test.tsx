// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/live' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_LIVE, PREVIEW_LIVE_NOW } from '../../../preview/fixtures-live';
import { LiveView } from '../LiveView';

/** Each row sits 60 px under the one before it, wherever the list draws it. */
const moved: string[] = [];
beforeEach(() => {
  moved.length = 0;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as never;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = [...document.querySelectorAll('.ch-lv-lane')].indexOf(this) * 60;
    return { top, bottom: top + 60, left: 0, right: 0, width: 0, height: 60, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
  HTMLElement.prototype.animate = function (this: HTMLElement) {
    if (this.dataset.flip) moved.push(this.dataset.flip);
    return { cancel: () => {}, finished: Promise.resolve() } as unknown as Animation;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  window.localStorage.clear();
});

describe('sorting the list', () => {
  it('slides each player to their new place, and a new score never moves a row', async () => {
    const view = (lanes = PREVIEW_LIVE.lanes) => <LiveView initial={{ ...PREVIEW_LIVE, lanes }} frozen now={PREVIEW_LIVE_NOW} />;
    const { rerender } = render(view());
    const names = () => [...document.querySelectorAll('.ch-lv-name')].map((n) => n.textContent);
    const before = names();
    fireEvent.click(screen.getByRole('button', { name: /Sort: To par/ }));
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Thru' }).catch(() => screen.getByRole('menuitemradio', { name: 'Thru' })));
    expect(names()).not.toEqual(before);
    expect(moved.length).toBeGreaterThan(0);
    moved.length = 0;
    const sorted = names();
    rerender(view(PREVIEW_LIVE.lanes.map((l, i) => ({ ...l, thru: i }))));
    expect(names()).not.toEqual(sorted);
    expect(moved).toEqual([]);
  });
});
