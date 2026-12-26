import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seenFirstViews } from './first-views-seen';

/**
 * Home: every numbered state in docs/clubhouse/catalog/home.md, found by its number,
 * and the page's own contracts (docs/clubhouse/pages/P002-home/CONTRACT.md), found by
 * their five-digit Bridge ID. Player Home's states are in player-home.test.tsx.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const redirectSpy = vi.hoisted(() =>
  vi.fn((to: string): never => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
);
vi.mock('next/navigation', () => ({ useRouter: () => router, redirect: redirectSpy, usePathname: () => '/golf/dashboard' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
// Home mounts the class-day line; these tests are about the board, so the live class-day channel is not opened.
vi.mock('../lib/use-class-day', () => ({ useTeamClassDay: () => ({ day: null, status: 'idle', now: Date.now(), refetch: async () => {} }), refetchTeamClassDay: async () => {} }));
vi.mock('../lib/phone-hint', () => ({ marksHint: () => Promise.resolve([]) }));
// Home's Add event reads the editor's inputs on a press (MAC-03); here they never come, so a click goes to Calendar as before.
vi.mock('../data/event-editor-inputs', () => ({ getEventEditorInputs: async () => null }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));

// The dashboard page (src/app/golf/(dashboard)/dashboard/page.tsx) is the route: its session, flag and team
// resolvers are the only things faked. The loaders and screens under it are the real ones.
const session = vi.hoisted(() => ({ current: null as unknown }));
const flag = vi.hoisted(() => ({ coach: true, player: true }));
const requestCache = vi.hoisted(() => ({ coachTeam: vi.fn(), playerTeam: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => session.current }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: (role: 'coach' | 'player') => flag[role], statsRedesignEnabled: () => false }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({
  // Clubhouse reads the three-way resolution (a failed read is not "no team"); the stub's team id stands for 'ok'.
  resolveCoachActiveTeamForRequest: async (...args: unknown[]) => {
    const teamId = await (requestCache.coachTeam as (...a: unknown[]) => Promise<string | null | { status: string }>)(...args);
    if (teamId && typeof teamId === 'object') return teamId; // a test hands the resolution itself, e.g. { status: 'failed' }
    return teamId ? { status: 'ok', teamId } : { status: 'none' };
  },
  resolveCoachActiveTeamIdForRequest: requestCache.coachTeam,
  getActivePlayerTeamMembership: requestCache.playerTeam,
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/redesign/flag', () => ({ fairwayScope: (c: string) => c }));
vi.mock('@/app/golf/actions/dashboard-data', () => ({
  getCachedCoachDashboardData: async () => ({ teamName: 'Varsity', joinCode: 'ABC', stats: {}, recentRounds: [], topPlayers: [], calendarEvents: [], teamScoringTrend: [], timezone: 'America/New_York' }),
  getCachedPlayerDashboardData: async () => ({ teamName: 'Varsity', stats: { handicap: null }, recentRounds: [], timezone: 'America/New_York' }),
}));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: async () => ({ success: false }) }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: async () => null }));
vi.mock('@/app/golf/actions/teams', () => ({ getTeamJoinRequests: async () => ({ success: true, data: [] }) }));

import GolfDashboardPage from '@/app/golf/(dashboard)/dashboard/page';
import { loadCoachHome, teamForm, type ChCoachHome, type ChHomeEvent } from '../data/home';
import { statsRowsOf } from './stats-rows';
import { groupByPlayer, seasonStartDate, type ChRound } from '../data/season';
import { previousInFilter, roundsInFilter } from '../data/stats-common';
import { filterFor } from '../data/stats-filter';
import { weightedMean } from '../data/stats-weight';
import { CoachHome, CoachHomeNoTeam } from '../screens/home/CoachHome';
import { HomeSkeleton } from '../screens/home/HomeSkeleton';
import { RoundSheet, roundPeek } from '../screens/home/RoundSheet';
import { RoundsTile } from '../screens/home/RoundsTile';
import { WeekTile } from '../screens/home/WeekTile';
import { Leaderboard } from '../screens/home/Leaderboard';
import { PlayerHome, PlayerHomeNoTeam } from '../screens/home/PlayerHome';
import { chReport, chTrail } from '../lib/track';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';

/** Home's team form over rounds that carry their figures, handed over as their stats rows (DF-P-01). */
const teamFormOf = (full: ChRound[], week: number) => teamForm(full, statsRowsOf(full), week);
import {
  PREVIEW_HOME,
  PREVIEW_HOME_EMPTY,
  PREVIEW_HOME_NOW,
  PREVIEW_HOME_NO_EVENTS,
  PREVIEW_HOME_QUEUE_FAILED,
} from '../preview/fixtures';
import { crashReported } from './_crash-report';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
/** A board card by its `data-tile` (RD-002), and Up next's slot, whose mode says what is on it (the green card has none of its own). */
const tile = (name: string) => document.querySelector(`[data-tile="${name}"]`) as HTMLElement;
const slotMode = () => document.querySelector('[data-slot="upnext"]')!.getAttribute('data-ch-mode');
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
function wrap(node: React.ReactNode) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
const load = () => loadCoachHome({ teamId: 't1', coachName: 'Maya Reyes' });
const logged = (read: string) => expect(logServer).toHaveBeenCalledWith('home', read, expect.anything());

/** An event today at 3pm Eastern, inside the loader's week window. */
function todayEvent(over: Record<string, unknown> = {}) {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return { id: 'e1', title: 'Short-game block', event_type: 'practice', start_time: `${d}T19:00:00Z`, end_time: `${d}T21:00:00Z`, all_day: false, location: 'Practice green', ...over };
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


// Tests here read the drawn hero figures: the session has already seen their screens.
seenFirstViews();
describe('Home · reads that fail', () => {
  it('CH-2201 21402 the week does not load: the desk, which draws no schedule changes, names only its own cards, never an empty week', async () => {
    tables.current = { golf_events: { error: { message: 'boom' } } };
    const data = await load();
    expect(data.week.error).toBe(true);
    logged('events');
    wrap(<CoachHome data={data} now={PREVIEW_HOME_NOW} />);
    // The same read fails the schedule changes too, but only the phone lists those: here it is one part, said on its own cards.
    expect(code('CH-1209')).toBeNull();
    expect(document.body.textContent).not.toMatch(/schedule changes/i);
    const week = tile('week');
    expect(week.getAttribute('data-ch-mode')).toBe('failed');
    expect(week.textContent).toContain('This week’s schedule didn’t load');
    expect(slotMode()).toBe('failed');
    expect(screen.queryByText('No events this week')).toBeNull();
    await userEvent.setup().click(within(week).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-2202 CH-2204 the roster does not load: rounds and scoring both say so, once for the page and quietly on each card', async () => {
    tables.current = { golf_team_members: { error: { message: 'boom' } } };
    const data = await load();
    expect(data.latestRounds.error).toBe(true);
    expect(data.leaderboard.error).toBe(true);
    logged('roster');
    wrap(<CoachHome data={data} now={PREVIEW_HOME_NOW} />);
    // Two cards read the roster: the page's one notice carries Try again, and each card keeps its title with a quiet line.
    await expectCode('CH-1209', /recent rounds/i);
    for (const name of ['scoring', 'rounds']) {
      expect(tile(name).getAttribute('data-ch-mode')).toBe('failed');
      expect(tile(name).textContent).toContain('Didn’t load');
      expect(within(tile(name)).queryByRole('button', { name: 'Try again' })).toBeNull();
    }
    // A roster that failed is never taken for an empty one.
    expect(screen.queryByRole('link', { name: 'Invite players' })).toBeNull();
    expect(screen.queryByText('No rounds posted yet this season')).toBeNull();
  });

  it('CH-2203 hole-by-hole does not load: the total stays, and the card says why', () => {
    const r = { ...PREVIEW_HOME.latestRounds.rounds[0]!, holes: null };
    wrap(<RoundsTile who="coach" rounds={[r]} fail={false} holesError />);
    expect(code('CH-2203')!.textContent).toMatch(/Hole-by-hole scores didn’t load for this round\. The total is right/);
    expect(tile('rounds').querySelector('.ch-h-rd__score b')!.textContent).toBe(String(r.score));
  });

  it('CH-2209 replies do not load: the agenda drops who is invited instead of saying 0 players', async () => {
    tables.current = { golf_events: { data: [todayEvent()] }, golf_event_attendance: { error: { message: 'boom' } } };
    const data = await load();
    logged('attendance');
    const row = data.week.agenda.find((r) => r.id === 'e1')!;
    expect(row.detail).toBe('Practice green');
  });

  it('the day card’s Nudge: who hasn’t replied, by id and name; null with the replies, never an empty list', async () => {
    tables.current = {
      golf_team_members: {
        data: [
          { player: { id: 'p1', first_name: 'Theo', last_name: 'Marchetti', graduation_year: 2027 } },
          { player: { id: 'p2', first_name: 'Eli', last_name: 'Brandt', graduation_year: 2027 } },
        ],
      },
      // The nudge is for an event that asks for replies.
      golf_events: { data: [todayEvent({ requires_rsvp: true })] },
      golf_event_attendance: { data: [{ id: 'a1', event_id: 'e1', player_id: 'p1', status: 'accepted' }, { id: 'a2', event_id: 'e1', player_id: 'p2', status: null }] },
    };
    const data = await load();
    const e = data.phone.today.find((x) => x.id === 'e1')!;
    // HOME-12: each carries the words the page says for them (chipNames: the first name, unless two share it).
    expect(e.awaiting).toEqual([{ id: 'p2', name: 'Eli Brandt', label: 'Eli' }]);
    expect(e.inviteeIds).toEqual(['p1', 'p2']);
    tables.current = { golf_events: { data: [todayEvent({ requires_rsvp: true })] }, golf_event_attendance: { error: { message: 'boom' } } };
    const failed = (await load()).phone.today.find((x) => x.id === 'e1')!;
    expect(failed.awaiting).toBeNull();
    expect(failed.inviteeIds).toBeNull();
  });

  it('an event that doesn’t require an RSVP (off or null) has no going count and no one to nudge, but still its invitees (owner, 2026-10-08)', async () => {
    for (const requires_rsvp of [false, null]) {
      tables.current = {
        golf_team_members: {
          data: [
            { player: { id: 'p1', first_name: 'Theo', last_name: 'Marchetti', graduation_year: 2027 } },
            { player: { id: 'p2', first_name: 'Eli', last_name: 'Brandt', graduation_year: 2027 } },
          ],
        },
        golf_events: { data: [todayEvent({ requires_rsvp })] },
        golf_event_attendance: { data: [{ id: 'a1', event_id: 'e1', player_id: 'p1', status: 'accepted' }, { id: 'a2', event_id: 'e1', player_id: 'p2', status: null }] },
      };
      const e = (await load()).phone.today.find((x) => x.id === 'e1')!;
      expect(e.going).toBeNull();
      expect(e.awaiting).toBeNull();
      expect(e.inviteeIds).toEqual(['p1', 'p2']);
      expect(e.invitees).toHaveLength(2);
    }
  });

  it('CH-2210 the timezone does not load: Home reads the week in Eastern time', async () => {
    tables.current = { golf_team_settings: { error: { message: 'boom' } } };
    const data = await load();
    logged('timezone');
    const et = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    expect(data.todayLabel).toBe(et);
  });

  it('20301 the page carries the team clock it was read on: the team’s zone and its date in that zone, for the midnight rollover', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'Pacific/Auckland' } } };
    const data = await load();
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    expect(data.clock).toEqual({ tz: 'Pacific/Auckland', day });
  });
});

