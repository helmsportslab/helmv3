import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_SETUP_COURSES, PREVIEW_SETUP_QUALIFIERS, PREVIEW_SETUP_TEES, PREVIEW_SETUP_TODAY, previewTeeHoles } from '../preview/fixtures-setup';
import { ToastProvider } from '../ui/Toast';
import { RoundSetup } from '../screens/rounds/setup/RoundSetup';
import { readSetupQualifiers } from '../screens/rounds/entry/setup-qualifiers';
import { offersFor, planWords, roundFor } from '../screens/rounds/setup/qualifier-rounds';
import type { ChSetupForm, ChSetupPick, ChSetupPorts, ChSetupQualifier } from '../screens/rounds/setup/shape';
import './dialog-polyfill';

/**
 * qualifiers-07, 13 and 14: the coach can set a course and tees for each round, and a player who missed a day is still
 * owed that round. Setup said "round 1" for whatever they played next; it now counts the round set for where they are.
 */
afterEach(cleanup);
const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });
const tee = (id: string, name: string) => ({ id, name, color: null, rating: 72.1, slope: 133, yards: 6800 });

/** Round 2 is in; rounds 1 (Finley, Blue) and 3 (Finley, White) are still to play. */
const OWED: ChSetupQualifier = {
  ...PREVIEW_SETUP_QUALIFIERS[0]!,
  nextRound: 1,
  openRounds: [1, 3],
  completed: 1,
  plans: [
    { round: 1, courseId: 'finley', courseName: 'Finley GC', tee: tee('finley-blue', 'Blue') },
    { round: 2, courseId: 'pinehurst8', courseName: 'Pinehurst No. 8', tee: null },
    { round: 3, courseId: 'finley', courseName: 'Finley GC', tee: tee('finley-white', 'White') },
  ],
};
const at = (over: Partial<ChSetupPick>): ChSetupPick => ({
  courseId: 'finley',
  courseName: 'Finley GC',
  place: null,
  savedId: null,
  teeId: 'finley-blue',
  teeName: 'Blue',
  teeColor: null,
  rating: null,
  slope: null,
  yards: null,
  ...over,
});

describe('roundFor', () => {
  it('is the first open round set at the picked course and tees, then at the course, then the next', () => {
    expect(roundFor(OWED, at({}))).toBe(1);
    expect(roundFor(OWED, at({ teeId: 'finley-white', teeName: 'White' }))).toBe(3);
    expect(roundFor(OWED, at({ teeId: 'finley-gold', teeName: 'Gold' }))).toBe(1);
    // Round 2 is already in, so a pick at its course is simply the next round.
    expect(roundFor(OWED, at({ courseId: 'pinehurst8', courseName: 'Pinehurst No. 8' }))).toBe(1);
    expect(roundFor(OWED, null)).toBe(1);
  });

  it('knows a course and tee typed in by hand by their names', () => {
    expect(roundFor(OWED, at({ courseId: null, courseName: 'finley gc', teeId: null, teeName: 'white' }))).toBe(3);
  });

  it('is null when no round is open', () => {
    expect(roundFor({ ...OWED, nextRound: null, openRounds: undefined }, at({}))).toBeNull();
  });

  it('names a plan without saying tees twice', () => {
    expect(planWords(OWED.plans![0]!)).toBe('Finley GC, Blue tees');
    expect(planWords({ ...OWED.plans![0]!, tee: tee('x', 'Blue Tees') })).toBe('Finley GC, Blue Tees');
    expect(planWords(OWED.plans![1]!)).toBe('Pinehurst No. 8');
  });
});

