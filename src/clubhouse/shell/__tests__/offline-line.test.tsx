/**
 * The offline line has its own room in the top bar (every-page-39). It was a strip laid over the page, where it covered
 * the page's title; in the page's flow before that, it pushed the page down (motion audit 2026-12-03, L7 and F8). It
 * carries no haptic.
 */
import { LazyMotion, domAnimation } from 'motion/react';
import { act, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { afterEach, describe, expect, it, vi } from 'vitest';

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../lib/haptics', () => ({ haptic: hapticSpy }));
const toastSpy = vi.hoisted(() => vi.fn());
vi.mock('../../ui/Toast', async (original) => ({ ...(await original<typeof import('../../ui/Toast')>()), useToast: () => toastSpy }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { OfflineBanner } from '../OfflineBanner';
import { PhoneChromeProvider } from '../phone-chrome';

const setOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });

afterEach(() => {
  setOnline(true);
  hapticSpy.mockClear();
  toastSpy.mockClear();
  vi.useRealTimers();
});

const banner = (props: Partial<Parameters<typeof OfflineBanner>[0]> = {}) => (
  <LazyMotion features={domAnimation}>
    <PhoneChromeProvider>
      <OfflineBanner pathname="/golf/dashboard" loaded={1} {...props} />
    </PhoneChromeProvider>
  </LazyMotion>
);
const drop = () => {
  setOnline(false);
  return act(async () => void window.dispatchEvent(new Event('offline')));
};
const line = () => document.querySelector<HTMLElement>('.ch-offline');

describe('the offline line', () => {
  it('is one short line with the time of what you see; a tap gives the rest; no haptic', async () => {
    vi.useFakeTimers({ now: new Date(2026, 9, 3, 14, 41), toFake: ['Date'] });
    render(banner());
    vi.setSystemTime(new Date(2026, 9, 3, 15, 5));
    await drop();
    expect(line()!.textContent).toBe('Offline · as of 2:41 PM');
    expect(line()!.tagName).toBe('BUTTON');
    fireEvent.click(line()!);
    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'You’re offline', body: 'You can keep reading and keep scoring a round; other changes need a connection.' }),
    );
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('the time follows the page: a refresh moves it on, and a page opened with no signal shows none', async () => {
    vi.useFakeTimers({ now: new Date(2026, 9, 3, 14, 41), toFake: ['Date'] });
    const { rerender } = render(banner());
    vi.setSystemTime(new Date(2026, 9, 3, 15, 5));
    rerender(banner({ loaded: 2 }));
    await drop();
    expect(line()!.textContent).toBe('Offline · as of 3:05 PM');
    rerender(banner({ loaded: 2, pathname: '/golf/dashboard/roster' }));
    await act(async () => {});
    expect(line()!.textContent).toBe('Offline');
  });

  it('never slides: only its opacity moves', async () => {
    render(banner());
    await drop();
    expect(line()!.style.transform).toBe('');
  });

  it('has room in the bar: on a phone the title moves up for it, and nothing hangs over the page', () => {
    const css = postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8'));
    const decls = (match: (selector: string) => boolean, prop: string) => {
      const found: string[] = [];
      css.walkRules((rule) => {
        if (match(rule.selector)) rule.walkDecls(prop, (d) => void found.push(d.value));
      });
      return found;
    };
    expect(decls((s) => s === '.ch-offline-anchor', 'position')).toEqual(['relative']);
    expect(decls((s) => s.includes(':has(.ch-offline)') && s.includes('ch-topbar__ptitle') && s.includes('ch-pbar__title'), 'translate')).toEqual(['0 -8px']);
    const bar = readFileSync(join(process.cwd(), 'src/clubhouse/shell/TopBar.tsx'), 'utf8');
    expect(bar.indexOf('<OfflineBanner')).toBeGreaterThan(bar.indexOf('<header'));
    expect(bar.indexOf('<OfflineBanner')).toBeLessThan(bar.indexOf('</header>'));
  });
});
