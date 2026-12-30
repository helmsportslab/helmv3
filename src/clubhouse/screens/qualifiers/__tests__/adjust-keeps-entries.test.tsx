/**
 * Adjust a player while the page re-reads behind it (30 Dec 2026): after a save the page refreshes in the background, and
 * the next correction may already be open. The form is set up when the sheet opens or the coach picks a player or round,
 * never by a new copy of the list, so a score can't land on another player.
 */
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import type { ChQCandidate, ChQSelectionData } from '../../../data/qualifiers';
import { ToastProvider } from '../../../ui/Toast';
import { AdjustSheet } from '../AdjustSheet';
import type { ChQRoundPar } from '../model';
import { QualifierSelection } from '../QualifierSelection';
import type { ChQSelectionWrites } from '../writes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers/q1/selection' }));
afterEach(cleanup);

const cand = (playerId: string, name: string, o: Partial<ChQCandidate> = {}): ChQCandidate => ({ playerId, name, rank: 1, toPar: 2, total: 146, rounds: 2, onScore: true, pick: null, selected: false, slots: [74, 72, null], ...o });
const ANA = cand('ana', 'Ana Ortiz');
const BEA = cand('bea', 'Bea Lund', { rank: 2, slots: [77, 79, null] });
const CAL = cand('cal', 'Cal Reed', { rank: 3, slots: [81, 82, null] });
/** What a re-read hands down: the same field, every object and array new. */
const copy = (list: ChQCandidate[]) => list.map((c) => ({ ...c, slots: c.slots && [...c.slots] }));
const pars = (second: number | null): ChQRoundPar[] => [
  { number: 1, par: 72, from: 'tee', course: 'Finley GC', teeName: 'Blue' },
  { number: 2, par: second, from: second == null ? null : 'rounds', course: null, teeName: null },
];

type Props = { open?: boolean; candidates?: ChQCandidate[]; pars?: ChQRoundPar[]; initial?: string | null; numRounds?: number };

function draw(first: Props = {}) {
  const user = userEvent.setup();
  const writes = { correct: vi.fn(async () => ({ success: true, data: { notified: true } })), setEntryStatus: vi.fn(async () => ({ success: true })) };
  let props: Props = { open: true, candidates: [ANA, BEA, CAL], initial: 'bea', numRounds: 3, ...first };
  const ui = () => (
    <ToastProvider>
      <AdjustSheet
        open={props.open!}
        qualifierId="q1"
        numRounds={props.numRounds!}
        candidates={props.candidates!}
        pars={props.pars}
        initial={props.initial!}
        writes={writes as unknown as ChQSelectionWrites}
        onClose={vi.fn()}
        onDone={vi.fn()}
      />
    </ToastProvider>
  );
  const view = render(ui());
  const sheet = () => screen.getByRole('dialog', { name: 'Adjust a player' });
  return {
    user,
    writes,
    sheet,
    field: (name: string) => within(sheet()).getByLabelText(name) as HTMLInputElement,
    /** The page hands the sheet new props. */
    reread: (next: Props) => {
      props = { ...props, ...next };
      view.rerender(ui());
    },
  };
}
type Drawn = ReturnType<typeof draw>;

/** Round 2 for the player the sheet is on, every field typed by hand. */
async function fillIn({ user, sheet, field }: Drawn) {
  await user.selectOptions(field('Round'), '2');
  await user.clear(field('Strokes'));
  await user.type(field('Strokes'), '75');
  await user.type(field('To par'), '4');
  await user.type(within(sheet()).getByLabelText('Note'), 'Card misread');
}
function expectKept({ field }: Drawn) {
  expect(field('Player').value).toBe('bea');
  expect(field('Round').value).toBe('2');
  expect(field('Strokes').value).toBe('75');
  expect(field('To par').value).toBe('4');
  expect(field('Note').value).toBe('Card misread');
}
async function expectSavesBea({ user, writes, sheet }: Drawn) {
  await user.click(within(sheet()).getByRole('button', { name: 'Save correction' }));
  await waitFor(() => expect(writes.correct).toHaveBeenCalledWith('q1', { playerId: 'bea', round: 2, total: 75, toPar: 4, note: 'Card misread' }));
}

