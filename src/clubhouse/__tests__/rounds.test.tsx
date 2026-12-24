import { LazyMotion, domAnimation } from 'motion/react';
import { expectLabelInName } from './label-in-name';
import { roundSummary } from './round-row';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seenFirstViews } from './first-views-seen';

/** Rounds (P011) library: every numbered state in docs/clubhouse/catalog/rounds.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/rounds' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/round-partial', () => ({ deleteInProgressRound: vi.fn() }));
vi.mock('@/lib/utils/emergency-save', () => ({ clearEmergencySave: vi.fn(), markRoundDiscarded: vi.fn() }));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => (teamOf.current instanceof Error ? Promise.reject(teamOf.current) : Promise.resolve(teamOf.current)) }));

import { deleteInProgressRound } from '@/app/golf/actions/round-partial';
import { clearEmergencySave, markRoundDiscarded } from '@/lib/utils/emergency-save';
import { loadRoundsLibrary } from '../data/rounds';
import { seasonFrom, teeColorFor, teeLabel, toLibraryRound, type ChRoundsLibrary } from '../data/rounds-shape';
import { ClubhouseRoundsRoute } from '../routes/rounds';
import { groupRounds, RoundsLibrary } from '../screens/rounds/RoundsLibrary';
import { SeasonCard } from '../screens/rounds/parts';
import { RoundsSkeleton } from '../screens/rounds/RoundsSkeleton';
import { LIVE_ROUNDS_WRITES, type ChRoundsWrites } from '../screens/rounds/writes';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import {
  PREVIEW_ROUNDS,
  PREVIEW_ROUNDS_EMPTY,
  PREVIEW_ROUNDS_FAILED,
  PREVIEW_ROUNDS_IDLE,
  PREVIEW_ROUNDS_MANY,
  PREVIEW_ROUNDS_NO_SEASON,
  PREVIEW_ROUNDS_UNFINISHED_FAILED,
  PREVIEW_UNFINISHED,
  previewRow,
} from '../preview/fixtures-rounds';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
function show(data: ChRoundsLibrary, w: ChRoundsWrites = { discard: vi.fn(() => Promise.resolve({ success: true })) }) {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundsLibrary data={data} playerId="p1" writes={w} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return w;
}

beforeEach(() => {
  hapticSpy.mockClear();
  router.refresh.mockClear();
  logServer.mockClear();
});
afterEach(() => {
  tables.current = {};
});


// Tests here read the drawn hero figures: the session has already seen their screens.
seenFirstViews();
describe('112401 Rounds library, on screen', () => {
  it('110101 shows the round in progress: course, tees, type, holes, and the score through the holes played', () => {
    show(PREVIEW_ROUNDS);
    expect(screen.getByRole('heading', { level: 1, name: 'Rounds' })).toBeTruthy();
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText('Blue tees · Practice · 18 holes')).toBeTruthy();
    expect(document.querySelector('.ch-rd-unf__f > span')!.textContent).toBe('+1 through 3');
    // Eight 18-hole rounds since 1 August, four of them practice: the season counts the other four, as Stats does.
    // MO-3: the count is a rolling figure (DigitRoll), so the line reads whole across its spans.
    expect(document.querySelector('.ch-rd-k')!.textContent).toBe('Since August 1 · 4 counted rounds');
  });

  it('110105 draws a control only for a screen that is rebuilt: New round and Continue (round entry is), and every round opens its review', () => {
    show(PREVIEW_ROUNDS);
    expect(screen.getByRole('link', { name: /New round/ }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    expect(screen.getByRole('link', { name: /Continue at hole/ }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_UNFINISHED.id}`);
    const reviews = screen.getAllByRole('link').filter((l) => /^\/golf\/dashboard\/rounds\/a0000000-/.test(l.getAttribute('href') ?? ''));
    expect(reviews).toHaveLength(PREVIEW_ROUNDS.rounds.list.length);
  });

  it('110105 a round whose review can’t be opened is still there to read, as one named group', () => {
    const odd = { ...PREVIEW_ROUNDS_IDLE.rounds.list[0]!, id: 'not-a-round-id' };
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { list: [odd], error: false } });
    expect(screen.getByRole('group', { name: 'Sep 26, Finley GC, 72 (E)' })).toBeTruthy();
    // Its row is not a link; only the page's own controls (New round, Continue) are.
    expect(screen.queryByRole('link', { name: /Sep 26, Finley GC/ })).toBeNull();
  });

  it('CH-11304 one primary for one action: with no round in progress the idle card carries New round, so the head has none of its own', () => {
    show(PREVIEW_ROUNDS_IDLE);
    const starts = screen.getAllByRole('link', { name: 'New round' });
    expect(starts).toHaveLength(1);
    expect(starts[0]!.closest('.ch-rd-unf')).not.toBeNull();
    expect(starts[0]!.getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    cleanup();
    // The check for a round in progress failed: that card is a notice with no Start, so the head keeps New round.
    show(PREVIEW_ROUNDS_UNFINISHED_FAILED);
    expect(screen.getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
  });

  it('CH-11703 New round, and Continue at the next hole with the press haptic', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS);
    expect(screen.getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    const go = screen.getByRole('link', { name: /Continue at hole 4/ });
    expect(go.getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_UNFINISHED.id}`);
    await user.click(go);
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('CH-11802 the hole strip is hidden from screen readers; the card says it in words', () => {
    show(PREVIEW_ROUNDS);
    const strip = document.querySelector('.ch-rd-unf .ch-rd-strip')!;
    expect(strip.getAttribute('aria-hidden')).toBe('true');
    const cells = strip.querySelectorAll(':scope > span');
    expect(cells).toHaveLength(18);
    // 4 on a 4, 6 on a 5, 3 on a 3, each under its hole's number (P011-D15); the fourth is next.
    expect([...cells].slice(0, 4).map((c) => `${c.className}:${c.querySelector('em')?.textContent ?? '-'}/${c.lastChild!.textContent}`)).toEqual([
      'is-par is-played:1/4',
      'is-over is-played:2/6',
      'is-par is-played:3/3',
      'is-next:-/4',
    ]);
  });

  it('a hole under par is marked as under in the strip; over and par are not', () => {
    const birdie = {
      ...PREVIEW_UNFINISHED,
      played: [
        { n: 1, score: 3, par: 4 },
        { n: 2, score: 5, par: 5 },
      ],
      toParThru: -1,
      nextHole: 3,
    };
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [birdie], error: false } });
    const cells = [...document.querySelectorAll('.ch-rd-unf .ch-rd-strip > span')].slice(0, 3);
    expect(cells.map((c) => c.className)).toEqual(['is-under is-played', 'is-par is-played', 'is-next']);
    expect(document.querySelector('.ch-rd-unf__f > span')!.textContent).toBe('−1 through 2');
  });

  it('110106 a round with every hole scored reads Ready to post, and its link says Post round', () => {
    const done = PREVIEW_ROUNDS_MANY.unfinished.list[2]!;
    show({ ...PREVIEW_ROUNDS_MANY, unfinished: { list: [done], error: false } });
    expect(screen.getByText('Ready to post')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Post round/ }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_ROUNDS_MANY.unfinished.list[2]!.id}`);
    expect(document.querySelector('.ch-rd-strip .is-next')).toBeNull();
  });

  it('110106 more than one unfinished round: the newest in the card, the rest listed with Continue or Post', () => {
    show(PREVIEW_ROUNDS_MANY);
    const more = screen.getByRole('region', { name: '2 more unfinished rounds' });
    expect(within(more).getByText('Oct 2 · not started')).toBeTruthy();
    expect(within(more).getByText('Sep 29 · through 18')).toBeTruthy();
    expect(within(more).getByRole('link', { name: 'Post' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_ROUNDS_MANY.unfinished.list[2]!.id}`);
    expect(within(more).getByRole('link', { name: 'Continue' }).getAttribute('href')).toBe(`/golf/dashboard/rounds/continue/${PREVIEW_ROUNDS_MANY.unfinished.list[1]!.id}`);
  });

  it('CH-11304 with no round in progress: the idle card and the last round', async () => {
    show(PREVIEW_ROUNDS_IDLE);
    await expectCode('CH-11304', /No round in progress.*Ready when you are(?!\.).*Last round Sep 26 · Finley GC/);
    expect(document.querySelectorAll('.ch-rd-strip.is-ghost span')).toHaveLength(18);
  });

  it('CH-11301 nothing posted and nothing in progress: the first-run page, with one New round', async () => {
    show(PREVIEW_ROUNDS_EMPTY);
    await expectCode('CH-11301', /No rounds yet.*Track your first round shot by shot/);
    const starts = screen.getAllByRole('link', { name: 'New round' });
    expect(starts).toHaveLength(1);
    expect(starts[0]!.getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('111402 CH-11201 the posted rounds fail to load: said so, Try again asks the server again, never "no rounds"', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_FAILED);
    await expectCode('CH-11201', /Your rounds didn’t load/);
    expect(screen.queryByText('No rounds yet')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    // The round in progress still shows: it loaded.
    expect(screen.getByText('In progress')).toBeTruthy();
    await user.click(within(code('CH-11201') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('110413 CH-11201 a failed list with no round in progress is still the error, never the first-run page', async () => {
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [], error: false } });
    await expectCode('CH-11201', /Your rounds didn’t load/);
    expect(code('CH-11301')).toBeNull();
  });

  it('CH-11202 the round-in-progress check fails: said in place of the card, with Try again', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_UNFINISHED_FAILED);
    await expectCode('CH-11202', /Couldn’t check for a round in progress/);
    expect(screen.queryByText('No round in progress')).toBeNull();
    await user.click(within(code('CH-11202') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-11203 a section that crashes while drawing is contained: the rest of the page stays', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    // A season whose ribbon can't be read throws inside SeasonCard only.
    show({ ...PREVIEW_ROUNDS, season: { ...PREVIEW_ROUNDS.season, ribbon: null as never } });
    await expectCode('CH-11203', /Season scoring couldn’t be shown/);
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByRole('searchbox')).toBeTruthy();
    quiet.mockRestore();
  });

  it('110107 CH-11302 rounds posted but no countable 18-hole round this season: the season card says how it fills; the round still lists', async () => {
    show(PREVIEW_ROUNDS_NO_SEASON);
    // The headline never breaks "18- / hole": a plain hyphen in a no-wrap span, since the font has no U+2011 (A23).
    await expectCode('CH-11302', /Your season starts with your first 18-hole round/);
    expect(code('CH-11302')!.querySelector('.ch-nowrap')?.textContent).toBe('18-hole');
    const row = screen.getByRole('link', { name: /^9 Wed Sep Finley GC .* \+2 38$/ });
    expect(within(row).getByText('Holes').nextElementSibling!.textContent).toBe('9');
    expect(screen.getByText('Since August 1')).toBeTruthy();
  });

  it('CH-11303 a search with no match says so; a match keeps only that course', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_IDLE);
    const search = screen.getByRole('searchbox', { name: 'Search rounds by course' });
    await user.type(search, 'Pinehurst');
    await expectCode('CH-11303', /No rounds at “Pinehurst”/);
    // A search that hides every round is a filtered empty, not a first run (2026-10-23, filtered empties).
    expect(document.querySelector('[data-ch-code="CH-11303"]')!.getAttribute('data-ch-state')).toBe('filtered');
    await user.clear(search);
    await user.type(search, 'hope');
    expect(screen.getAllByRole('link').map(roundSummary).filter(Boolean)).toEqual(['Sep 18, Hope Valley CC, 71 (+1)', 'Sep 12, Hope Valley CC, 74 (+4)']);
  });

  it('110108 groups by month (newest first) or by course, each with its count and low', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_IDLE);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['September 2026', 'August 2026']);
    await user.click(screen.getByRole('radio', { name: 'By course' }));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Finley GC', 'Hope Valley CC', 'Old Chatham GC', 'Carolina GC']);
    const finley = screen.getByRole('region', { name: 'Finley GC' });
    expect(within(finley).getByText(/rounds$/).textContent).toBe('5 rounds');
    // P011-D2: the low is an 18-hole figure, like the average (Finley's nine-hole 38 is not its low).
    const low = within(finley).getByText('low').textContent!;
    expect(low).toMatch(/^low \d+$/);
    expect(Number(low.slice(4))).toBeGreaterThan(60);
  });

  it('110107 a round under par is marked in red on its score only; a round that does not count says Not counted', () => {
    const nc = toLibraryRound({ ...previewRow(30, ['2026-09-01', 'Finley GC', 'Blue', 'practice', 40, 72, 20, [2, 14], 2, 20]) });
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { list: [...PREVIEW_ROUNDS_IDLE.rounds.list, nc!], error: false } });
    const under = screen.getByRole('link', { name: /^18 Tue Aug Carolina GC .* −3 69$/ });
    expect(under.querySelector('.ch-rd-sc__s')!.className).toContain('is-under');
    expect(screen.getByRole('link', { name: /^26 Sat Sep Finley GC .* E 72$/ }).querySelector('.ch-rd-sc__s')!.className).not.toContain('is-under');
    expect(within(screen.getByRole('link', { name: /^1 Tue Sep Finley GC .* −32 40$/ })).getByText('Not counted')).toBeTruthy();
  });

  it('CH-11702 CH-11801 each round is one named link to its review, silent as navigation is (A14)', async () => {
    const user = userEvent.setup();
    show(PREVIEW_ROUNDS_IDLE);
    const r = screen.getByRole('link', { name: /^26 Sat Sep Finley GC .* E 72$/ });
    expect(r.getAttribute('href')).toBe('/golf/dashboard/rounds/a0000000-0000-4000-8000-000000000001');
    // MAC-09, PMAC-07 (Voice Control): no aria-label on any round; each is named by its face, from the day it shows.
    for (const row of document.querySelectorAll('a.ch-rd-sc')) {
      expect(row.hasAttribute('aria-label')).toBe(false);
      expectLabelInName(row, row.querySelector('.ch-rd-sc__date b')!.textContent!);
    }
    await user.click(r);
    expect(hapticSpy).not.toHaveBeenCalledWith('select');
    expect(screen.getByRole('main').getAttribute('aria-labelledby')).toBe('ch-rd-title');
    expect(screen.getByRole('region', { name: 'September 2026' })).toBeTruthy();
  });

  it('CH-11803 the ribbon is one labelled image of the season, oldest to newest, with the average', () => {
    show(PREVIEW_ROUNDS_IDLE);
    // The ribbon draws the rounds the average reads: the four that are not practice.
    const rib = screen.getByRole('img', { name: 'Strokes over par for your last 4 rounds, oldest to newest; season average +1.3' });
    expect(rib.querySelectorAll('rect.is-under, rect.is-even, rect.is-over, rect.is-q')).toHaveLength(4);
    expect(rib.querySelectorAll('rect.is-under')).toHaveLength(1);
    expect([...rib.querySelectorAll('title')].map((t) => t.textContent)[0]).toBe('Aug 18 · 69 (−3) · Qualifier');
    expect(screen.getByText('Under par')).toBeTruthy();
  });

  it('RND-C20 says how many of the season’s rounds count, and marks a practice row as out of the average', () => {
    const s = { ...PREVIEW_ROUNDS_IDLE.season, listed: PREVIEW_ROUNDS_IDLE.season.rounds + 3 };
    const { container, unmount } = render(<SeasonCard season={s} phone={false} />);
    expect(container.querySelector('.ch-rd-season__of')!.textContent).toBe(`${s.rounds} of ${s.listed} rounds count`);
    unmount();
    cleanup();
    const all = render(<SeasonCard season={{ ...s, listed: s.rounds }} phone={false} />);
    expect(all.container.querySelector('.ch-rd-season__of')).toBeNull();
    cleanup();
    show(PREVIEW_ROUNDS_IDLE);
    expect(screen.getAllByText('Not in average').length).toBeGreaterThan(0);
  });

  it('RND-C20 the range beside Best runs over every counted round, not only the ones the ribbon draws', () => {
    const list = Array.from({ length: 25 }, (_, i) => ({ id: 'y' + i, date: '2026-09-01', score: i === 0 ? 66 : 74, toPar: i === 0 ? -6 : 2, type: null }));
    const season = { ...PREVIEW_ROUNDS_IDLE.season, best: { ...PREVIEW_ROUNDS_IDLE.season.best!, score: 66 }, rounds: 25, ribbon: list.slice(-10), scores: list.map(({ id, score }) => ({ id, score })) };
    const { container } = render(<SeasonCard season={season} phone={false} />);
    expect([...container.querySelectorAll('.ch-rd-range__ends span')].map((t) => t.textContent)).toEqual(['66', '74']);
  });

  it('111902 on the phone the ribbon draws the last ten rounds, on a narrower canvas', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ id: 'x' + i, date: '2026-09-' + String(i + 1).padStart(2, '0'), score: 72 + (i % 4), toPar: i % 4, type: null }));
    render(<SeasonCard season={{ ...PREVIEW_ROUNDS_IDLE.season, ribbon: many }} phone />);
    const rib = screen.getByRole('img', { name: /last 10 rounds/ });
    expect(rib.getAttribute('viewBox')).toMatch(/^0 0 380 /);
    expect([...rib.querySelectorAll('title')].map((t) => t.textContent)[0]).toMatch(/^Sep 5 /);
  });

  it('111811 the season figures: average, to par, best, putts and greens from countable 18-hole rounds', () => {
    show(PREVIEW_ROUNDS_IDLE);
    const season = screen.getByRole('region', { name: 'Season scoring' });
    // The figure's decimal point is its own span (withPointSpan), so the figure is read as one text.
    // 72, 76, 74 and 69: the qualifier and tournament rounds. The four practice rounds (71, 75, 73, 77) are listed and left out.
    expect(season.querySelector('.ch-rd-season__big b')!.textContent).toBe('72.8');
    expect(season.querySelector('.ch-rd-season__big em')!.textContent).toBe('avg · +1.3 to par');
    expect(within(season).getByText('Best').nextSibling!.textContent).toBe('69');
    // P011-D16: the whole course name, not its first word.
    expect(within(season).getByText('Carolina GC').parentElement!.textContent).toBe('Carolina GC\u00a0· Aug 18');
    expect(within(season).getByText('Putts').nextSibling!.textContent).toBe('30.3');
    expect(within(season).getByText('GIR').closest('dt')!.nextSibling!.textContent).toBe('65%');
  });
});

/**
 * Owner rules (2026-10-01), rule 1: no zero or empty copy beside a failed or unread read; a retry that lands shows what it read.
 */