function setup(qualifiers: ChSetupQualifier[]) {
  const start = vi.fn((_form: ChSetupForm) => ok({ roundId: 'r-1' }));
  const ports: ChSetupPorts = {
    listCourses: vi.fn(() => ok(PREVIEW_SETUP_COURSES)),
    listTees: vi.fn((id: string) => ok(PREVIEW_SETUP_TEES[id] ?? [])),
    teeHoles: vi.fn((id: string) => ok(previewTeeHoles(id))),
    start,
  };
  render(
    <ToastProvider>
      <RoundSetup ports={ports} qualifiers={qualifiers} today={PREVIEW_SETUP_TODAY} backHref="/golf/dashboard/rounds" onStarted={vi.fn()} />
    </ToastProvider>,
  );
  return { start, user: userEvent.setup() };
}
type User = ReturnType<typeof userEvent.setup>;
async function pickFinley(user: User, tees: 'Blue' | 'White', from: 'Browse courses' | 'Change course' = 'Browse courses') {
  await user.click(screen.getByRole('button', { name: from }));
  await user.click(await within(document.querySelector('[data-ch-code="CH-11510"]')!).findByRole('button', { name: /^Finley GC/ }));
  await user.click(await screen.findByRole('button', { name: new RegExp(`Play the ${tees} tees`) }));
  await waitFor(() => expect(screen.getByRole('region', { name: 'Scorecard' })).toBeInTheDocument());
}
async function chooseRound(user: User, name: RegExp) {
  const select = screen.getByRole('combobox', { name: 'Qualifier round' });
  await user.selectOptions(select, within(select).getByRole('option', { name }));
}
const started = async (user: User, start: ReturnType<typeof setup>['start']) => {
  await user.click(screen.getByRole('button', { name: /Start round/ }));
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  return start.mock.calls[0]![0];
};
const counts = (n: number) => screen.getByText(`This counts as round ${n} of 3 in Fall qualifier 2.`);

describe('New round with a course set for each qualifier round', () => {
  it('picking the course and tees set for round 3 makes it round 3, though round 1 is still to play', async () => {
    const { start, user } = setup([OWED]);
    await pickFinley(user, 'White');
    expect(counts(3)).toBeInTheDocument();
    expect(document.querySelector('[data-ch-code="CH-11111"]')).toBeNull();
    expect(await started(user, start)).toMatchObject({ type: 'qualifier', qualifierRound: 3, pick: { teeId: 'finley-white' } });
  });

  it('changing the tees moves the round with them', async () => {
    const { user } = setup([OWED]);
    await pickFinley(user, 'White');
    await pickFinley(user, 'Blue', 'Change course');
    expect(counts(1)).toBeInTheDocument();
  });

  it('choosing another round brings its course and tees with it', async () => {
    const { start, user } = setup([OWED]);
    await pickFinley(user, 'White');
    await chooseRound(user, /^Round 1 · Finley GC, Blue tees/);
    await waitFor(() => expect(counts(1)).toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: /Start round/ })).toBeEnabled());
    expect(await started(user, start)).toMatchObject({ qualifierRound: 1, pick: { teeId: 'finley-blue' } });
  });

  it('somewhere other than the course set is said, not blocked, and a round the player chose stays chosen', async () => {
    const { start, user } = setup([{ ...OWED, plans: [OWED.plans![0]!, OWED.plans![1]!, { ...OWED.plans![1]!, round: 3 }] }]);
    await pickFinley(user, 'Blue');
    await chooseRound(user, /^Round 3 · Pinehurst No\. 8/);
    expect(counts(3)).toBeInTheDocument();
    const note = screen.getByText('Round 3 is set for Pinehurst No. 8. Check with your coach before you start it here.');
    expect(note).toHaveAttribute('role', 'status');
    expect(note).toHaveAttribute('data-ch-code', 'CH-11111');
    await pickFinley(user, 'White', 'Change course');
    expect(counts(3)).toBeInTheDocument();
    expect(await started(user, start)).toMatchObject({ qualifierRound: 3, pick: { teeId: 'finley-white' } });
  });

  it('one round to play: no choice of round is offered', async () => {
    const { user } = setup(PREVIEW_SETUP_QUALIFIERS);
    await pickFinley(user, 'Blue');
    expect(counts(3)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Qualifier round' })).toBeNull();
  });
});