describe('a re-read behind an open correction', () => {
  it.each<[string, ChQCandidate[]]>([
    ['a new copy of the list', copy([ANA, BEA, CAL])],
    ['the player’s rounds in a new array', [ANA, { ...BEA, slots: [...BEA.slots!] }, CAL]],
    ['a new score for the player', [ANA, { ...BEA, slots: [77, 80, null] }, CAL]],
    ['the player now out of the field', [ANA, { ...BEA, out: 'withdrawn' }, CAL]],
    ['the players in another order', copy([CAL, BEA, ANA])],
  ])('%s: the player and every entry stay, and Save sends that player', async (_, next) => {
    const d = draw();
    await fillIn(d);
    d.reread({ candidates: next });
    expectKept(d);
    await expectSavesBea(d);
  });

  it('keeps the player when the sheet was opened with none chosen', async () => {
    const d = draw({ initial: null });
    expect(d.field('Player').value).toBe('ana');
    await d.user.selectOptions(d.field('Player'), 'bea');
    await fillIn(d);
    d.reread({ candidates: copy([ANA, BEA, CAL]) });
    expectKept(d);
    await expectSavesBea(d);
  });

  it('keeps what changed and its reason, though the player’s status moved to the same thing', async () => {
    const d = draw();
    await d.user.click(within(d.sheet()).getByRole('radio', { name: 'Withdrew' }));
    await d.user.type(d.field('Reason'), 'Injured wrist');
    d.reread({ candidates: [ANA, { ...BEA, out: 'withdrawn' }, CAL] });
    expect(within(d.sheet()).getByRole('radio', { name: 'Withdrew' })).toBeChecked();
    expect(d.field('Reason').value).toBe('Injured wrist');
    await d.user.click(within(d.sheet()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(d.writes.setEntryStatus).toHaveBeenCalledWith('q1', 'bea', 'withdrawn', 'Injured wrist'));
  });

  it('keeps the typed to par when the round’s par becomes known', async () => {
    const d = draw({ pars: pars(null) });
    await fillIn(d);
    d.reread({ pars: pars(72) });
    expectKept(d);
    await expectSavesBea(d);
  });

  it('keeps the round when the qualifier is cut shorter', async () => {
    const d = draw();
    await fillIn(d);
    d.reread({ numRounds: 1 });
    expectKept(d);
  });
});

describe('the player leaves the list while their correction is open', () => {
  it('nobody else is chosen, Save sends nothing, and the sheet says why', async () => {
    const d = draw();
    await fillIn(d);
    d.reread({ candidates: copy([ANA, CAL]) });
    expectKept(d);
    const player = d.field('Player') as unknown as HTMLSelectElement;
    expect(player.selectedOptions[0]!.textContent).toBe('Bea Lund');
    const said = within(d.sheet()).getByText('Bea Lund is no longer in this qualifier. Choose another player.');
    expect(player.getAttribute('aria-describedby')).toContain(said.id);
    await d.user.click(within(d.sheet()).getByRole('button', { name: 'Save correction' }));
    expect(d.writes.correct).not.toHaveBeenCalled();
  });

  it('back on the list, the correction can be saved as it was', async () => {
    const d = draw();
    await fillIn(d);
    d.reread({ candidates: copy([ANA, CAL]) });
    d.reread({ candidates: copy([ANA, BEA, CAL]) });
    expect(within(d.sheet()).queryByText(/no longer in this qualifier/)).toBeNull();
    expectKept(d);
    await expectSavesBea(d);
  });

  it('choosing someone else starts from that player’s own score', async () => {
    const d = draw();
    await fillIn(d);
    d.reread({ candidates: copy([ANA, CAL]) });
    await d.user.selectOptions(d.field('Player'), 'cal');
    expect(d.field('Strokes').value).toBe('82');
    expect(d.field('To par').value).toBe('');
    expect(within(d.sheet()).queryByText(/no longer in this qualifier/)).toBeNull();
    expect(within(d.sheet()).queryByRole('option', { name: 'Bea Lund' })).toBeNull();
  });
});

describe('the form is set up', () => {
  it('clean when the sheet is closed and opened again for another player', async () => {
    const d = draw();
    await fillIn(d);
    d.reread({ open: false, initial: null });
    d.reread({ open: true, initial: 'cal' });
    expect(d.field('Player').value).toBe('cal');
    expect(d.field('Round').value).toBe('1');
    expect(d.field('Strokes').value).toBe('81');
    expect(d.field('To par').value).toBe('');
    expect(d.field('Note').value).toBe('');
  });

  it('clean when it is opened again for the same player', async () => {
    const d = draw();
    await fillIn(d);
    d.reread({ open: false, initial: null });
    d.reread({ open: true, initial: 'bea' });
    expect(d.field('Round').value).toBe('1');
    expect(d.field('Strokes').value).toBe('77');
    expect(d.field('Note').value).toBe('');
  });

  it('on Back in the field for a player who is out', () => {
    const d = draw({ candidates: [ANA, { ...BEA, out: 'disqualified' }, CAL] });
    expect(within(d.sheet()).getByRole('radio', { name: 'Back in the field' })).toBeChecked();
  });
});

it('in Manage selections, the page’s re-read leaves the correction open as it was', async () => {
  const user = userEvent.setup();
  const correct = vi.fn(async () => ({ success: true, data: { notified: true } }));
  const writes = { correct, setEntryStatus: vi.fn() } as unknown as ChQSelectionWrites;
  const page = (candidates: ChQCandidate[]) => {
    const data: ChQSelectionData = { id: 'q1', name: 'Fall qualifier', status: 'in_progress', selectionState: 'closed', squad: 1, picks: 0, candidates, numRounds: 3 };
    return (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <QualifierSelection data={data} writes={writes} />
          </div>
        </ToastProvider>
      </LazyMotion>
    );
  };
  const view = render(page([ANA, BEA, CAL]));
  await user.click(screen.getByRole('button', { name: 'Adjust a player' }));
  const sheet = await screen.findByRole('dialog', { name: 'Adjust a player' });
  const field = (name: string) => within(sheet).getByLabelText(name) as HTMLInputElement;
  await user.selectOptions(field('Player'), 'bea');
  await user.clear(field('Strokes'));
  await user.type(field('Strokes'), '75');
  await user.type(field('To par'), '3');
  await user.type(field('Note'), 'Card misread');
  view.rerender(page(copy([{ ...ANA, slots: [70, 72, null] }, BEA, CAL])));
  await user.click(within(sheet).getByRole('button', { name: 'Save correction' }));
  await waitFor(() => expect(correct).toHaveBeenCalledWith('q1', { playerId: 'bea', round: 1, total: 75, toPar: 3, note: 'Card misread' }));
});
