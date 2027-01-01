import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, RD-004 step 6: the picked player's form (approved design A, 31 Dec 2026: the masthead's chart on desktop, a card on the phone), the player Select (no rail: the design's pictures have none), ?player=, the live region (A-8 to A-13). */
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
import { playerForm } from '../data/team-events';
import type { ChTeamRound } from '../data/team-rounds-shape';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { TeamRounds } from '../screens/rounds/TeamRounds';
import { FormBars, formTrend } from '../screens/rounds/PlayerForm';

const data = previewTeamRounds('loaded');
const show = (d = data) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={d} teamId="t1" />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );

beforeEach(() => {
  sessionStorage.clear();
  nav.replace.mockClear();
  nav.push.mockClear();
  nav.search = '';
  nav.phone = false;
});
afterEach(cleanup);

const form = () => document.querySelector('[data-ch-code="CH-11930"]');
const bars = () => Array.from(document.querySelectorAll('[data-ch-code="CH-11930"] .ch-trl-bar'));
const masthead = () => document.querySelector('.ch-rf')!.textContent!;
/** Pick a player the way a coach does, in the Select of the tools row (phone and desktop). */
const pickByName = (name: string) => {
  const select = screen.getByLabelText('Show rounds for') as HTMLSelectElement;
  const opt = Array.from(select.options).find((o) => o.textContent === name)!;
  fireEvent.change(select, { target: { value: opt.value } });
};

describe('A-8 · the form bars', () => {
  const theo = (n: number) => playerForm(data.rounds.list, 'theo', n, data.seasonStart);
  it('draws the last 6 counted rounds on the phone and 12 on desktop, newest on the right, each printing its score', () => {
    for (const [phone, n] of [
      [true, 6],
      [false, 12],
    ] as const) {
      nav.phone = phone;
      const { unmount } = show();
      pickByName('Theo Marchetti');
      const newestLast = [...theo(n).plates].reverse();
      expect(bars().map((b) => b.textContent)).toEqual(newestLast.map((r) => String(r.score)));
      // Under par stands up, over par hangs down, level sits on the line; the picture's name says every round for VoiceOver.
      expect(bars().map((b) => (b.classList.contains('is-under') ? -1 : b.classList.contains('is-over') ? 1 : 0))).toEqual(newestLast.map((r) => Math.sign(r.toPar ?? 0)));
      expect(form()!.querySelector('[role="img"]')!.getAttribute('aria-label')!.split('. ')).toHaveLength(newestLast.length);
      unmount();
    }
  });
  it('the phone card’s number is the average of the rounds it draws, and says how many', () => {
    nav.phone = true;
    show();
    pickByName('Theo Marchetti');
    const six = theo(6).plates;
    const avg = (six.reduce((a, r) => a + r.score, 0) / six.length).toFixed(1);
    expect(form()!.textContent).toContain(`Average ${avg}`);
    expect(form()!.textContent).toContain('Average of the last 6 counted rounds, oldest first');
  });
  it('draws only the rounds there are: two bars for two rounds', () => {
    const { container } = render(<FormBars form={{ plates: theo(12).plates.slice(0, 2) }} label="2 counted rounds" />);
    expect(container.querySelectorAll('.ch-trl-bar')).toHaveLength(2);
  });
});

describe('A-9 · the trend line', () => {
  const round = (i: number, toPar: number): ChTeamRound => ({ ...(data.rounds.list.find((r) => r.countable && r.holes === 18 && r.type !== 'practice')!), id: `x${i}`, playerId: 'pp', date: `2026-09-${String(10 + i).padStart(2, '0')}`, toPar, score: 72 + toPar, event: null });
  const trend = (tos: number[]) => formTrend(playerForm(tos.map((t, i) => round(i, t)), 'pp', 6));
  it('shows no trend under six counted rounds', () => {
    expect(trend([])).toEqual({ text: 'No counted rounds yet', tone: 'quiet' });
    expect(trend([1, 2, 3])).toEqual({ text: '3 counted rounds so far', tone: 'quiet' });
    expect(trend([1, 2, 3, 4, 5]).text).toBe('5 counted rounds so far');
  });
  it('says better with a positive drop and worse with a rise, and about the same under 0.4', () => {
    // oldest first in time: the earlier five at +4, the newest five at +2: better by 2.0 a round.
    // The design's form grid reads the change "since August" (last five counted against the first five).
    expect(trend([4, 4, 4, 4, 4, 2, 2, 2, 2, 2])).toEqual({ text: '2.0 a round better since August', tone: 'better' });
    expect(trend([2, 2, 2, 2, 2, 4, 4, 4, 4, 4])).toEqual({ text: '2.0 a round worse since August', tone: 'worse' });
    expect(trend([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]).text).toBe('About the same since August');
  });
  it('words a short earlier set the same way', () => {
    expect(trend([4, 2, 2, 2, 2, 2]).text).toBe('2.0 a round better since August');
  });
});

