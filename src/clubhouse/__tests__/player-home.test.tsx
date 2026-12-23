import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

/**
 * Player Home: the player's numbered states in docs/clubhouse/catalog/home.md, found by their number,
 * and the page's own contracts (docs/clubhouse/pages/P002-home/CONTRACT.md), found by their five-digit Bridge ID.
 * Coach Home's are in home.test.tsx, which also tests the route that hands each role its Home.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));

import { briefFor, legRows, loadPlayerHome, type ChPlayerHome } from '../data/player-home';
import type { ChRound } from '../data/season';
import type { ChRoundCache } from '../data/stats-common';
import { PlayerHome, PlayerHomeNoTeam, isPlayerFirstRun } from '../screens/home/PlayerHome';
import { noRoundsYet } from '../screens/home/model';
import { chReport, chTrail } from '../lib/track';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import { asCommandDesk } from './command-desk';
import { PREVIEW_HOME_NOW } from '../preview/fixtures';
import { PREVIEW_PLAYER_HOME, PREVIEW_PLAYER_HOME_EMPTY, PREVIEW_PLAYER_HOME_FAILED } from '../preview/fixtures-player-home';
import { previewPlayerHomePractice } from '../preview/fixtures-home-practice';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
function wrap(node: React.ReactNode) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            {node}
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
}
const home = (over: Partial<ChPlayerHome> = {}): ChPlayerHome => ({ ...PREVIEW_PLAYER_HOME, ...over });
const show = (data: ChPlayerHome = home()) => wrap(<PlayerHome data={data} now={PREVIEW_HOME_NOW} />);

function round(i: number, over: Partial<ChRound> = {}): ChRound {
  const day = String(28 - i).padStart(2, '0');
  return {
    id: `r${i}`,
    player_id: 'p1',
    course_name: 'Finley GC',
    tees_played: null,
    round_date: `2026-09-${day}`,
    round_type: 'practice',
    total_score: 72 - (i % 3),
    score_to_par: -(i % 3),
    // The nines add up to the total: the season read takes the total from them (C-15).
    front_nine: 36 - (i % 3),
    back_nine: 36,
    holes_played: 18,
    total_putts: 30,
    total_gir: 11,
    total_gir_possible: 18,
    total_fairways_hit: 9,
    total_fairways: 14,
    strokes_gained_total: 0.5,
    strokes_gained_tee: 0.8,
    strokes_gained_approach: -0.4,
    strokes_gained_around_green: 0.1,
    strokes_gained_putting: 0,
    ...over,
  };
}

beforeEach(() => {
  hapticSpy.mockClear();
  logServer.mockClear();
  router.push.mockClear();
  router.refresh.mockClear();
  vi.mocked(chReport).mockClear();
  vi.mocked(chTrail).mockClear();
  tables.current = {};
});

/** Links are followed by the browser; a test only reads where they point. */
const stopNavigation = (e: Event) => e.preventDefault();

/** A board card by its `data-tile`; Up next's slot carries the mode of whichever body it holds (`data-slot`). */
const tile = (name: string) => document.querySelector<HTMLElement>(`[data-tile="${name}"]`);
const mode = (name: string) => (name === 'upnext' ? document.querySelector('[data-slot="upnext"]') : tile(name))?.getAttribute('data-ch-mode');
const up = () => tile('upnext')!;
const phoneOn = () => {
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  return () => {
    window.matchMedia = real;
  };
};
const REAL_ID = '5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c';
const withRealRounds = (): ChPlayerHome => {
  const [first, second, third] = PREVIEW_PLAYER_HOME.latest.rounds;
  return home({ latest: { ...PREVIEW_PLAYER_HOME.latest, rounds: [{ ...first!, id: REAL_ID }, { ...second!, id: REAL_ID.replace('5b0c', '6b0c') }, third!] } });
};