describe('Home · empty', () => {
  it('CH-2301 nothing is on the calendar this week: the card is its outline, not a strip of empty days', () => {
    wrap(<CoachHome data={PREVIEW_HOME_NO_EVENTS} now={PREVIEW_HOME_NOW} />);
    const week = tile('week');
    expect(week.getAttribute('data-ch-mode')).toBe('empty');
    expect(week.textContent).toContain('No events this week');
    expect(week.textContent).toContain('Events you add stack up on their day.');
    expect(week.querySelector('a')).toBeNull();
    expect(week.querySelector('.ch-h-wk:not(.is-outline)')).toBeNull();
  });

  it('CH-2302 no rounds posted yet', () => {
    wrap(<RoundsTile who="coach" rounds={[]} fail={false} />);
    const rounds = tile('rounds');
    expect(rounds.getAttribute('data-ch-mode')).toBe('empty');
    expect(rounds.textContent).toContain('No rounds posted yet this season');
    expect(rounds.textContent).toContain('The newest round appears here as soon as a player posts it, hole by hole when it’s 18.');
    expect(rounds.querySelector('a')).toBeNull();
  });

  it('CH-2303 a round posted as a total says so where its card would be', () => {
    const r = { ...PREVIEW_HOME.latestRounds.rounds[0]!, holes: null, holesRecorded: 0 };
    // On Home the total stands with no strip, and nothing about its holes is made up.
    wrap(<RoundsTile who="coach" rounds={[r]} fail={false} />);
    expect(tile('rounds').querySelector('.ch-h-rd__score b')!.textContent).toBe(String(r.score));
    expect(tile('rounds').querySelector('.ch-h-strip__row')).toBeNull();
    cleanup();
    // The round's own sheet says why there is no card.
    wrap(<RoundSheet round={r} holesError={false} onClose={() => {}} />);
    expect(code('CH-2303')!.textContent).toMatch(/Posted as a total/);
  });

  it('CH-2304 no players on the roster: Invite players, and the copy says players join with the team code', () => {
    wrap(<Leaderboard data={{ rows: [], scorecards: 0, rosterSize: 0, error: false }} />);
    expect(code('CH-2304')!.textContent).toMatch(/No players on the roster yet/);
    expect(code('CH-2304')!.textContent).toMatch(/Share your team code from Roster; players appear here as they join/);
    expect(code('CH-2304')!.textContent).not.toMatch(/approve/);
    expect(within(code('CH-2304') as HTMLElement).getByRole('link', { name: 'Invite players' }).getAttribute('href')).toBe('/golf/dashboard/roster?invite=1');
  });

  it('CH-2305 players but no 18-hole rounds', () => {
    wrap(<Leaderboard data={{ rows: [], scorecards: 0, rosterSize: 6, error: false }} />);
    // The board reads 18-hole rounds only, so a team with only 9-hole rounds is never told "no rounds".
    expect(code('CH-2305')!.textContent).toMatch(/No 18-hole rounds posted yet this season/);
    expect(code('CH-2305')!.textContent).toMatch(/6 players are on the roster/);
  });

  it('CH-2306 strokes gained is an early read until three rounds', () => {
    wrap(<Leaderboard data={PREVIEW_HOME.leaderboard} />);
    expect(code('CH-2306')!.textContent).toBe('Early read');
    expect(code('CH-2306')!.getAttribute('title')).toMatch(/after three rounds/);
  });

  it('a player who is injured or away reads as that word, not as a quiet stretch (availability, P002)', () => {
    const rows = PREVIEW_HOME.leaderboard.rows.map((r) => (r.playerId === 'eli' ? { ...r, availability: 'away' as const } : r));
    wrap(<Leaderboard data={{ ...PREVIEW_HOME.leaderboard, rows }} />);
    const table = within(screen.getByRole('table', { name: 'Leaderboard' }));
    const eli = table.getAllByRole('row').find((r) => r.textContent?.includes('Eli Brandt'))!;
    expect(eli.textContent).toContain('Away');
    expect(eli.textContent).not.toContain('No rounds');
    expect(eli.querySelector('.ch-h-lb__status')!.className).toContain('is-out');
  });

  it('CH-2307 a coach with no team', () => {
    wrap(<CoachHomeNoTeam />);
    expect(code('CH-2307')!.textContent).toMatch(/You aren’t on a team yet/);
    // The way out Classes and Recruiting give: Team settings.
    expect(screen.getByRole('link', { name: 'Open team settings' }).getAttribute('href')).toBe('/golf/dashboard/settings?section=team');
  });
});

