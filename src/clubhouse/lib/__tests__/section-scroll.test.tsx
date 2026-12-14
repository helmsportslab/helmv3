import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import { RouteFrame } from '../../shell/RouteFrame';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';
import { __resetSectionScrollForTests, CH_SECTION_SWITCH_WINDOW_MS, takeSectionSwitch } from '../section-scroll';

/**
 * NA-3 (owner pick, 3 Dec 2026): on the phone a section keeps its place when you switch away and back by the section menu, as
 * an iOS tab does. A drill-in still opens at the top (CH-1904), a write that changes a section or a team switch drops
 * the kept place, and the desk (no menu) is unchanged.
 */
let canvas: HTMLDivElement;
let phone = true;
const frame = (path: string, team = 't1') => (
  <RouteFrame routeKey={`${path}\u0000${team}`} scrollKey={`${path}\u0000${team}\u0000`}>
    <main>{path}</main>
  </RouteFrame>
);
function scrollTo(top: number) {
  canvas.scrollTop = top;
  canvas.dispatchEvent(new Event('scroll'));
}
/** A tap on the section menu's tile or row for `path`, as the finger lands (the listener reads it in the capture phase). */
function menuTap(path: string) {
  const list = document.createElement('nav');
  list.className = 'ch-smenu-list';
  const a = document.createElement('a');
  a.href = path;
  a.setAttribute('data-ch-section', '');
  a.addEventListener('click', (e) => e.preventDefault());
  list.appendChild(a);
  document.body.appendChild(list);
  a.click();
  list.remove();
}

beforeEach(() => {
  __resetSectionScrollForTests();
  phone = true;
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) => ({ matches: phone && query.includes('max-width: 820px'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
  document.body.innerHTML = '';
  canvas = document.createElement('div');
  canvas.id = 'ch-canvas';
  canvas.scrollTo = vi.fn((opts?: ScrollToOptions | number) => {
    if (typeof opts === 'object' && opts.top != null) canvas.scrollTop = opts.top;
  }) as typeof canvas.scrollTo;
  document.body.appendChild(canvas);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
});

describe('NA-3: a section keeps its place across a section-menu switch', () => {
  it('back on a section by the menu, it is where it was left', () => {
    const view = render(frame('/golf/dashboard/rounds'), { container: canvas });
    scrollTo(820);
    menuTap('/golf/dashboard');
    view.rerender(frame('/golf/dashboard'));
    expect(canvas.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
    menuTap('/golf/dashboard/rounds');
    view.rerender(frame('/golf/dashboard/rounds'));
    expect(canvas.scrollTo).toHaveBeenLastCalledWith({ top: 820, behavior: 'instant' });
  });

  it('a drill-in (not the menu) still opens at the top (CH-1904)', () => {
    const view = render(frame('/golf/dashboard/rounds'), { container: canvas });
    scrollTo(500);
    view.rerender(frame('/golf/dashboard/rounds/r1'));
    view.rerender(frame('/golf/dashboard/rounds'));
    expect(canvas.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  });

  it('a write that changes a section (a round posted or discarded) makes it open at the top', () => {
    const view = render(frame('/golf/dashboard/rounds'), { container: canvas });
    scrollTo(640);
    menuTap('/golf/dashboard');
    view.rerender(frame('/golf/dashboard'));
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 1000);
    invalidatePrefetchTabs();
    vi.setSystemTime(Date.now() + 1000);
    menuTap('/golf/dashboard/rounds');
    view.rerender(frame('/golf/dashboard/rounds'));
    vi.useRealTimers();
    expect(canvas.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  });

  it('a team switch drops every kept place', () => {
    const view = render(frame('/golf/dashboard/rounds', 't1'), { container: canvas });
    scrollTo(300);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 1000);
    view.rerender(frame('/golf/dashboard/rounds', 't2'));
    vi.setSystemTime(Date.now() + 1000);
    view.rerender(frame('/golf/dashboard/rounds', 't1'));
    menuTap('/golf/dashboard');
    view.rerender(frame('/golf/dashboard', 't1'));
    menuTap('/golf/dashboard/rounds');
    view.rerender(frame('/golf/dashboard/rounds', 't1'));
    vi.useRealTimers();
    expect(canvas.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  });

  it('the desk is unchanged: a tap with no phone layout is not a section switch', () => {
    phone = false;
    const view = render(frame('/golf/dashboard/rounds'), { container: canvas });
    scrollTo(820);
    menuTap('/golf/dashboard');
    view.rerender(frame('/golf/dashboard'));
    menuTap('/golf/dashboard/rounds');
    view.rerender(frame('/golf/dashboard/rounds'));
    expect(canvas.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' });
  });

  it('a tap counts once, and only for the page it opened, within its window', () => {
    menuTap('/golf/dashboard/stats');
    expect(takeSectionSwitch('/golf/dashboard/rounds')).toBe(false);
    menuTap('/golf/dashboard/stats');
    expect(takeSectionSwitch('/golf/dashboard/stats', Date.now() + CH_SECTION_SWITCH_WINDOW_MS + 1)).toBe(false);
    menuTap('/golf/dashboard/stats');
    expect(takeSectionSwitch('/golf/dashboard/stats')).toBe(true);
    expect(takeSectionSwitch('/golf/dashboard/stats')).toBe(false);
  });
});