describe('Rounds library · keyboard (B11)', () => {
  it('row 63: ↓ and ↑ walk the rounds that open, which are one Tab stop', () => {
    show(PREVIEW_ROUNDS);
    const rows = [...document.querySelectorAll<HTMLElement>('.ch-rd-book a.ch-rd-sc')];
    expect(rows.length).toBeGreaterThan(2);
    expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    rows[0]!.focus();
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[1]);
    fireEvent.keyDown(rows[1]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(rows[0]!, { key: 'End' });
    expect(document.activeElement).toBe(rows.at(-1));
    expect(rows.filter((r) => r.tabIndex === 0)).toEqual([rows.at(-1)]);
  });
});

describe('Rounds library: never a false empty or a wrong figure', () => {
  const lib = (data: ChRoundsLibrary) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundsLibrary data={data} playerId="p1" writes={{ discard: vi.fn(() => Promise.resolve({ success: true })) }} />
        </div>
      </ToastProvider>
    </LazyMotion>
  );

  it('CH-11201 a failed list with no round in progress: the idle card does not say "No rounds posted yet" or name a last round', async () => {
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [], error: false } });
    await expectCode('CH-11201', /Your rounds didn’t load/);
    // The card is the verified empty of the in-progress read (nothing in progress); what it says about posted rounds is nothing.
    expect(code('CH-11304')).not.toBeNull();
    expect(screen.queryByText('No rounds posted yet')).toBeNull();
    expect(screen.queryByText(/Last round/)).toBeNull();
    expect(screen.queryByText('No rounds yet')).toBeNull();
  });

  it('CH-11214 a card whose holes did not load says so, with Try again, and never "no holes scored yet"', async () => {
    const user = userEvent.setup();
    const unread = { ...PREVIEW_UNFINISHED, played: [], toParThru: null, readyToSubmit: false, holesError: true };
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [unread], error: false } });
    await expectCode('CH-11214', /This round’s scores didn’t load/);
    expect(screen.queryByText('Set up, no holes scored yet')).toBeNull();
    // The strip draws numbers only: nothing is marked scored, and the next hole is not claimed.
    const strip = document.querySelector('.ch-rd-unf .ch-rd-strip')!;
    expect(strip.className).toContain('is-ghost');
    expect(strip.querySelector('.is-next')).toBeNull();
    await user.click(within(code('CH-11214') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The saved current hole still says where to go on.
    expect(screen.getByRole('link', { name: /Continue at hole 4/ })).toBeTruthy();
  });

  it('CH-11214 the more-unfinished list says a round’s scores did not load, not "not started"', () => {
    const unread = (id: string, over: Partial<typeof PREVIEW_UNFINISHED> = {}) => ({ ...PREVIEW_UNFINISHED, id, played: [], toParThru: null, holesError: true, ...over });
    show({ ...PREVIEW_ROUNDS, unfinished: { list: [unread('a0000000-0000-4000-8000-000000000041'), unread('a0000000-0000-4000-8000-000000000042', { course: 'Hope Valley CC' })], error: false } });
    const more = screen.getByRole('region', { name: '1 more unfinished round' });
    expect(within(more).getByText(/scores didn’t load/)).toBeTruthy();
    expect(within(more).queryByText(/not started/)).toBeNull();
  });

  it('CH-11215 a finished round whose "already posted" check could not run is not offered Post round', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, score: 4, par: 4 }));
    const finished = { ...PREVIEW_UNFINISHED, played: all, toParThru: 0, nextHole: null, readyToSubmit: false, submitUnchecked: true };
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [finished], error: false } });
    await expectCode('CH-11215', /Couldn’t check whether this round was already posted/);
    expect(screen.queryByRole('link', { name: /Post/ })).toBeNull();
    expect(screen.queryByText('Ready to post')).toBeNull();
    expect(screen.getByRole('link', { name: 'Continue' })).toBeTruthy();
  });

  it('CH-11215 a finished round in the more-unfinished list says its posted check failed, and is Continue, never Post', () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, score: 4, par: 4 }));
    const finished = { ...PREVIEW_UNFINISHED, id: 'a0000000-0000-4000-8000-000000000043', course: 'Governors Club', played: all, toParThru: 0, nextHole: null, readyToSubmit: false, submitUnchecked: true };
    show({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [PREVIEW_UNFINISHED, finished], error: false } });
    const more = screen.getByRole('region', { name: '1 more unfinished round' });
    expect(within(more).getByText(/through 18 · couldn’t check if posted/)).toBeTruthy();
    expect(within(more).queryByRole('link', { name: 'Post' })).toBeNull();
    expect(within(more).getByRole('link', { name: 'Continue' })).toBeTruthy();
  });

  it('a Try again that lands shows the in-progress card it read (the cards are not seeded once from the first render)', () => {
    const { rerender } = render(lib({ ...PREVIEW_ROUNDS_IDLE, unfinished: { list: [], error: true } }));
    expect(code('CH-11202')).not.toBeNull();
    rerender(lib(PREVIEW_ROUNDS));
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(code('CH-11202')).toBeNull();
    expect(screen.queryByText('No round in progress')).toBeNull();
    expect(screen.getByRole('link', { name: /Continue at hole 4/ })).toBeTruthy();
  });

  it('a Try again that lands on a failed list shows the rounds, not the first-run page', () => {
    const { rerender } = render(lib({ ...PREVIEW_ROUNDS_FAILED, unfinished: { list: [], error: false } }));
    expect(code('CH-11201')).not.toBeNull();
    rerender(lib(PREVIEW_ROUNDS_IDLE));
    expect(code('CH-11201')).toBeNull();
    expect(code('CH-11301')).toBeNull();
    expect(screen.getByRole('searchbox')).toBeTruthy();
    expect(screen.getAllByRole('link').filter((l) => /^Sep 26, Finley GC/.test(roundSummary(l) ?? ''))).toHaveLength(1);
  });

  it('a discarded card stays out of a refreshed page that still lists it, and a new card still comes in', async () => {
    const user = userEvent.setup();
    const { rerender } = render(lib(PREVIEW_ROUNDS));
    await user.click(screen.getByRole('button', { name: 'Discard the round at Finley GC' }));
    await user.click(await screen.findByRole('button', { name: 'Discard round' }));
    await waitFor(() => expect(screen.getByText('No round in progress')).toBeTruthy());
    rerender(lib({ ...PREVIEW_ROUNDS, unfinished: { list: [PREVIEW_UNFINISHED, { ...PREVIEW_UNFINISHED, id: 'a0000000-0000-4000-8000-000000000099', course: 'Hope Valley CC' }], error: false } }));
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Discard the round at Hope Valley CC' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Discard the round at Finley GC' })).toBeNull();
  });

  it('CH-11315 posted rounds with no score at all are said, never hidden: not the first-run page, and the count is stated', async () => {
    show({ ...PREVIEW_ROUNDS_EMPTY, rounds: { list: [], error: false, unscored: 2 } });
    await expectCode('CH-11315', /2 posted rounds have no score recorded, so they aren’t listed here/);
    expect(code('CH-11301')).toBeNull();
    expect(screen.queryByText('No rounds yet')).toBeNull();
  });

  it('CH-11315 one unscored round beside the listed ones says "1 posted round"', async () => {
    show({ ...PREVIEW_ROUNDS_IDLE, rounds: { ...PREVIEW_ROUNDS_IDLE.rounds, unscored: 1 } });
    await expectCode('CH-11315', /^1 posted round has no score recorded, so it isn’t listed here\.$/);
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('a failed list never says how many rounds are unscored (it knows of none)', () => {
    show({ ...PREVIEW_ROUNDS_FAILED, rounds: { list: [], error: true, unscored: 3 } });
    expect(code('CH-11315')).toBeNull();
  });
});

