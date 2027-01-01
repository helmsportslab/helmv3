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

import type { ChLatestRound, ChNewestDay } from '../../../data/home';
import { ToastProvider } from '../../../ui/Toast';
import { queueParts } from '../CoachQueue';
import { QueueTile } from '../QueueTile';
import { RoundsTile } from '../RoundsTile';
import { coachQueueRows, coachQueueTile } from '../board-model';
import { fullDay, roundSaid, toParWords } from '../latest-round-model';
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
const mount = (newestDay: ChNewestDay | null, rounds: ChLatestRound[] = ROUNDS) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <RoundsTile who="coach" rounds={rounds} newestDay={newestDay} fail={false} />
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
    expect(compact.map((r) => r.querySelector('.ch-h-rd__b b')!.textContent)).toEqual(['Theo', 'Jonah']);
    expect(compact.map((r) => r.querySelector('.ch-h-rd__n')!.textContent)).toEqual(['74', '72']);
    // Each row is its own link, named by whose round it is (the coin's initials are not the name).
    expect(screen.getByRole('link', { name: 'Theo, 74, 2 over. Open recap' })).toBeTruthy();
  });

  it('the title row counts the newest day when the rows leave some of it out, and opens Team rounds', () => {
    const day = '2026-12-01';
    const { container } = mount({ date: day, count: 14 }, [ROUNDS[0]!, { ...ROUNDS[1]!, date: day }, { ...ROUNDS[2]!, date: day }]);
    const head = container.querySelector('.ch-h-tile__head') as HTMLElement;
    expect(head.querySelector('.ch-h-tile__meta')!.textContent).toBe('14 on Tue, Dec 1');
    expect(container.querySelectorAll('.ch-h-rd__row')).toHaveLength(3);
    expect(within(head).getByRole('link', { name: 'Open team rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
    cleanup();
    // Every round of the newest day is drawn: no count.
    expect(mount({ date: day, count: 1 }).container.querySelector('.ch-h-tile__meta')).toBeNull();
    cleanup();
    expect(mount(null).container.querySelector('.ch-h-tile__meta')).toBeNull();
  });

  it('a practice round says it is one, on the newest round and on a row', () => {
    const { container } = mount(null, [{ ...ROUNDS[0]!, kind: 'practice' }, { ...ROUNDS[1]!, day: 'Mon, Nov 30', kind: 'practice' }]);
    expect(container.querySelector('.ch-h-rd.is-newest .ch-h-rd__b')!.textContent).toContain('Practice');
    expect(container.querySelector('.ch-h-rd__row.is-compact .ch-h-rd__b > span')!.textContent).toBe('Mon, Nov 30 · Practice');
  });

  it('two players with one first name are told apart, each with the round’s day', () => {
    const sams = [ROUNDS[0]!, { ...round('22222222', 'Sam Marsh', '2026-11-30', 74, 2), day: 'Mon, Nov 30' }, { ...round('33333333', 'Sam Pell', '2026-11-29', 75, 3), day: 'Sun, Nov 29' }];
    const { container } = mount(null, sams);
    expect([...container.querySelectorAll('.is-compact .ch-h-rd__b')].map((b) => b.textContent)).toEqual(['Sam M.Mon, Nov 30', 'Sam P.Sun, Nov 29']);
  });

  it('a nine shows its score and that it was nine holes', () => {
    const { container } = mount(null, [{ ...ROUNDS[0]!, score: 44, toPar: 8, holesPlayed: 9 }]);
    expect(container.querySelector('.ch-h-rd__score b')!.textContent).toBe('44');
    expect(container.querySelector('.ch-h-rd__score em')!.textContent).toBe('9 holes, 8 over');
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

  it('each round’s link is named by the words drawn on it, in their order, so a voice command that reads them opens it (WCAG 2.5.3)', () => {
    mount(null, [
      { ...ROUNDS[0]!, meta: 'Stonegate Links · Tue, Dec 1 · Blue tees', kind: 'practice' },
      { ...ROUNDS[1]!, day: 'Mon, Nov 30', kind: 'practice' },
    ]);
    expect(screen.getByRole('link', { name: 'Sofia Alvarez, Stonegate Links · Tue, Dec 1 · Blue tees · Practice, 70, 2 under. Open recap' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Theo, Mon, Nov 30 · Practice, 74, 2 over. Open recap' })).toBeTruthy();
    for (const row of document.querySelectorAll('a.ch-h-rd__row')) {
      const said = row.getAttribute('aria-label')!;
      const drawn = [...row.querySelectorAll('.ch-h-rd__b > *, .ch-h-rd__name, .ch-h-rd__score > *, .ch-h-rd__n, .ch-h-rd__par')].map((n) => n.textContent!);
      expect(drawn.length).toBeGreaterThanOrEqual(4);
      for (const words of drawn) expect(said).toContain(words);
    }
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
        <QueueTile who="coach" model={coachQueueTile(q)} rows={coachQueueRows(q)} fail={false} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Waiting on you: \d+\. Open the list/ }));
  };

  it('several events: the card and its sheet row say how many, and the sheet lists each with how many haven’t accepted it', () => {
    const q = queue([
      { id: 'e1', date: '2026-12-04', missing: 3, title: 'Qualifier' },
      { id: 'e2', date: '2026-12-05', missing: 1, title: 'Practice' },
      { id: 'e3', date: '2026-12-06', missing: 1 },
    ]);
    expect(queueParts(q).parts[0]!.sub).toBe('3 events');
    open(q);
    expect(document.querySelector('.ch-h-q__row')!.textContent).toBe('Not accepted3 events5');
    const row = document.querySelector('a.ch-h-qsheet__row') as HTMLElement;
    expect(row.querySelector('.ch-h-qsheet__n')!.textContent).toBe('5');
    expect(row.querySelector('.ch-h-qsheet__t')!.textContent).toBe('not accepted · 3 events');
    expect([...document.querySelectorAll('.ch-h-qsheet__ev')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['QualifierFri, Dec 43 not accepted', '/golf/dashboard/calendar?date=2026-12-04&event=e1'],
      ['PracticeSat, Dec 51 not accepted', '/golf/dashboard/calendar?date=2026-12-05&event=e2'],
      ['EventSun, Dec 61 not accepted', '/golf/dashboard/calendar?date=2026-12-06&event=e3'],
    ]);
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
