import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** RND-C18: correcting a hole of a posted round, the mark it keeps, and the coach's answer. */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn(), chSignal: vi.fn() }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));
const act = vi.hoisted(() => ({ load: vi.fn(), correct: vi.fn(), decide: vi.fn() }));
vi.mock('@/app/golf/actions/round-correction', () => ({ loadHoleForCorrection: act.load, correctPostedHole: act.correct, decideHoleCorrection: act.decide }));

import './dialog-polyfill';
import type { RoundCorrection } from '@/lib/golf/round-correction/types';
import type { ShotRecord } from '@/lib/types/golf';
import type { ChReviewTypeEdit, ChRoundReview } from '../data/round-review-shape';
import type { ChTeamRound, ChTeamRounds } from '../data/team-rounds-shape';
import { readWaitingCorrections, toWaitingCorrections, type ChWaitingCorrection } from '../data/waiting-corrections';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_COACH } from '../preview/fixtures-round-review';
import { previewTeamRounds } from '../preview/fixtures-team-rounds';
import { RoundReview } from '../screens/rounds/RoundReview';
import { RoundCorrections, shownCorrections } from '../screens/rounds/RoundCorrections';
import { TeamRounds } from '../screens/rounds/TeamRounds';
import { CrumbProvider } from '../shell/crumbs';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import { fakeServer, type ChFakeTables } from './supabase-fake';

const wrap = (node: React.ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              {node}
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );
const typeEdit = (viewer: 'player' | 'coach'): ChReviewTypeEdit => ({ viewer, current: { type: 'practice', qualifierId: null, roundNumber: null }, options: { qualifiers: [], takenSlots: {} } }) as unknown as ChReviewTypeEdit;
const show = (over: Partial<ChRoundReview> = {}, viewer: 'player' | 'coach' | null = 'player') =>
  wrap(<RoundReview review={{ ...(viewer === 'coach' ? PREVIEW_REVIEW_COACH : PREVIEW_REVIEW), correctable: true, ...over }} typeEdit={viewer && typeEdit(viewer)} />);

const shot = (over: Partial<ShotRecord>): ShotRecord => ({
  shotNumber: 1, shotType: 'approach', clubType: 'non_driver', lieBefore: 'fairway', distanceToHoleBefore: 150, distanceUnitBefore: 'yards',
  result: 'rough', distanceToHoleAfter: 20, distanceUnitAfter: 'yards', shotDistance: 130, isPenalty: false, ...over,
});
const shots = [
  shot({ shotType: 'tee', clubType: 'driver', lieBefore: 'tee', distanceToHoleBefore: 400, result: 'fairway', distanceToHoleAfter: 150, shotDistance: 250 }),
  shot({ shotNumber: 2 }),
  shot({ shotNumber: 3, shotType: 'around_green', lieBefore: 'rough', distanceToHoleBefore: 20, result: 'green', distanceToHoleAfter: 6, distanceUnitAfter: 'feet', shotDistance: 18 }),
  shot({ shotNumber: 4, shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 6, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 2 }),
];
const SEEN = { shotIds: ['a1', 'a2', 'a3', 'a4'], corrections: 0 };
const change = (over: Partial<RoundCorrection> = {}): RoundCorrection => ({ id: 'c1', holeNumber: 7, status: 'waiting', scoreBefore: 5, scoreAfter: 6, askedAt: '2026-12-20T10:00:00Z', decidedAt: null, ...over });

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const coded = (code: string) => document.querySelector(`[data-ch-code="${code}"]`);
/** Open the sheet and put a missed water penalty on a shot, the approach unless told: a 4 becomes a 5. */
async function addWater(on = /Shot 2/) {
  fireEvent.click(button('Correct this hole'));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Add a missed penalty' })).toBeTruthy());
  expect(coded('CH-11525')).not.toBeNull();
  fireEvent.click(button('Add a missed penalty'));
  expect(coded('CH-11526')).not.toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: /Water hazard/ }));
  fireEvent.click(screen.getByRole('radio', { name: on }));
  fireEvent.click(button('Add penalty'));
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  router.refresh.mockReset();
  act.load.mockReset().mockResolvedValue({ success: true, hole: { number: 1, par: 4, yardage: 400, score: 4, shots, seen: SEEN } });
  act.correct.mockReset().mockResolvedValue({ success: true, status: 'applied', scoreBefore: 4, scoreAfter: 5 });
  act.decide.mockReset().mockResolvedValue({ success: true, status: 'applied' });
});
afterEach(cleanup);

