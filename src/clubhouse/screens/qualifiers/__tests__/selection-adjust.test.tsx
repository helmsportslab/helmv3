/**
 * Qualifiers audit 2026-12-02 in Manage selections: confirm asks first when rounds are owed (Q7), a confirmed squad
 * reopens (and only then can change), and a player out of the field says why instead of "No round yet".
 */
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import type { ChQCandidate, ChQSelectionData } from '../../../data/qualifiers';
import { ToastProvider } from '../../../ui/Toast';
import { QualifierSelection } from '../QualifierSelection';
import type { ChQSelectionWrites } from '../writes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers/q1/selection' }));
afterEach(cleanup);

const cand = (playerId: string, name: string, o: Partial<ChQCandidate> = {}): ChQCandidate => ({
  playerId,
  name,
  rank: 1,
  toPar: 2,
  total: 146,
  rounds: 2,
  onScore: true,
  pick: null,
  selected: false,
  ...o,
});
const data = (o: Partial<ChQSelectionData> = {}): ChQSelectionData => ({
  id: 'q1',
  name: 'Fall qualifier',
  status: 'in_progress',
  selectionState: 'closed',
  squad: 1,
  picks: 0,
  candidates: [cand('ana', 'Ana Ortiz'), cand('wd', 'Wes Dale', { rank: null, onScore: false, rounds: 1, out: 'withdrawn' })],
  numRounds: 3,
  ...o,
});
const ok = async () => ({ success: true });
const writes = () =>
  ({
    advance: vi.fn(ok),
    setPick: vi.fn(ok),
    removePick: vi.fn(ok),
    chooseTie: vi.fn(ok),
    confirm: vi.fn(async () => ({ success: true, data: { notified: true } })),
    reopen: vi.fn(async () => ({ success: true, data: { notified: true } })),
    setEntryStatus: vi.fn(ok),
    correct: vi.fn(async () => ({ success: true, data: { notified: true } })),
  }) as unknown as ChQSelectionWrites & { [K in keyof ChQSelectionWrites]-?: ReturnType<typeof vi.fn> };
const draw = (d: ChQSelectionData, w: ChQSelectionWrites) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <QualifierSelection data={d} writes={w} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );

describe('Q7: confirm with rounds still owed', () => {
  it('says how many are owed, and its yes is "Confirm anyway", sent as such', async () => {
    const user = userEvent.setup();
    const w = writes();
    draw(data({ owed: 2 }), w);
    await user.click(screen.getByRole('button', { name: 'Confirm squad' }));
    const dialog = await waitFor(() => {
      const d = document.querySelector('[data-ch-code="CH-09505"]');
      expect(d).not.toBeNull();
      return d as HTMLElement;
    });
    expect(dialog.textContent).toContain('2 rounds are still to be played');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm anyway' }));
    await waitFor(() => expect(w.confirm).toHaveBeenCalledWith('q1', ['ana'], true));
  });
  it('with nothing owed it is the plain confirm', async () => {
    const user = userEvent.setup();
    const w = writes();
    draw(data(), w);
    await user.click(screen.getByRole('button', { name: 'Confirm squad' }));
    const dialog = document.querySelector('[data-ch-code="CH-09505"]') as HTMLElement;
    await user.click(within(dialog).getByRole('button', { name: 'Confirm squad' }));
    await waitFor(() => expect(w.confirm).toHaveBeenCalledWith('q1', ['ana'], false));
  });
});

