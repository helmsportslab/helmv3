// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The mark a returning page reads: it must be set before the router commits the Back, whichever listener the browser calls first. */
describe('chReturning', () => {
  const nav = new EventTarget();
  const navigate = (navigationType: string) => nav.dispatchEvent(Object.assign(new Event('navigate'), { navigationType }));

  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('navigation', nav);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is true from the navigate event of a Back, before any popstate (Chromium calls the router first)', async () => {
    const { chReturning } = await import('../pop-mark');
    expect(chReturning()).toBe(false);
    navigate('traverse');
    expect(chReturning()).toBe(true);
  });

  it('is not set by a link, a replace or a reload', async () => {
    const { chReturning } = await import('../pop-mark');
    for (const type of ['push', 'replace', 'reload']) navigate(type);
    expect(chReturning()).toBe(false);
  });

  it('is not set by the step a closing pop up takes off the history itself', async () => {
    const { chReturning } = await import('../pop-mark');
    const { chStepOff } = await import('../sheet-back');
    window.history.replaceState({ chSheet: 1 }, '');
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => navigate('traverse'));
    chStepOff(() => {});
    expect(go).toHaveBeenCalledWith(-1);
    expect(chReturning()).toBe(false);
    go.mockRestore();
    // The step lands, so nothing is left waiting for it.
    window.history.replaceState(null, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

  it('still reads popstate where the browser has no Navigation API, and lapses after the window', async () => {
    vi.stubGlobal('navigation', undefined);
    vi.useFakeTimers();
    const { chReturning, CH_RETURN_WINDOW_MS } = await import('../pop-mark');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(chReturning()).toBe(true);
    vi.advanceTimersByTime(CH_RETURN_WINDOW_MS);
    expect(chReturning()).toBe(false);
  });
});
