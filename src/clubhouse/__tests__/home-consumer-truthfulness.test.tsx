import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, prefetch: _p, ...rest }: { children: React.ReactNode; href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
  useLinkStatus: () => ({ pending: false }),
}));

import type { ChHomeEvent } from '../data/home';
import type { ChScoringPoint } from '../data/player-home';
import { PREVIEW_QUEUE } from '../preview/fixtures';
import { QueueTile } from '../screens/home/QueueTile';
import { PlayerScoringTile } from '../screens/home/ScoringTile';
import { UpNext } from '../screens/home/UpNext';
import { coachQueueTile } from '../screens/home/board-model';
import { whenLabel } from '../screens/home/event-links';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';

afterEach(cleanup);

const event = (over: Partial<ChHomeEvent> = {}): ChHomeEvent => ({
  id: 'e1', title: 'Tournament', type: 'tournament', date: '2026-10-02', timezone: 'Pacific/Kiritimati',
  startIso: '2026-10-02T00:00:00Z', endIso: null, allDay: true, startLabel: 'All day', rangeLabel: 'All day',
  location: null, invitees: null, going: null, conflict: false, ...over,
});

describe('Home event labels use the team clock', () => {
  it('says Today in a team zone already on tomorrow relative to the device', () => {
    expect(whenLabel(event(), new Date('2026-10-01T16:00:00Z')).text).toBe('Today · all day');
  });

  it('says Tomorrow for a timed event on the team’s tomorrow even while the device is on the prior day', () => {
    const next = event({ date: '2026-10-03', allDay: false, startIso: '2026-10-02T18:00:00Z', startLabel: '8:00 AM' });
    expect(whenLabel(next, new Date('2026-10-01T16:00:00Z')).text).toBe('Tomorrow · 8:00 AM');
  });

  it('preserves the instant-based Happening now label across different device and team dates', () => {
    const live = event({ allDay: false, startIso: '2026-10-01T15:30:00Z', endIso: '2026-10-01T17:00:00Z', startLabel: '5:30 AM' });
    expect(whenLabel(live, new Date('2026-10-01T16:00:00Z'))).toEqual({ text: 'Happening now', soon: true });
  });

  it('omits the paired attendance claim when identities cannot supply the complete denominator', () => {
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <UpNext e={event({ invitees: ['Ada Lin', 'Bo Fox'], going: null })} now={new Date('2026-10-01T16:00:00Z')} />
        </ToastProvider>
      </LazyMotion>,
    );
    // Nobody is said to be going: the card counts who was invited, and never a "N of 2 going" it can't back.
    expect(screen.queryByText(/of 2 going/)).toBeNull();
    expect(document.querySelector('.ch-h-up__going')!.textContent).toBe('2 invited');
    expect(screen.getByRole('link', { name: /Tournament/ })).toBeTruthy();
  });

  it('says N of M going only when the going count is known', () => {
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <UpNext e={event({ invitees: ['Ada Lin', 'Bo Fox'], going: 1 })} now={new Date('2026-10-01T16:00:00Z')} />
        </ToastProvider>
      </LazyMotion>,
    );
    expect(document.querySelector('.ch-h-up__going')!.textContent).toBe('1 of 2 going');
  });
});

function showScoring(points: ChScoringPoint[]) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <PlayerScoringTile data={{ scoring: { points, error: false }, scoringLast10: null }} fail={false} phone />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
const point = (id: string, score: number, par: number | null): ChScoringPoint => ({ id, label: id, score, par });
const chart = () => screen.getByRole('figure', { name: /Your scoring over your last/ });

describe('Home scoring distinguishes unknown par', () => {
  it('does not invent a common par for the line when one round has no recorded par', () => {
    showScoring([point('Oct 1', 71, 72), point('Oct 2', 70, null)]);
    expect(within(chart()).queryByText('Par 72')).toBeNull();
    expect(document.querySelector('.ch-h-line__par')).toBeNull();
  });

  it('draws no par at all when no round has one', () => {
    showScoring([point('Oct 1', 71, null), point('Oct 2', 70, null)]);
    expect(within(chart()).queryByText(/Par/)).toBeNull();
    expect(document.querySelector('.ch-h-line__par')).toBeNull();
  });

  it('keeps the chart par when every round has the same recorded par', () => {
    showScoring([point('Oct 1', 71, 72), point('Oct 2', 73, 72)]);
    expect(within(chart()).getByText('Par 72')).toBeTruthy();
    expect(document.querySelector('.ch-h-line__par')).not.toBeNull();
  });

  it('keeps no par line when the rounds were played to different pars', () => {
    showScoring([point('Oct 1', 71, 72), point('Oct 2', 70, 71)]);
    expect(within(chart()).queryByText(/Par/)).toBeNull();
  });
});

