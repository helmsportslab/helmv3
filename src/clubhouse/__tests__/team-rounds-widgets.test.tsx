import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The coach's Rounds (1 Jan 2027): the season line, who's moving, behind the score, courses, who's been out and the lowest rounds open what they say. */
const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: '', phone: false }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => nav.phone }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => '/golf/dashboard/rounds',
}));

import './dialog-polyfill';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { TeamRounds } from '../screens/rounds/TeamRounds';

const NOW = Date.parse('2026-11-20T17:00:00Z');
const loaded = previewTeamRounds('loaded');
const page = (initial?: { player?: string; view?: 'events' | 'practice' | 'all'; q?: string }, data = loaded) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" initial={initial} liveNow={NOW} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>
);
const show = (...a: Parameters<typeof page>) => render(page(...a));
/** The address moves on, by the page's own step or by Back, and the page draws again under it. */
const land = (view: ReturnType<typeof render>, search: string, byBack = false) => {
  if (byBack) window.dispatchEvent(new PopStateEvent('popstate'));
  nav.search = search;
  view.rerender(page());
};
const card = (title: string) => screen.queryByRole('region', { name: title });

beforeEach(() => {
  sessionStorage.clear();
  nav.replace.mockClear();
  window.history.replaceState(null, '', '/golf/dashboard/rounds');
  nav.search = '';
  nav.phone = false;
});
afterEach(cleanup);

describe.each([false, true])('the coach’s widgets (phone: %s)', (phone) => {
  beforeEach(() => {
    nav.phone = phone;
  });

  it('draws the season event by event, each point opening its event, the newest marked', () => {
    show();
    const list = screen.getByRole('list', { name: /^Team average to par at each event, oldest first/ });
    const links = within(list).getAllByRole('link');
    expect(links.at(-1)!.className).toContain('is-now');
    expect(links.at(-1)!.textContent).toContain('Fall Finale');
    for (const a of links) expect(a.getAttribute('href')).toMatch(/^\/golf\/dashboard\/(tournaments|qualifiers)\//);
  });

  it('picks the player a row of Who’s moving names', () => {
    show();
    fireEvent.click(within(card('Who’s moving')!).getByRole('button', { name: /^Theo Marchetti/ }));
    expect(window.location.search).toBe('?player=theo');
    expect(card('Who’s moving')).toBeNull();
    expect(card('Theo’s courses')).not.toBeNull();
    expect(within(card('Behind the score')!).getByRole('link', { name: 'Theo’s stats' }).getAttribute('href')).toContain('player=theo');
  });

  it('goes back from a picked player to the team, with the focus on their row', async () => {
    const view = show();
    fireEvent.click(within(card('Who’s moving')!).getByRole('button', { name: /^Theo Marchetti/ }));
    land(view, 'player=theo');
    expect(card('Theo’s courses')).not.toBeNull();
    land(view, '', true);
    expect(card('Theo’s courses')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(within(card('Who’s moving')!).getByRole('button', { name: /^Theo Marchetti/ })));
  });

  it('goes back from a course to the tab and the search it was opened from, and typing lets go of the course', () => {
    const view = show();
    fireEvent.click(within(card('Courses')!).getByRole('button', { name: /^Old Town Club/ }));
    expect(window.location.search).toBe('?course=Old+Town+Club');
    land(view, 'course=Old+Town+Club');
    land(view, '', true);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(card('Courses')).not.toBeNull();
    fireEvent.click(within(card('Courses')!).getByRole('button', { name: /^Old Town Club/ }));
    land(view, 'course=Old+Town+Club');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Old' } });
    expect(nav.replace).toHaveBeenCalledWith('/golf/dashboard/rounds', { scroll: false });
  });

  it('opens on the course its address names', () => {
    nav.search = 'course=Old+Town+Club';
    show();
    expect(card('Rounds for “Old Town Club”')).not.toBeNull();
  });

  it('opens every round at a course for the team, and a player’s history there when one is picked', () => {
    show();
    fireEvent.click(within(card('Courses')!).getByRole('button', { name: /^Old Town Club/ }));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Old Town Club');
    expect(card('Rounds for “Old Town Club”')).not.toBeNull();
    cleanup();
    sessionStorage.clear();
    show({ player: 'theo' });
    expect(within(card('Theo’s courses')!).getByRole('link', { name: /^Old Town Club/ }).getAttribute('href')).toMatch(/\/rounds\/course\/.+player=theo/);
  });

  it('shows who has been out on Practice, and picks the player', () => {
    show({ view: 'practice' });
    const out = card('Who’s been out')!;
    expect(within(out).getAllByRole('button')).toHaveLength(9);
    fireEvent.click(within(out).getByRole('button', { name: /^Evan/ }));
    expect(window.location.search).toBe('?player=evan');
  });

  it('opens the lowest rounds from All', () => {
    show({ view: 'all' });
    const links = within(card('Lowest rounds')!).getAllByRole('link');
    expect(links).toHaveLength(phone ? 3 : 5);
    expect(links[0]!.getAttribute('href')).toMatch(/^\/golf\/dashboard\/rounds\/.+\?from=rounds$/);
  });

  it('keeps them all away under a search and with nothing posted', () => {
    show({ q: 'theo' });
    for (const t of ['Who’s moving', 'Behind the score', 'Courses', 'Lowest rounds']) expect(card(t)).toBeNull();
    cleanup();
    sessionStorage.clear();
    show(undefined, previewTeamRounds('empty'));
    for (const t of ['Who’s moving', 'Behind the score', 'Courses']) expect(card(t)).toBeNull();
  });
});
