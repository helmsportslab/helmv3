import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, RD-004: the Events, Practice and All tabs. */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import './dialog-polyfill';
import { teamSeasonFrom, type ChTeamRounds } from '../data/team-rounds-shape';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { TeamRounds, eventsShown, foldText } from '../screens/rounds/TeamRounds';

const show = (data: ChTeamRounds, initial?: Parameters<typeof TeamRounds>[0]['initial']) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={data} teamId="t1" initial={initial} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );

const tab = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const boards = () => document.querySelectorAll('.ch-trb-rows');

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe('Team rounds · the Events tab', () => {
  it('opens on Events with one leaderboard for each event', () => {
    const data = previewTeamRounds('loaded');
    show(data);
    expect(screen.getByRole('radio', { name: 'Events' })).toBeChecked();
    expect(boards().length).toBe(data.events.length);
    expect(screen.queryByRole('table', { name: 'Team rounds' })).toBeNull();
  });

  it('switches to Practice and All, and All is the ledger', async () => {
    show(previewTeamRounds('loaded'));
    tab('All');
    expect(screen.getByRole('table', { name: 'Team rounds' })).toBeTruthy();
    // A swap's leaving copy fades where it stood (aria-hidden, inert) before it goes, so wait for it.
    await waitFor(() => expect(boards().length).toBe(0));
    tab('Practice');
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Team rounds' })).toBeNull());
    expect(screen.getByRole('heading', { name: 'Practice' })).toBeTruthy();
  });

  /** Counted tournament rounds that no event owns: the loaded season, plus `n` copies of an event round with the link cut. */
  const withOther = (n: number): ChTeamRounds => {
    const data = previewTeamRounds('loaded');
    const src = data.rounds.list.find((r) => r.event && r.countable && r.type !== 'practice')!;
    const extra = Array.from({ length: n }, (_, i) => ({ ...src, id: `other-${i}`, event: null, qualifierId: null, qualifierRound: null }));
    return { ...data, rounds: { ...data.rounds, list: [...extra, ...data.rounds.list] } };
  };

  it('CH-11928 lists counted rounds outside any event under Other counted rounds, five rows then Show all N', () => {
    show(withOther(7));
    expect(screen.getByRole('heading', { name: 'Other counted rounds' })).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-11928"]')?.textContent).toBe('7 rounds');
    expect(screen.getByRole('list', { name: 'Other counted rounds, 7' }).children.length).toBe(5);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(screen.getByRole('list', { name: 'Other counted rounds, 7, the rest' }).children.length).toBe(2);
    expect(screen.queryByRole('button', { name: 'Show all 7' })).toBeNull();
  });

  it('draws no Other counted rounds when there is none', () => {
    show(previewTeamRounds('loaded'));
    expect(screen.queryByRole('heading', { name: 'Other counted rounds' })).toBeNull();
  });

  it('CH-11925 says so when the season has one event', () => {
    show(previewTeamRounds('one'));
    expect(document.querySelector('[data-ch-code="CH-11925"]')).not.toBeNull();
  });

  it('CH-11326 says so when there is no event yet', () => {
    show({ ...previewTeamRounds('loaded'), events: [] });
    expect(screen.getByText('No events yet this season')).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-11326"]')).not.toBeNull();
  });

  it('CH-11323 names a picked player with no event, and Show all players clears the pick', async () => {
    show(previewTeamRounds('pnone'), { player: 'sam' });
    expect(screen.getByText(/hasn’t played an event this season/)).toBeTruthy();
    // The form card's clear button and the empty state's button both say it; the empty state's is the one under test.
    const empty = screen.getByText(/hasn’t played an event this season/).closest('.ch-es, .ch-empty') as HTMLElement;
    fireEvent.click(within(empty).getByRole('button', { name: 'Show all players' }));
    await waitFor(() => expect(screen.queryByText(/hasn’t played an event this season/)).toBeNull());
  });
});