describe('Discarding an unfinished round', () => {
  it('110901 CH-11701 CH-11501 the question opens silently; Discard round deletes it and the idle card takes its place', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_ROUNDS);
    await user.click(screen.getByRole('button', { name: 'Discard the round at Finley GC' }));
    expect(hapticSpy).not.toHaveBeenCalled();
    await expectCode('CH-11501', /Discard this round\?.*Every shot from Finley GC on Oct 14 is deleted\. This can’t be undone\./);
    await user.click(screen.getByRole('button', { name: 'Discard round' }));
    expect(w.discard).toHaveBeenCalledWith(PREVIEW_UNFINISHED.id, 'p1');
    await waitFor(() => expect(screen.getByText('No round in progress')).toBeTruthy());
    expect(await screen.findByText('Round discarded')).toBeTruthy();
    expect(hapticSpy).toHaveBeenCalledWith('warning');
  });

  it('Keep it closes the question and sends nothing', async () => {
    const user = userEvent.setup();
    const w = show(PREVIEW_ROUNDS);
    await user.click(screen.getByRole('button', { name: 'Discard the round at Finley GC' }));
    await user.click(await screen.findByRole('button', { name: 'Keep it' }));
    expect(w.discard).not.toHaveBeenCalled();
    expect(screen.getByText('In progress')).toBeTruthy();
  });

  it('111401 111301 CH-11001 a failed discard says so and keeps the card; Retry that works removes it', async () => {
    const user = userEvent.setup();
    const discard = vi.fn().mockResolvedValueOnce({ success: false, error: 'refused' }).mockResolvedValueOnce({ success: true });
    show(PREVIEW_ROUNDS, { discard });
    await user.click(screen.getByRole('button', { name: 'Discard the round at Finley GC' }));
    await user.click(await screen.findByRole('button', { name: 'Discard round' }));
    await expectCode('CH-11001', /Couldn’t discard the round at Finley GC/);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(screen.getByText('In progress')).toBeTruthy();
    await user.click(within(code('CH-11001') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('No round in progress')).toBeTruthy());
    expect(discard).toHaveBeenCalledTimes(2);
  });

  it('110702 111301 a live discard whose request never lands keeps the device copy and the queued entry', async () => {
    vi.mocked(clearEmergencySave).mockClear();
    vi.mocked(markRoundDiscarded).mockClear();
    vi.mocked(deleteInProgressRound).mockRejectedValueOnce(new TypeError('Load failed'));
    await expect(LIVE_ROUNDS_WRITES.discard('u1', 'p1')).rejects.toThrow('Load failed');
    expect(clearEmergencySave).not.toHaveBeenCalled();
    expect(markRoundDiscarded).not.toHaveBeenCalled();
  });

  it('111301 the live discard is the legacy action, and clears the device copy only when it worked', async () => {
    vi.mocked(deleteInProgressRound).mockResolvedValueOnce({ success: false, error: 'nope' } as never);
    await LIVE_ROUNDS_WRITES.discard('u1', 'p1');
    expect(clearEmergencySave).not.toHaveBeenCalled();
    vi.mocked(deleteInProgressRound).mockResolvedValueOnce({ success: true } as never);
    await LIVE_ROUNDS_WRITES.discard('u1', 'p1');
    expect(deleteInProgressRound).toHaveBeenLastCalledWith('u1');
    expect(clearEmergencySave).toHaveBeenCalledWith('u1', 'p1');
  });
});

