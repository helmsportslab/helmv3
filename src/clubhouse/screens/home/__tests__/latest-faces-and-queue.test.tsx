import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('next/link', () => ({
  default: ({ children, href, prefetch: _p, ...rest }: { children: React.ReactNode; href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
  useLinkStatus: () => ({ pending: false }),
}));

import type { ChLatestRound } from '../../../data/home';
import { ToastProvider } from '../../../ui/Toast';
import { queueParts } from '../CoachQueue';
import { QueueTile } from '../QueueTile';
import { RoundsTile } from '../RoundsTile';
import { coachQueueTile } from '../board-model';
import { fullDay, moreThisWeek, roundSaid, toParWords } from '../latest-round-model';
import '../../../__tests__/dialog-polyfill';

const round = (id: string, playerName: string, date: string, score: number, toPar: number | null): ChLatestRound => ({
  // A round's recap link is drawn only for a well-formed id (nav.ts rebuiltHref).
  id: `${id}-1111-4111-8111-111111111111`,
  playerId: id,
  playerName,
  meta: `Oakmont CC · ${date}`,
  date,
  course: 'Oakmont CC',
  score,
  toPar,
  holes: null,
  gir: null,
  putts: null,
  sg: null,
});
const ROUNDS = [round('11111111', 'Sofia Alvarez', '2026-12-01', 70, -2), round('22222222', 'Theo Marchetti', '2026-11-30', 74, 2), round('33333333', 'Jonah Okafor', '2026-11-24', 72, 0)];
const mount = (weekTotal: number | null, rounds: ChLatestRound[] = ROUNDS) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <RoundsTile who="coach" rounds={rounds} weekTotal={weekTotal} fail={false} />
      </ToastProvider>
    </LazyMotion>,
  );
afterEach(cleanup);

describe('Recent rounds says whose rounds they are and that more exist (HOME-8)', () => {
  it('the newest round is in full and the next two are compact rows named by their player; there is no pager to choose a round', () => {
    const { container } = mount(null);
    expect(screen.queryByRole('group', { name: 'Choose a round' })).toBeNull();
    expect(container.querySelector('.ch-h-rd.is-newest b')!.textContent).toBe('Sofia Alvarez');
    const compact = [...container.querySelectorAll('.ch-h-rd__row.is-compact')];
    expect(compact.map((r) => r.querySelector('.ch-h-rd__name')!.textContent)).toEqual(['Theo', 'Jonah']);
    expect(compact.map((r) => r.querySelector('.ch-h-rd__n')!.textContent)).toEqual(['74', '72']);
    // Each row is its own link, named by whose round it is (the coin's initials are not the name).
    expect(screen.getByRole('link', { name: 'Theo Marchetti, 74, 2 over. Open recap' })).toBeTruthy();
  });

  it('the title row says how many more rounds the week held, and links to Team stats; none more, no line', () => {
    const { container } = mount(7);
    const head = container.querySelector('.ch-h-tile__head') as HTMLElement;
    expect(head.querySelector('.ch-h-tile__meta')!.textContent).toBe('4 more');
    expect(within(head).getByRole('link', { name: 'Open team stats' }).getAttribute('href')).toBe('/golf/dashboard/stats');
    cleanup();
    const none = mount(null);
    expect(none.container.querySelector('.ch-h-tile__meta')).toBeNull();
    cleanup();
    // A week no larger than the three drawn adds nothing.
    const three = mount(3);
    expect(three.container.querySelector('.ch-h-tile__meta')).toBeNull();
  });

  it('rounds the page holds beyond the three drawn count as more too', () => {
    const many = [...ROUNDS, round('44444444', 'Ana Ruiz', '2026-11-23', 71, -1), round('55555555', 'Li Wei', '2026-11-22', 75, 3)];
    const { container } = mount(null, many);
    expect(container.querySelector('.ch-h-tile__meta')!.textContent).toBe('2 more');
  });

  it('moreThisWeek takes the card’s own rounds in the week off This week’s count', () => {
    const week = { from: '2026-11-30', to: '2026-12-06' };
    expect(moreThisWeek(6, ROUNDS, week)).toBe(4);
    expect(moreThisWeek(2, ROUNDS, week)).toBeNull();
    expect(moreThisWeek(null, ROUNDS, week)).toBeNull();
    expect(moreThisWeek(6, ROUNDS, null)).toBeNull();
  });
});

describe('a round says whose it is (HOME-9)', () => {
  it('the words VoiceOver reads: name, score, to par in words, course, the day in full, then the position', () => {
    expect(roundSaid(ROUNDS[0]!, 0, 3, true)).toBe('Sofia Alvarez, 70, 2 under par, Oakmont CC, Tuesday, December 1. Round 1 of 3.');
    // A player's own card leaves their name out.
    expect(roundSaid(ROUNDS[2]!, 2, 3, false)).toBe('72, even par, Oakmont CC, Tuesday, November 24. Round 3 of 3.');
    expect(toParWords(3)).toBe('3 over par');
    expect(fullDay('2026-10-12')).toBe('Monday, October 12');
  });

  it('the newest round’s link names the player, the score, the to-par and the day in full', () => {
    mount(null);
    expect(screen.getByRole('link', { name: 'Sofia Alvarez, 70, 2 under, Tuesday, December 1. Open recap' })).toBeTruthy();
  });
});

describe('Waiting on you says how many events are not accepted, in words (HOME-10)', () => {
  const queue = (events: Array<{ id: string; date: string; missing: number; title?: string }>) => ({
    joinRequests: 0,
    replies: { missing: events.reduce((n, e) => n + e.missing, 0), events },
    overdueTasks: 0,
    unackedPosts: 0,
  });
  const open = (q: ReturnType<typeof queue>) => {
    render(
      <ToastProvider>
        <QueueTile who="coach" model={coachQueueTile(q)} fail={false} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Waiting on you: \d+\. Open the list/ }));
  };

  it('several events: the tile’s line is the largest kind, and its sheet row says how many events', () => {
    const q = queue([
      { id: 'e1', date: '2026-12-04', missing: 3, title: 'Qualifier' },
      { id: 'e2', date: '2026-12-05', missing: 1, title: 'Practice' },
      { id: 'e3', date: '2026-12-06', missing: 1 },
    ]);
    expect(queueParts(q).parts[0]!.sub).toBe('3 events');
    open(q);
    expect(document.querySelector('.ch-h-kinds__row > span')!.textContent).toBe('5 not accepted');
    const row = document.querySelector('a.ch-h-qsheet__row') as HTMLElement;
    expect(row.querySelector('.ch-h-qsheet__n')!.textContent).toBe('5');
    expect(row.querySelector('.ch-h-qsheet__t')!.textContent).toBe('not accepted · 3 events');
    expect(row.getAttribute('title')).toBe('across 3 events');
    expect(row.getAttribute('href')).toMatch(/calendar/);
  });

  it('one event: its name, and the row opens that event', () => {
    open(queue([{ id: 'e1', date: '2026-12-04', missing: 2, title: 'Pinehurst qualifier' }]));
    const row = document.querySelector('a.ch-h-qsheet__row') as HTMLElement;
    expect(row.querySelector('.ch-h-qsheet__t')!.textContent).toBe('not accepted · Pinehurst qualifier');
    expect(row.getAttribute('href')).toContain('event=e1');
    expect(row.getAttribute('title')).toBeNull();
  });
});
