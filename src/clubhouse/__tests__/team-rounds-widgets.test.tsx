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
import { courseScoring } from '../data/team-rounds-insight';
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
const KEY = courseScoring(loaded.rounds.list, loaded.seasonStart, null).find((c) => c.name === 'Old Town Club')!.key;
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

  it('goes back from a picked player to the team at once, with the focus on their row', async () => {
    show();
    const steps = window.history.length;
    fireEvent.click(within(card('Who’s moving')!).getByRole('button', { name: /^Theo Marchetti/ }));
    expect(window.history.length).toBe(steps + 1);
    expect(card('Theo’s courses')).not.toBeNull();
    // Straight back, before the router has heard of the new address (useSearchParams still says none).
    window.history.back();
    await waitFor(() => expect(card('Theo’s courses')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(within(card('Who’s moving')!).getByRole('button', { name: /^Theo Marchetti/ })));
    window.history.forward();
    await waitFor(() => expect(card('Theo’s courses')).not.toBeNull());
  });

  it('goes back from a course to the tab and the search it was opened from, and typing lets go of the course', async () => {
    show();
    fireEvent.click(within(card('Courses')!).getByRole('button', { name: /^Old Town Club/ }));
    expect(new URLSearchParams(window.location.search).get('course')).toBe(KEY);
    window.history.back();
    await waitFor(() => expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(''));
    expect(card('Courses')).not.toBeNull();
    fireEvent.click(within(card('Courses')!).getByRole('button', { name: /^Old Town Club/ }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Old' } });
    expect(window.location.search).toBe('');
  });

  it('leaves the page alone when a pop-up takes its own step off the address', async () => {
    show({ q: 'theo' });
    window.history.pushState({ popup: 1 }, '');
    window.history.back();
    await new Promise((r) => setTimeout(r, 60));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('theo');
  });

  it('opens on the course its address names', () => {
    nav.search = `course=${encodeURIComponent(KEY)}`;
    show();
    expect(card('Rounds for “Old Town Club”')).not.toBeNull();
  });

  it('opens every round a course counts, whatever name each was typed under', () => {
    const at = loaded.rounds.list.filter((r) => r.course === 'Old Town Club');
    const typed = { ...loaded, rounds: { ...loaded.rounds, list: loaded.rounds.list.map((r) => (r.id === at.at(-1)!.id ? { ...r, course: 'OLD TOWN CLUB' } : r)) } };
    show(undefined, typed);
    fireEvent.click(within(card('Courses')!).getByRole('button', { name: /^Old Town Club/i }));
    const links = [...card('Rounds for “Old Town Club”')!.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain(`/golf/dashboard/rounds/${at.at(-1)!.id}?from=rounds`);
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
