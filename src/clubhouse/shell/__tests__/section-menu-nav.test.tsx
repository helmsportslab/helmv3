import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Choosing a section in the phone section menu (owner, 13 Dec 2026: the menu is the phone's one switcher; it took these
 * over from the retired strip).
 *
 * F-0008 (audit 2026-10-29): the tap closes the menu and the route change waits a frame, so the close is on the
 * compositor before a long commit can hold its first frame; Next's scroll is off (RouteFrame keeps each section's place).
 * MOTION-AND-VISUAL 3.3: another section ticks the selection haptic once and shows as the one switching to at once.
 * CH-1907: the section already open, chosen again, scrolls its root to the top (smoothly unless Reduce Motion is on,
 * 3.11) or pops its pushed screens through history, with no haptic and no navigation.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }));
const haptics = vi.hoisted(() => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({}) }));
vi.mock('../../lib/haptics', () => haptics);
vi.mock('../use-prefetch-tabs', () => ({ usePrefetchTabs: () => undefined, useIdleRowsAhead: () => undefined }));

import { PREVIEW_SHELL } from '../../preview/fixtures';
import { MenuButton } from '../MenuButton';
import { SectionMenu } from '../SectionMenu';
import { SectionMenuProvider } from '../section-menu-state';
import { SectionSwitchProvider, useSectionSwitch } from '../section-switch';

let reduce = false;
beforeEach(() => {
  reduce = false;
  router.push.mockClear();
  haptics.haptic.mockClear();
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query === '(prefers-reduced-motion: reduce)' ? reduce : false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '');
});

/** What the top bar reads of a switch: the section shown and whether its page is still on the way. */
function SwitchState() {
  const sw = useSectionSwitch();
  return <output data-testid="switch">{`${sw?.shown?.id ?? ''}${sw?.switching ? ' switching' : ''}`}</output>;
}

/** Renders the menu at `pathname` and opens it with the menu button, as a tap does; the button's own tick is cleared. */
function show(pathname = '/golf/dashboard') {
  const view = render(
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    <SectionSwitchProvider pathname={pathname} role="coach" shell={PREVIEW_SHELL}>
      {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
      <SectionMenuProvider pathname={pathname} role="coach" shell={PREVIEW_SHELL}>
        <MenuButton />
        <SectionMenu />
        <SwitchState />
      </SectionMenuProvider>
    </SectionSwitchProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Menu/ }));
  haptics.haptic.mockClear();
  return view;
}
const menu = () => screen.getByRole('dialog', { name: 'Sections' });
const tile = (name: RegExp) => within(menu()).getByRole('link', { name });
const waitAFrame = () => act(() => new Promise<void>((r) => setTimeout(r, 50)));