describe('Rounds loader', () => {
  type Filters = Array<[string, unknown[]]>;
  const status = (f: Filters) => f.find(([k, a]) => k === 'eq' && a[0] === 'status')?.[1][1];
  const completedRow = (over: Record<string, unknown> = {}) => ({
    ...previewRow(0, ['2026-09-26', 'Finley GC', "Men's Blue", 'qualifier', 72, 72, 30, [9, 14], 12, 35]),
    ...over,
  });
  const inProgress = {
    id: 'u1',
    course_name: 'Finley GC',
    tees_played: 'Blue',
    round_date: '2026-10-14',
    round_type: 'practice',
    holes_played: 18,
    current_hole: 4,
    updated_at: '2026-10-14T13:12:00Z',
  };

  it('111501 lists every completed round with its canonical total, and sets the season from countable 18-hole rounds since August 1', async () => {
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_rounds: (f) =>
        status(f) === 'completed'
          ? {
              data: [
                // A stale total_score: front + back (35 + 37) wins, as everywhere else.
                completedRow({ total_score: 70 }),
                completedRow({ id: 'nine', holes_played: 9, total_score: 38, front_nine: 38, back_nine: null, round_date: '2026-09-20' }),
                completedRow({ id: 'july', round_date: '2026-07-20', total_score: 70, front_nine: 35, back_nine: 35, score_to_par: -2 }),
              ],
            }
          : { data: [] },
    };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: 't1' });
    expect(d.rounds.error).toBe(false);
    expect(d.rounds.list.map((r) => [r.id, r.score])).toEqual([
      ['a0000000-0000-4000-8000-000000000001', 72],
      ['nine', 38],
      ['july', 70],
    ]);
    expect(d.rounds.list[0]).toMatchObject({ tee: "Men's Blue tees", teeColor: 'blue', type: 'qualifier', out: 35, inn: 37, fairways: { hit: 9, of: 14 }, greens: { hit: 12, of: 18 } });
    expect(d.season.rounds).toBe(1);
    expect(d.season.avg).toBe(72);
  });

  it('112301 CH-11201 a failed list read is an error, logged, never an empty library', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { error: { message: 'boom' } } : { data: [] }) };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.rounds).toEqual({ list: [], error: true });
    expect(logServer).toHaveBeenCalledWith('rounds', 'list', expect.anything());
  });

  it('the round in progress: holes played from golf_holes, the next hole, and the score against par', async () => {
    tables.current = {
      golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }),
      golf_holes: {
        data: [
          { round_id: 'u1', hole_number: 2, par: 5, score: 6 },
          { round_id: 'u1', hole_number: 1, par: 4, score: 4 },
          { round_id: 'u1', hole_number: 3, par: 3, score: 3 },
          { round_id: 'u1', hole_number: 4, par: 4, score: null },
        ],
      },
    };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.unfinished.list[0]).toMatchObject({ played: [{ n: 1 }, { n: 2 }, { n: 3 }], nextHole: 4, toParThru: 1, readyToSubmit: false, tee: 'Blue tees' });
  });

  it('110106 every hole scored is ready to submit, unless a completed round already holds that course and day', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ round_id: 'u1', hole_number: i + 1, par: 4, score: 4 }));
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { data: all } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ readyToSubmit: true, nextHole: null });
    tables.current = {
      golf_rounds: (f) => (status(f) === 'completed' ? { data: [completedRow({ round_date: '2026-10-14' })] } : { data: [inProgress] }),
      golf_holes: { data: all },
    };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]!.readyToSubmit).toBe(false);
  });

  it('112301 110619 a failed hole read keeps the card, falls back to the saved current hole, and never claims ready to submit', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { error: { message: 'boom' } } };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.unfinished.list[0]).toMatchObject({ played: [], nextHole: 4, readyToSubmit: false });
    expect(logServer).toHaveBeenCalledWith('rounds', 'unfinished-holes', expect.anything());
  });

  it('CH-11214 a failed hole read is carried to the card as a flag, so the card never reads "no holes scored"; a good read carries none', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { error: { message: 'boom' } } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ holesError: true, submitUnchecked: false });
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { data: [inProgress] }), golf_holes: { data: [] } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ holesError: false, played: [] });
  });

  it('CH-11215 a failed completed list cannot rule out a duplicate: a finished card is not ready to submit, and says its check failed', async () => {
    const all = Array.from({ length: 18 }, (_, i) => ({ round_id: 'u1', hole_number: i + 1, par: 4, score: 4 }));
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { error: { message: 'boom' } } : { data: [inProgress] }), golf_holes: { data: all } };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.rounds.error).toBe(true);
    expect(d.unfinished.list[0]).toMatchObject({ readyToSubmit: false, submitUnchecked: true, nextHole: null });
    // An unfinished card is not "submit unchecked" when it is not finished.
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { error: { message: 'boom' } } : { data: [inProgress] }), golf_holes: { data: all.slice(0, 3) } };
    expect((await loadRoundsLibrary({ playerId: 'p1', teamId: null })).unfinished.list[0]).toMatchObject({ readyToSubmit: false, submitUnchecked: false });
  });

  it('CH-11315 a completed round with no score at all is counted as left out, not dropped silently; it sets no figure', async () => {
    tables.current = {
      golf_rounds: (f) =>
        status(f) === 'completed'
          ? { data: [completedRow(), completedRow({ id: 'blank', total_score: null, front_nine: null, back_nine: null, score_to_par: null }), completedRow({ id: 'blank2', total_score: null, front_nine: null, back_nine: null })] }
          : { data: [] },
    };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.rounds.list.map((r) => r.id)).toEqual(['a0000000-0000-4000-8000-000000000001']);
    expect(d.rounds.unscored).toBe(2);
    expect(d.season.rounds).toBe(1);
    // Nothing unscored: no key at all (the shape other tests compare whole).
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [completedRow()] } : { data: [] }) };
    expect('unscored' in (await loadRoundsLibrary({ playerId: 'p1', teamId: null })).rounds).toBe(false);
  });

  it('110619 CH-11202 a failed in-progress read is its own error', async () => {
    tables.current = { golf_rounds: (f) => (status(f) === 'completed' ? { data: [] } : { error: { message: 'boom' } }) };
    const d = await loadRoundsLibrary({ playerId: 'p1', teamId: null });
    expect(d.unfinished).toEqual({ list: [], error: true });
    expect(d.rounds.error).toBe(false);
  });

  it('tee names: the colour a name spells out, and "tees" added only when missing', () => {
    expect([teeColorFor("Men's Blue"), teeColorFor('Championship'), teeColorFor('Seahawk (Black)'), teeColorFor(null)]).toEqual(['blue', null, 'black', null]);
    expect([teeLabel('Blue'), teeLabel('Qualifying Tees'), teeLabel('  '), teeLabel(null)]).toEqual(['Blue tees', 'Qualifying Tees', null, null]);
  });

  it('the season keeps the best round by strokes against par, and at most the ribbon length', () => {
    const list = PREVIEW_ROUNDS_IDLE.rounds.list;
    expect(seasonFrom(list, '2026-08-01').best).toMatchObject({ score: 69, toPar: -3, course: 'Carolina GC' });
    // Five 18-hole rounds since 1 September, two of them practice.
    expect(seasonFrom(list, '2026-09-01').rounds).toBe(3);
    expect(list.filter((r) => r.holes === 18 && r.date >= '2026-09-01')).toHaveLength(5);
  });

  it('110108 groupRounds: by month in date order, by course in order of each course’s newest round', () => {
    const list = PREVIEW_ROUNDS_IDLE.rounds.list;
    expect(groupRounds(list, 'course', '').map((g) => g.key)).toEqual(['Finley GC', 'Hope Valley CC', 'Old Chatham GC', 'Carolina GC']);
    expect(groupRounds(list, 'month', 'CHATHAM').map((g) => [g.key, g.rounds.length])).toEqual([['August 2026', 1]]);
  });
});