describe('Player Home · desktop (the Tile board)', () => {
  it('20102 20103 the day, no brief line, Message coach to the coach’s thread; New round opens round entry', () => {
    show();
    expect(screen.getByRole('heading', { level: 1, name: 'Good afternoon, Theo' })).toBeTruthy();
    // Owner, 2026-10-06: the CoachHelm brief no longer sits under the greeting.
    expect(screen.queryByText(/Off the tee is gaining you 0\.8 strokes a round/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Message coach' }).getAttribute('href')).toBe('/golf/dashboard/messages?user=coach-maya');
    // Round entry is rebuilt for players (P011), so the button leads there.
    expect(screen.getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    // The desk is the framed head over the 12-column board, never the phone's one column.
    expect(document.querySelector('.ch-h-main--desk')).not.toBeNull();
    expect(document.querySelector('.ch-h-board')!.classList.contains('is-phone')).toBe(false);
  });

  it('an all-day event shows its day without inventing a midnight tee time or a countdown', () => {
    show(home({ next: { ...PREVIEW_PLAYER_HOME.next!, allDay: true, startLabel: 'All day', rangeLabel: 'All day' } }));
    expect(up().textContent).toContain('Qualifier · Fri · All day');
    expect(up().textContent).not.toMatch(/\d:\d\d\s?[AP]M/);
    expect(within(up()).queryByRole('timer')).toBeNull();
  });

  it('20103 Your rounds: the newest round opens its recap once it has a real id, then its two compact rows', () => {
    show(withRealRounds());
    const rounds = tile('rounds')!;
    const recaps = within(rounds).getAllByRole('link', { name: /Open recap/ });
    // The newest round's row, then the first compact row; the third round has no real id and is no link.
    expect(recaps.map((a) => a.getAttribute('href'))).toEqual([`/golf/dashboard/rounds/${REAL_ID}?from=home`, `/golf/dashboard/rounds/${REAL_ID.replace('5b0c', '6b0c')}?from=home`]);
    expect(recaps[0]!.closest('.ch-h-rd')!.classList.contains('is-newest')).toBe(true);
    cleanup();
    // Preview ids are no recap: plain rows.
    show();
    expect(within(tile('rounds')!).queryAllByRole('link', { name: /Open recap/ })).toHaveLength(0);
  });

  it('20103 Your rounds: the newest round with its course and strip, two compact rows, and Your stats; never a pager', () => {
    show();
    expect(screen.getByRole('heading', { level: 2, name: 'Your rounds' })).toBeTruthy();
    const rounds = tile('rounds')!;
    const newest = rounds.querySelector('.ch-h-rd.is-newest')!;
    expect(newest.textContent).toContain('Oakmont CC');
    expect(newest.querySelector('.ch-h-strip')).not.toBeNull();
    // The two rounds behind it are one line each: no strip.
    const compact = [...rounds.querySelectorAll('.ch-h-rd__row.is-compact')];
    expect(compact.map((r) => r.textContent)).toEqual([expect.stringContaining('Pine Needles'), expect.stringContaining('Finley GC')]);
    expect(rounds.querySelectorAll('.ch-h-strip')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Next round' })).toBeNull();
    // The title row is the way to the player's own stats, as Scoring's is.
    expect(within(rounds).getByRole('link', { name: 'Open your stats' }).getAttribute('href')).toBe('/golf/dashboard/stats');
    expect(within(tile('scoring')!).getByRole('link', { name: 'Open your stats' }).getAttribute('href')).toBe('/golf/dashboard/stats');
  });

  it('CH-1209 one card failing keeps its own error body and Try again, with no page notice', () => {
    show(home({ scoring: { points: [], error: true } }));
    expect(code('CH-1209')).toBeNull();
    expect(mode('scoring')).toBe('failed');
    expect(tile('scoring')!.textContent).toContain('Scoring didn’t load');
    expect(within(tile('scoring')!).getByRole('button', { name: 'Try again' })).toBeTruthy();
    // The cards whose reads answered are drawn as they were.
    expect(mode('rounds')).toBe('ready');
    expect(mode('week')).toBe('ready');
  });

  it('CH-2312 a new player is greeted "Welcome to the team" over a board of empty cards; a failed read is never taken for new', () => {
    expect(isPlayerFirstRun(PREVIEW_PLAYER_HOME_EMPTY)).toBe(true);
    expect(isPlayerFirstRun(PREVIEW_PLAYER_HOME_FAILED)).toBe(false);
    show(PREVIEW_PLAYER_HOME_EMPTY);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to the team');
    // Not a page of its own: the same board, each card saying what it will hold, none with a button or a chevron to press.
    expect(document.querySelector('.ch-h-main--first')).toBeNull();
    expect(document.querySelector('.ch-h-board')).not.toBeNull();
    for (const name of ['upnext', 'scoring', 'rounds', 'week', 'queue']) expect(mode(name), name).toBe('empty');
    expect(document.querySelectorAll('.ch-h-tile.is-empty button, .ch-h-tile.is-empty a')).toHaveLength(0);
    cleanup();
    // Every read failing is not "new": the loaded greeting, and each card says it didn't load.
    show(PREVIEW_PLAYER_HOME_FAILED);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, Theo');
  });

  it('CH-2317 a player whose rounds are all nines has posted: the loaded greeting, never "Welcome to the team"', () => {
    const nines: ChPlayerHome = { ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: true };
    expect(noRoundsYet(nines)).toBe(false);
    expect(isPlayerFirstRun(nines)).toBe(false);
    show(nines);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon, Theo');
    // Scoring and Your rounds both want an 18-hole round, and say so as their own empty cards (no failure, no zero).
    expect(mode('scoring')).toBe('empty');
    expect(mode('rounds')).toBe('empty');
    expect(tile('scoring')!.textContent).toContain('18-hole round');
    expect(tile('rounds')!.textContent).toContain('18-hole round');
    expect(code('CH-2302')).toBeNull();
  });

  it('CH-2312 the rounds read decides "new": no round at all is the welcome, and a failed part ahead is never taken for new', () => {
    expect(isPlayerFirstRun({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false })).toBe(true);
    expect(isPlayerFirstRun({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false, afterError: true })).toBe(false);
    expect(isPlayerFirstRun({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false, asks: null, asksError: true })).toBe(false);
    expect(isPlayerFirstRun({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false, changesError: true })).toBe(false);
    // The coach waiting on the player is not "new": the loaded greeting, with their From your coach card saying what waits.
    expect(isPlayerFirstRun({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false, asks: { rsvps: 0, acks: 2, tasksDue: 0 } })).toBe(false);
    expect(isPlayerFirstRun({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false, asks: { rsvps: 0, acks: 0, tasksDue: 0 } })).toBe(true);
    show({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome to the team');
  });

  // Player audit 13 Dec 2026: Messages asked "2 need your acknowledgement" while Home drew only the welcome. A player the coach is
  // waiting on gets the loaded greeting and their From your coach card with the count.
  it('CH-2312 a new player the coach is waiting on gets From your coach with its count, never a card that says nothing is waiting', () => {
    const owing: ChPlayerHome = { ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: false, asks: { rsvps: 0, acks: 2, tasksDue: 0 } };
    expect(isPlayerFirstRun({ ...owing, asks: { rsvps: 0, acks: 0, tasksDue: 0 } })).toBe(true);
    expect(isPlayerFirstRun(owing)).toBe(false);
    expect(isPlayerFirstRun({ ...owing, asks: { rsvps: 1, acks: 0, tasksDue: 0 } })).toBe(false);
    expect(isPlayerFirstRun({ ...owing, asks: { rsvps: 0, acks: 0, tasksDue: 1 } })).toBe(false);
    show(owing);
    expect(document.querySelector('.ch-h-main--first')).toBeNull();
    expect(mode('queue')).toBe('ready');
    expect(tile('queue')!.textContent).toContain('2 to acknowledge');
    expect(screen.queryByText('Nothing from your coach')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe('Welcome to the team');
  });

  it('CH-2313 a player on no team', () => {
    wrap(<PlayerHomeNoTeam />);
    expect(code('CH-2313')!.textContent).toMatch(/aren’t on a team yet/);
    // A player joins a team from Golf profile (CH-8302).
    expect(screen.getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=golf');
  });
});

describe('Player Home · phone (the one-column board)', () => {
  let restore = () => {};
  beforeEach(() => {
    restore = phoneOn();
  });
  afterEach(() => restore());

  it('20103 on the phone Your rounds opens its newest round’s recap once the round has a real id', () => {
    show(withRealRounds());
    const newest = within(tile('rounds')!).getAllByRole('link', { name: /Open recap/ })[0]!;
    expect(newest.getAttribute('href')).toBe(`/golf/dashboard/rounds/${REAL_ID}?from=home`);
  });

  it('CH-2309 nothing ahead: Up next is its empty card, with no Add event (a player can’t add team events)', () => {
    show(home({ next: null, today: [] }));
    expect(mode('upnext')).toBe('empty');
    expect(up().textContent).toContain('No events coming up');
    expect(up().textContent).toContain('Your coach’s practices and events will show here with a countdown.');
    expect(screen.queryByRole('link', { name: /Add event|New event/ })).toBeNull();
    expect(within(up()).queryAllByRole('link')).toHaveLength(0);
    expect(within(up()).queryAllByRole('button')).toHaveLength(0);
  });

  it('CH-2316 F-0006 nothing left this week: Up next is the first event after it, as the same green card', () => {
    const after = { ...PREVIEW_PLAYER_HOME.next!, id: 'range', title: 'Range session', type: 'practice' as const, date: '2026-10-20', allDay: false, startLabel: '4:00 PM', rangeLabel: '4:00 PM', startIso: '2026-10-20T20:00:00Z', endIso: null, location: 'Range' };
    show(home({ next: null, today: [], after }));
    expect(mode('upnext')).toBe('ready');
    expect(up().textContent).toContain('Practice · Tue · 4:00 PM');
    expect(up().textContent).toContain('Range session');
    expect(up().getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-10-20&event=range');
    expect(screen.queryByText('No events coming up')).toBeNull();
    expect(screen.queryByRole('link', { name: /Add event/ })).toBeNull();
  });

  it('F-0001 a trip with no event is Up next, counting down to when it leaves, and opens on Team Hub', () => {
    const trip = {
      ...PREVIEW_PLAYER_HOME.next!,
      id: 'trip-t1', title: 'Fall Invitational', type: 'travel' as const, date: '2026-10-15', allDay: true, startLabel: 'All day', rangeLabel: 'Thu, Oct 15 – Sat 17',
      startIso: '2026-10-15T00:00:00Z', endIso: '2026-10-17T00:00:00Z', location: 'Pinehurst', invitees: null, going: null, mine: null,
      trip: { id: 't1', leaves: '2026-10-15T11:30:00.000Z', back: '2026-10-17' },
    };
    show(home({ next: trip }));
    const card = up();
    expect(card.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=t1');
    expect(card.textContent).toContain('Leaves tomorrow · 7:30 AM');
    expect(card.textContent).toContain('Fall Invitational');
    expect(card.textContent).toContain('Pinehurst');
    // An all-day row, but the trip has a departure time: the countdown runs to it (16 h 50 min from the preview's clock).
    expect(within(card).getByRole('timer').getAttribute('aria-label')).toBe('Leaves in 16 hours and 50 minutes');
  });

  it('CH-2223 nothing left this week and what comes after it didn’t load: Up next says so, never "No events coming up"', () => {
    show(home({ next: null, today: [], after: null, afterError: true }));
    expect(mode('upnext')).toBe('failed');
    expect(screen.queryByText('No events coming up')).toBeNull();
    expect(up().textContent).toContain('Up next didn’t load');
    expect(within(up()).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('CH-2317 on the phone, nines only: Scoring and Your rounds are their own empty cards, never the welcome', () => {
    show({ ...PREVIEW_PLAYER_HOME_EMPTY, hasRounds: true });
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe('Welcome to the team');
    expect(mode('scoring')).toBe('empty');
    expect(mode('rounds')).toBe('empty');
  });
});

describe('Player Home · the loader', () => {

  it('20804 a player’s week names no one: today’s event reads a count, never teammates’ names', async () => {
    const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: { data: [{ id: 'e1', title: 'Putting ladder', event_type: 'practice', start_time: `${d}T21:30:00Z`, end_time: `${d}T22:30:00Z`, all_day: false, location: 'Green 2' }] },
      golf_event_attendance: { data: [{ id: 'x1', event_id: 'e1', player_id: 'p-priya', status: 'accepted' }, { id: 'x2', event_id: 'e1', player_id: 'p-ava', status: 'pending' }] },
      golf_rounds: { data: [] },
      golf_team_members: { data: [{ player: { id: 'p-priya', first_name: 'Priya', last_name: 'Natarajan', graduation_year: 2027 } }] },
    };
    const data = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' });
    const row = data.week.agenda.find((r) => r.id === 'e1')!;
    expect(row.detail).toBe('Green 2 · 2 players');
    expect(data.today[0]!.invitees).toEqual([]);
    expect(JSON.stringify(data)).not.toMatch(/Priya|undefined/);
  });

  it('CH-2215 rounds that fail: no brief, no legs, the scoring notice', async () => {
    tables.current = { golf_rounds: { error: { message: 'boom' } }, golf_events: { data: [] } };
    const data = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' });
    expect(data.scoring.error).toBe(true);
    expect(data.latest.error).toBe(true);
    expect(data.brief).toBeNull();
    expect(data.legs).toBeNull();
  });

  it('CH-2317 a player with only nines has posted: hasRounds, though no 18-hole round is listed', async () => {
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: { data: [] },
      golf_rounds: { data: [round(0, { holes_played: 9, back_nine: null, total_score: 36, front_nine: 36, total_putts: 15 })] },
    };
    const data = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' });
    expect(data.hasRounds).toBe(true);
    expect(data.latest.rounds).toEqual([]);
    expect(data.scoring.points).toEqual([]);
    expect(noRoundsYet(data)).toBe(false);
    // No round at all is the other answer; a failed read is neither.
    tables.current = { golf_events: { data: [] }, golf_rounds: { data: [] } };
    expect((await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' })).hasRounds).toBe(false);
    tables.current = { golf_events: { data: [] }, golf_rounds: { error: { message: 'boom' } } };
    const failed = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' });
    expect(failed.hasRounds).toBe(false);
    expect(noRoundsYet(failed)).toBe(false);
  });

  it('CH-2225 the hub’s reads failing is asksError, never a row that hides', async () => {
    // No answer for the hub's events RPC: PostgREST's "function not found".
    tables.current = { golf_events: { data: [] }, golf_rounds: { data: [] } };
    const data = await loadPlayerHome({ teamId: 't1', playerId: 'p1', firstName: 'Theo' });
    expect(data.asks).toBeNull();
    expect(data.asksError).toBe(true);
  });

  it('legRows weights by attempts (never a mean of percentages) and trends oldest first', () => {
    // Greens come from each round's stats row, never the round's own columns (DF-P-01): the columns here say otherwise and are not read.
    const gc = (id: string, hit: number, of: number) => [id, { round_id: id, greens_hit: hit, greens_total: of } as ChRoundCache] as const;
    const two = [round(0, { total_gir: 3, total_gir_possible: 18 }), round(1, { total_gir: 2, total_gir_possible: 2 })];
    const rows = legRows(two, new Map([gc(two[0]!.id, 18, 18), gc(two[1]!.id, 0, 2)]), null, {
      tee: null,
      approach: null,
      around: null,
      putting: null,
    });
    const approach = rows.find((r) => r.key === 'approach')!;
    expect(approach.value).toBe(90);
    expect(approach.trend).toEqual([0, 100]);
    expect(approach.note).toBe('18 of 20 greens in the last 2 rounds');
  });

  it('briefFor names the best leg gaining, or the leg costing most', () => {
    const legs = legRows([], new Map(), null, { tee: 0.8, approach: -0.4, around: 0.1, putting: 0 });
    expect(briefFor([round(0), round(1), round(2)], legs)).toBe('Your last three rounds average 71.0. Off the tee is gaining you 0.8 strokes a round.');
    const losing = legRows([], new Map(), null, { tee: -0.2, approach: -0.9, around: null, putting: null });
    expect(briefFor([round(0)], losing)).toBe('Your last round was 72. Approach is costing the most, 0.9 strokes a round.');
    expect(briefFor([], legs)).toBeNull();
  });
});

type Filters = Array<[string, unknown[]]>;
const player = { teamId: 't1', playerId: 'p1', firstName: 'Theo' };

describe('Player Home · what the loader reads and whom it names', () => {
  afterEach(() => vi.useRealTimers());

  it('20804 a player’s payload holds no teammate’s name or id, and a competition later in the week reads a count', async () => {
    // Monday 12 October, noon in New York.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-12T16:00:00Z'));
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: {
        data: [
          { id: 'e1', title: 'Putting ladder', event_type: 'practice', start_time: '2026-10-12T21:30:00Z', end_time: '2026-10-12T22:30:00Z', all_day: false, location: 'Green 2' },
          { id: 'e2', title: 'Pinehurst qualifier', event_type: 'qualifier', start_time: '2026-10-15T12:42:00Z', end_time: null, all_day: false, location: null, requires_rsvp: true },
        ],
      },
      golf_event_attendance: {
        data: [
          { id: 'x1', event_id: 'e1', player_id: 'p-priya', status: 'accepted' },
          { id: 'x2', event_id: 'e1', player_id: 'p-ava', status: 'pending' },
          { id: 'x3', event_id: 'e2', player_id: 'p-priya', status: 'accepted' },
          { id: 'x4', event_id: 'e2', player_id: 'p-ava', status: 'pending' },
        ],
      },
      golf_team_members: { data: [{ player: { id: 'p-priya', first_name: 'Priya', last_name: 'Natarajan', graduation_year: 2027 } }] },
      golf_rounds: { data: [] },
    };
    const data = await loadPlayerHome(player);
    expect(data.week.agenda.map((r) => r.detail)).toEqual(['Green 2 · 2 players', 'First tee 8:42 · 1 of 2 accepted']);
    expect(data.today[0]!.invitees).toEqual([]);
    expect(data.next!.invitees).toEqual([]);
    expect(JSON.stringify(data)).not.toMatch(/p-priya|p-ava|priya|natarajan/i);
    // The same qualifier without RSVP reads no confirmed count (owner, 2026-10-08).
    const events = tables.current.golf_events as { data: Array<Record<string, unknown>> };
    events.data[1]!.requires_rsvp = false;
    const off = await loadPlayerHome(player);
    expect(off.week.agenda.map((r) => r.detail)).toEqual(['Green 2 · 2 players', 'First tee 8:42']);
  });

  it('20805 Message coach goes to the coach who created the team, else a coach with an account, else plain Messages', async () => {
    const coachesRead: Filters[] = [];
    const run = async (team: object, coaches: { data?: unknown; error?: unknown }) => {
      tables.current = {
        golf_team_settings: { data: { timezone: 'America/New_York' } },
        golf_events: { data: [] },
        golf_rounds: { data: [] },
        golf_teams: { data: team },
        golf_coaches: (filters) => {
          coachesRead.push(filters);
          return coaches;
        },
      };
      return loadPlayerHome(player);
    };
    const two = { data: [{ id: 'c-a', user_id: 'u-a' }, { id: 'c-b', user_id: 'u-b' }] };
    const team = { gender: 'men', created_by: 'c-b', organization_id: 'o1' };
    expect((await run(team, two)).coachUserId).toBe('u-b');
    // Only the team's own organisation's coaches, and only ones with an account.
    expect(coachesRead[0]).toContainEqual(['eq', ['organization_id', 'o1']]);
    expect(coachesRead[0]).toContainEqual(['not', ['user_id', 'is', null]]);
    // The creating coach has no account (or has left): the organisation's first.
    expect((await run({ ...team, created_by: 'c-gone' }, two)).coachUserId).toBe('u-a');
    // No organisation, no coach with an account, or coaches that don't load: nobody is named.
    expect((await run({ ...team, organization_id: null }, two)).coachUserId).toBeNull();
    expect((await run(team, { data: [] })).coachUserId).toBeNull();
    logServer.mockClear();
    expect((await run(team, { error: { message: 'boom' } })).coachUserId).toBeNull();
    expect(logServer).toHaveBeenCalledWith('home', 'coaches', expect.anything());
  });

  it('20805 Message coach opens the coach’s thread (?user=), or Messages itself when no coach is known', () => {
    const view = show();
    expect(screen.getByRole('link', { name: 'Message coach' }).getAttribute('href')).toBe('/golf/dashboard/messages?user=coach-maya');
    view.unmount();
    show(home({ coachUserId: null }));
    expect(screen.getByRole('link', { name: 'Message coach' }).getAttribute('href')).toBe('/golf/dashboard/messages');
  });
});

describe('Player Home · the page’s own contracts (desktop)', () => {
  beforeEach(() => {
    document.addEventListener('click', stopNavigation, true);
  });
  afterEach(() => {
    document.removeEventListener('click', stopNavigation, true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('20806 Player Home draws none of the coach’s controls or figures, and N does nothing', async () => {
    // On a desk, where a page's N would listen (#2874).
    onTestFinished(asCommandDesk());
    const user = userEvent.setup();
    show();
    for (const name of [/Message team/, /New event/, 'Plan', 'Add event', 'Full roster', 'Player stats']) expect(screen.queryByRole('link', { name })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Leaderboard' })).toBeNull();
    expect(screen.queryByRole('table', { name: 'Leaderboard' })).toBeNull();
    // No link to another player's stats or thread.
    expect(document.querySelector('a[href*="player="]')).toBeNull();
    await user.keyboard('n');
    expect(router.push).not.toHaveBeenCalled();
  });
});


describe('Player Home · the phone, the page’s own contracts', () => {
  let restore = () => {};
  beforeEach(() => {
    restore = phoneOn();
    document.addEventListener('click', stopNavigation, true);
  });
  afterEach(() => {
    restore();
    document.removeEventListener('click', stopNavigation, true);
    vi.restoreAllMocks();
  });

  it('21901 at 820px and below the player gets the phone Home, never the desktop page shrunk: the date and greeting, the two keys, then Up next, Scoring, Your rounds, This week and From your coach in that order', () => {
    show();
    const main = screen.getByRole('main', { name: 'Home' });
    expect(main.className).toContain('ch-hm--player');
    // None of the desktop page is drawn beside it.
    expect(document.querySelector('.ch-h-main')).toBeNull();
    const head = main.querySelector('.ch-h-bhead')!;
    expect(head.querySelector('.ch-h-bhead__date')?.textContent).toBe(PREVIEW_PLAYER_HOME.todayLabel);
    expect(head.querySelector('h1')?.textContent).toBe(PREVIEW_PLAYER_HOME.greeting);
    // The two keys sit in the head, before the board.
    expect(head.querySelector('.ch-ph-acts')).not.toBeNull();
    expect(within(head as HTMLElement).getByText('Message coach')).toBeTruthy();
    expect(within(head as HTMLElement).getByText('New round')).toBeTruthy();
    expect(main.querySelector('.ch-hm-body')!.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    // One column, in the order a player reads it; the week holds the seven days.
    const board = main.querySelector('.ch-h-board')!;
    expect(board.classList.contains('is-phone')).toBe(true);
    expect([...board.querySelectorAll('[data-tile]')].map((t) => t.getAttribute('data-tile'))).toEqual(['upnext', 'scoring', 'rounds', 'week', 'queue']);
    expect(main.querySelectorAll('.ch-h-wk li')).toHaveLength(7);
  });

  it('21901 with the practice plan on, Today’s plan sits between Up next and Scoring', () => {
    wrap(<PlayerHome data={home()} now={PREVIEW_HOME_NOW} practice={previewPlayerHomePractice('published')} />);
    const board = document.querySelector('.ch-h-board')!;
    expect(board.classList.contains('is-noplan')).toBe(false);
    expect([...board.querySelectorAll('[data-tile]')].map((t) => t.getAttribute('data-tile'))).toEqual(['upnext', 'plan', 'scoring', 'rounds', 'week', 'queue']);
  });

  it('20806 the phone draws none of the coach’s controls either: no Plan, no Add event, no New event, no quick event types', () => {
    show(home({ next: null, today: [] }));
    for (const name of ['Plan', 'Add event', 'New event', 'Practice', 'Qualifier', 'Tournament', 'Meeting', 'Invite players']) expect(screen.queryByRole('link', { name })).toBeNull();
    expect(mode('upnext')).toBe('empty');
  });

  it('21703 on the phone, Message coach is a link and is silent (Article XX)', async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole('link', { name: 'Message coach' }));
    expect(hapticSpy.mock.calls).toEqual([]);
  });
});

void waitFor;

describe('Player Home · what the coach is waiting on, and the player’s own reply (wave 7)', () => {
  it('item 1: From your coach is a card with the total and its largest kind, opening a list of what waits; Nothing from your coach when none', async () => {
    const user = userEvent.setup();
    const view = show();
    const queue = tile('queue')!;
    expect(queue.querySelector('.ch-h-total')!.textContent).toBe('5');
    expect(queue.querySelector('.ch-h-qline')!.textContent).toBe('2 to accept');
    // A tap opens the list: every kind, and the way to Team Hub.
    await user.click(within(queue).getByRole('button', { name: /^From your coach: 5/ }));
    const sheet = document.querySelector('dialog')!;
    expect(sheet.textContent).toContain('2 to accept · 1 to acknowledge · 2 tasks due');
    expect(within(sheet as HTMLElement).getByRole('link', { name: /From your coach/ }).getAttribute('href')).toBe('/golf/dashboard/team-hub');
    view.unmount();
    for (const asks of [null, { rsvps: 0, acks: 0, tasksDue: 0 }]) {
      const again = show(home({ asks }));
      expect(mode('queue')).toBe('empty');
      expect(tile('queue')!.textContent).toContain('Nothing from your coach');
      // An empty card is no button: a player has nothing to press there.
      expect(within(tile('queue')!).queryAllByRole('button')).toHaveLength(0);
      again.unmount();
    }
    show(home({ asks: { rsvps: 1, acks: 0, tasksDue: 1 } }));
    expect(tile('queue')!.querySelector('.ch-h-total')!.textContent).toBe('2');
    expect(tile('queue')!.querySelector('.ch-h-qline')!.textContent).toBe('1 to accept');
  });

  it('CH-2225 what the coach is waiting on didn’t load: the card says so with Try again, never an empty "Nothing from your coach"', () => {
    show(home({ asks: null, asksError: true }));
    expect(mode('queue')).toBe('failed');
    expect(screen.queryByText('Nothing from your coach')).toBeNull();
    const queue = tile('queue')!;
    expect(queue.textContent).toContain('From your coach didn’t load');
    expect(queue.textContent).toContain('Nothing was lost.');
    expect(within(queue).getByRole('button', { name: 'Try again' })).toBeTruthy();
    cleanup();
    // With another part failing too, the page's one notice names them and each card keeps only its title and "Didn’t load" (CH-1209).
    show(home({ asks: null, asksError: true, latest: { ...PREVIEW_PLAYER_HOME.latest, rounds: [], error: true } }));
    expect(code('CH-1209')!.textContent).toMatch(/what your coach is waiting on/);
    expect(code('CH-1209')!.textContent).toContain('didn’t load');
    for (const name of ['queue', 'rounds']) {
      expect(tile(name)!.textContent, name).toContain('Didn’t load');
      expect(within(tile(name)!).queryByRole('button', { name: 'Try again' }), name).toBeNull();
    }
  });

  it('item 8: Up next says Accepted, or To accept, from the player’s own reply; nothing when unknown', () => {
    const view = show();
    expect(within(up()).getByText('Accepted')).toBeTruthy();
    expect(within(up()).queryByRole('button', { name: /^Accept/ })).toBeNull();
    view.unmount();
    const needed = show(home({ next: { ...PREVIEW_PLAYER_HOME.next!, mine: 'needed' } }));
    expect(within(up()).getByText('To accept')).toBeTruthy();
    // The card asks: its Accept is a button of its own, above the card's link.
    expect(within(up()).getByRole('button', { name: /^Accept/ })).toBeTruthy();
    needed.unmount();
    show(home({ next: { ...PREVIEW_PLAYER_HOME.next!, mine: null } }));
    expect(within(up()).queryByText('Accepted')).toBeNull();
    expect(within(up()).queryByText('To accept')).toBeNull();
  });

  it('item 22a: the preview week’s weekdays are their dates’ own (14 October 2026 is a Wednesday)', () => {
    const long = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
    expect(PREVIEW_PLAYER_HOME.todayLabel).toBe(long.format(new Date('2026-10-14T12:00:00Z')));
    const short = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' });
    for (const d of PREVIEW_PLAYER_HOME.week.days) expect(d.weekday, d.date).toBe(short.format(new Date(`${d.date}T12:00:00Z`)));
    expect(short.format(new Date(`${PREVIEW_PLAYER_HOME.next!.date}T12:00:00Z`))).toBe(PREVIEW_PLAYER_HOME.week.agenda.find((r) => r.when === 'later')!.timeLabel);
  });
});

describe('Player Home · the Scoring card on the redesign', () => {
  it('CH-2310 fewer than two 18-hole rounds: Scoring is its empty card and says when the line starts', () => {
    show(home({ scoring: { points: PREVIEW_PLAYER_HOME.scoring.points.slice(0, 1), error: false } }));
    expect(mode('scoring')).toBe('empty');
    expect(tile('scoring')!.textContent).toContain('Your scoring line starts with your second 18-hole round.');
    cleanup();
    show(home({ scoring: { points: [], error: false } }));
    expect(mode('scoring')).toBe('empty');
    expect(tile('scoring')!.textContent).toContain('No scoring line yet');
  });

  it('CH-2212 22301 the scoring tile that crashes is contained, reported high as home.form; the rest of Home stays', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    show(home({ scoring: { error: false, points: null as never } }));
    expect(document.querySelector('[data-ch-code="CH-2212"]')!.textContent).toMatch(/Scoring couldn’t be shown/);
    await vi.waitFor(() => expect(chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface: 'home.form', severity: 'high' })));
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    quiet.mockRestore();
  });
});

describe('Player Home · what the loader reads, on the redesign', () => {
  it('20803 20805 reads only the player’s own rounds, names no other invitee, and finds the coach', async () => {
    const roundsQueries: Filters[] = [];
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: { data: [] },
      golf_rounds: (f) => {
        roundsQueries.push(f);
        return { data: [round(0), round(1), round(2), round(3)] };
      },
      golf_players: { data: { handicap_index: 2.1, handicap: null } },
      // created_by is a golf_coaches.id (not a user id), as on every live team.
      golf_teams: { data: { gender: 'men', created_by: 'c-head', organization_id: 'o1' } },
      golf_coaches: { data: [{ id: 'c-asst', user_id: 'u-asst' }, { id: 'c-head', user_id: 'u-head' }] },
      golf_holes: { data: [] },
      golf_pga_standards: { data: [{ metric_id: 'gir_pct', pga_tour_value: 60 }] },
    };
    const data = await loadPlayerHome(player);
    expect(roundsQueries[0]).toContainEqual(['in', ['player_id', ['p1']]]);
    expect(data.coachUserId).toBe('u-head');
    expect(data.handicap).toBe(2.1);
    expect(data.greeting).toMatch(/, Theo$/);
  });
  it('SET-C36: a stored 0 with no index is not a known scratch; an index of 0 is', async () => {
    const answer = (row: { handicap_index: number | null; handicap: number | null }) => ({
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: { data: [] },
      golf_rounds: { data: [round(0)] },
      golf_players: { data: row },
      golf_teams: { data: { gender: 'men', created_by: null, organization_id: 'o1' } },
      golf_coaches: { data: [] },
      golf_holes: { data: [] },
      golf_pga_standards: { data: [] },
    });
    tables.current = answer({ handicap_index: null, handicap: 0 });
    expect((await loadPlayerHome(player)).handicap).toBeNull();
    tables.current = answer({ handicap_index: 0, handicap: null });
    expect((await loadPlayerHome(player)).handicap).toBe(0);
    tables.current = answer({ handicap_index: null, handicap: 6 });
    expect((await loadPlayerHome(player)).handicap).toBe(6);
  });

  // `trackedHoles`: whether golf_round_tracked_holes (migration 20261216153200) is in the database. With it, which rounds were
  // shot-tracked is one RPC call; without it (PGRST202, before the migration is applied) the loader reads golf_shots as it did.
  async function tablesRead(trackedHoles: 'function' | 'missing') {
    const seen: Array<{ table: string; filters: Filters }> = [];
    const answers: Record<string, object> = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: { data: [] },
      golf_rounds: { data: [round(0), round(1)] },
      golf_players: { data: { handicap_index: 2.1, handicap: null } },
      golf_teams: { data: { gender: 'men', created_by: 'c1', organization_id: 'o1' } },
      golf_coaches: { data: [{ id: 'c1', user_id: 'u1' }] },
      // One post asking for an acknowledgement, so the player's own acknowledgements are read too.
      golf_announcements: { data: [{ id: 'a1', title: 'Waiver', requires_acknowledgement: true, is_test: false }] },
    };
    // Any table not listed still answers (empty) and is written down, so a new read cannot slip by.
    if (trackedHoles === 'missing') answers['rpc:golf_round_tracked_holes'] = { error: { code: 'PGRST202', message: 'Could not find the function' } };
    tables.current = new Proxy({} as import('./supabase-fake').ChFakeTables, {
      get: (_t, table: string) => (filters: Filters) => {
        seen.push({ table, filters: [...filters] });
        return answers[table] ?? { data: [] };
      },
    });
    await loadPlayerHome(player);
    return { seen, read: [...new Set(seen.map((s) => s.table))].sort() };
  }
  // golf_announcements and golf_announcement_acknowledgements: the Asks count's posts (owed-acks.ts), on Home's own client;
  // RLS shows a player only the posts addressed to them and only their own acknowledgements.
  const READ_BUT_SHOTS = ['golf_announcement_acknowledgements', 'golf_announcements', 'golf_coaches', 'golf_event_attendance', 'golf_events', 'golf_holes', 'golf_pga_standards', 'golf_players', 'golf_rounds', 'golf_task_assignments', 'golf_team_settings', 'golf_teams', 'golf_travel_itineraries', 'rpc:get_player_hub_events'];

  it('20803 the tables read are exactly the player’s own and the team’s calendar: no roster, and every round id is theirs', async () => {
    const { seen, read } = await tablesRead('function');
    // rpc:golf_round_tracked_holes: which of their own rounds were shot-tracked, for the one strokes gained estimate policy
    // (S2, stats audit 2026-12-02), in one call; golf_shots is not read when the function answers.
    expect(read).toEqual([...READ_BUT_SHOTS, 'rpc:golf_round_tracked_holes'].sort());
    expect(read).not.toContain('golf_team_members');
    const asked = seen.filter((s) => s.table === 'rpc:golf_round_tracked_holes').flatMap((s) => s.filters.map(([, [args]]) => (args as { p_round_ids: string[] }).p_round_ids));
    expect(asked.length).toBeGreaterThan(0);
    for (const ids of asked) expect(ids.every((id) => id === 'r0' || id === 'r1')).toBe(true);
    const filtersOf = (table: string) => seen.filter((s) => s.table === table).flatMap((s) => s.filters);
    // Their own replies and their own tasks: never a teammate's.
    for (const table of ['golf_event_attendance', 'golf_task_assignments', 'golf_announcement_acknowledgements']) {
      for (const r of seen.filter((s) => s.table === table)) expect(r.filters).toContainEqual(['eq', ['player_id', 'p1']]);
    }
    expect(filtersOf('golf_rounds')).toContainEqual(['in', ['player_id', ['p1']]]);
    expect(filtersOf('golf_players')).toContainEqual(['eq', ['id', 'p1']]);
    expect(filtersOf('golf_announcements')).toContainEqual(['eq', ['team_id', player.teamId]]);
    expect(filtersOf('golf_announcements')).toContainEqual(['eq', ['is_test', false]]);
    // The team's trips (F-0001), as Team Hub shows every member: this team's, never a test trip.
    expect(filtersOf('golf_travel_itineraries')).toContainEqual(['eq', ['team_id', player.teamId]]);
    expect(filtersOf('golf_travel_itineraries')).toContainEqual(['eq', ['is_test', false]]);
  });

  it('20803 before golf_round_tracked_holes is applied, the same reads with golf_shots for it, and every shot read is of their own rounds', async () => {
    const { seen, read } = await tablesRead('missing');
    // golf_shots: which of their own rounds were shot-tracked, read as before the function (its PGRST202 is the fallback's cue).
    expect(read).toEqual([...READ_BUT_SHOTS, 'golf_shots', 'rpc:golf_round_tracked_holes'].sort());
    expect(read).not.toContain('golf_team_members');
    const shotRounds = seen.filter((s) => s.table === 'golf_shots').flatMap((s) => s.filters.filter(([op, [col]]) => op === 'in' && col === 'round_id').map(([, [, ids]]) => ids as string[]));
    expect(shotRounds.length).toBeGreaterThan(0);
    for (const ids of shotRounds) expect(ids.every((id) => id === 'r0' || id === 'r1')).toBe(true);
  });

  it('22101 a failed read never throws: the page loads, each section says it failed, and every read is logged', async () => {
    const boom = { error: { message: 'boom' } };
    tables.current = { golf_team_settings: boom, golf_events: boom, golf_rounds: boom, golf_players: boom, golf_teams: boom };
    const gone = await loadPlayerHome(player);
    expect(gone.week.error).toBe(true);
    expect(gone.latest.error).toBe(true);
    expect(gone.scoring.error).toBe(true);
    expect(gone.legs).toBeNull();
    expect(gone.brief).toBeNull();
    expect(gone.coachUserId).toBeNull();
    expect(gone.handicap).toBeNull();
    for (const r of ['timezone', 'events', 'rounds', 'player', 'team']) expect(logServer).toHaveBeenCalledWith('home', r, expect.anything());

    // The rounds load; the hole-by-hole scores, the Tour benchmarks and the coaches do not.
    logServer.mockClear();
    tables.current = {
      golf_team_settings: { data: { timezone: 'America/New_York' } },
      golf_events: { data: [] },
      golf_rounds: { data: [round(0), round(1), round(2)] },
      golf_teams: { data: { gender: 'men', created_by: 'c1', organization_id: 'o1' } },
      golf_holes: boom,
      golf_pga_standards: boom,
      golf_coaches: boom,
    };
    const part = await loadPlayerHome(player);
    expect(part.latest).toMatchObject({ error: false, holesError: true });
    expect(part.legs).toMatchObject({ benchError: true });
    expect(part.coachUserId).toBeNull();
    for (const r of ['holes', 'tourBenchmarks', 'coaches']) expect(logServer).toHaveBeenCalledWith('home', r, expect.anything());
  });
});
