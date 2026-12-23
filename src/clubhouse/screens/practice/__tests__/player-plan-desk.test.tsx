import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScoredDrill } from '@/lib/golf/practice-scores';

/** PRAC-C31: on a computer the player's plan was a phone column in the middle of the screen. Their stops are on the left, the chosen one on the right. */
const record = vi.fn();
const width = vi.hoisted(() => ({ phone: false }));
vi.mock('../../../lib/use-phone', async (real) => ({ ...(await real<object>()), useChPhone: () => width.phone }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/practice' }));
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: (...a: unknown[]) => record(...a), clearDrillScore: vi.fn(), setDrillScoreFormat: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ recordPracticePlanOpen: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));

import { PlayerPractice, type PlayerStop } from '../../coachhelm/plan/player/PlayerPractice';

const AT = Date.parse('2026-12-03T19:00:00Z');
const MIN = 60_000;
const PUTT: ScoredDrill = { blockId: 'b1', drillId: 'd1', name: 'Lag ladder', format: { type: 'makes', attempts: 10 }, outcomes: [] };
const CHIP: ScoredDrill = { blockId: 'b2', drillId: 'd2', name: 'Up and down', format: { type: 'makes', attempts: 5 }, outcomes: [] };
const LAG = { name: 'Lag ladder', goal: 'Ten balls inside three feet', more: { line: 'Putting · 20 min', setup: 'Tees at 20, 30 and 40 feet', levels: null, equipment: [], scoring: [], diagram: 'ladder', mediaUrl: 'https://video.example/lag' } };
const stop = (time: string, from: number, over: Partial<PlayerStop> = {}): PlayerStop => ({ time, startsAt: AT + from * MIN, endsAt: AT + (from + 30) * MIN, place: `Place ${time}`, line: `Line ${time}`, ...over });
const STOPS = [
  stop('2:00', 0, { kind: 'team' }),
  stop('2:30', 30, { blockId: 'b1', drillId: 'd1', drill: LAG as never }),
  stop('3:00', 60, { blockId: 'b2', drillId: 'd2', drill: { name: 'Up and down', goal: 'Two shots or fewer' } }),
];
const view = (over: { stops?: PlayerStop[]; drills?: ScoredDrill[] } = {}) => (
  <PlayerPractice
    data={{ context: 'Thursday', title: 'Thursday practice', when: '2:00 to 4:00', focus: '', group: null, stops: over.stops ?? STOPS, documents: null, planHref: null }}
    everyone={<p>The sheet</p>}
    scoring={{ planId: 'plan', playerId: 'me', drills: over.drills ?? [PUTT, CHIP], results: [], opens: null }}
  />
);
const row = (time: string) => screen.getByRole('button', { name: new RegExp(`^${time}`) });
const pane = () => within(screen.getByRole('region', { name: 'The stop you chose' }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: AT - 60 * MIN });
  width.phone = false;
  record.mockReset().mockResolvedValue({ success: true, id: 'new' });
});
afterEach(() => vi.useRealTimers());

describe('the player’s plan on a computer', () => {
  it('choosing a stop fills the right side with its drill, its set-up and its score', async () => {
    render(view());
    fireEvent.click(row('2:30'));
    expect(row('2:30').getAttribute('aria-current')).toBe('true');
    expect(pane().getByRole('heading', { name: 'Place 2:30' })).toBeTruthy();
    expect(pane().getByRole('heading', { name: 'Lag ladder' })).toBeTruthy();
    expect(pane().getByRole('img', { name: 'Set-up: ladder' })).toBeTruthy();
    expect(pane().getByText('Tees at 20, 30 and 40 feet')).toBeTruthy();
    expect(pane().getByText('Ten balls inside three feet')).toBeTruthy();
    expect(pane().getByRole('link', { name: 'Watch the video' })).toBeTruthy();
    fireEvent.change(pane().getByRole('textbox', { name: 'Your score for Lag ladder' }), { target: { value: '7' } });
    fireEvent.click(pane().getByRole('button', { name: /^Save( |$)/ }));
    await waitFor(() => expect(record).toHaveBeenCalledWith({ planId: 'plan', blockId: 'b1', drillId: 'd1', playerId: 'me', value: 7 }));

    fireEvent.click(row('3:00'));
    expect(row('2:30').hasAttribute('aria-current')).toBe(false);
    expect(pane().getByRole('heading', { name: 'Place 3:00' })).toBeTruthy();
    expect(pane().getByText('Two shots or fewer')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Lag ladder' })).toBeNull();
  });
  it('a score typed at one stop is still there after a look at another', () => {
    render(view());
    fireEvent.click(row('2:30'));
    fireEvent.change(pane().getByRole('textbox'), { target: { value: '7' } });
    fireEvent.click(row('3:00'));
    fireEvent.click(row('2:30'));
    expect((pane().getByRole('textbox') as HTMLInputElement).value).toBe('7');
  });
  it('opens on the next stop, then follows practice until the player chooses or starts a score', () => {
    render(view());
    expect(pane().getByRole('heading', { name: 'Place 2:00' })).toBeTruthy();
    act(() => void vi.advanceTimersByTime(95 * MIN));
    expect(pane().getByRole('heading', { name: 'Place 2:30' })).toBeTruthy();
    expect(within(row('2:30')).getByText('Now')).toBeTruthy();
    // They are entering this one: the next stop starting never takes it from under them.
    fireEvent.pointerDown(pane().getByRole('button', { name: 'One more' }));
    act(() => void vi.advanceTimersByTime(30 * MIN));
    expect(within(row('3:00')).getByText('Now')).toBeTruthy();
    expect(pane().getByRole('heading', { name: 'Place 2:30' })).toBeTruthy();
  });
  it('a stop with no drill still says where, when and who', () => {
    render(view());
    fireEvent.click(row('2:00'));
    expect(pane().getByText('Line 2:00')).toBeTruthy();
    expect(pane().getByText('Everyone')).toBeTruthy();
    expect(pane().queryByRole('textbox')).toBeNull();
  });
  it('the row says which stops are scored, and scores say once who sees them', () => {
    render(view());
    expect(within(row('2:30')).getByText('Scored drill')).toBeTruthy();
    expect(within(row('2:00')).queryByText('Scored drill')).toBeNull();
    expect(screen.queryAllByText('Only you and your coaches see your scores.')).toHaveLength(0);
    fireEvent.click(row('2:30'));
    expect(screen.getAllByText('Only you and your coaches see your scores.')).toHaveLength(1);
  });
  it('a plan that comes back shorter shows a stop it still has', () => {
    const { rerender } = render(view());
    fireEvent.click(row('3:00'));
    rerender(view({ stops: STOPS.slice(0, 1) }));
    expect(pane().getByRole('heading', { name: 'Place 2:00' })).toBeTruthy();
  });
  it('a phone keeps its one column, with the drill and the score in the stop', () => {
    width.phone = true;
    const { container } = render(view());
    expect(screen.queryByRole('region', { name: 'The stop you chose' })).toBeNull();
    expect(within(container.querySelectorAll<HTMLElement>('.stop')[1]!).getByRole('textbox')).toBeTruthy();
  });
  it('the page is the page’s width with two columns on a computer, and only there', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-plan.css'), 'utf8');
    const desk = css.slice(css.indexOf('PP-30'));
    expect(desk).toMatch(/main\.ch-cpv-ply \{[^}]*max-width: var\(--ch-measure-page\)/);
    expect(desk).toMatch(/\.ch-cpv-ply__cols \{[^}]*grid-template-columns: minmax\(240px, 2fr\) minmax\(0, 3fr\)/);
  });
});