describe('a confirmed squad', () => {
  it('on an iPhone, where the header’s buttons are hidden, offers Reopen squad at the foot of the page', async () => {
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      const w = writes();
      const { container } = draw(data({ status: 'completed', selectionState: 'selected' }), w);
      const foot = container.querySelector<HTMLElement>('.ch-qfs-foot');
      expect(foot).not.toBeNull();
      await user.click(within(foot!).getByRole('button', { name: 'Reopen squad' }));
      const dialog = await screen.findByRole('dialog', { name: 'Reopen the squad?' });
      await user.click(within(dialog).getByRole('button', { name: 'Reopen squad' }));
      await waitFor(() => expect(w.reopen).toHaveBeenCalledWith('q1'));
    } finally {
      window.matchMedia = real;
    }
  });
  it('offers Reopen squad, which asks first and then reopens', async () => {
    const user = userEvent.setup();
    const w = writes();
    draw(data({ selectionState: 'selected', candidates: [cand('ana', 'Ana Ortiz', { selected: true })] }), w);
    expect(screen.queryByRole('button', { name: 'Adjust a player' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reopen squad' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reopen the squad?' });
    await user.click(within(dialog).getByRole('button', { name: 'Reopen squad' }));
    await waitFor(() => expect(w.reopen).toHaveBeenCalledWith('q1'));
  });
});

describe('out of the field', () => {
  it('a withdrawn player says so, not "No round yet", and is listed with the reason', () => {
    draw(data({ reasons: { wd: { status: 'withdrawn', reason: 'Injured wrist' } } }), writes());
    const rest = screen.getByRole('region', { name: 'Rest of the field' });
    expect(within(rest).getByText('Withdrew')).toBeTruthy();
    expect(within(rest).queryByText('No round yet')).toBeNull();
    expect(screen.getByText('Injured wrist')).toBeTruthy();
  });
  it('a WD set without a reason row (a coach can set the entry status directly) still reads Withdrew, with no reason', () => {
    draw(data({ reasons: {} }), writes());
    const rest = screen.getByRole('region', { name: 'Rest of the field' });
    expect(within(rest).getByText('Withdrew')).toBeTruthy();
    expect(within(rest).queryByText('No round yet')).toBeNull();
    const log = document.querySelector('.ch-qfs-adjust__log') as HTMLElement;
    expect(within(log).getByText('Wes Dale')).toBeTruthy();
    expect(log.querySelector('.ch-qf-why')).toBeNull();
  });
  it('Adjust a player opens the sheet while selection is open, and saves a WD with its reason', async () => {
    const user = userEvent.setup();
    const w = writes();
    draw(data({ candidates: [cand('ana', 'Ana Ortiz')] }), w);
    await user.click(screen.getByRole('button', { name: 'Adjust a player' }));
    const dialog = await screen.findByRole('dialog', { name: 'Adjust a player' });
    await user.click(within(dialog).getByRole('radio', { name: 'Withdrew' }));
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Family emergency');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(w.setEntryStatus).toHaveBeenCalledWith('q1', 'ana', 'withdrawn', 'Family emergency'));
  });
});