describe('Home · loading, motion, haptics, accessibility', () => {
  afterEach(() => vi.restoreAllMocks());

  it('CH-2401 the route skeleton is busy and shaped like the page: the same board of tiles, each with grey blocks and the titles that are the same for a coach and a player', () => {
    wrap(<HomeSkeleton />);
    const main = code('CH-2401')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    // The phone's board and the desk's are both drawn; the stylesheet shows the one that fits.
    const boards = [...main.querySelectorAll('.ch-h-board')];
    expect(boards).toHaveLength(2);
    for (const board of boards) {
      expect([...board.querySelectorAll('[data-tile]')].map((t) => t.getAttribute('data-tile'))).toEqual(['plan', 'scoring', 'rounds', 'week', 'queue']);
      expect([...board.querySelectorAll('.ch-h-tile.is-loading .ch-h-tile__title')].map((h) => h.textContent)).toEqual(['Today’s plan', '', '', 'This week', '']);
    }
    // Up next waits in the green hero with the greeting, as loaded (RD-011): one for the phone, one for the desk.
    expect(main.querySelectorAll('.ch-h-hero [data-tile="upnext"]')).toHaveLength(2);
    expect(main.querySelector('.ch-h-lb, .ch-h-lb__row, .ch-h-form, .ch-h-legs, .ch-h-dash')).toBeNull();
  });

  it('CH-2802 on the desk each day opens the calendar on that day, and its link says the date and how many events it has', () => {
    wrap(<WeekTile desk days={PREVIEW_HOME.week.days} note={null} fail={false} />);
    const days = [...document.querySelectorAll('.ch-h-wk > li')];
    expect(days).toHaveLength(7);
    // The letters are the only visible day names; the words are for a screen reader.
    expect(days.map((d) => d.firstElementChild!.textContent)).toEqual(PREVIEW_HOME.week.days.map((d) => d.weekday.slice(0, 1).toUpperCase()));
    const said = (d: Element) => d.querySelector('a')!.getAttribute('aria-label')!;
    expect(said(document.querySelector('.ch-h-wk [aria-current="date"]')!)).toMatch(/^Wednesday, [A-Z][a-z]{2} \d{1,2}, today: 4 events/);
    expect(days.map((d) => d.querySelector('a')!.getAttribute('href'))).toEqual(PREVIEW_HOME.week.days.map((d) => `/golf/dashboard/calendar?view=day&date=${d.date}`));
    for (const [i, d] of PREVIEW_HOME.week.days.entries()) {
      const n = d.eventCount;
      expect(said(days[i]!)).toContain(n === 0 ? 'no events' : n === 1 ? '1 event' : `${n} events`);
      expect(said(days[i]!).includes('a competition or trip')).toBe(d.hasCompetition || !!d.trip);
    }
  });

  it('CH-2802 on the phone the days are too narrow to press, so the card is the one link and each day still says its words', () => {
    wrap(<WeekTile days={PREVIEW_HOME.week.days} note={null} fail={false} />);
    const card = document.querySelector('[data-tile="week"]')!;
    expect([...card.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/golf/dashboard/calendar']);
    const words = [...card.querySelectorAll('.ch-h-wk > li .ch-sr-only')].map((w) => w.textContent);
    expect(words).toHaveLength(7);
    expect(words.find((w) => w!.includes('today'))).toMatch(/^Wednesday, [A-Z][a-z]{2} \d{1,2}, today: 4 events/);
  });

  it('CH-2803 the leaderboard and scorecard are tables: every cell sits in a row with headers', () => {
    const [first] = PREVIEW_HOME.latestRounds.rounds;
    wrap(
      <>
        <RoundSheet round={first!} holesError={false} onClose={() => {}} />
        <Leaderboard data={PREVIEW_HOME.leaderboard} />
      </>,
    );
    const rows = document.querySelectorAll('[role="row"]');
    expect(rows.length).toBeGreaterThan(6);
    for (const row of rows) for (const child of row.children) expect(['cell', 'columnheader', 'rowheader']).toContain(child.getAttribute('role'));
    expect(screen.getByRole('table', { name: 'Leaderboard' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Front nine' })).toBeTruthy();
  });
});

/** Home data that makes five of the board's cards throw while they draw (each inside its own boundary, not in the page's own sums). */
function crashing(): ChCoachHome {
  const p = PREVIEW_HOME.phone;
  const days = PREVIEW_HOME.week.days;
  return {
    ...PREVIEW_HOME,
    phone: { ...p, next: { ...p.next!, awaiting: 5 as never }, form: { ...p.form!, basis: null as never } },
    week: { ...PREVIEW_HOME.week, days: [{ ...days[0]!, weekday: null as never }, ...days.slice(1)] },
    latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [{ ...PREVIEW_HOME.latestRounds.rounds[0]!, holes: 5 as never }] },
  };
}

describe('Home · phone (v2, Coach - Home - Mobile.html)', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });

  it('the team form: a change is signed only when it clears its standard error (Q4, D-42), and a text equivalent for the line', () => {
    // A change inside two standard errors: the average stands in plain words, and says so.
    const f = PREVIEW_HOME.phone.form!;
    const noisy = { ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: { ...f, deltaSe: 1.0 } } };
    wrap(<CoachHome data={noisy} now={PREVIEW_HOME_NOW} />);
    const scoring = tile('scoring');
    // The figure is DigitRoll's: its words are the sr-only text when it draws columns, else the plain text.
    const fig = scoring.querySelector('.ch-h-avg b')!;
    expect((fig.querySelector('.ch-sr-only') ?? fig).textContent).toBe('73.4');
    expect(scoring.querySelector('.ch-h-verdict')!.textContent).toBe('No clear change vs previous 10');
    // No signed figure while the change sits inside its standard error (HOME-P-09).
    expect(scoring.textContent).not.toMatch(/[+−]\d/);
    expect(screen.getByRole('slider', { name: /Team scoring, the team’s average on each of its last \d+ round days/ })).toBeTruthy();
    cleanup();
    // Measured tighter, the same change clears two errors (stats and charts audit, CH-05): the average down 0.9 is better. The preview's
    // line falls the whole way, so its sentence says the same.
    expect(f.deltaSe).toBe(0.4);
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(tile('scoring').querySelector('.ch-h-verdict')!.textContent).toBe('−0.9 · Better than previous 10');
  });

  it('lay-01 Recent rounds is Player Home’s card: the newest round in full with two compact rows under it, never a pager', () => {
    // Coach Home matches Player Home (owner, 15 Nov 2026): the newest round with its scorecard, then a short list, no coins to page.
    wrap(<CoachHome data={{ ...PREVIEW_HOME, leaderboard: { ...PREVIEW_HOME.leaderboard, error: true } }} now={PREVIEW_HOME_NOW} />);
    const sec = screen.getByRole('heading', { name: 'Recent rounds' }).closest('section') as HTMLElement;
    const [first, second, third] = PREVIEW_HOME.latestRounds.rounds;
    // The leaderboard failing takes nothing from the card: it reads the rounds alone.
    expect(sec.querySelector('.ch-h-rd.is-newest .ch-h-rd__b b')!.textContent).toBe(first!.playerName);
    expect(sec.querySelector('.ch-h-rd.is-newest .ch-h-rd__b > span')!.textContent).toBe(first!.meta);
    expect(sec.querySelector('.ch-h-rd.is-newest .ch-h-rd__score b')!.textContent).toBe(String(first!.score));
    expect(sec.querySelector('.ch-h-rd.is-newest .ch-h-card__r.is-score')).not.toBeNull();
    const compact = [...sec.querySelectorAll('.ch-h-rd__row.is-compact')];
    expect(compact.map((r) => r.querySelector('.ch-h-rd__b b')!.textContent)).toEqual([second!.playerName.split(' ')[0], third!.playerName.split(' ')[0]]);
    expect(compact.map((r) => r.querySelector('.ch-h-rd__n')!.textContent)).toEqual([String(second!.score), String(third!.score)]);
    expect(within(sec).queryByRole('group', { name: 'Choose a round' })).toBeNull();
    expect(within(sec).queryByRole('button', { name: 'Next round' })).toBeNull();
  });

  it('CH-2309 20103 nothing ahead: Up next says so, and the one New event is on that card (finding 24)', () => {
    const base = PREVIEW_HOME;
    wrap(
      <CoachHome
        data={{ ...base, week: { ...base.week, agenda: [], days: base.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false })) }, phone: { ...base.phone, next: null, today: [], weekNote: null } }}
        now={PREVIEW_HOME_NOW}
      />,
    );
    expect(slotMode()).toBe('empty');
    expect(tile('upnext').textContent).toMatch(/No events coming up/);
    // Finding 24 (audit 10 Dec 2026): no typed adds on the card; one New event, which opens the editor (L-005, one primary a screen).
    expect(screen.queryByRole('link', { name: 'Qualifier' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add event' })).toBeNull();
    expect(screen.getAllByRole('link', { name: /^New event/ })).toHaveLength(1);
    expect(within(tile('upnext')).getByRole('link', { name: 'New event' }).getAttribute('href')).toBe('/golf/dashboard/calendar?new=1');
    // With nothing ahead, the week strip steps aside for its own empty card, which carries no second button.
    expect(tile('week').getAttribute('data-ch-mode')).toBe('empty');
    expect(within(tile('week')).queryByRole('link')).toBeNull();
  });

  it('CH-2212 CH-2213 CH-2214 CH-2205 CH-2206 a card that crashes is contained to its own slot; the greeting and the other cards stay', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    wrap(<CoachHome data={crashing()} practice={{ status: 'ready', data: null } as never} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2213')!.textContent).toMatch(/Up next couldn’t be shown/);
    expect(code('CH-2214')!.textContent).toMatch(/Today’s plan couldn’t be shown/);
    expect(code('CH-2212')!.textContent).toMatch(/Team scoring couldn’t be shown/);
    expect(code('CH-2206')!.textContent).toMatch(/Recent rounds couldn’t be shown/);
    expect(code('CH-2205')!.textContent).toMatch(/This week couldn’t be shown/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('ready');
    quiet.mockRestore();
  });

  it('CH-2201 the week alone failing keeps its own Try again on its card, outside the green card', () => {
    wrap(<CoachHome data={{ ...PREVIEW_HOME, week: { ...PREVIEW_HOME.week, error: true }, phone: { ...PREVIEW_HOME.phone, next: null, today: [] } }} now={PREVIEW_HOME_NOW} />);
    // Up next and the week read the same schedule, so they count as one failure: no page notice, each card its own body.
    expect(code('CH-1209')).toBeNull();
    const week = tile('week');
    expect(week.getAttribute('data-ch-mode')).toBe('failed');
    expect(week.closest('.ch-h-up')).toBeNull();
    expect(within(week).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Home · a team with nothing yet (D-71; RD-002: no first-run page, every card is its own empty state)', () => {
  const real = window.matchMedia;
  const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
  const asPhone = (on: boolean) => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: on && q === PHONE })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = real;
  });
  const zeros = { joinRequests: 0, replies: { missing: 0, events: [] }, overdueTasks: 0, unackedPosts: 0 };
  const nothing: ChCoachHome = { ...PREVIEW_HOME_EMPTY, queue: zeros };

  it('CH-2308 a team with nothing yet keeps its board: every card says what it is waiting for, with Invite players once', () => {
    asPhone(false);
    wrap(<CoachHome data={nothing} now={PREVIEW_HOME_NOW} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(nothing.greeting);
    expect(screen.queryByRole('heading', { name: 'Get your team set up' })).toBeNull();
    expect(slotMode()).toBe('empty');
    for (const name of ['scoring', 'rounds', 'week', 'queue']) {
      expect(tile(name).getAttribute('data-ch-mode'), name).toBe('empty');
      // An empty card is an outline, not a link: no chevron.
      expect(tile(name).querySelector('a.ch-h-tile__go'), name).toBeNull();
    }
    // Invite players sits once, on the first card that needs it; the desk's New event is the head's, never a card's.
    const invite = screen.getAllByRole('link', { name: 'Invite players' });
    expect(invite).toHaveLength(1);
    expect(invite[0]!.getAttribute('href')).toBe('/golf/dashboard/roster?invite=1');
    expect(tile('scoring').contains(invite[0]!)).toBe(true);
    const adds = screen.getAllByRole('link', { name: /^New event/ });
    expect(adds).toHaveLength(1);
    expect(adds[0]!.closest('header')).not.toBeNull();
  });

  it('CH-2308 on the phone the one New event sits on Up next, and Invite players on Team scoring', () => {
    asPhone(true);
    wrap(<CoachHome data={nothing} now={PREVIEW_HOME_NOW} />);
    const adds = screen.getAllByRole('link', { name: /^New event/ });
    expect(adds).toHaveLength(1);
    expect(tile('upnext').contains(adds[0]!)).toBe(true);
    expect(adds[0]!.getAttribute('href')).toBe('/golf/dashboard/calendar?new=1');
    expect(tile('scoring').contains(screen.getByRole('link', { name: 'Invite players' }))).toBe(true);
  });

  it('a failed read is never taken for an empty card', () => {
    asPhone(false);
    wrap(<CoachHome data={{ ...nothing, week: { ...nothing.week, error: true } }} now={PREVIEW_HOME_NOW} />);
    expect(slotMode()).toBe('failed');
    expect(tile('week').getAttribute('data-ch-mode')).toBe('failed');
    expect(screen.queryByText('No events this week')).toBeNull();
    cleanup();
    wrap(<CoachHome data={{ ...nothing, latestRounds: { ...nothing.latestRounds, error: true } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('rounds').getAttribute('data-ch-mode')).toBe('failed');
    expect(screen.queryByText('No rounds posted yet this season')).toBeNull();
    cleanup();
    // A roster that didn't load is not an empty roster: no Invite players.
    wrap(<CoachHome data={{ ...nothing, leaderboard: { ...nothing.leaderboard, error: true } }} now={PREVIEW_HOME_NOW} />);
    expect(screen.queryByRole('link', { name: 'Invite players' })).toBeNull();
    cleanup();
    // The queue that didn't load is not a queue with nothing in it.
    wrap(<CoachHome data={{ ...nothing, queue: { joinRequests: null, replies: null, overdueTasks: null, unackedPosts: null } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('failed');
    expect(screen.queryByText('Nothing waiting on you')).toBeNull();
  });
});

describe('Home · the team’s form (teamForm)', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });
  // Newest first, as loadSeasonRounds returns them: round i of a player is i days before the newest, all this season.
  let seq = 0;
  const day = (back: number) => {
    const d = new Date(`${seasonStartDate()}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 40 - back);
    return d.toISOString().slice(0, 10);
  };
  const r = (score: number, gir: number | null = 10, putts: number | null = 30, o: { player?: string; back?: number; date?: string } = {}): ChRound => ({
    id: `r${String(++seq).padStart(4, '0')}`,
    player_id: o.player ?? 'p1',
    course_name: 'Home',
    tees_played: null,
    round_date: o.date ?? day(o.back ?? seq),
    round_type: 'practice',
    total_score: score,
    score_to_par: score - 72,
    front_nine: null,
    back_nine: null,
    holes_played: 18,
    total_putts: putts,
    total_gir: gir,
    total_gir_possible: gir == null ? null : 18,
    total_fairways_hit: null,
    total_fairways: null,
    strokes_gained_total: null,
    strokes_gained_tee: null,
    strokes_gained_approach: null,
    strokes_gained_around_green: null,
    strokes_gained_putting: null,
  });
  const newestFirst = (n: number, make: (i: number) => ChRound) => Array.from({ length: n }, (_, i) => make(i));
  it('DF-C-16, DF-P-01: greens and putts come from each round’s stats row, as Stats reads them, never the round’s own columns', () => {
    // The rounds' columns say 3 of 18 greens and 40 putts (a pre-31-Oct rule); their stats rows say 12 of 18 and 30.
    const rounds = newestFirst(10, (i) => r(72, 3, 40, { back: i }));
    const rows = statsRowsOf(rounds);
    for (const row of rows.values()) Object.assign(row, { greens_hit: 12, greens_total: 18, total_putts: 30 });
    const f = teamForm(rounds, rows, 0)!;
    expect(Math.round(f.gir.pct!)).toBe(67);
    expect(f.putts.avg).toBe(30);
    // A round with no stats row has no greens and no putts: not the column's.
    const none = teamForm(rounds, new Map(), 0)!;
    expect(none.gir.pct).toBeNull();
    expect(none.putts.avg).toBeNull();
  });

  it('averages the last ten against the ten before, and compares greens and putts the same way', () => {
    const f = teamFormOf(newestFirst(20, (i) => (i < 10 ? r(72, 12, 29, { back: i }) : r(74, 9, 31, { back: i }))), 3)!;
    expect(f.avg).toBe(72);
    expect(f.delta).toBe(-2);
    expect(Math.round(f.gir.pct!)).toBe(67);
    expect(Math.round(f.gir.delta!)).toBe(17);
    expect(f.putts.delta).toBe(-2);
    expect(f.roundsThisWeek).toBe(3);
    // One point a day: the team's average on each of the last ten round days the average rests on, oldest to newest.
    expect(f.line).toEqual(Array(10).fill(72));
  });
  it('carries each change’s standard error, and reads putts as Stats does: a round written 0 putts has none (stats visuals 7.1)', () => {
    // Identical rounds measure no spread: the score falls back on the pooled 3.6, greens and putts (no pooled spread) have none.
    const f = teamFormOf(newestFirst(20, (i) => (i < 10 ? r(72, 12, 29, { back: i }) : r(74, 9, 31, { back: i }))), 3)!;
    expect(f.deltaSe).toBeCloseTo(Math.sqrt(3.6 ** 2 / 10 + 3.6 ** 2 / 10), 6);
    expect(f.gir.se).toBeNull();
    expect(f.putts.se).toBeNull();
    // With a spread of their own (five rounds or more in each ten), putts have a standard error too.
    const spread = teamFormOf(newestFirst(20, (i) => r(72, 10, (i < 10 ? 28 : 30) + (i % 5), { back: i })), 0)!;
    expect(spread.putts.delta).toBe(-2);
    expect(spread.putts.se).toBeCloseTo(Math.sqrt(2 * (20 / 9 / 10)), 6);
    // Three rounds written 0 putts are not rounds holed in no putts: the mean leaves them out, and the basis counts the rest.
    const zeros = teamFormOf(newestFirst(10, (i) => r(72, 10, i < 3 ? 0 : 30, { back: i })), 0)!;
    expect(zeros.putts.avg).toBe(30);
    expect(zeros.basis.puttsRounds).toBe(7);
  });
  it('draws the line as the team’s average on each round day the figures rest on, not a point a round', () => {
    // Three players on each of twelve days: thirty-six rounds, but one point a day, and each player's newest ten reach back to day 2.
    const rounds: ChRound[] = [];
    for (let d = 0; d < 12; d++) ['a', 'b', 'c'].forEach((p, i) => rounds.push(r(70 + d + i, 10, 30, { player: p, back: 11 - d })));
    const full = rounds.sort((a, b) => (a.round_date < b.round_date ? 1 : a.round_date > b.round_date ? -1 : a.id < b.id ? 1 : -1));
    const f = teamFormOf(full, 0)!;
    expect(f.line).toHaveLength(10);
    // Day d's three scores are 70+d, 71+d and 72+d: a mean of 71+d. Days 2 to 11.
    expect(f.line).toEqual([73, 74, 75, 76, 77, 78, 79, 80, 81, 82]);
    // Prod audit 2026-11-15, HOME-D-06: every day in the basis, not the last ten. Two players ten rounds each, offset by four days:
    // fourteen days, and the line covers the dates the card states.
    const offset: ChRound[] = [];
    for (let d = 0; d < 10; d++) offset.push(r(72, 10, 30, { player: 'a', back: 13 - d }), r(74, 10, 30, { player: 'b', back: 9 - d }));
    const wide = teamFormOf(offset.sort((a, b) => (a.round_date < b.round_date ? 1 : -1)), 0)!;
    expect(wide.line).toHaveLength(14);
    expect(wide.lineDays![0]).toBe(wide.basis.from);
    expect(wide.lineDays![13]).toBe(wide.basis.to);
    // Rounds on one day average into one point.
    expect(teamFormOf([r(70, 10, 30, { player: 'a', date: day(0) }), r(74, 10, 30, { player: 'b', date: day(0) }), r(71, 10, 30, { player: 'a', date: day(1) })].sort((a, b) => (a.round_date < b.round_date ? 1 : -1)), 0)!.line).toEqual([71, 72]);
  });
  it('colours a change that rounds to zero as shown plain: "0.0" is neither a gain nor a loss (F-54)', () => {
    const p = PREVIEW_HOME.phone;
    // Even measured tightly, a change that rounds to 0.0 is no signed figure and no verdict.
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...p, form: { ...p.form!, delta: 0.03, deltaSe: 0.001 } } }} now={PREVIEW_HOME_NOW} />);
    const verdict = tile('scoring').querySelector('.ch-h-verdict')!.textContent!;
    expect(verdict).not.toMatch(/[+−]\d/);
    expect(verdict).not.toMatch(/Better|Worse/);
  });

  it('makes no comparison with fewer than three rounds before (the Stats rule), and nothing with no rounds', () => {
    expect(teamFormOf(newestFirst(12, (i) => r(73, 10, 30, { back: i })), 0)!.delta).toBeNull();
    expect(teamFormOf(newestFirst(13, (i) => r(73, 10, 30, { back: i })), 0)!.delta).toBe(0);
    expect(teamFormOf([], 0)).toBeNull();
  });

  // Swap audit §10-1: Home's "last 10" was the team's newest ten rounds pooled, while Stats (Last 10, Team) pools each
  // player's newest ten. One player posting fifteen rounds pushed everyone else out of Home's average.
  it('§10-1 reads each player’s newest ten, as Stats does, not the team’s newest ten', () => {
    const busy = newestFirst(15, (i) => r(70, 10, 30, { player: 'busy', back: i }));
    const quiet = newestFirst(5, (i) => r(80, 10, 30, { player: 'quiet', back: 20 + i }));
    const full = [...busy, ...quiet].sort((a, b) => (a.round_date < b.round_date ? 1 : -1));
    const f = teamFormOf(full, 0)!;
    // Hand count: busy's newest ten at 70 and quiet's five at 80 → (700 + 400) / 15.
    expect(f.avg).toBeCloseTo(1100 / 15, 10);
    expect(f.basis.rounds).toBe(15);
    // The same rounds Stats' team loader reads (roundsInFilter per player, Last 10).
    const stats = [...groupByPlayer(full).values()].flatMap((list) => roundsInFilter(list, filterFor('last10')));
    expect(f.avg).toBe(weightedMean(stats, (x) => x.total_score));
    // busy's five before their newest ten are the previous window (quiet has none), as Stats' "vs previous 10" reads it.
    const statsPrev = [...groupByPlayer(full).values()].flatMap((list) => previousInFilter(list, filterFor('last10')) ?? []);
    expect(statsPrev).toHaveLength(5);
    // Q-112 (owner, 2026-10-01): the change compares the same players. busy shot 70 in both windows, so the team is
    // unchanged; quiet's 80s have no previous ten and no longer fake a +3.3 trend.
    expect(f.delta).toBe(0);
  });

  // Swap audit §10-1, reproduced on production (Demo University Golf, 2026-09-30): three 18-hole rounds on Aug 2 (69, 70, 71,
  // 54 of 54 greens, 37/38/39 putts) were the team's only countable rounds, and the strip read "70.0 · Rounds 0 this week · GIR 100%
  // · Putts 38.0" with nothing saying the figures were three August rounds.
  it('§10-1 says what the average, greens and putts rest on, apart from the week’s count', () => {
    const aug2 = [r(69, 18, 37, { player: 'a', date: day(0) }), r(70, 18, 38, { player: 'b', date: day(0) }), r(71, 18, 39, { player: 'c', date: day(0) })];
    const f = teamFormOf(aug2, 0)!;
    expect(f.avg).toBe(70);
    expect(f.gir.pct).toBe(100);
    expect(f.putts.avg).toBe(38);
    expect(f.basis).toEqual({ rounds: 3, from: day(0), to: day(0), girRounds: 3, puttsRounds: 3 });
    // Three rounds on one day are one point: the average, one dot, and how many rounds it rests on.
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: f } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('scoring').querySelector('.ch-h-avg b')!.textContent).toContain('70');
    expect(tile('scoring').querySelectorAll('.ch-h-line__dot')).toHaveLength(1);
    expect(tile('scoring').querySelector('.ch-h-verdict')!.textContent).toBe('3 rounds so far');
    cleanup();
    // The same three rounds over two days draw it, and the card says how few rounds it rests on, never "Last 10" (HOME-P-11, HOME-P-14).
    const two = teamFormOf([r(69, 18, 37, { player: 'a', date: day(0) }), r(70, 18, 38, { player: 'b', date: day(0) }), r(71, 18, 39, { player: 'c', date: day(1) })], 0)!;
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: two } }} now={PREVIEW_HOME_NOW} />);
    const scoring = tile('scoring');
    expect(scoring.querySelector('.ch-h-verdict')!.textContent).toBe('Team average over 3 rounds');
    expect(scoring.textContent).not.toMatch(/vs previous 10/);
  });

  it('§10-1 a figure resting on fewer rounds than the average says how many', () => {
    const f = teamFormOf([r(72, 12, 30, { back: 0 }), r(74, 10, null, { back: 1 }), r(73, null, 31, { back: 2 }), r(75, null, null, { back: 3 })], 0)!;
    expect(f.basis).toMatchObject({ rounds: 4, girRounds: 2, puttsRounds: 2 });
    // Greens pool the holes of the two rounds that have them; putts average the two that do.
    expect(f.gir.pct).toBeCloseTo((22 / 36) * 100, 10);
    expect(f.putts.avg).toBe(30.5);
  });

  it('A7 the team’s greens from one round are not a share: they say what they need', () => {
    const f = teamFormOf([r(72, 12, 30, { back: 0 }), r(74, null, null, { back: 1 })], 0)!;
    expect(f.gir).toMatchObject({ pct: null, needs: 'Needs 2 rounds', delta: null });
  });
});

describe('Home · the loader', () => {

  it('20618 a stored timezone that is not a real zone reads like a missing one: Eastern, logged, and Home still opens', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'Mars/Olympus' } } };
    const data = await load();
    logged('timezone');
    const et = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    expect(data.todayLabel).toBe(et);
    expect(data.week.days.some((d) => d.isToday)).toBe(true);
  });
});

// ── The route: /golf/dashboard hands each role its Home ──
// The page is the real one; only the session, the flag and the request-scoped team resolvers are faked.

type PageEl = ReactElement<{ data: { greeting: string }; children: ReactElement }>;
const visit = async (params: { range?: string } = {}) => (await GolfDashboardPage({ searchParams: Promise.resolve(params) })) as PageEl;
const coachSession = (over: Record<string, unknown> = {}) => ({ userId: 'u-coach', coach: { id: 'c1', organization_id: 'o1', full_name: 'Maya Reyes', avatar_url: null, ...over }, player: null });
const playerSession = { userId: 'u-player', coach: null, player: { id: 'p-1', first_name: 'Theo', last_name: 'Marchetti', avatar_url: null } };
type Reads = Array<{ table: string; filters: Array<[string, unknown[]]> }>;
/** Every table answers empty, and every read is written down, with its filters. */
function recordReads(): Reads {
  const reads: Reads = [];
  tables.current = new Proxy({} as import('./supabase-fake').ChFakeTables, {
    get: (_t, table: string) => (filters: Array<[string, unknown[]]>) => {
      reads.push({ table, filters: [...filters] });
      return { data: null };
    },
  });
  return reads;
}
const eqValues = (reads: Reads, column: string) => new Set(reads.flatMap((r) => r.filters).filter(([k, a]) => k === 'eq' && a[0] === column).map(([, a]) => a[1]));

describe('Home · which Home a viewer gets', () => {
  beforeEach(() => {
    flag.coach = true;
    flag.player = true;
    session.current = null;
    requestCache.coachTeam.mockReset();
    requestCache.playerTeam.mockReset();
    redirectSpy.mockClear();
  });

  it('20801 a coach gets Coach Home', async () => {
    session.current = coachSession();
    requestCache.coachTeam.mockResolvedValue('t-coach');
    const el = await visit();
    expect(el.type).toBe(CoachHome);
    expect(el.props.data.greeting).toMatch(/, Maya$/);
  });

  it('20801 a player gets Player Home', async () => {
    session.current = playerSession;
    requestCache.playerTeam.mockResolvedValue({ data: { team_id: 't-player' }, error: null });
    const el = await visit();
    expect(el.type).toBe(PlayerHome);
    expect(el.props.data.greeting).toMatch(/, Theo$/);
  });

  it('20801 a session holding both profiles gets the coach’s Home and never Player Home', async () => {
    session.current = { ...coachSession(), player: playerSession.player };
    requestCache.coachTeam.mockResolvedValue('t-coach');
    expect((await visit()).type).toBe(CoachHome);
    expect(requestCache.playerTeam).not.toHaveBeenCalled();
  });

  it('20801 no session is sent to sign in, and a session with neither profile to sign up', async () => {
    await expect(visit()).rejects.toThrow('NEXT_REDIRECT /golf/login');
    session.current = { userId: 'u-none', coach: null, player: null };
    await expect(visit()).rejects.toThrow('NEXT_REDIRECT /golf/signup');
  });

  it('20802 Coach Home reads the team the session resolves to; nothing in the address can point it at another team', async () => {
    session.current = coachSession();
    requestCache.coachTeam.mockResolvedValue('t-coach');
    const reads = recordReads();
    await visit({ team: 't-other', range: '7d' } as { range?: string });
    expect(requestCache.coachTeam).toHaveBeenCalledWith('o1', 'c1');
    expect(reads.length).toBeGreaterThan(0);
    expect(eqValues(reads, 'team_id')).toEqual(new Set(['t-coach']));
  });

  it('20802 Player Home reads the team of the player’s own active membership, and only that player', async () => {
    session.current = playerSession;
    requestCache.playerTeam.mockResolvedValue({ data: { team_id: 't-player' }, error: null });
    const reads = recordReads();
    await visit({ team: 't-other' } as { range?: string });
    expect(requestCache.playerTeam).toHaveBeenCalledWith('p-1');
    expect(eqValues(reads, 'team_id')).toEqual(new Set(['t-player']));
    expect(eqValues(reads, 'id')).toEqual(new Set(['p-1', 't-player']));
  });

  it('20802 CH-2307 CH-2313 with no team, a coach and a player get the no-team page and nothing is read', async () => {
    const reads = recordReads();
    session.current = coachSession({ organization_id: null });
    expect((await visit()).type).toBe(CoachHomeNoTeam);
    expect(requestCache.coachTeam).not.toHaveBeenCalled();
    session.current = coachSession();
    requestCache.coachTeam.mockResolvedValue(null);
    expect((await visit()).type).toBe(CoachHomeNoTeam);
    session.current = playerSession;
    requestCache.playerTeam.mockResolvedValue({ data: null, error: null });
    expect((await visit()).type).toBe(PlayerHomeNoTeam);
    expect(reads).toEqual([]);
  });

  it('20802 CH-2307 a coach’s team read that fails is the error page, never the no-team Home', async () => {
    session.current = coachSession();
    requestCache.coachTeam.mockResolvedValue({ status: 'failed' });
    const reads = recordReads();
    await expect(visit()).rejects.toThrow(/team resolution read failed/);
    expect(logServer).toHaveBeenCalledWith('route', 'coachTeam', expect.anything(), 'teams');
    expect(reads).toEqual([]);
  });

  it('20802 a player’s membership read that fails is the error page, never "You aren’t on a team yet"', async () => {
    session.current = playerSession;
    requestCache.playerTeam.mockResolvedValue({ data: null, error: { message: 'boom' } });
    await expect(visit()).rejects.toThrow(/membership read failed/);
    expect(logServer).toHaveBeenCalledWith('route', 'playerTeam', expect.anything(), 'teams');
  });
});

/** Links are followed by the browser; a test only reads where they point. */
const stopNavigation = (e: Event) => e.preventDefault();

describe('Home · Coach Home’s own contracts', () => {
  beforeEach(() => {
    document.addEventListener('click', stopNavigation, true);
  });
  afterEach(() => {
    document.removeEventListener('click', stopNavigation, true);
    vi.restoreAllMocks();
  });

  it('20806 Coach Home draws no player control: no Message coach, no New round, no player Scoring card', () => {
    wrap(<CoachHome data={PREVIEW_HOME} />);
    expect(screen.queryByRole('link', { name: 'Message coach' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Post a round' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'New round' })).toBeNull();
    for (const name of ['Scoring', 'Your rounds', 'From your coach']) expect(screen.queryByRole('heading', { name })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Team scoring' })).toBeTruthy();
  });
});

/** Home's week with nothing left in it (no events this week), for what comes after it and for trips (audit 2026-11-13). */
function emptyWeek(phone: Partial<ChCoachHome['phone']> = {}): ChCoachHome {
  const base = PREVIEW_HOME;
  return {
    ...base,
    week: { ...base.week, agenda: [], days: base.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false, competitionType: null })) },
    phone: { ...base.phone, next: null, today: [], weekNote: null, ...phone },
  };
}
/** Tuesday 17 November, 2 PM: the next event after the week (F-0006). */
const AFTER: ChHomeEvent = {
  ...PREVIEW_HOME.phone.next!,
  id: 'confirm',
  title: 'Confirm live check',
  type: 'meeting',
  date: '2026-11-17',
  startIso: '2026-11-17T19:00:00Z',
  endIso: null,
  allDay: false,
  startLabel: '2:00 PM',
  rangeLabel: '2:00 PM',
  location: 'Team room',
  invitees: null,
  going: null,
  awaiting: null,
  inviteeIds: null,
  invitedCount: null,
  conflict: false,
};
/** A trip with no calendar event, Tuesday to Thursday of the preview's week (F-0001). */
const TRIP: ChHomeEvent = {
  ...AFTER,
  id: 'trip-t1',
  title: 'Fall Invitational',
  type: 'travel',
  date: '2026-10-13',
  startIso: '2026-10-13T00:00:00Z',
  endIso: '2026-10-15T00:00:00Z',
  allDay: true,
  startLabel: 'All day',
  rangeLabel: 'Tue, Oct 13 – Thu 15',
  location: 'Pinehurst',
  trip: { id: 't1', leaves: null, back: '2026-10-15' },
};

describe('Home · after this week, and trips (audit 2026-11-13)', () => {
  const real = window.matchMedia;
  const phone = () => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = real;
  });

  it.each([
    ['phone', true],
    ['desk', false],
  ])('CH-2316 F-0006 on the %s, nothing left this week: Up next is the next event after it, an ordinary green card that opens it; never "No events coming up"', (_n, onPhone) => {
    if (onPhone) phone();
    wrap(<CoachHome data={emptyWeek({ after: AFTER })} now={PREVIEW_HOME_NOW} />);
    expect(slotMode()).toBe('ready');
    const card = tile('upnext');
    expect(card.getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-11-17&event=confirm');
    expect(card.querySelector('.ch-h-up__t')!.textContent).toBe('Confirm live check');
    expect(card.querySelector('.ch-h-up__when')!.textContent).toMatch(/Tue, Nov 17 · 2:00 PM/);
    expect(card.textContent).not.toMatch(/No events coming up/);
    // Nothing is on this week, so the week card is its outline.
    expect(tile('week').getAttribute('data-ch-mode')).toBe('empty');
  });

  it('F-0001 on the desk, with no frozen clock (as in production), the card says the team is away once the page is up, never "Leaves"', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(PREVIEW_HOME_NOW));
    try {
      wrap(<CoachHome data={emptyWeek({ next: TRIP, today: [TRIP] })} />);
      const card = tile('upnext');
      await waitFor(() => expect(card.textContent).toContain('On the road · back tomorrow'));
      expect(card.textContent).not.toMatch(/Leaves/);
      expect(card.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=t1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('CH-2309 with nothing after it either, Up next is its outline: "No events coming up"', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: null })} now={PREVIEW_HOME_NOW} />);
    expect(slotMode()).toBe('empty');
    expect(tile('upnext').textContent).toContain('No events coming up');
  });

  it('CH-2223 nothing left this week and the trips or later events didn’t load: Up next says so, never "No events coming up"', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: null, afterError: true })} now={PREVIEW_HOME_NOW} />);
    expect(slotMode()).toBe('failed');
    const card = tile('upnext');
    expect(card.textContent).toContain('Up next didn’t load');
    expect(card.textContent).not.toMatch(/No events coming up/);
    expect(within(card).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('CH-2223 and CH-2224 on the coach phone are told once under the greeting when both fail (CH-1209)', () => {
    phone();
    wrap(<CoachHome data={{ ...emptyWeek({ after: null, afterError: true }), changesError: true }} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-1209')!.textContent).toContain('What’s up next and recent schedule changes didn’t load');
    // Up next keeps only its title under the page's one Try again.
    expect(within(tile('upnext')).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(tile('upnext').textContent).toContain('Didn’t load');
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('CH-2309 nothing ahead at all says so once: no "No events today" under it (Nick, 20 Nov 2026)', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: null })} now={PREVIEW_HOME_NOW} />);
    expect(tile('upnext').textContent).toContain('No events coming up');
    expect(screen.queryByText('No events today')).toBeNull();
  });

  it('F-0001 a trip with no event is Up next while the team is away: "On the road", its dates, and it opens on Team Hub; the week rings its days', () => {
    phone();
    const days = emptyWeek().week.days.map((d) => ({ ...d, trip: d.date >= '2026-10-13' && d.date <= '2026-10-15' ? 'Fall Invitational' : null }));
    wrap(<CoachHome data={{ ...emptyWeek({ next: TRIP, today: [TRIP] }), week: { ...PREVIEW_HOME.week, agenda: [], days } }} now={PREVIEW_HOME_NOW} />);
    expect(slotMode()).toBe('ready');
    const card = tile('upnext');
    expect(card.querySelector('.ch-h-up__when')!.textContent).toBe('On the road · back tomorrow');
    expect(card.textContent).toContain('Fall Invitational');
    expect(card.textContent).toContain('Pinehurst');
    expect(card.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=t1');
    // The week card rings the trip's days, in words too.
    const week = tile('week');
    expect(week.getAttribute('data-ch-mode')).toBe('ready');
    expect(week.querySelectorAll('.ch-h-wk__dot.is-ring')).toHaveLength(3);
    expect(within(week).getAllByText(/a competition or trip/)).toHaveLength(3);
  });
});

describe('Home · the phone, the page’s own contracts', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
    document.addEventListener('click', stopNavigation, true);
  });
  afterEach(() => {
    window.matchMedia = real;
    document.removeEventListener('click', stopNavigation, true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('20103 links out of the phone Home open what they name', () => {
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    // The week card opens Calendar; the scoring card opens Team stats (the board's All, Q-79) and the rounds card Team rounds.
    expect(within(tile('week')).getByRole('link', { name: 'Open the calendar' }).getAttribute('href')).toBe('/golf/dashboard/calendar');
    expect(within(tile('scoring')).getByRole('link', { name: 'Open team stats' }).getAttribute('href')).toBe('/golf/dashboard/stats');
    expect(within(tile('rounds')).getByRole('link', { name: 'Open team rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
  });

  it('20103 on the phone the Recent rounds card opens Team rounds only when there are rounds: an empty card is an outline, not a link', () => {
    const { unmount } = wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(within(tile('rounds')).getByRole('link', { name: 'Open team rounds' })).toBeTruthy();
    unmount();
    wrap(<CoachHome data={{ ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [] } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('rounds').getAttribute('data-ch-mode')).toBe('empty');
    expect(within(tile('rounds')).queryByRole('link')).toBeNull();
  });

  it('20103 on the phone a round with a real id opens its review from the card (Open recap)', () => {
    const [first, ...others] = PREVIEW_HOME.latestRounds.rounds;
    wrap(<CoachHome data={{ ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [{ ...first!, id: '5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c' }, ...others] } }} now={PREVIEW_HOME_NOW} />);
    const recap = within(tile('rounds')).getAllByRole('link', { name: /Open recap$/ })[0]!;
    expect(recap.getAttribute('href')).toBe('/golf/dashboard/rounds/5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c?from=home');
  });

  it('20301 the phone’s Up next countdown keeps time without a reload', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date(PREVIEW_HOME_NOW));
    wrap(<CoachHome data={PREVIEW_HOME} />);
    const timer = () => tile('upnext').querySelector('.ch-h-cd')?.getAttribute('aria-label') ?? null;
    expect(timer()).toBe('Starts in 50 minutes');
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(timer()).toBe('Starts in 49 minutes');
    // The tee time (3:30 PM) arrives: nothing left to count down to, so the dial says Now and the time left of its hour and a half.
    act(() => {
      vi.advanceTimersByTime(49 * 60_000);
    });
    expect(timer()).toBeNull();
    const live = () => tile('upnext').querySelector('.ch-h-cd.is-live')?.textContent ?? null;
    expect(live()).toBe('Now1 h 30 min left');
    act(() => {
      vi.advanceTimersByTime(45 * 60_000);
    });
    expect(live()).toBe('Now45 min left');
    expect(tile('upnext').querySelectorAll('.ch-h-dial .is-lit')).toHaveLength(30);
  });

  it('the preview’s rounds add up: each score is its holes, and over or under is against that card’s own par', () => {
    const withHoles = PREVIEW_HOME.latestRounds.rounds.filter((r) => r.holes);
    expect(withHoles.length).toBeGreaterThan(1);
    for (const r of withHoles) {
      const sum = (k: 'score' | 'par') => r.holes!.reduce((a, h) => a + (h[k] ?? 0), 0);
      expect([r.playerName, r.score, r.toPar]).toEqual([r.playerName, sum('score'), sum('score') - sum('par')]);
    }
  });

  it('another day’s event keeps its two lines inside the dial: the kind beside Up next, the day and time under it', () => {
    const next = { ...PREVIEW_HOME.phone.next!, startIso: '2026-10-16T12:42:00.000Z', endIso: '2026-10-16T21:00:00.000Z', date: '2026-10-16', startLabel: '8:42 AM', rangeLabel: '8:42 AM – 5:00 PM', type: 'qualifier' as const };
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, next, today: [] } }} now={PREVIEW_HOME_NOW} />);
    expect(tile('upnext').querySelector('.ch-h-up__k')!.textContent).toBe('Up next · Qualifier');
    expect(tile('upnext').querySelector('.ch-h-up__when')!.textContent).toMatch(/^Fri · /);
  });

  it('21703 on the phone the empty Up next card’s New event is the page’s one way in, and a link taps once (no haptic)', async () => {
    const user = userEvent.setup();
    wrap(<CoachHome data={PREVIEW_HOME_NO_EVENTS} now={PREVIEW_HOME_NOW} />);
    // Finding 24 (10 Dec 2026): the typed adds (silent links) are gone; New event on Up next is the empty week's one way in.
    await user.click(within(tile('upnext')).getByRole('link', { name: /^New event/ }));
    expect(hapticSpy.mock.calls).toEqual([]);
  });

  it('22301 opening Up next leaves a breadcrumb; a card that crashes is reported under its own surface', async () => {
    const user = userEvent.setup();
    const view = wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    await user.click(document.querySelector('a.ch-h-up, a.ch-h-up__open')!);
    expect(chTrail).toHaveBeenCalledWith('home open next event');
    view.unmount();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    wrap(<CoachHome data={crashing()} practice={{ status: 'ready', data: null } as never} now={PREVIEW_HOME_NOW} />);
    await crashReported();
    for (const surface of ['home.upNext', 'home.today', 'home.form', 'home.latestRound', 'home.week']) {
      expect(chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface, severity: 'high' }));
    }
  });
});

describe('Home · this file', () => {
  it('22401 the tests name every Home catalog code of kinds 0 to 5 that is not preview, and every Bridge ID this page proves', () => {
    const root = process.cwd();
    // class-awareness.test.tsx names the class line's codes (P-10: Term sheet, no-class days, In class now);
    // own-live-card.test.tsx names the own live card's failed reads (CH-2222 with no round here, CH-2226 with one).
    const all = ['home.test.tsx', 'player-home.test.tsx', 'class-awareness.test.tsx', 'own-live-card.test.tsx'].map((f) => readFileSync(join(root, 'src/clubhouse/__tests__', f), 'utf8')).join('\n');
    const titles = all.split('\n').filter((l) => /^\s*(it|describe)(\.each\(.*\))?\(/.test(l));
    const catalog = readFileSync(join(root, 'docs/clubhouse/catalog/home.md'), 'utf8');
    const forced = [...catalog.matchAll(/^\|\s*(CH-2[0-5]\d\d)\s*\|.*$/gm)].filter((m) => !/\|\s*preview\s*\|\s*$/.test(m[0].trim()) && !/retired/i.test(m[0])).map((m) => m[1]!);
    // A floor, so an unreadable catalog can't pass by finding nothing (2201 to 2217, 2301 to 2313 and 2401).
    expect(forced.length).toBeGreaterThanOrEqual(31);
    expect(forced.filter((c) => !titles.some((l) => l.includes(c)))).toEqual([]);
    const bridge = JSON.parse(readFileSync(join(root, 'config/clubhouse/bridge-contracts.json'), 'utf8')) as Array<{ id: number; page: string; chCode?: string; status: string; tests?: string[] }>;
    // A row proven outside this page's files (the Bridge's own category 25) is named by a test in the file its `tests` lists.
    const listed = (file: string) => readFileSync(join(root, file), 'utf8').split('\n').filter((l) => /^\s*(it|describe|test)(\.each\(.*\))?\(/.test(l));
    const unnamed = bridge
      .filter((r) => r.page === 'P002' && !r.chCode && r.status === 'implemented')
      .filter((r) => !titles.some((l) => l.includes(String(r.id))) && !(r.tests ?? []).some((file) => listed(file).some((l) => l.includes(String(r.id)))));
    expect(unnamed.map((r) => r.id)).toEqual([]);
  });
});

describe('Home · leaderboard places (P002 D4)', () => {
  it('ties share a place with a T and the next place counts them; an early read has no place', async () => {
    const { leaderPlaces } = await import('../screens/home/Leaderboard');
    const rows = [
      { avg: 72.04, status: 'steady' },
      { avg: 73.0, status: 'improving' },
      { avg: 72.96, status: 'slipping' },
      { avg: 75.5, status: 'steady' },
      { avg: 71.0, status: 'early' },
    ] as const;
    expect(leaderPlaces(rows as never).map((p) => p.label)).toEqual(['1', 'T2', 'T2', '4', '—']);
  });
});

describe('Home · phone round rows peek (P003-C1)', () => {
  it('a latest round peeks from the board’s row when the player has one, else from the round itself', async () => {
    const rows = PREVIEW_HOME.leaderboard.rows;
    const rounds = PREVIEW_HOME.latestRounds.rounds;
    const r = rounds[0]!;
    const fromBoard = roundPeek(r, rows, rounds);
    expect(fromBoard.id).toBe(r.playerId);
    expect(fromBoard.avg).toBe(rows.find((p) => p.playerId === r.playerId)!.avg);
    const bare = roundPeek(r, null, rounds);
    expect(bare).toMatchObject({ id: r.playerId, name: r.playerName, lastRound: { score: r.score, toPar: r.toPar } });
    expect(bare.avg).toBeUndefined();
  });
});

describe('Home · what’s waiting on the coach (spec B)', () => {
  const real = window.matchMedia;
  const phoneMedia = () => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = real;
  });
  /** Opens Waiting on you's sheet; its rows are the links the old count cards were. */
  const openQueue = () => {
    fireEvent.click(within(tile('queue')).getByRole('button', { name: /^Waiting on you: \d+\. Open the list/ }));
    return [...document.querySelectorAll('a.ch-h-qsheet__row')] as HTMLElement[];
  };

  it('20104 Waiting on you is a card on the board: the total, each part counted as its screen counts it, and a sheet that opens that screen', () => {
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('ready');
    expect(tile('queue').querySelector('.ch-h-total')!.textContent).toBe('7');
    // Each kind is a row of its own on the card, the largest first (RD-011).
    expect(tile('queue').querySelector('.ch-h-kinds__row > span')!.textContent).toBe('3 not accepted');
    const rows = openQueue();
    // The largest kind first, each row named with its count and opening the screen that counts it.
    expect(rows.map((a) => [a.querySelector('.ch-h-qsheet__n')!.textContent, a.getAttribute('href')])).toEqual([
      ['3', '/golf/dashboard/calendar'],
      ['2', '/golf/dashboard/team-hub?tab=tasks'],
      ['1', '/golf/dashboard/roster?tab=requests'],
      ['1', '/golf/dashboard/team-hub?tab=ann'],
    ]);
    expect(rows[0]!.getAttribute('title')).toBe('across 2 events');
  });

  it('20104 the loader counts what is waiting, each part on its own: one that fails is null and logged, never 0', async () => {
    tables.current = { golf_team_join_requests: { count: 2 }, golf_tasks: { error: { message: 'boom' } } };
    const data = await loadCoachHome({ teamId: 't1', coachName: 'Maya Reyes', userId: 'u1' });
    expect(data.queue).toMatchObject({ joinRequests: 2, replies: { missing: 0, events: [] }, overdueTasks: null });
    logged('queue tasks');
  });

  it('CH-2220 a part of Waiting on you that didn’t load is left out, and the card says some items didn’t load', async () => {
    wrap(<CoachHome data={PREVIEW_HOME_QUEUE_FAILED} now={PREVIEW_HOME_NOW} />);
    await expectCode('CH-2220', /some items didn’t load/i);
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('ready');
    const rows = openQueue();
    expect(rows).toHaveLength(3);
    expect(rows.some((a) => /post/.test(a.textContent ?? ''))).toBe(false);
  });

  it('CH-2220 CH-2308 a team with nothing yet shows what is waiting too (join requests above all), on desktop and the phone', () => {
    wrap(<CoachHome data={PREVIEW_HOME_EMPTY} now={PREVIEW_HOME_NOW} />);
    const rowsOf = () => openQueue().map((a) => [a.textContent, a.getAttribute('href')]);
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('ready');
    expect(rowsOf()).toEqual([['2join requests', '/golf/dashboard/roster?tab=requests']]);
    cleanup();
    phoneMedia();
    wrap(<CoachHome data={PREVIEW_HOME_EMPTY} now={PREVIEW_HOME_NOW} />);
    expect(document.querySelector('.ch-h-board.is-phone')).not.toBeNull();
    expect(tile('queue').getAttribute('data-ch-mode')).toBe('ready');
    expect(rowsOf()).toEqual([['2join requests', '/golf/dashboard/roster?tab=requests']]);
  });

  it('21901 20105 20104 on the phone: Waiting on you is the last half tile, and the team’s game is gone from Home', () => {
    phoneMedia();
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    const order = [...document.querySelectorAll('main [data-tile]')].map((n) => n.getAttribute('data-tile'));
    expect(order.filter((t, i) => order.indexOf(t) === i)).toEqual(['upnext', 'scoring', 'rounds', 'week', 'queue']);
    expect(screen.queryByRole('heading', { name: 'The team’s game' })).toBeNull();
    expect(screen.queryByRole('table', { name: 'The team’s game' })).toBeNull();
  });
});

/** The redesign is the only Home: its cards each contain their own crash, and a failed read is told where it landed. */
describe('Home · a card that crashes, and a form that does not load', () => {
  const real = window.matchMedia;
  const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
  const asPhone = (on: boolean) => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: on && q === PHONE })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = real;
  });

  it('CH-2205 CH-2206 on the phone, a week or a recent rounds card that crashes is contained; the rest of Home stays', () => {
    asPhone(true);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const days = PREVIEW_HOME.week.days;
    const broken = {
      ...PREVIEW_HOME,
      week: { ...PREVIEW_HOME.week, days: [{ ...days[0]!, weekday: null as never }, ...days.slice(1)] },
      latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [{ ...PREVIEW_HOME.latestRounds.rounds[0]!, holes: 5 as never }] },
    };
    wrap(<CoachHome data={broken} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2206')!.textContent).toMatch(/Recent rounds couldn’t be shown/);
    expect(code('CH-2205')!.textContent).toMatch(/This week couldn’t be shown/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    expect(slotMode()).toBe('ready');
    quiet.mockRestore();
  });

  it('CH-2205 CH-2206 22301 on the desktop, a week or recent rounds card that crashes is contained, reported high under its own surface', async () => {
    asPhone(false);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const days = PREVIEW_HOME.week.days;
    const broken = {
      ...PREVIEW_HOME,
      week: { ...PREVIEW_HOME.week, days: [{ ...days[0]!, weekday: null as never }, ...days.slice(1)] },
      latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: null as never },
    };
    wrap(<CoachHome data={broken} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2206')!.textContent).toMatch(/Recent rounds couldn’t be shown/);
    expect(code('CH-2205')!.textContent).toMatch(/This week couldn’t be shown/);
    await crashReported();
    for (const surface of ['home.latestRound', 'home.week']) {
      expect(chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface, severity: 'high' }));
    }
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    quiet.mockRestore();
  });

  it('CH-2211 the team’s form and the rounds both do not load: one notice for the page, a quiet line on each card, never an empty form', () => {
    asPhone(true);
    const failed = { ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: null }, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [], error: true } };
    wrap(<CoachHome data={failed} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-1209')).not.toBeNull();
    for (const name of ['scoring', 'rounds']) {
      expect(tile(name).getAttribute('data-ch-mode')).toBe('failed');
      expect(tile(name).textContent).toContain('Didn’t load');
      expect(within(tile(name)).queryByRole('button', { name: 'Try again' })).toBeNull();
    }
    expect(document.querySelector('.ch-h-line')).toBeNull();
  });
});

describe('Home · the page’s contracts on the redesign', () => {
  const real = window.matchMedia;
  const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
  afterEach(() => {
    window.matchMedia = real;
  });

  it('20101 Coach Home opens with its date and greeting, Up next, the team’s scoring and the latest round, from the server’s first read', () => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: false })) as typeof window.matchMedia;
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    expect(document.body.textContent).toContain(PREVIEW_HOME.todayLabel);
    expect(document.querySelector('.ch-h-main--desk')).not.toBeNull();
    expect(slotMode()).toBe('ready');
    expect(tile('scoring').querySelector('.ch-h-scrub__line')).not.toBeNull();
    expect(tile('rounds').querySelector('.ch-h-rd.is-newest')).not.toBeNull();
    // The leaderboard left Home: it lives on Roster and Stats.
    expect(screen.queryByRole('table', { name: 'Leaderboard' })).toBeNull();
  });

  it('21901 20301 at 820px and below Home is the phone Home, in its own order, and none of the desktop page', () => {
    // This device looked before, and this is a new visit.
    sessionStorage.clear();
    localStorage.setItem('ch.home.seen.v1', JSON.stringify({ rounds: [], event: null, changes: [] }));
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(document.querySelector('.ch-h-main--desk')).toBeNull();
    expect(document.querySelector('.ch-h-board.is-phone')).not.toBeNull();
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    // The hero's Up next (its title), then the board's one column: what changed since you looked, Team scoring, Recent rounds, then the two half tiles.
    expect(heads).toEqual(['Short-game block', 'Since you last looked', 'Team scoring', 'Recent rounds', 'This week', 'Waiting on you']);
  });

  it('22101 a failed read never throws: the page still loads, each section says it failed, and every read is logged', async () => {
    tables.current = { golf_events: { error: { message: 'boom' } }, golf_team_members: { error: { message: 'boom' } } };
    const data = await load();
    expect(data.week.error).toBe(true);
    expect(data.latestRounds.error).toBe(true);
    logged('events');
    logged('roster');
  });
});
