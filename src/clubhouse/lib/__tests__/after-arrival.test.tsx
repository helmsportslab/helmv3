/**
 * Background work waits for an arriving page to land (motion audit 2026-12-03, S2/B4): a prefetch or warm read started
 * by a mount does not run in the push's frames. Nothing waits when no page is arriving.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CH_ARRIVING, chAfterArrival, chArriving } from '../nav-motion';
import { whenIdle } from '../../shell/use-prefetch-tabs';

const flush = () => new Promise<void>((r) => queueMicrotask(r));

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('chAfterArrival', () => {
  it('runs at once when no page is arriving', () => {
    const run = vi.fn();
    chAfterArrival(run);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('waits for the arriving mark to clear, then runs once', async () => {
    document.body.innerHTML = `<div id="page" ${CH_ARRIVING}=""></div>`;
    expect(chArriving()).toBe(true);
    const run = vi.fn();
    chAfterArrival(run);
    expect(run).not.toHaveBeenCalled();
    document.getElementById('page')!.removeAttribute(CH_ARRIVING);
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs after two pushes’ length if the arriving page went away still marked', () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div id="page" ${CH_ARRIVING}=""></div>`;
    const run = vi.fn();
    chAfterArrival(run);
    vi.advanceTimersByTime(1049);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('a cancel stops it', async () => {
    document.body.innerHTML = `<div id="page" ${CH_ARRIVING}=""></div>`;
    const run = vi.fn();
    chAfterArrival(run)();
    document.getElementById('page')!.removeAttribute(CH_ARRIVING);
    await flush();
    expect(run).not.toHaveBeenCalled();
  });
});

describe('whenIdle', () => {
  it('an idle moment inside a push still waits for the page to land', async () => {
    let idle: (() => void) | null = null;
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => {
      idle = cb;
      return 1;
    });
    vi.stubGlobal('cancelIdleCallback', () => {});
    try {
      document.body.innerHTML = `<div id="page" ${CH_ARRIVING}=""></div>`;
      const run = vi.fn();
      whenIdle(run);
      idle!();
      expect(run).not.toHaveBeenCalled();
      document.getElementById('page')!.removeAttribute(CH_ARRIVING);
      await flush();
      expect(run).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