describe('Home’s Scoring verdict says what the numbers say (CONS-20)', () => {
  const rounds = (scores: number[], from: number) => scores.map((s, i) => point(`R${from + i}`, s, 72));
  const verdict = () => document.querySelector('.ch-h-verdict')!.textContent!;

  it('equal averages: no signed change, and the words say No clear change', () => {
    const ten = [70, 74, 72, 76, 71, 73, 75, 69, 72, 74];
    showScoring([...rounds(ten, 0), ...rounds(ten, 10)]);
    expect(verdict()).toMatch(/No clear change/);
    expect(verdict()).not.toMatch(/^[+−]/);
  });

  it('a clear drop in the average is signed and called Better than the rounds before', () => {
    showScoring([...rounds([80, 81, 79, 80, 82, 80, 79, 81, 80, 80], 0), ...rounds([71, 72, 70, 71, 72, 71, 70, 72, 71, 71], 10)]);
    expect(verdict()).toMatch(/^−\d\.\d · Better than previous 10/);
  });

  it('a clear rise is signed and called Worse', () => {
    showScoring([...rounds([71, 72, 70, 71, 72, 71, 70, 72, 71, 71], 0), ...rounds([80, 81, 79, 80, 82, 80, 79, 81, 80, 80], 10)]);
    expect(verdict()).toMatch(/^\+\d\.\d · Worse than previous 10/);
  });
});

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);

describe('20104 “Waiting on you” counts only what loaded', () => {
  const zeros = { joinRequests: 0, replies: { missing: 0, events: [] }, overdueTasks: 0, unackedPosts: 0 };
  const tile = (queue: Parameters<typeof coachQueueTile>[0], fail: false | 'loud' | 'quiet' = false) =>
    render(
      <ToastProvider>
        <QueueTile who="coach" model={coachQueueTile(queue)} fail={fail} />
      </ToastProvider>,
    );
  const mode = () => document.querySelector('[data-tile="queue"]')!.getAttribute('data-ch-mode');

  it('is its empty card when every part is 0, and when there is no queue; never a 0 total', () => {
    tile(zeros);
    expect(mode()).toBe('empty');
    expect(screen.getByText('Nothing waiting on you')).toBeTruthy();
    expect(document.querySelector('.ch-h-total')).toBeNull();
    cleanup();
    tile(undefined);
    expect(mode()).toBe('empty');
  });

  it('CH-2220 shows only with a part that failed; that part is left out, never shown as 0', () => {
    tile(PREVIEW_QUEUE);
    expect(code('CH-2220')).toBeNull();
    expect(document.querySelector('.ch-h-total')!.textContent).toBe('7');
    cleanup();
    tile({ ...PREVIEW_QUEUE, overdueTasks: null });
    // The total counts what loaded (1 + 3 + 1), and the tile says some items didn't.
    expect(document.querySelector('.ch-h-total')!.textContent).toBe('5');
    expect(code('CH-2220')!.textContent).toBe('Some items didn’t load');
    fireEvent.click(screen.getByRole('button', { name: /^Waiting on you: 5\. Open the list/ }));
    const rows = [...document.querySelectorAll('a.ch-h-qsheet__row')];
    expect(rows.map((r) => r.textContent)).toEqual(['3not accepted · 2 events', '1join request', '1post awaiting acknowledgement']);
    expect(rows.some((r) => /task/.test(r.textContent ?? ''))).toBe(false);
    expect(rows.some((r) => /^0/.test(r.textContent ?? ''))).toBe(false);
  });

  it('CH-2220 with every part failing, the card is its failed body, not an empty one; covered by the page’s notice it is a quiet line', () => {
    const failed = { joinRequests: null, replies: null, overdueTasks: null, unackedPosts: null };
    tile(failed);
    expect(mode()).toBe('failed');
    expect(screen.getByText('Waiting on you didn’t load')).toBeTruthy();
    expect(screen.getByText('Nothing was lost.')).toBeTruthy();
    expect(document.querySelector('.ch-h-total')).toBeNull();
    cleanup();
    tile(failed, 'quiet');
    expect(mode()).toBe('failed');
    expect(screen.getByText('Didn’t load')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