describe('Rounds route', () => {
  it('110801 is for players: a coach session renders nothing here (the Fairway page keeps the coach)', async () => {
    session.current = { userId: 'u1', coach: { id: 'c1' }, player: null };
    expect(await ClubhouseRoundsRoute()).toBeNull();
  });

  it('110801 a player without a team still sees their own rounds', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = null;
    tables.current = { golf_rounds: { data: [] } };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>{(await ClubhouseRoundsRoute())!}</ToastProvider>
      </LazyMotion>,
    );
    expect(screen.getByText('No rounds yet')).toBeTruthy();
  });

  it('110801 a team read that fails costs only the team clock: the rounds still show, and the failure is logged', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = new Error('Clubhouse: the player team membership read failed');
    tables.current = { golf_rounds: { data: [] } };
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>{(await ClubhouseRoundsRoute())!}</ToastProvider>
      </LazyMotion>,
    );
    expect(screen.getByText('No rounds yet')).toBeTruthy();
    expect(logServer).toHaveBeenCalledWith('rounds', 'team', expect.any(Error));
    teamOf.current = null;
  });

  it('CH-11401 the route skeleton holds the page shape and says it is loading', async () => {
    render(<RoundsSkeleton />);
    await expectCode('CH-11401');
    expect(screen.getByRole('main', { name: 'Loading your rounds' }).getAttribute('aria-busy')).toBe('true');
  });

  it('CH-11401 the desktop skeleton draws the season pane with its vs-par stage, and the first month under its heading (2026-10-18)', () => {
    render(<RoundsSkeleton />);
    const desk = code('CH-11401')!.querySelector('.ch-rd-sk-desk')!;
    expect(desk.querySelector('.ch-rd-hero > .ch-rd-sk-pane > .ch-rd-sk-stage')).not.toBeNull();
    expect(desk.querySelector('.ch-rd-grp > .ch-rd-grp__h + .ch-rd-book')).not.toBeNull();
  });

  it('the fixture in progress is the board’s: Finley GC, Blue, holes 1 to 3', () => {
    expect(PREVIEW_UNFINISHED.played.map((h) => h.score)).toEqual([4, 6, 3]);
  });
});
