import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Team rounds, RD-004 step 6: the picked player's form card and panel, the Players rail, ?player=, the live region (A-8 to A-13). */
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
import { haptic } from '../lib/haptics';
import { playerForm, railOrder } from '../data/team-events';
import type { ChTeamRound } from '../data/team-rounds-shape';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { TeamRounds } from '../screens/rounds/TeamRounds';
import { formSlots, formSubline, formTrend } from '../screens/rounds/PlayerForm';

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
  vi.mocked(haptic).mockClear();
});
afterEach(cleanup);

const form = () => document.querySelector('.ch-trb-form');
const plates = () => Array.from(document.querySelectorAll('.ch-trb-form__plates li'));
const rail = () => document.querySelector('.ch-trb-rail') as HTMLElement;
const railRows = () => Array.from(rail().querySelectorAll<HTMLElement>('.ch-trb-pl'));

describe('A-8 · the form plates', () => {
  const theo = () => playerForm(data.rounds.list, 'theo', 12, data.seasonStart);
  it('draws 6 slots on the phone and 12 on desktop, newest on the right, each printing its to par', () => {
    const f = theo();
    const six = formSlots(f, 6);
    expect(six).toHaveLength(6);
    expect(six[5]!.id).toBe(f.plates[0]!.id);
    expect(six[0]!.id).toBe(f.plates[5]!.id);
    expect(formSlots(f, 12)).toHaveLength(12);
    nav.phone = true;
    show();
    fireEvent.change(screen.getByLabelText('Show rounds for'), { target: { value: 'theo' } });
    expect(plates()).toHaveLength(6);
    const last = plates()[5]!.textContent!;
    expect(last).toMatch(/^[−+]\d+$|^E$/);
    expect(plates().map((li) => li.textContent).join(',')).toBe(
      formSlots(f, 6)
        .map((r) => (r!.toPar === 0 ? 'E' : `${r!.toPar! > 0 ? '+' : '−'}${Math.abs(r!.toPar!)}`))
        .join(','),
    );
  });
  it('shows a dash with no fill in a slot with no round, at the left', () => {
    const slots = formSlots({ plates: theo().plates.slice(0, 2) }, 6);
    expect(slots.slice(0, 4).every((s) => s === null)).toBe(true);
    expect(slots[5]).not.toBeNull();
  });
  it('words the sub line with the class year, or without it', () => {
    expect(formSubline(2027, 6)).toBe('Class of 2027 · last 6 counted');
    expect(formSubline(null, 12)).toBe('Last 12 counted');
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
    expect(trend([4, 4, 4, 4, 4, 2, 2, 2, 2, 2])).toEqual({ text: '2.0 a round better than the 5 before', tone: 'better' });
    expect(trend([2, 2, 2, 2, 2, 4, 4, 4, 4, 4])).toEqual({ text: '2.0 a round worse than the 5 before', tone: 'worse' });
    expect(trend([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]).text).toBe('About the same as the 5 before');
  });
  it('says how many rounds the earlier set holds when it is short of five', () => {
    expect(trend([4, 2, 2, 2, 2, 2]).text).toBe('2.0 a round better than the 1 before');
  });
});

describe('A-10 · the picked player on a board', () => {
  it('keeps the picked row on screen after a gap when they sit below the shown rows', () => {
    show();
    fireEvent.click(railRows().find((r) => r.textContent?.includes('Jackson Hale'))!);
    const rows = Array.from(document.querySelectorAll('.ch-trb-r.is-me'));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.textContent).toContain('Jackson Hale');
  });
});

describe('A-11 · ?player=', () => {
  it('opens on the player named in the address', () => {
    nav.search = 'player=theo';
    show();
    expect(form()?.textContent).toContain('Theo Marchetti');
    expect(rail().querySelector('[aria-current="true"]')?.textContent).toContain('Theo Marchetti');
  });
  it('ignores an id that is not on the roster', () => {
    nav.search = 'player=nobody';
    show();
    expect(form()).toBeNull();
    expect(rail().querySelector('[aria-current="true"]')?.textContent).toContain('All players');
  });
  it('lets the address win over the player kept for the tab', () => {
    sessionStorage.clear();
    nav.search = 'player=cole';
    show();
    expect(form()?.textContent).toContain('Cole Bennett');
  });
  it('writes a pick with replace, never push, and drops the parameter on clear', () => {
    show();
    fireEvent.click(railRows().find((r) => r.textContent?.includes('Owen Cole'))!);
    expect(nav.replace).toHaveBeenLastCalledWith('/golf/dashboard/rounds?player=owen', { scroll: false });
    fireEvent.click(screen.getByRole('button', { name: 'Show all players' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/golf/dashboard/rounds', { scroll: false });
    expect(nav.push).not.toHaveBeenCalled();
  });
  it('announces the pick and the clear in a polite live region', () => {
    show();
    const live = document.querySelector('[role="status"][aria-live="polite"][data-ch-code="CH-11414"]')!;
    fireEvent.click(railRows().find((r) => r.textContent?.includes('Theo Marchetti'))!);
    expect(live.textContent).toMatch(/^Showing Theo Marchetti: \d+ events?\.$/);
    fireEvent.click(screen.getByRole('button', { name: 'Show all players' }));
    expect(live.textContent).toBe('Showing all players.');
  });
});

describe('A-12 · the Players rail', () => {
  it('lists All players first, then every roster player best average first, the rest by last name', () => {
    show();
    const names = railRows().map((r) => r.querySelector('b')!.textContent);
    const expected = railOrder(data.players, data.rounds.list, data.seasonStart).map((p) => p.name);
    expect(names).toEqual(['All players', ...expected]);
    expect(railRows()[0]!.getAttribute('aria-current')).toBe('true');
    for (const r of railRows()) expect(r.tagName).toBe('BUTTON');
  });
  it('has a player with no counted rounds sit after those with, saying so', () => {
    const d = previewTeamRounds('pnone');
    show(d);
    const last = railRows().at(-1)!;
    expect(last.textContent).toContain('Sam Ortiz');
    expect(last.textContent).toContain('No counted rounds');
  });
  it('fires the selection tick once on a pick and marks the row current', () => {
    show();
    const row = railRows()[2]!;
    fireEvent.click(row);
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('select');
    expect(railRows()[2]!.getAttribute('aria-current')).toBe('true');
    expect(railRows()[0]!.getAttribute('aria-current')).toBeNull();
  });
  it('is not drawn on the phone, where the select does the picking', () => {
    nav.phone = true;
    show();
    expect(document.querySelector('.ch-trb-rail')).toBeNull();
    expect(screen.getByLabelText('Show rounds for')).toBeTruthy();
  });
});

describe('A-13 · the rail by keyboard', () => {
  it('has one tab stop and walks with Up and Down; Enter (a button) picks', () => {
    show();
    const rows = railRows();
    expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    rows[0]!.focus();
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[0]);
    expect(within(rail()).getAllByRole('button').length).toBe(rows.length);
  });
});

describe('the picked player with no event', () => {
  it('shows empty slots, "No counted rounds yet" and the Show all players button', async () => {
    nav.phone = true;
    nav.search = 'player=sam';
    show(previewTeamRounds('pnone'));
    expect(form()?.textContent).toContain('No counted rounds yet');
    expect(plates()).toHaveLength(6);
    expect(screen.getByText('Sam hasn’t played an event this season')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show all players' }).at(-1)!);
    // The picked player's swap lets the old form fade where it stood before it goes.
    await waitFor(() => expect(form()).toBeNull());
  });
});
