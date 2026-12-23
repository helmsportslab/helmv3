import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrillResult, ScoredDrill } from '@/lib/golf/practice-scores';

/** PRAC-C15: a drill's score is entered at the drill, on the plan and on the stop on now, never in a card under every stop. */
const record = vi.fn();
// The phone's page: a computer's plan has its own design (player-plan-desk.test.tsx).
vi.mock('../../../lib/use-phone', async (real) => ({ ...(await real<object>()), useChPhone: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/practice' }));
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: (...a: unknown[]) => record(...a), clearDrillScore: vi.fn(), setDrillScoreFormat: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ recordPracticePlanOpen: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));

import { PlayerPractice, type PlayerStop } from '../../coachhelm/plan/player/PlayerPractice';
import { PlayerPracticeHome } from '../PlayerPracticeHome';

const PUTT: ScoredDrill = { blockId: 'b1', drillId: 'd1', name: 'Six-footers', format: { type: 'makes', attempts: 10 }, outcomes: [] };
const CHIP: ScoredDrill = { blockId: 'b2', drillId: 'd2', name: 'Up and down', format: { type: 'makes', attempts: 5 }, outcomes: [] };
const LAG: ScoredDrill = { blockId: 'b3', drillId: 'd3', name: 'Lag putting', format: { type: 'points' }, outcomes: [{ label: 'Holed', points: 3 }] };
const result = (d: ScoredDrill, value: number, over: Partial<DrillResult> = {}): DrillResult => ({ id: `${d.drillId}-${value}`, planId: 'older', blockId: d.blockId, drillId: d.drillId, playerId: 'me', format: d.format.type, value, attempts: d.format.type === 'makes' ? d.format.attempts : null, enteredAt: '2026-12-01T20:00:00.000Z', ...over });
const stop = (time: string, over: Partial<PlayerStop> = {}): PlayerStop => ({ time, place: `Place ${time}`, line: '', ...over });
const STOPS = [stop('2:00'), stop('2:30', { blockId: 'b1', drillId: 'd1', drill: { name: 'Six-footers', goal: null } }), stop('3:00', { blockId: 'b2', drillId: 'd2', drill: { name: 'Up and down', goal: null } })];
const data = { context: 'Thursday', title: 'Thursday practice', when: '2:00 to 4:00', focus: '', group: null, stops: STOPS, documents: null, planHref: null };
const scoring = (drills: ScoredDrill[], results: DrillResult[] = [], opens: { at: number; time: string; now: number } | null = null) => ({ planId: 'plan', playerId: 'me', drills, results, opens });
const field = (name: string) => screen.getByRole('textbox', { name: `Your score for ${name}` }) as HTMLInputElement;

beforeEach(() => record.mockReset().mockResolvedValue({ success: true, id: 'new' }));

describe('the plan page', () => {
  it('a scored stop holds its own field, and there is no score card under the stops', async () => {
    const { container } = render(<PlayerPractice data={data} everyone={null} scoring={scoring([PUTT, CHIP])} />);
    const [warm, putt, chip] = [...container.querySelectorAll<HTMLElement>('.stop')];
    expect(within(warm!).queryByRole('textbox')).toBeNull();
    expect(within(putt!).getByRole('textbox', { name: 'Your score for Six-footers' })).toBeTruthy();
    expect(within(chip!).getByRole('textbox', { name: 'Your score for Up and down' })).toBeTruthy();
    expect(container.querySelector('[data-ch="player-scores"]')).toBeNull();
    expect(screen.getAllByText('Only you and your coaches see your scores.')).toHaveLength(1);
    fireEvent.change(field('Up and down'), { target: { value: '4' } });
    fireEvent.click(within(chip!).getByRole('button', { name: /^Save( |$)/ }));
    await waitFor(() => expect(record).toHaveBeenCalledWith({ planId: 'plan', blockId: 'b2', drillId: 'd2', playerId: 'me', value: 4 }));
  });
  it('two stops at the same time and place both draw, and a block with no group for this player offers no score (EAR-C60, PRAC-C47)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const twin = { ...data, stops: [stop('2:00'), stop('2:00'), stop('2:30', { place: 'You’re not in a group yet. Ask your coach.', blockId: 'b1' })] };
    const { container } = render(<PlayerPractice data={twin} everyone={null} scoring={scoring([PUTT])} />);
    expect(container.querySelectorAll('.stop')).toHaveLength(3);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/same key/);
    errors.mockRestore();
  });
  it('the keys count on from the last score, and nothing is saved until Save', () => {
    render(<PlayerPractice data={data} everyone={null} scoring={scoring([PUTT], [result(PUTT, 7)])} />);
    expect(field('Six-footers').value).toBe('');
    expect(field('Six-footers').placeholder).toBe('7');
    expect((screen.getByRole('button', { name: /^Save( |$)/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'One more' }));
    expect(field('Six-footers').value).toBe('8');
    expect(record).not.toHaveBeenCalled();
  });
  it('a last score under other scoring, or on a drill counted up from its points, starts from nothing', () => {
    render(<PlayerPractice data={{ ...data, stops: [...STOPS, stop('3:30', { blockId: 'b3', drillId: 'd3' })] }} everyone={null} scoring={scoring([PUTT, LAG], [result(PUTT, 7, { attempts: 20 }), result(LAG, 14)])} />);
    expect(field('Six-footers').placeholder).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Holed +3' }));
    expect(field('Lag putting').value).toBe('3');
  });
  it('before practice the stop says what is scored, with the time once and nothing to type in', () => {
    const now = Date.now();
    const { container } = render(<PlayerPractice data={data} everyone={null} scoring={scoring([PUTT, CHIP], [], { at: now + 3_600_000, time: '2:00 PM', now })} />);
    expect(within(container.querySelectorAll<HTMLElement>('.stop')[1]!).getByText('Makes out of 10')).toBeTruthy();
    expect(screen.getAllByText(/Scores open at 2:00 PM/)).toHaveLength(1);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
  it('the same drill twice in one rotation takes its one score at the first of them', () => {
    render(<PlayerPractice data={{ ...data, stops: [STOPS[1]!, { ...STOPS[1]!, time: '3:15' }] }} everyone={null} scoring={scoring([PUTT])} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });
  it('another group’s station is not asked of them, but a score they already have there still shows', () => {
    const station = { ...CHIP, blockId: 'b1' };
    const { rerender } = render(<PlayerPractice data={data} everyone={null} scoring={scoring([PUTT, station])} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    rerender(<PlayerPractice data={data} everyone={null} scoring={scoring([PUTT, station], [result(station, 3, { planId: 'plan' })])} />);
    expect(field('Up and down').value).toBe('3');
  });
  it('a drill in a part of practice they have no stop in keeps its place under the stops', () => {
    const { container } = render(<PlayerPractice data={data} everyone={null} scoring={scoring([LAG])} />);
    expect(within(container.querySelector<HTMLElement>('[data-ch="player-scores"]')!).getByRole('textbox', { name: 'Your score for Lag putting' })).toBeTruthy();
  });
});

describe('the Practice page during practice', () => {
  it('the stop on now takes its score there', async () => {
    const t = Date.now();
    const next = { planHref: '/x', planId: 'plan', title: 'Thursday practice', when: '2:00', context: 'Thursday', stops: [stop('2:00', { ...STOPS[1]!, startsAt: t - 60_000, endsAt: t + 600_000 }), stop('3:00', { ...STOPS[2]!, startsAt: t + 600_000, endsAt: t + 900_000 })] };
    render(<PlayerPracticeHome data={{ next, upcoming: [], past: [], week: [] } as never} scoring={scoring([PUTT, CHIP])} />);
    const now = await screen.findByRole('region', { name: 'Now' });
    fireEvent.change(within(now).getByRole('textbox', { name: 'Your score for Six-footers' }), { target: { value: '6' } });
    fireEvent.click(within(now).getByRole('button', { name: /^Save( |$)/ }));
    await waitFor(() => expect(record).toHaveBeenCalledWith({ planId: 'plan', blockId: 'b1', drillId: 'd1', playerId: 'me', value: 6 }));
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });
});