describe('F-06: exempt players when selecting starts (QUAL-C21)', () => {
  const open = { selectionState: 'scoring' as const, picks: 1, squad: 2 };
  const start = async (exemptNotPlaced?: number | null) => {
    const user = userEvent.setup();
    const w = writes();
    w.advance.mockResolvedValue(exemptNotPlaced === undefined ? { success: true } : { success: true, data: { exemptNotPlaced } });
    draw(data(open), w);
    await user.click(screen.getByRole('button', { name: 'Start selecting' }));
    const dialog = document.querySelector('[data-ch-code="CH-09503"]') as HTMLElement;
    await user.click(within(dialog).getByRole('button', { name: 'Start selecting' }));
    await screen.findByText(/Selecting is open/);
  };
  it('says how many got no pick', async () => {
    await start(2);
    expect(screen.getByText('2 exempt players have no place yet')).toBeTruthy();
  });
  it('says when it couldn’t give them their picks', async () => {
    await start(null);
    expect(screen.getByText('Check your exempt players')).toBeTruthy();
  });
  it('says nothing when every one has a pick', async () => {
    await start();
    expect(screen.queryByText(/exempt/i)).toBeNull();
  });
  it('one with no round can be picked from their row, and from the list', async () => {
    const user = userEvent.setup();
    const w = writes();
    const none = { rank: null, onScore: false, rounds: 0, toPar: null, total: null };
    draw(data({ picks: 1, squad: 2, candidates: [cand('ana', 'Ana Ortiz'), cand('eve', 'Eve Stone', { ...none, exempt: true }), cand('fay', 'Fay Reed', none)] }), w);
    const rest = screen.getByRole('region', { name: 'Rest of the field' });
    expect(within(rest).getByText('Exempt')).toBeTruthy();
    expect(within(rest).getAllByRole('button', { name: /^Pick/ })).toHaveLength(1);
    await user.click(within(rest).getByRole('button', { name: 'Pick Eve Stone' }));
    const radio = screen.getByRole('radio', { name: /Eve Stone/ });
    expect(radio).toBeChecked();
    expect(screen.queryByRole('radio', { name: /Fay Reed/ })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Reason' }), 'Won the conference');
    await user.click(screen.getByRole('button', { name: 'Save pick' }));
    await waitFor(() => expect(w.setPick).toHaveBeenCalledWith('q1', 'eve', 'Won the conference'));
  });
});

describe('Q-114: why a level player got the place (QUAL-C22)', () => {
  const tied = (o: Partial<ChQCandidate> = {}) =>
    data({ squad: 1, tie: { places: 1, chosen: 1 }, candidates: [cand('ana', 'Ana Ortiz', { tiedAtCut: true, ...o }), cand('bea', 'Bea Lund', { tiedAtCut: true, onScore: false })] });
  it('is asked, never required, and kept with the place', async () => {
    const user = userEvent.setup();
    const w = writes();
    draw(tied(), w);
    // Only the player given the place has one to explain.
    await user.click(screen.getByRole('button', { name: 'Add a reason for Ana Ortiz' }));
    const dialog = document.querySelector('[data-ch-code="CH-09507"]') as HTMLElement;
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Won the playoff');
    await user.click(within(dialog).getByRole('button', { name: 'Save reason' }));
    await waitFor(() => expect(w.chooseTie).toHaveBeenCalledWith('q1', 'ana', true, 'Won the playoff'));
    expect(await screen.findByText('Won the playoff')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Confirm squad' })).toBeEnabled();
  });
  it('shows the one already given, and it goes when the place is taken back', async () => {
    const user = userEvent.setup();
    const w = writes();
    draw(tied({ tieReason: 'Won the playoff' }), w);
    expect(screen.getByText('Won the playoff')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Take it back Ana Ortiz' }));
    await waitFor(() => expect(screen.queryByText('Won the playoff')).toBeNull());
    expect(w.chooseTie).toHaveBeenCalledWith('q1', 'ana', false);
  });
});

describe('the pick list shows each player’s form (QUAL-C23)', () => {
  const field = (o: Partial<ChQSelectionData> = {}, form?: ChQCandidate['form']) =>
    data({ picks: 1, squad: 2, candidates: [cand('ana', 'Ana Ortiz'), cand('bea', 'Bea Lund', { rank: 2, onScore: false, ...(form ? { form } : {}) })], ...o });
  const openList = async (d: ChQSelectionData) => {
    draw(d, writes());
    await userEvent.setup().click(screen.getByRole('button', { name: 'Choose a player' }));
  };
  it('recent rounds, the season’s average and this course', async () => {
    await openList(field({}, { last: [74, 71, 78], avg: 74.6, avgRounds: 9, courses: [{ name: 'Finley GC', avg: 75.5, rounds: 2 }] }));
    expect(screen.getByText('Last 3: 74, 71, 78 · Season average 74.6 · Finley GC: 75.5 over 2 rounds')).toBeTruthy();
  });
  it('says when it didn’t load', async () => {
    await openList(field({ formError: true }));
    expect(screen.getByText(/Recent rounds and averages didn’t load/)).toBeTruthy();
  });
});