/** qualifiers-40: setup offered only the first open qualifier, so a player in two could not see the other. */
describe('more than one open qualifier', () => {
  const plan = (courseId: string, courseName: string, teeSet: ReturnType<typeof tee> | null = null) => [{ round: 1, courseId, courseName, tee: teeSet }];
  const base = { courseId: null, courseName: null, teeId: null, teeName: null, nextRound: 1, rounds: 2, completed: 0, blocked: null };
  const PINES: ChSetupQualifier = { ...base, id: 'q-pines', name: 'Pines qualifier', startDate: '2026-10-20', endDate: '2026-10-22', plans: plan('pinehurst8', 'Pinehurst No. 8') };
  const HOME: ChSetupQualifier = { ...base, id: 'q-home', name: 'Home qualifier', startDate: '2026-10-13', endDate: '2026-10-15', plans: plan('finley', 'Finley GC') };
  const SHUT: ChSetupQualifier = { ...base, id: 'q-shut', name: 'Shut qualifier', nextRound: null, blocked: 'No round is open to you right now.' };
  const names = (qs: ChSetupQualifier[]) => qs.map((q) => q.id);

  it('puts the one set for the picked course first, then the one whose days hold the round, then the list’s order', () => {
    expect(names(offersFor([PINES, SHUT, HOME], null, '2026-10-14'))).toEqual(['q-home', 'q-pines']);
    expect(names(offersFor([PINES, HOME], null, '2026-10-21'))).toEqual(['q-pines', 'q-home']);
    // Neither is on that day: as listed.
    expect(names(offersFor([PINES, HOME], null, '2026-11-01'))).toEqual(['q-pines', 'q-home']);
    // The course being played says more than the day.
    expect(names(offersFor([HOME, PINES], at({ courseId: 'pinehurst8', courseName: 'Pinehurst No. 8' }), '2026-10-14'))).toEqual(['q-pines', 'q-home']);
    // At one course, the tees decide.
    const white = { ...PINES, plans: plan('finley', 'Finley GC', tee('finley-white', 'White')) };
    const blue = { ...HOME, plans: plan('finley', 'Finley GC', tee('finley-blue', 'Blue')) };
    expect(names(offersFor([blue, white], at({ teeId: 'finley-white', teeName: 'White' }), '2026-10-14'))).toEqual(['q-pines', 'q-home']);
  });

  it('without an end the days run on from the start, and without days it is never the one on today', () => {
    expect(names(offersFor([PINES, { ...HOME, endDate: null }], null, '2026-10-19'))).toEqual(['q-home', 'q-pines']);
    expect(names(offersFor([{ ...PINES, startDate: undefined, endDate: undefined }, HOME], null, '2026-10-14'))).toEqual(['q-home', 'q-pines']);
  });

  it('the list read brings each qualifier’s days', async () => {
    const row = (id: string, startDate: string, endDate: string | null) => ({ id, name: id, status: 'in_progress', numRounds: 2, roundsCompleted: 0, courseName: null, startDate, endDate });
    const read = await readSetupQualifiers({
      list: async () => ({ success: true, data: [row('q-later', '2026-10-20', '2026-10-22'), row('q-now', '2026-10-13', null)] }),
      next: async () => ({ success: true, data: { nextRoundNumber: 1, availableRounds: [1, 2] } }),
      report: () => {},
    });
    expect(names(offersFor(read!, null, '2026-10-14'))).toEqual(['q-now', 'q-later']);
  });

  it('offers every open one, today’s first, and each can be played', async () => {
    const { start, user } = setup([PINES, SHUT, HOME]);
    const offers = within(screen.getByRole('group', { name: 'Open qualifiers' })).getAllByRole('button');
    expect(offers.map((b) => b.querySelector('b')!.textContent)).toEqual(['Home qualifier', 'Pines qualifier']);
    await user.click(screen.getByRole('button', { name: /Pines qualifier/ }));
    expect(screen.queryByRole('group', { name: 'Open qualifiers' })).toBeNull();
    expect(screen.getByText('This counts as round 1 of 2 in Pines qualifier.')).toBeInTheDocument();
    await pickFinley(user, 'White');
    expect(await started(user, start)).toMatchObject({ type: 'qualifier', qualifierId: 'q-pines', qualifierRound: 1 });
  });

  it('one open qualifier is offered by itself, with no list around it', () => {
    setup([HOME, SHUT]);
    expect(screen.getByRole('button', { name: /Home qualifier/ })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Open qualifiers' })).toBeNull();
  });
});