describe('choosing another section in the menu (F-0008; MOTION-AND-VISUAL 3.3)', () => {
  it('asks for the page on the tap, ticks once, shows the section at once, and keeps the menu up until the address moves', () => {
    const view = show();
    const target = tile(/^Calendar/);
    fireEvent.click(target);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(target.getAttribute('href'), { scroll: false });
    expect(haptics.haptic.mock.calls).toEqual([['select']]);
    expect(screen.getByTestId('switch').textContent).toBe('calendar switching');
    // Still up: the old page never slides back in while the new one loads.
    expect(document.getElementById('ch-smenu')!.getAttribute('data-open')).toBe('true');
    // The new address commits: the menu goes.
    view.rerender(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <SectionSwitchProvider pathname="/golf/dashboard/calendar" role="coach" shell={PREVIEW_SHELL}>
        {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
        <SectionMenuProvider pathname="/golf/dashboard/calendar" role="coach" shell={PREVIEW_SHELL}>
          <MenuButton />
          <SectionMenu />
          <SwitchState />
        </SectionMenuProvider>
      </SectionSwitchProvider>,
    );
    expect(document.getElementById('ch-smenu')!.getAttribute('data-open')).toBe('false');
  });

  it('a row in the list does the same', async () => {
    show();
    const row = within(menu()).getByRole('link', { name: /^Messages/ });
    fireEvent.click(row);
    expect(screen.getByTestId('switch').textContent).toBe('messages switching');
    expect(router.push).toHaveBeenCalledWith(row.getAttribute('href'), { scroll: false });
  });

  it('a modified click (a new tab) is left to the link', async () => {
    show();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    act(() => {
      tile(/^Calendar/).dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(false);
    await waitAFrame();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('CH-1907 choosing the section already open', () => {
  it('at its root, scrolls to the top smoothly, with no haptic and no navigation', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    show('/golf/dashboard/calendar');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      tile(/^Calendar/).dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(haptics.haptic).not.toHaveBeenCalled();
    expect(document.getElementById('ch-smenu')!.getAttribute('data-open')).toBe('false');
    await waitAFrame();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('under Reduce Motion it jumps to the top', () => {
    reduce = true;
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    show('/golf/dashboard/calendar');
    fireEvent.click(tile(/^Calendar/));
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('with screens pushed, pops back to its root through history', async () => {
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {});
    window.history.replaceState({ chPhone: 2 }, '');
    show('/golf/dashboard/calendar');
    fireEvent.click(tile(/^Calendar/));
    expect(go).toHaveBeenCalledWith(-2);
    expect(haptics.haptic).not.toHaveBeenCalled();
    await waitAFrame();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('what the shell reads of the menu’s links (lib/section-links.ts)', () => {
  it('every tile and row is marked a section link, and the root lists every section of the role, Home included', () => {
    show();
    const links = within(menu()).getAllByRole('link');
    const marked = links.filter((a) => a.hasAttribute('data-ch-section'));
    // The Up next card opens an event (a drill-in), so it is not a section link.
    expect(marked.length).toBe(links.length - 1);
    const roots = document.getElementById('ch-smenu')!.getAttribute('data-ch-roots')!.split(' ');
    expect(roots[0]).toBe('/golf/dashboard');
    expect(roots).toContain('/golf/dashboard/tournaments');
    expect(roots).toContain('/golf/dashboard/settings');
  });
});

describe('the swipe that closes the menu (ALL-C9)', () => {
  const isOpen = () => document.getElementById('ch-smenu')!.getAttribute('data-open') === 'true';
  /** One pointer event at `x`, `ms` after the finger came down (jsdom's own events carry no such time). */
  const finger = (type: string, x: number, ms: number) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: 300 });
    Object.defineProperty(e, 'timeStamp', { value: 1000 + ms });
    act(() => void menu().dispatchEvent(e));
  };
  const down = () => {
    Object.defineProperty(menu(), 'offsetWidth', { value: 390, configurable: true });
    finger('pointerdown', 300, 0);
  };

  it('closes on a flick after a pause: the speed is the last stretch, not the whole time the finger was down', () => {
    show();
    down();
    finger('pointermove', 288, 40);
    // The finger rests for most of a second, then flicks 50px: short of the quarter that closes on distance alone.
    finger('pointermove', 288, 900);
    finger('pointermove', 268, 916);
    finger('pointermove', 238, 932);
    finger('pointerup', 238, 936);
    expect(isOpen()).toBe(false);
  });

  it('stays open when a quick start came to rest before the finger lifted', () => {
    show();
    down();
    finger('pointermove', 270, 16);
    finger('pointermove', 240, 32);
    finger('pointerup', 240, 140);
    expect(isOpen()).toBe(true);
  });

  it('goes home when the system takes the touch, however far it had gone', () => {
    show();
    down();
    finger('pointermove', 200, 40);
    finger('pointermove', 60, 80);
    finger('pointercancel', 60, 84);
    expect(isOpen()).toBe(true);
    expect(document.getElementById('ch-smenu')!.style.getPropertyValue('--ch-smenu-dx')).toBe('0px');
  });
});