describe('Team rounds · the Practice tab', () => {
  it('CH-11929 groups practice rounds by week and keeps them out of the boards', () => {
    show(previewTeamRounds('loaded'), { view: 'practice' });
    expect(document.querySelector('[data-ch-code="CH-11929"]')).not.toBeNull();
    expect(boards().length).toBe(0);
  });

  it('distinguishes practice history from the current roster’s season totals', () => {
    const base = previewTeamRounds('loaded');
    const round = base.rounds.list.find((r) => r.type === 'practice')!;
    const list = [
      { ...round, id: 'current', holes: 18, countable: true },
      { ...round, id: 'past', former: true },
      { ...round, id: 'short', holes: 9 },
    ];
    const season = teamSeasonFrom(list, base.seasonStart);
    expect(season).toMatchObject({ rounds: 1, practice: 1, scored: 0 });
    show({ ...base, season, rounds: { ...base.rounds, list } }, { view: 'practice' });
    const meta = document.querySelector('[data-ch-code="CH-11929"]')!;
    expect(meta.textContent).toContain('3 rounds');
    expect(meta.textContent).toContain('complete 18-hole scores from the current roster');
  });

  it('RND-C39 a day on two courses says so and opens to its rounds; a day of one round is that round', () => {
    const base = previewTeamRounds('loaded');
    const p = base.rounds.list.find((r) => r.type === 'practice')!;
    const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const r = (n: number, player: string, over = {}) => ({ ...p, id: uuid(n), playerId: `p${n}`, player, date: '2026-10-20', course: 'Finley GC', holes: 18 as const, ...over });
    const list = [r(1, 'Cole Reed'), r(2, 'Theo Park', { course: 'Lonnie Poole' }), r(3, 'Owen Hall', { holes: 9 }), r(4, 'Dylan Fox', { date: '2026-10-18' })];
    show({ ...base, rounds: { ...base.rounds, list } }, { view: 'practice' });
    const day = screen.getByRole('button', { name: /3 players, 2 courses/ });
    expect(day.textContent).toContain('Cole, Theo, Owen · 9 and 18 holes');
    expect(day.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(day);
    expect(day.getAttribute('aria-expanded')).toBe('true');
    const rounds = within(document.getElementById(day.getAttribute('aria-controls')!)!).getAllByRole('link');
    expect(rounds.map((a) => a.getAttribute('href'))).toEqual([1, 2, 3].map((n) => `/golf/dashboard/rounds/${uuid(n)}?from=rounds`));
    expect(rounds[1]!.textContent).toContain('Lonnie Poole · 18 holes');
    // One round that day: the row goes straight to it.
    expect(screen.getByRole('link', { name: /1 player · Finley GC/ }).getAttribute('href')).toContain(uuid(4));
  });

  it('CH-11325 says so when the picked player has no practice round', () => {
    show(previewTeamRounds('pnone'), { view: 'practice', player: 'sam' });
    expect(screen.getByText(/^No practice rounds for /)).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-11325"]')).not.toBeNull();
  });
});

describe('Team rounds · search and errors', () => {
  it('CH-11324 says nothing matched, keeps the tabs, and Clear all filters brings the boards back', () => {
    const data = previewTeamRounds('loaded');
    show(data, { q: 'zzzz nobody' });
    expect(screen.getByText(/^No rounds for “zzzz nobody”$/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Practice' })).toBeTruthy();
    const clear = screen.getAllByRole('button', { name: 'Clear all filters' });
    fireEvent.click(clear[clear.length - 1]!);
    expect(boards().length).toBe(data.events.length);
  });

  it('folds accents so “Jose” finds José', () => {
    expect(foldText('José Núñez')).toBe('jose nunez');
    expect(eventsShown([], 'x', null)).toEqual([]);
  });

  it('CH-11221 shows the error with a retry and leaves the tabs', () => {
    show(previewTeamRounds('eventserror'));
    expect(screen.getByText('The team’s rounds didn’t load')).toBeTruthy();
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'All' })).toBeTruthy();
  });
});