describe('A-10 · a picked player turns Events into their rounds', () => {
  it('lists only their rounds this season, each a link, with the event it was in', async () => {
    show();
    pickByName('Jackson Hale');
    const mine = data.rounds.list.filter((r) => r.player === 'Jackson Hale' && r.date >= data.seasonStart);
    const list = screen.getByRole('table', { name: 'Team rounds' });
    expect(screen.getByRole('heading', { name: 'Jackson’s rounds' })).toBeTruthy();
    const hrefs = Array.from(list.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect([...hrefs].sort()).toEqual(mine.map((r) => `/golf/dashboard/rounds/${r.id}?from=rounds`).sort());
    const withEvent = mine.find((r) => r.event)!;
    expect(list.textContent).toContain(withEvent.event!.name);
    // The boards are the team's, so they wait until everyone is shown again.
    await waitFor(() => expect(document.querySelector('.ch-trb-board')).toBeNull());
  });
  it('the masthead reads their own figures and links to their stats', () => {
    show();
    pickByName('Theo Marchetti');
    expect(masthead()).toContain('Theo Marchetti, since August 1');
    expect(screen.getByRole('link', { name: 'Theo Marchetti, stats' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=theo&tab=rounds');
  });
});

describe('A-11 · ?player=', () => {
  it('opens on the player named in the address', () => {
    nav.search = 'player=theo';
    show();
    expect(form()).not.toBeNull();
    expect(masthead()).toContain('Theo Marchetti, since August 1');
    expect((screen.getByLabelText('Show rounds for') as HTMLSelectElement).selectedOptions[0]!.textContent).toBe('Theo Marchetti');
  });
  it('ignores an id that is not on the roster', () => {
    nav.search = 'player=nobody';
    show();
    expect(form()).toBeNull();
    expect((screen.getByLabelText('Show rounds for') as HTMLSelectElement).selectedOptions[0]!.textContent).toBe('All players');
  });
  it('lets the address win over the player kept for the tab', () => {
    sessionStorage.clear();
    nav.search = 'player=cole';
    show();
    expect(masthead()).toContain('Cole Bennett, since August 1');
  });
  it('writes a pick over the address, never as a new step, and drops the parameter on clear', () => {
    window.history.replaceState(null, '', '/golf/dashboard/rounds');
    const steps = window.history.length;
    show();
    pickByName('Owen Cole');
    expect(window.location.pathname + window.location.search).toBe('/golf/dashboard/rounds?player=owen');
    // The router hears of it too, or a later Back onto this step loads the page again and lands at its top.
    expect(nav.replace).toHaveBeenLastCalledWith('/golf/dashboard/rounds?player=owen', { scroll: false });
    expect(nav.push).not.toHaveBeenCalled();
    pickByName('All players');
    expect(window.location.pathname + window.location.search).toBe('/golf/dashboard/rounds');
    expect(window.history.length).toBe(steps);
  });
  it('announces the pick and the clear in a polite live region', () => {
    show();
    const live = document.querySelector('[role="status"][aria-live="polite"][data-ch-code="CH-11414"]')!;
    pickByName('Theo Marchetti');
    expect(live.textContent).toMatch(/^Showing Theo Marchetti: \d+ rounds?\.$/);
    pickByName('All players');
    expect(live.textContent).toBe('Showing all players.');
  });
});

describe('A-12 · the player filter is the Select, on desktop too', () => {
  it('draws no Players rail on desktop or on the phone; the Select sits in the tools row with All players first', () => {
    for (const phone of [false, true]) {
      nav.phone = phone;
      const { unmount } = show();
      expect(document.querySelector('.ch-trb-rail')).toBeNull();
      expect(document.querySelector('.ch-trb-tools [aria-label="Show rounds for"], .ch-trb-tools .ch-trb-psel')).not.toBeNull();
      const select = screen.getByLabelText('Show rounds for') as HTMLSelectElement;
      expect(select.options[0]!.textContent).toBe('All players');
      expect(select.options.length).toBe(data.players.length + 1);
      unmount();
    }
  });
  it('All players in the Select shows everyone again; the masthead goes back to the team’s figures', () => {
    show();
    pickByName('Cole Bennett');
    expect(masthead()).toContain('Cole Bennett, since August 1');
    pickByName('All players');
    expect(masthead()).not.toContain('Cole Bennett, since August 1');
    expect(masthead()).toContain('9 current players, since August 1');
    expect(masthead()).toContain('team average');
  });
});

describe('the picked player with no event', () => {
  it('says 0 counted rounds, draws no empty chart, and offers the Show all players button', async () => {
    nav.phone = true;
    nav.search = 'player=sam';
    show(previewTeamRounds('pnone'));
    expect(masthead()).toContain('0counted rounds');
    expect(form()).toBeNull();
    expect(screen.getByText('Sam hasn’t played an event this season')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show all players' }).at(-1)!);
    // The picked player's swap lets the old page fade where it stood before it goes.
    await waitFor(() => expect(screen.queryByText('Sam hasn’t played an event this season')).toBeNull());
    expect(masthead()).toContain('team average');
  });
});
