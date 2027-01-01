import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/**
 * SET-C32: a phone and a tablet had no search, because the whole command layer drew nothing away from a mouse. The same
 * search now opens on every screen: a full sheet on a coach's phone, the glass panel on a tablet, neither naming a key.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({}) }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../use-prefetch-tabs', () => ({ usePrefetchTabs: () => undefined, useIdleRowsAhead: () => undefined }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));

import { CH_PHONE_QUERY } from '../../../lib/phone-query';
import { PREVIEW_SHELL } from '../../../preview/fixtures';
import { ClubhouseMarker } from '../../context';
import { isRealUpNext, menuUpNext, type MenuExtra } from '../../menu-data';
import { MenuButton } from '../../MenuButton';
import type { ChRole } from '../../nav';
import { SectionMenu } from '../../SectionMenu';
import { SectionMenuProvider } from '../../section-menu-state';
import { SectionSwitchProvider } from '../../section-switch';
import { CommandLayer, glassSearch } from '../CommandLayer';
import { clearPeople } from '../people';
import { notePlayer, readPlayers, resetRecent } from '../recent';
import { SearchKey, SearchPill } from '../SearchPill';

const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8');
const HOME = '/golf/dashboard';
const STATS = '/golf/dashboard/stats';
const PEOPLE = [
  { id: 'p-theo', name: 'Theo Marchetti', detail: 'Senior' },
  { id: 'p-ada', name: 'Ada Quill', detail: 'Junior' },
];
const inTwoHours = () => new Date(Date.now() + 2 * 3_600_000).toISOString();
const EXTRA: MenuExtra = { nextEvent: { id: 'e1', href: '/golf/dashboard/calendar?event=e1', kind: 'Practice', title: 'Short game', startsAt: inTwoHours(), endsAt: new Date(Date.now() + 4 * 3_600_000).toISOString(), place: 'Range' } };

let screenIs: 'phone' | 'tablet' = 'phone';
beforeAll(async () => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  await glassSearch.load();
});
beforeEach(() => {
  screenIs = 'phone';
  window.sessionStorage.clear();
  resetRecent();
  clearPeople();
  router.push.mockClear();
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query === CH_PHONE_QUERY && screenIs === 'phone', media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
afterEach(cleanup);

function Shell({ role, children }: { role: ChRole; children: ReactNode }) {
  const shell = { ...PREVIEW_SHELL, fixture: true, sectionMenu: { ...PREVIEW_SHELL.sectionMenu, extra: EXTRA } } as typeof PREVIEW_SHELL;
  return (
    <LazyMotion features={domAnimation}>
      <ClubhouseMarker role={role}>
        <SectionSwitchProvider pathname={HOME} role={role} shell={shell}>
          <SectionMenuProvider pathname={HOME} role={role} shell={shell}>
            <div className="ch-root" data-ui="clubhouse">
              <div className="ch-app">{children}</div>
              <CommandLayer role={role} pathname={HOME} userId="u1" teamId="t1" loadPeople={async () => PEOPLE} loadEvents={async () => []} />
            </div>
          </SectionMenuProvider>
        </SectionSwitchProvider>
      </ClubhouseMarker>
    </LazyMotion>
  );
}
function mount(role: ChRole = 'coach') {
  return render(
    <Shell role={role}>
      <MenuButton />
      <SearchPill />
      <SearchKey />
      <SectionMenu />
    </Shell>,
  );
}
const press = async (el: HTMLElement) =>
  act(async () => {
    fireEvent.click(el);
    await Promise.resolve();
  });
const key = () => screen.getByRole('button', { name: 'Search Clubhouse' });
const sheet = () => screen.queryByRole('dialog', { name: 'Search Clubhouse' });
const field = () => screen.getByRole('combobox');
const type = (value: string) => act(() => void fireEvent.change(field(), { target: { value } }));

describe('the search on a phone (SET-C32)', () => {
  it('a coach has a search button, and typing a last name finds the player and opens them', async () => {
    mount();
    await press(key());
    expect(sheet()).toBeInTheDocument();
    type('Marchetti');
    const hit = screen.getByText((_, el) => el?.tagName === 'B' && el.textContent === 'Theo Marchetti');
    act(() => void fireEvent.click(hit));
    expect(router.push).toHaveBeenCalledWith(expect.stringContaining('player=p-theo'), { scroll: false });
    expect(sheet()).toBeNull();
  });

  it('shows the players opened last, newest first, and the next event before anything is typed', async () => {
    notePlayer('u1:t1', 'coach', STATS, 'player=p-theo');
    notePlayer('u1:t1', 'coach', STATS, 'player=p-ada');
    mount();
    await press(key());
    const headings = Array.from(sheet()!.querySelectorAll('[cmdk-group-heading]')).map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual(['Recent players', 'Jump to']);
    // Last, so its read landing never moves a tile from under a thumb.
    expect(headings.at(-1)).toBe('Next event');
    const names = Array.from(sheet()!.querySelectorAll('.ch-gl-row b')).map((b) => b.textContent);
    expect(names.slice(0, 2)).toEqual(['Ada Quill', 'Theo Marchetti']);
    // The next event stands on its own green card, not as a row.
    expect(sheet()!.querySelector('.ch-gl-next b')?.textContent).toBe('Short game');
    type('Marchetti');
    expect(within(sheet()!).queryByText('Next event')).toBeNull();
  });

  it('names no key, lights nothing and opens nothing on Return until something is typed or an arrow is used', async () => {
    mount();
    await press(key());
    expect(sheet()!.querySelector('kbd')).toBeNull();
    expect(sheet()!.querySelector('.ch-gl-cmd')).toHaveAttribute('data-unlit');
    act(() => void fireEvent.keyDown(field(), { key: 'Enter' }));
    expect(router.push).not.toHaveBeenCalled();
    expect(sheet()).toBeInTheDocument();
    act(() => void fireEvent.keyDown(field(), { key: 'ArrowDown' }));
    expect(sheet()!.querySelector('.ch-gl-cmd')).not.toHaveAttribute('data-unlit');
  });

  it('Cancel closes it, and the page behind the full sheet is not blurred', async () => {
    mount();
    await press(key());
    expect(document.querySelector('.ch-app')?.classList.contains('ch-gl-blurred')).toBe(false);
    await press(within(sheet()!).getByRole('button', { name: 'Cancel' }));
    expect(sheet()).toBeNull();
  });

  it('the section menu opens it too, and the menu goes', async () => {
    mount();
    await press(screen.getByRole('button', { name: /^Menu/ }));
    await press(within(screen.getByRole('dialog', { name: 'Sections' })).getByRole('button', { name: 'Search Clubhouse' }));
    expect(sheet()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Menu/, hidden: true })).toHaveAttribute('aria-expanded', 'false');
  });

  it('closed, focus goes back to the search button, or to Menu when the menu opened it', async () => {
    mount();
    key().focus();
    await press(key());
    expect(field()).toHaveFocus();
    await press(within(sheet()!).getByRole('button', { name: 'Cancel' }));
    expect(key()).toHaveFocus();

    await press(screen.getByRole('button', { name: /^Menu/ }));
    await press(within(screen.getByRole('dialog', { name: 'Sections' })).getByRole('button', { name: 'Search Clubhouse' }));
    expect(sheet()).toBeInTheDocument();
    await press(within(sheet()!).getByRole('button', { name: 'Cancel' }));
    expect(sheet()).toBeNull();
    expect(screen.getByRole('button', { name: /^Menu/ })).toHaveFocus();
  });

  it('a player’s phone has neither way in: what it finds is a coach’s', async () => {
    mount('player');
    await press(screen.getByRole('button', { name: /^Menu/ }));
    expect(screen.queryByRole('button', { name: 'Search Clubhouse' })).toBeNull();
  });
});

describe('the search on a tablet (SET-C32)', () => {
  it('the bar’s field opens the glass panel, with no chord on either', async () => {
    screenIs = 'tablet';
    mount();
    expect(key()).not.toHaveAttribute('aria-keyshortcuts');
    expect(key().querySelector('kbd')).toBeNull();
    await press(key());
    expect(sheet()).toHaveClass('ch-gl-dialog');
    expect(sheet()!.querySelector('kbd')).toBeNull();
    expect(document.querySelector('.ch-app')?.classList.contains('ch-gl-blurred')).toBe(true);
  });
});

describe('the players a coach opened last', () => {
  it('keeps five ids, newest first, once each, for one person on one team', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'b']) notePlayer('u1:t1', 'coach', STATS, `player=${id}`);
    expect(readPlayers('u1:t1')).toEqual(['b', 'f', 'e', 'd', 'c']);
    expect(readPlayers('u1:t2')).toEqual([]);
    resetRecent();
    expect(readPlayers('u1:t1')).toEqual(['b', 'f', 'e', 'd', 'c']);
  });

  it('notes nothing for a player’s own stats, another page or an address with no player', () => {
    notePlayer('u1:t1', 'player', STATS, 'player=a');
    notePlayer('u1:t1', 'coach', '/golf/dashboard/roster', 'player=a');
    notePlayer('u1:t1', 'coach', STATS, '');
    expect(readPlayers('u1:t1')).toEqual([]);
  });

  it('a stored value that no longer parses reads as none', () => {
    window.sessionStorage.setItem('ch.cmd.players.v1.u1:t1', '{');
    expect(readPlayers('u1:t1')).toEqual([]);
  });
});

it('only an event counts as next: not the lines about an empty, loading or failed calendar', () => {
  const now = new Date();
  expect(isRealUpNext(menuUpNext('coach', EXTRA, now))).toBe(true);
  for (const extra of [{ loading: true }, {}, { nextEvent: null }] as MenuExtra[]) expect(isRealUpNext(menuUpNext('coach', extra, now))).toBe(false);
});

describe('what the styles promise', () => {
  it('the bar shows the key on phone roots from 390 wide, and gives its room to a page’s own action', () => {
    const bar = css('top-bar.css');
    expect(bar).toMatch(/\.ch-topbar__group > \.ch-topbar__searchkey \{\s*display: none;/);
    expect(bar).toMatch(/@media \(max-width: 389px\) \{[^@]*__searchkey[^@]*display: none;/);
    expect(bar).toMatch(/:has\(\.ch-pbar__right > \*\) \.ch-topbar__group > \.ch-topbar__searchkey,/);
  });

  it('the sheet is full height, and shortens over the keyboard', () => {
    const glass = css('glass.css');
    expect(glass).toMatch(/\.ch-gl-sheet > \.ch-modal__panel \{[^}]*height: var\(--ch-modal-max-h\);/);
    expect(glass).toMatch(/body\.keyboard-open [^{]*\.ch-gl-sheet > \.ch-modal__panel \{[^}]*--keyboard-height/);
  });
});