describe('Correct this hole', () => {
  it('is only on the player’s own round, on a hole with shots', () => {
    const own = show();
    expect(button('Correct this hole')).toBeTruthy();
    own.unmount();
    const coach = show({}, 'coach');
    expect(screen.queryByRole('button', { name: 'Correct this hole' })).toBeNull();
    coach.unmount();
    const noShots = show({ holes: PREVIEW_REVIEW.holes.map((h) => ({ ...h, shots: [] })) });
    expect(screen.queryByRole('button', { name: 'Correct this hole' })).toBeNull();
    noShots.unmount();
    // Until the database table is live there is nowhere to save one.
    show({ correctable: undefined });
    expect(screen.queryByRole('button', { name: 'Correct this hole' })).toBeNull();
  });

  it('never drops a stroke that was posted without its shot: says so, and saves once it is on the list', async () => {
    act.load.mockResolvedValue({ success: true, hole: { number: 1, par: 4, yardage: 400, score: 6, shots, seen: SEEN } });
    show();
    fireEvent.click(button('Correct this hole'));
    await waitFor(() => expect(coded('CH-11947')?.textContent).toBe('You posted 6 on this hole, but only 4 strokes are on this list. Add the missing 2 before you save.'));
    await addWater();
    expect(coded('CH-11947')?.textContent).toBe('You posted 6 on this hole, but only 5 strokes are on this list. Add the missing one before you save.');
    expect(button('Save correction').disabled).toBe(true);
    await addWater(/Shot 1/);
    expect(coded('CH-11947')).toBeNull();
    expect(screen.getByText(/Score on this hole/).textContent).toBe('Score on this hole: 6 to 6');
    expect(button('Save correction').disabled).toBe(false);
  });

  it('shows the posted score as what the hole was, when more shots are saved than were counted', async () => {
    act.load.mockResolvedValue({ success: true, hole: { number: 1, par: 4, yardage: 400, score: 3, shots, seen: SEEN } });
    show();
    await addWater();
    expect(coded('CH-11947')).toBeNull();
    expect(screen.getByText(/Score on this hole/).textContent).toBe('Score on this hole: 3 to 5');
  });

  it('adds a missed penalty, shows the score it makes, and saves the hole', async () => {
    show();
    await addWater();
    await waitFor(() => expect(screen.getByText(/Score on this hole/).textContent).toBe('Score on this hole: 4 to 5'));
    fireEvent.click(button('Save correction'));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    const sent = act.correct.mock.calls[0]![0] as { roundId: string; holeNumber: number; shots: ShotRecord[] };
    expect(sent).toMatchObject({ roundId: PREVIEW_REVIEW.id, holeNumber: 1, seen: SEEN });
    expect(sent.shots.map((s) => s.result)).toEqual(['fairway', 'rough', 'penalty', 'green', 'hole']);
    expect(screen.getByText('Hole 1 corrected')).toBeTruthy();
  });

  it('is one sheet from the press to the save: the hole arrives inside it, and it closes with what it held', async () => {
    show();
    fireEvent.click(button('Correct this hole'));
    const sheet = coded('CH-11415')!.closest('dialog')!;
    expect(sheet.open).toBe(true);
    await waitFor(() => expect(within(sheet).getByRole('button', { name: 'Add a missed penalty' })).toBeTruthy());
    expect(sheet.isConnected && sheet.open).toBe(true);
    await addWater();
    fireEvent.click(button('Save correction'));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    // The same sheet drops; it is not taken off the page, and it does not fall back to its loading look on the way.
    expect(sheet.isConnected).toBe(true);
    expect(coded('CH-11415')).toBeNull();
  });

  it('has nothing to save until something changed, and puts it back as posted', async () => {
    show();
    fireEvent.click(button('Correct this hole'));
    const [asked] = act.load.mock.calls[0]! as [{ holeNumber: number }];
    expect(coded('CH-11415')?.getAttribute('aria-label')).toBe(`Loading hole ${asked.holeNumber}`);
    await waitFor(() => expect(coded('CH-11415')).toBeNull());
    expect(button('Save correction').disabled).toBe(true);
    fireEvent.click(button('Cancel'));
    await addWater();
    expect(button('Save correction').disabled).toBe(false);
    fireEvent.click(button('Put it back as posted'));
    expect(button('Save correction').disabled).toBe(true);
    expect(act.load).toHaveBeenCalledTimes(1);
  });

  it('changes a posted shot in the sheet the player tracked it with, and writes nothing until Save', async () => {
    show();
    fireEvent.click(button('Correct this hole'));
    await waitFor(() => expect(button(/^Change shot 4/)).toBeTruthy());
    fireEvent.click(button(/^Change shot 2/));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-11505"]')).not.toBeNull());
    expect(act.correct).not.toHaveBeenCalled();
  });

  it('sends an event round to the coach, and says so', async () => {
    act.correct.mockResolvedValue({ success: true, status: 'waiting', scoreBefore: 4, scoreAfter: 5 });
    show({ correctionWaits: true });
    await addWater();
    expect(screen.getByText(/your coach/i)).toBeTruthy();
    fireEvent.click(button('Send to coach'));
    await waitFor(() => expect(screen.getByText('Hole 1 sent to your coach')).toBeTruthy());
  });

  it('says it went to the coach when the round became an event round meanwhile', async () => {
    act.correct.mockResolvedValue({ success: true, status: 'waiting', scoreBefore: 4, scoreAfter: 5 });
    show();
    await addWater();
    fireEvent.click(button('Save correction'));
    await waitFor(() => expect(screen.getByText('Hole 1 sent to your coach')).toBeTruthy());
  });

  it('keeps the changes and says why when the save is refused', async () => {
    act.correct.mockResolvedValue({ success: false, error: 'Correcting a posted round is not available yet' });
    show();
    await addWater();
    fireEvent.click(button('Save correction'));
    await waitFor(() => expect(screen.getByText('Couldn’t correct the hole')).toBeTruthy());
    expect(screen.getByText(/not available yet/)).toBeTruthy();
    expect(coded('CH-11024')).not.toBeNull();
    expect(button('Save correction').disabled).toBe(false);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('won’t save over a newer correction: says so, and opens the newest version', async () => {
    act.correct.mockResolvedValue({ success: false, changed: true, error: 'This hole was changed somewhere else after you opened it. Open the newest version to correct it' });
    show();
    await addWater();
    expect(coded('CH-11949')).toBeNull();
    fireEvent.click(button('Save correction'));
    await waitFor(() => expect(coded('CH-11949')?.textContent).toBe('This hole was changed somewhere else after you opened it. Open the newest version and make your change again.'));
    // The same shots can't be sent again, from the sheet or from the message.
    expect(screen.queryByRole('button', { name: 'Save correction' })).toBeNull();
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
    act.load.mockResolvedValue({ success: true, hole: { number: 1, par: 4, yardage: 400, score: 5, shots, seen: { shotIds: ['b1'], corrections: 1 } } });
    fireEvent.click(button('Open the newest'));
    await waitFor(() => expect(button('Save correction').disabled).toBe(true));
    expect(coded('CH-11949')).toBeNull();
    expect(act.load).toHaveBeenCalledTimes(2);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('says a hole didn’t load, and tries again', async () => {
    act.load.mockRejectedValueOnce(new Error('offline'));
    show();
    fireEvent.click(button('Correct this hole'));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-11225"]')).not.toBeNull());
    fireEvent.click(within(document.querySelector<HTMLElement>('[data-ch-code="CH-11225"]')!).getByRole('button'));
    await waitFor(() => expect(button(/^Change shot 1/)).toBeTruthy());
    // The key pressed is gone, so the title has the focus, not the page behind.
    expect(document.activeElement?.textContent).toMatch(/^Correct hole/);
  });

  it('gives focus back to its key after a save that went through the penalty sheet', async () => {
    show();
    button('Correct this hole').focus();
    await addWater();
    fireEvent.click(button('Save correction'));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(button('Correct this hole')));
  });
});

describe('the mark on the round', () => {
  it('says what the hole was, for both people', () => {
    show({ corrections: [change({ status: 'applied' })] }, 'coach');
    const card = document.querySelector('[data-ch-code="CH-11945"]')!;
    expect(card.textContent).toContain('Hole 7');
    expect(card.textContent).toContain('5 changed to 6');
    expect(within(card as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('gives the coach a yes and a no', async () => {
    show({ corrections: [change()] }, 'coach');
    fireEvent.click(button('Change to 6 on hole 7'));
    await waitFor(() => expect(act.decide).toHaveBeenCalledExactlyOnceWith({ correctionId: 'c1', approve: true }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('puts an answered change where it belongs at once, without waiting for the page', async () => {
    show({ corrections: [change()] }, 'coach');
    fireEvent.click(button('Change to 6 on hole 7'));
    await waitFor(() => expect(screen.getByText('Corrected after posting')).toBeTruthy());
    await waitFor(() => expect(screen.queryByText('Hole 7, 5 to 6?')).toBeNull());
    expect(coded('CH-11945')!.textContent).toContain('5 changed to 6');
  });

  it('holds the answer on its card when the save brings the new page back with it', async () => {
    let answer!: (r: object) => void;
    act.decide.mockReturnValue(new Promise((done) => (answer = done)));
    const page = (status: RoundCorrection['status']) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <RoundCorrections corrections={[change({ status })]} viewer="coach" />
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(page('waiting'));
    fireEvent.click(button('Change to 6 on hole 7'));
    rerender(page('applied'));
    expect(screen.getByText('Hole 7, 5 to 6?')).toBeTruthy();
    answer({ success: true, status: 'applied' });
    await waitFor(() => expect(screen.getByText('5 changed to 6')).toBeTruthy());
    expect(screen.getByText('Hole 7, 5 to 6?')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Corrected after posting')).toBeTruthy());
    await waitFor(() => expect(screen.queryByText('Hole 7, 5 to 6?')).toBeNull());
  });

  it('a request taken back leaves the page, with no key still saying Saving', async () => {
    show({ corrections: [change()] });
    fireEvent.click(button('Take back the change to hole 7'));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    await waitFor(() => expect(coded('CH-11945')).toBeNull());
  });

  it('sends the coach’s no', async () => {
    show({ corrections: [change()] }, 'coach');
    fireEvent.click(button('Keep 5 on hole 7'));
    await waitFor(() => expect(act.decide).toHaveBeenCalledExactlyOnceWith({ correctionId: 'c1', approve: false }));
    // Its own refresh, so a late one never lands in the next test.
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('takes one answer: once it is in, neither key sends another', async () => {
    show({ corrections: [change()] }, 'coach');
    fireEvent.click(button('Change to 6 on hole 7'));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    fireEvent.click(button('Keep 5 on hole 7'));
    fireEvent.click(button('Change to 6 on hole 7'));
    expect(act.decide).toHaveBeenCalledTimes(1);
  });

  // W37: a former player's round. Nobody here can answer, so the card says so and offers nothing.
  it('says a request waits, with no keys, to a viewer who can’t answer', () => {
    render(<RoundCorrections corrections={[change()]} viewer={null} />);
    const card = document.querySelector<HTMLElement>('[data-ch-code="CH-11945"]')!;
    expect(card.textContent).toContain('Waiting for a coach’s answer');
    expect(within(card).queryByRole('button')).toBeNull();
  });

  it('asks for each waiting change on its own card, newest first, over one card of answered ones', () => {
    show({ corrections: [change({ id: 'a', holeNumber: 2, status: 'applied' }), change({ id: 'b', holeNumber: 9 }), change({ id: 'c' })] }, 'coach');
    const cards = [...document.querySelectorAll('[data-ch-code="CH-11945"]')].map((c) => c.textContent!);
    expect(cards).toHaveLength(3);
    expect(cards[0]).toContain('Hole 7, 5 to 6?');
    expect(cards[1]).toContain('Hole 9, 5 to 6?');
    expect(cards[2]).toContain('Corrected after posting');
  });

  it('lets the player take a waiting one back, never approve it', async () => {
    show({ corrections: [change()] });
    expect(screen.queryByRole('button', { name: /^Change to 6/ })).toBeNull();
    fireEvent.click(button('Take back the change to hole 7'));
    await waitFor(() => expect(act.decide).toHaveBeenCalledExactlyOnceWith({ correctionId: 'c1', approve: false }));
    // Its own refresh, so a late one never lands in the next test.
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('says why an answer didn’t save', async () => {
    act.decide.mockResolvedValue({ success: false, error: 'The player took this correction back' });
    show({ corrections: [change()] }, 'coach');
    fireEvent.click(button('Change to 6 on hole 7'));
    await waitFor(() => expect(coded('CH-11025')).not.toBeNull());
    expect(screen.getByText('Couldn’t save your answer')).toBeTruthy();
    expect(screen.getByText(/took this correction back/)).toBeTruthy();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('drops a withdrawn one, and an old no once the hole was asked about again', () => {
    const list = [change({ id: 'a', status: 'declined' }), change({ id: 'b', status: 'withdrawn' }), change({ id: 'c' }), change({ id: 'd', holeNumber: 9, status: 'declined' })];
    expect(shownCorrections(list).map((c) => c.id)).toEqual(['c', 'd']);
    // Taken back after the no: the no is still the coach's last word.
    expect(shownCorrections(list.slice(0, 2)).map((c) => c.id)).toEqual(['a']);
    show({ corrections: [change({ status: 'withdrawn' })] });
    expect(document.querySelector('[data-ch-code="CH-11945"]')).toBeNull();
  });
});

describe('Corrections waiting for you', () => {
  const loaded = previewTeamRounds('loaded');
  const round = loaded.rounds.list[0]!;
  const waiting = (id: string, over: Partial<ChWaitingCorrection> = {}): ChWaitingCorrection => ({ id, roundId: round.id, playerId: round.playerId, player: round.player, date: round.date, course: 'Pines', hole: 7, scoreBefore: 5, scoreAfter: 6, ...over });
  const team = (over: Partial<ChTeamRounds>) => wrap(<TeamRounds data={{ ...loaded, ...over }} teamId="t1" />);

  it('lists who asked for what, five at first, each opening its round', () => {
    team({ corrections: Array.from({ length: 6 }, (_, i) => waiting(`c${i}`, { hole: i + 1 })) });
    const list = screen.getByRole('list', { name: 'Corrections waiting for you, 6 holes' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(within(list).getAllByRole('link')[0]!.getAttribute('href')).toContain(round.id);
    expect(list.textContent).toContain('Hole 1, Pines');
    expect(list.textContent).toContain('5 to 6');
    fireEvent.click(button('Show all 6'));
    expect(within(screen.getByRole('list', { name: 'Corrections waiting for you, 6 holes, the rest' })).getAllByRole('listitem')).toHaveLength(1);
  });

  it('is not there when nothing waits, and says a failed read', () => {
    const none = team({ corrections: [] });
    expect(screen.queryByText('Corrections waiting for you')).toBeNull();
    none.unmount();
    team({ corrections: null });
    expect(document.querySelector('[data-ch-code="CH-11226"]')).not.toBeNull();
  });

  it('names a row by its round, and leaves out a player who left', () => {
    const row = { id: 'c1', round_id: round.id, hole_number: 7, status: 'waiting', score_before: 5, score_after: 6, created_at: '2026-12-20T10:00:00Z', decided_at: null };
    expect(toWaitingCorrections([row, { ...row, id: 'c2', round_id: 'gone' }], loaded.rounds.list)).toEqual([waiting('c1', { course: round.course })]);
    expect(toWaitingCorrections([row], [{ ...round, former: true } as ChTeamRound])).toEqual([]);
  });

  it('reads a missing table as none, and any other failure as a failure', async () => {
    const read = async (error: { message: string; code: string }) => {
      const current: ChFakeTables = { golf_round_corrections: { error } };
      return readWaitingCorrections(await fakeServer({ current }).createClient(), 't1');
    };
    expect(await read({ message: 'no table', code: 'PGRST205' })).toEqual({ data: [], error: null });
    expect((await read({ message: 'down', code: '57014' })).error).toMatchObject({ code: '57014' });
  });
});
