import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstViewKey } from '../lib/motion-glide';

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
import { formSpan } from '../screens/home/HomePhone';
import { CoachHome, CoachHomeNoTeam, isFirstRun } from '../screens/home/CoachHome';
import { HomeSkeleton } from '../screens/home/HomeSkeleton';
import { LatestRound } from '../screens/home/LatestRound';
import { Leaderboard } from '../screens/home/Leaderboard';
import { Week, dayLabel } from '../screens/home/Week';
import { PlayerHome, PlayerHomeNoTeam } from '../screens/home/PlayerHome';
import { chReport, chTrail } from '../lib/track';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';

/** Home's team form over rounds that carry their figures, handed over as their stats rows (DF-P-01). */
const teamFormOf = (full: ChRound[], week: number) => teamForm(full, statsRowsOf(full), week);
import {
  PREVIEW_HOME,
  PREVIEW_HOME_EMPTY,
  PREVIEW_HOME_LEGS_CACHE_FAILED,
  PREVIEW_HOME_LEGS_TOUR_FAILED,
  PREVIEW_HOME_LEGS_NO_HOLES,
  PREVIEW_HOME_NOW,
  PREVIEW_HOME_EVENTS_ONLY,
  PREVIEW_HOME_NO_EVENTS,
  PREVIEW_HOME_QUEUE_FAILED,
} from '../preview/fixtures';
import { crashReported } from './_crash-report';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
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


// The hero figures count to their value on a screen's first view in a session (owner 2026-12-16; ui/__tests__/HeroCount.test.tsx
// covers the count). These tests read the drawn figures, so the session has already seen these screens.
beforeEach(() => {
  for (const screen of ['home', 'stats-team', 'stats-player', 'rounds']) sessionStorage.setItem(firstViewKey(`count:${screen}`), '1');
});
describe('Home · reads that fail', () => {
  it('CH-2201 21402 the week does not load: a notice with Try again, never an empty week', async () => {
    tables.current = { golf_events: { error: { message: 'boom' } } };
    const data = await load();
    expect(data.week.error).toBe(true);
    logged('events');
    wrap(<Week week={data.week} />);
    await expectCode('CH-2201', /schedule didn’t load/);
    expect(code('CH-2301')).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-2202 CH-2204 the roster does not load: rounds and the leaderboard both say so', async () => {
    tables.current = { golf_team_members: { error: { message: 'boom' } } };
    const data = await load();
    expect(data.latestRounds.error).toBe(true);
    expect(data.leaderboard.error).toBe(true);
    logged('roster');
    wrap(
      <>
        <LatestRound data={data.latestRounds} />
        <Leaderboard data={data.leaderboard} />
      </>,
    );
    await expectCode('CH-2202', /Recent rounds didn’t load/);
    await expectCode('CH-2204', /leaderboard didn’t load/);
  });

  it('CH-2203 hole-by-hole does not load: the total stays, and the card says why', () => {
    const r = { ...PREVIEW_HOME.latestRounds.rounds[0]!, holes: null };
    wrap(<LatestRound data={{ rounds: [r], error: false, holesError: true }} />);
    expect(code('CH-2203')!.textContent).toMatch(/didn’t load for this round\. The total above is correct/);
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
    const et = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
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
  it('CH-2301 nothing today', () => {
    wrap(<Week week={{ ...PREVIEW_HOME.week, agenda: [] }} />);
    expect(code('CH-2301')!.textContent).toMatch(/No events today/);
  });

  it('CH-2302 no rounds posted yet', () => {
    wrap(<LatestRound data={{ rounds: [], error: false, holesError: false }} />);
    expect(code('CH-2302')!.textContent).toMatch(/No rounds posted yet this season/);
  });

  it('CH-2303 a round posted as a total', () => {
    const r = { ...PREVIEW_HOME.latestRounds.rounds[0]!, holes: null };
    wrap(<LatestRound data={{ rounds: [r], error: false, holesError: false }} />);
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

  it('CH-2401 the route skeleton is busy and shaped like the page: the dashboard grid, not the retired form band and leaderboard', () => {
    wrap(<HomeSkeleton />);
    const main = code('CH-2401')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    // The loaded desk page's grid (CoachHome and PlayerHome): the week's card, Up next and the latest round, then two wide cards.
    expect(main.querySelectorAll('.ch-h-dash')).toHaveLength(1);
    expect(main.querySelectorAll('.ch-h-dash > .ch-h-dash__col')).toHaveLength(2);
    expect(main.querySelectorAll('.ch-h-dash .ch-h-dash__card')).toHaveLength(4);
    expect(main.querySelectorAll('.ch-h-dash > .ch-h-dash__wide')).toHaveLength(2);
    expect(main.querySelectorAll('.ch-h-dash .ch-h-day')).toHaveLength(7);
    expect(main.querySelector('.ch-h-lb, .ch-h-lb__row, .ch-h-form, .ch-h-legs')).toBeNull();
  });

  it('CH-2701 paging the latest round ticks and announces the position', async () => {
    const user = userEvent.setup();
    const { container } = wrap(<LatestRound data={PREVIEW_HOME.latestRounds} />);
    // HOME-9: the visible counter is quiet; one polite live region says whose round it is, then the position.
    expect(screen.getByText('1 of 3').getAttribute('aria-live')).toBeNull();
    const live = container.querySelector('.ch-sr-only[aria-live="polite"]')!;
    expect(live.textContent).toBe('');
    await user.click(screen.getByRole('button', { name: 'Next round' }));
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(screen.getByText('2 of 3')).toBeTruthy();
    expect(live.textContent).toMatch(/Round 2 of 3\.$/);
  });

  it('CH-2802 each day says how many events it has, in words', () => {
    expect(dayLabel(0, false)).toBe('no events');
    expect(dayLabel(1, false)).toBe('1 event');
    expect(dayLabel(2, true)).toBe('competition, 2 events');
    wrap(<Week week={PREVIEW_HOME.week} />);
    expect(screen.getByRole('list', { name: 'Days this week' }).querySelector('[aria-current="date"]')!.textContent).toMatch(/4 events/);
  });

  it('CH-2803 the leaderboard and scorecard are tables: every cell sits in a row with headers', () => {
    wrap(
      <>
        <LatestRound data={PREVIEW_HOME.latestRounds} />
        <Leaderboard data={PREVIEW_HOME.leaderboard} />
      </>,
    );
    const rows = document.querySelectorAll('[role="row"]');
    expect(rows.length).toBeGreaterThan(6);
    for (const row of rows) for (const child of row.children) expect(['cell', 'columnheader', 'rowheader']).toContain(child.getAttribute('role'));
    expect(screen.getByRole('table', { name: 'Leaderboard' })).toBeTruthy();
  });
});

describe('Home · phone (v2, Coach - Home - Mobile.html)', () => {
  const real = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = real;
  });

  it('the team form: a change green or amber only when it clears its standard error (Q4, D-42), and a text equivalent for the line', () => {
    // The preview's changes are inside their standard errors: the numbers stay, in plain ink, and the average says so.
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    // Team scoring is Player Home's Scoring card (lay-01): four figures, each with its caption under it.
    let form = document.querySelector('.ch-ph-tm .ch-ph-figs')!;
    let avg = form.querySelector(':scope > div')!;
    expect(avg.querySelector('dd.ch-num')!.textContent).toBe('73.4');
    expect(avg.querySelector('.ch-ph-figs__m')!.textContent).toBe('No clear change vs previous 10');
    expect(form.querySelectorAll('dd.is-gain, dd.is-loss')).toHaveLength(0);
    // No signed figure while the change sits inside its standard error (HOME-P-09).
    expect(form.textContent).not.toMatch(/[+−]\d/);
    expect(screen.getByRole('img', { name: /Team scoring, the team’s average on each of its last \d+ round days/ })).toBeTruthy();
    cleanup();
    // Measured tighter, the same changes clear two errors (stats and charts audit, CH-05): the average down 0.9 is better, putts up
    // 0.3 is worse.
    const f = PREVIEW_HOME.phone.form!;
    const sharp = { ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: { ...f, deltaSe: 0.4, gir: { ...f.gir, se: 4 }, putts: { ...f.putts, se: 0.12 } } } };
    wrap(<CoachHome data={sharp} now={PREVIEW_HOME_NOW} />);
    form = document.querySelector('.ch-ph-tm .ch-ph-figs')!;
    avg = form.querySelector(':scope > div')!;
    expect(avg.querySelector('dd.ch-num')!.className).toMatch(/is-gain/);
    expect(avg.querySelector('.ch-ph-figs__m')!.textContent).toBe('−0.9 · Better than previous 10');
    expect([...form.querySelectorAll('dd.is-loss')].map((d) => d.textContent)).toEqual(['30.4']);
    expect(form.querySelectorAll('dd.is-gain')).toHaveLength(1);
    expect(form.textContent).toMatch(/\+0\.3 · Worse than previous 10/);
  });

  it('lay-01 the latest round is Player Home’s card: the player, the round, the score, paged through the newest rounds', async () => {
    // Coach Home matches Player Home (owner, 15 Nov 2026): one round at a time with its scorecard, not a list of rows.
    const user = userEvent.setup();
    wrap(<CoachHome data={{ ...PREVIEW_HOME, leaderboard: { ...PREVIEW_HOME.leaderboard, error: true } }} now={PREVIEW_HOME_NOW} />);
    const sec = screen.getByRole('heading', { name: 'Latest rounds' }).closest('section') as HTMLElement;
    const first = PREVIEW_HOME.latestRounds.rounds[0]!;
    // The leaderboard failing takes nothing from the card: it reads the rounds alone.
    expect(sec.querySelector('.ch-ph-rd__b b')!.textContent).toBe(first.playerName);
    expect(sec.querySelector('.ch-ph-rd__b > span')!.textContent).toBe(first.meta);
    expect(sec.querySelector('.ch-hm-score b')!.textContent).toBe(String(first.score));
    // HOME-8: the pager is the players' faces, the one showing pressed.
    const faces = within(within(sec).getByRole('group', { name: 'Choose a round' })).getAllByRole('button');
    expect(faces).toHaveLength(PREVIEW_HOME.latestRounds.rounds.length);
    expect(faces.map((f) => f.getAttribute('aria-pressed'))).toEqual(faces.map((_, i) => String(i === 0)));
    await user.click(faces[1]!);
    // MO-15: the round slides inside the card (ui/Swap), its leaving copy inert until it has gone; the round on show is the other.
    expect(sec.querySelector('.ch-swap__body:not([inert]) .ch-ph-rd__b b')!.textContent).toBe(PREVIEW_HOME.latestRounds.rounds[1]!.playerName);
    expect(hapticSpy).toHaveBeenCalledWith('select');
  });

  it('CH-2303 a round posted as a total says so on its card', async () => {
    const user = userEvent.setup();
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    const sec = screen.getByRole('heading', { name: 'Latest rounds' }).closest('section') as HTMLElement;
    await user.click(within(sec).getByRole('button', { name: /^Jonah Okafor, / }));
    expect(sec.querySelector('.ch-swap__body:not([inert]) .ch-ph-rd__b b')!.textContent).toBe('Jonah Okafor');
    await expectCode('CH-2303', /Posted as a total/);
  });

  it('CH-2309 20103 nothing ahead: Up next says so, and the page’s New event is the one way to add (finding 24)', () => {
    const base = PREVIEW_HOME;
    wrap(
      <CoachHome
        data={{ ...base, week: { ...base.week, agenda: [], days: base.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false })) }, phone: { ...base.phone, next: null, today: [], weekNote: null } }}
        now={PREVIEW_HOME_NOW}
      />,
    );
    expect(code('CH-2309')!.textContent).toMatch(/No events coming up/);
    // Finding 24 (audit 10 Dec 2026): no typed adds on the card; one New event, the page's, which opens the editor.
    expect(screen.queryByRole('link', { name: 'Qualifier' })).toBeNull();
    expect(within(code('CH-2309') as HTMLElement).queryAllByRole('link')).toHaveLength(0);
    expect(screen.getAllByRole('link', { name: /^New event/ })).toHaveLength(1);
    // L-005 (one primary per screen): the card has no Add event of its own; the page's New event is the one.
    expect(screen.queryByRole('link', { name: 'Add event' })).toBeNull();
    // With nothing ahead, the week strip steps aside.
    expect(screen.queryByRole('heading', { name: 'This week' })).toBeNull();
  });

  it('CH-2212 CH-2213 CH-2214 a phone section that crashes is contained; the hero stays', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = PREVIEW_HOME.phone;
    wrap(
      <CoachHome
        data={{ ...PREVIEW_HOME, phone: { ...p, next: { ...p.next!, type: "nope" as never }, today: null as never, form: { ...p.form!, line: null as never } } }}
        now={PREVIEW_HOME_NOW}
      />,
    );
    expect(code('CH-2213')).not.toBeNull();
    expect(code('CH-2214')).not.toBeNull();
    expect(code('CH-2212')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    quiet.mockRestore();
  });

  it('CH-2201 the week alone failing keeps its own Try again on the sheet, outside the green card', () => {
    wrap(<CoachHome data={{ ...PREVIEW_HOME, week: { ...PREVIEW_HOME.week, error: true }, phone: { ...PREVIEW_HOME.phone, next: null, today: [] } }} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-1209')).toBeNull();
    expect(code('CH-2201')!.closest('.ch-hm-next')).toBeNull();
    expect(within(code('CH-2201') as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Home · first run (v2 page empty state, D-71)', () => {
  it('CH-2308 a team with nothing yet gets the first steps; the header’s actions step aside', () => {
    const empty: ChCoachHome = {
      ...PREVIEW_HOME,
      week: { ...PREVIEW_HOME.week, agenda: [], days: PREVIEW_HOME.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false })) },
      latestRounds: { rounds: [], error: false, holesError: false },
      leaderboard: { rows: [], scorecards: 0, rosterSize: 0, error: false },
      phone: { next: null, today: [], form: null, weekNote: null },
    };
    wrap(<CoachHome data={empty} />);
    // The first steps are the desk's own card, the three the phone lists, each a link to where it is done.
    const setup = code('CH-2308') as HTMLElement;
    expect(setup.tagName).toBe('SECTION');
    expect(setup.parentElement!.tagName).toBe('MAIN');
    expect(within(setup).getByRole('heading', { name: 'Get your team set up' })).toBeTruthy();
    expect(within(setup).getByRole('link', { name: /^Invite players/ }).getAttribute('href')).toBe('/golf/dashboard/roster?invite=1');
    expect(within(setup).getByRole('link', { name: /^Add your season/ }).getAttribute('href')).toBe('/golf/dashboard/calendar?new=1');
    expect(within(setup).getByRole('link', { name: /^Post the first round/ }).getAttribute('href')).toBe('/golf/dashboard/rounds');
    // Add your season is the way to the calendar here; the head's own actions (with its N key) step aside.
    expect(screen.queryByRole('link', { name: /New event/ })).toBeNull();
    const head = setup.closest('main')!.querySelector(':scope > header') as HTMLElement;
    expect(head.querySelector('.ch-h-head__actions')).toBeNull();
    expect(within(head).queryByRole('button')).toBeNull();
    // What the head links to is only what is waiting on the coach.
    for (const link of within(head).queryAllByRole('link')) expect(link.closest('.ch-hm-queue')).not.toBeNull();
  });

  it('CH-2308 the first run opens under the same framed head as the loaded page', () => {
    const empty: ChCoachHome = {
      ...PREVIEW_HOME,
      week: { ...PREVIEW_HOME.week, agenda: [], days: PREVIEW_HOME.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false })) },
      latestRounds: { rounds: [], error: false, holesError: false },
      leaderboard: { rows: [], scorecards: 0, rosterSize: 0, error: false },
      phone: { next: null, today: [], form: null, weekNote: null },
    };
    // The loaded page's head is the framed head on the canopy (lay-01, 15 Nov 2026), on one paper card for the coach (owner,
    // 9 Dec 2026, readable first), so the first run's is too.
    const loaded = wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    const loadedMain = loaded.container.querySelector('main')!;
    const loadedHead = loadedMain.querySelector(':scope > header')!;
    expect(loadedHead.className).toBe('ch-h-head ch-h-head--card');
    expect(loadedMain.hasAttribute('data-canopy')).toBe(true);
    loaded.unmount();
    wrap(<CoachHome data={empty} />);
    const main = code('CH-2308')!.closest('main')!;
    expect(main.classList.contains('ch-h-main--desk')).toBe(true);
    expect(main.hasAttribute('data-canopy')).toBe(true);
    expect(main.hasAttribute('data-ch-crh')).toBe(false);
    const head = main.querySelector(':scope > header')!;
    expect(head.className).toBe(loadedHead.className);
    expect(within(head as HTMLElement).getByRole('heading', { level: 1, name: 'Welcome to Clubhouse' })).toBeTruthy();
  });

  it('CH-2308 with something this week the first run keeps the week, with Up next inside it as on the loaded page', () => {
    const { container } = wrap(<CoachHome data={PREVIEW_HOME_EVENTS_ONLY} now={PREVIEW_HOME_NOW} />);
    const next = PREVIEW_HOME_EVENTS_ONLY.phone.next!;
    // Player Home's Up next (lay-01): the week's sheet carries it, with its countdown.
    const up = container.querySelector('.ch-h-sheet .ch-ph-next')!;
    expect(up.textContent).toContain(next.title);
    expect(screen.getByRole('list', { name: 'Days this week' })).toBeTruthy();
    expect(code('CH-2308')).not.toBeNull();
    expect(screen.queryByText('No events today')).toBeNull();
    expect(screen.getByText('Add your players and this week fills in with who’s accepted.')).toBeTruthy();
  });

  it('a failed read is never taken for a first run', () => {
    const nothing: ChCoachHome = {
      ...PREVIEW_HOME,
      week: { ...PREVIEW_HOME.week, agenda: [], days: PREVIEW_HOME.week.days.map((d) => ({ ...d, eventCount: 0, hasCompetition: false })) },
      latestRounds: { rounds: [], error: false, holesError: false },
      leaderboard: { rows: [], scorecards: 0, rosterSize: 0, error: false },
      phone: { next: null, today: [], form: null, weekNote: null },
    };
    expect(isFirstRun(nothing)).toBe(true);
    expect(isFirstRun({ ...nothing, leaderboard: { ...nothing.leaderboard, error: true } })).toBe(false);
    expect(isFirstRun({ ...nothing, latestRounds: { ...nothing.latestRounds, error: true } })).toBe(false);
    expect(isFirstRun({ ...nothing, week: { ...nothing.week, error: true } })).toBe(false);
    // A player on the roster, or a posted round, ends the first run.
    expect(isFirstRun({ ...nothing, leaderboard: { ...nothing.leaderboard, rosterSize: 1 } })).toBe(false);
    expect(isFirstRun({ ...nothing, latestRounds: PREVIEW_HOME.latestRounds })).toBe(false);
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
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...p, form: { ...p.form!, delta: 0.03, gir: { pct: 61, delta: 0.4 }, putts: { avg: 30.4, delta: -0.04 } } } }} now={PREVIEW_HOME_NOW} />);
    const form = document.querySelector('.ch-ph-tm .ch-ph-figs')!;
    expect(form.querySelectorAll('dd.is-gain, dd.is-loss, .is-now.is-gain, .is-now.is-loss')).toHaveLength(0);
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
    expect(formSpan(f.basis, 'last10')).toMatch(/^Each player’s last 10 · [A-Z][a-z]{2} \d{1,2}$/);
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: f } }} now={PREVIEW_HOME_NOW} />);
    // The window is said once, in the section's line; the Rounds figure counts in that window (HOME-P-11, HOME-P-14).
    const form = document.querySelector('.ch-ph-tm .ch-ph-figs')!;
    expect(document.querySelector('#ch-ph-tm-scoring + .ch-hm-meta')!.textContent).toBe(formSpan(f.basis, 'last10'));
    const rounds = [...form.querySelectorAll(':scope > div')][3]!;
    expect(rounds.querySelector('dt')!.textContent).toBe('Rounds');
    expect(rounds.querySelector('dd.ch-num')!.textContent).toBe('3');
    expect(rounds.querySelector('.ch-ph-figs__m')!.textContent).toBe('last 10 each');
    expect(form.textContent).not.toMatch(/vs previous 10/);
  });

  it('the greens change is in percentage points: "+3 pts", never a bare "+3" beside "61%"', () => {
    // A change that clears its standard error prints signed (HOME-P-09).
    const f = { ...PREVIEW_HOME.phone.form!, gir: { pct: 61, delta: 3, se: 1 } };
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: f } }} now={PREVIEW_HOME_NOW} />);
    const gir = [...document.querySelectorAll('.ch-ph-tm .ch-ph-figs > div')][1]!;
    expect([...gir.querySelectorAll('dd')].map((d) => d.textContent)).toEqual(['61%', '+3 pts · Better than previous 10']);
  });

  it('§10-1 a figure resting on fewer rounds than the average says how many', () => {
    const f = teamFormOf([r(72, 12, 30, { back: 0 }), r(74, 10, null, { back: 1 }), r(73, null, 31, { back: 2 }), r(75, null, null, { back: 3 })], 0)!;
    expect(f.basis).toMatchObject({ rounds: 4, girRounds: 2, puttsRounds: 2 });
    // Greens pool the holes of the two rounds that have them; putts average the two that do.
    expect(f.gir.pct).toBeCloseTo((22 / 36) * 100, 10);
    expect(f.putts.avg).toBe(30.5);
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: f } }} now={PREVIEW_HOME_NOW} />);
    const figs = [...document.querySelectorAll('.ch-ph-tm .ch-ph-figs > div')].map((d) => d.textContent);
    expect(figs[1]).toMatch(/2 of 4 rounds/);
    expect(figs[2]).toMatch(/2 of 4 rounds/);
  });

  it('A7 the team’s greens from one round are not a share: they say what they need', () => {
    const f = teamFormOf([r(72, 12, 30, { back: 0 }), r(74, null, null, { back: 1 })], 0)!;
    expect(f.gir).toMatchObject({ pct: null, needs: 'Needs 2 rounds', delta: null });
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: f } }} now={PREVIEW_HOME_NOW} />);
    const figs = [...document.querySelectorAll('.ch-ph-tm .ch-ph-figs > div')].map((d) => d.textContent);
    expect(figs[1]).toMatch(/Needs 2 rounds/);
    expect(figs[1]).not.toMatch(/67%/);
  });
});

describe('Home · the loader', () => {

  it('20618 a stored timezone that is not a real zone reads like a missing one: Eastern, logged, and Home still opens', async () => {
    tables.current = { golf_team_settings: { data: { timezone: 'Mars/Olympus' } } };
    const data = await load();
    logged('timezone');
    const et = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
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

  it('20806 Coach Home draws no player control: no Message coach, no Post a round, no countdown', () => {
    wrap(<CoachHome data={PREVIEW_HOME} />);
    expect(screen.queryByRole('link', { name: 'Message coach' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Post a round' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Scoring' })).toBeNull();
    expect(document.querySelector('.ch-cd')).toBeNull();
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
  rangeLabel: 'Tue 13 – Thu 15 Oct',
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

  it('CH-2316 F-0006 nothing left this week: Up next says so and names the next event after it, which it opens; never "No events coming up"', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: AFTER })} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2309')).toBeNull();
    const card = code('CH-2316') as HTMLElement;
    expect(within(card).getByRole('heading', { name: 'No events left this week' })).toBeTruthy();
    expect(card.textContent).toContain('Next: Confirm live check, Tue 17 Nov, 2:00 PM');
    expect(card.closest('a')!.getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-11-17&event=confirm');
    // Nothing is on this week, so the week strip still steps aside.
    expect(screen.queryByRole('heading', { name: 'This week' })).toBeNull();
  });

  it('CH-2316 F-0006 on the desk, Up next inside the week names it (Player Home’s Up next card, lay-01)', () => {
    wrap(<CoachHome data={emptyWeek({ after: AFTER })} now={PREVIEW_HOME_NOW} />);
    const hero = code('CH-2316') as HTMLElement;
    expect(hero.className).toBe('ch-ph-next');
    // Premium plan §3.1: Up next leads the dashboard's right column, above the latest round.
    expect(hero.parentElement!.className).toBe('ch-h-dash__col');
    expect(hero.parentElement!.firstElementChild).toBe(hero);
    expect(hero.getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-11-17&event=confirm');
    expect(hero.textContent).toContain('No events left this week');
    expect(hero.textContent).toContain('Tue 17 Nov · 2:00 PM');
    expect(hero.textContent).toContain('Confirm live check');
  });

  it('F-0001 on the desk, with no frozen clock (as in production), the hero says the team is away once the page is up, never "Leaves"', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(PREVIEW_HOME_NOW));
    try {
      wrap(<CoachHome data={emptyWeek({ next: TRIP, today: [TRIP] })} />);
      const hero = document.querySelector('.ch-h-dash__col > .ch-ph-next') as HTMLElement;
      await waitFor(() => expect(hero.textContent).toContain('On the road · back tomorrow'));
      expect(hero.textContent).not.toMatch(/Leaves/);
      expect(hero.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=t1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('CH-2309 with nothing after it either, Up next still says "No events coming up"', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: null })} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2316')).toBeNull();
    expect(code('CH-2309')!.textContent).toMatch(/No events coming up/);
  });

  it('CH-2223 nothing left this week and the trips or later events didn’t load: Up next says so, never "No events coming up"', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: null, afterError: true })} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2309')).toBeNull();
    expect(code('CH-2316')).toBeNull();
    const notice = code('CH-2223') as HTMLElement;
    expect(notice.getAttribute('role')).toBe('alert');
    expect(notice.textContent).toContain('Up next didn’t load');
    expect(within(notice).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('CH-2223 and CH-2224 on the coach phone are told once under the greeting when both fail (CH-1209)', () => {
    phone();
    wrap(<CoachHome data={{ ...emptyWeek({ after: null, afterError: true }), changesError: true }} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-1209')!.textContent).toContain('What’s up next and recent schedule changes didn’t load');
    // Each part keeps only its title under the page's one Try again.
    expect(within(code('CH-2223') as HTMLElement).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect((code('CH-2224') as HTMLElement).textContent).toContain('Recent schedule changes didn’t load');
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('CH-2309 nothing ahead at all says so once: no "No events today" Today under it (Nick, 20 Nov 2026)', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: null })} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2309')!.textContent).toMatch(/No events coming up/);
    expect(code('CH-2301')).toBeNull();
    expect(screen.queryByText('No events today')).toBeNull();
  });

  it('CH-2316 with something after this week, Today still says today is clear', () => {
    phone();
    wrap(<CoachHome data={emptyWeek({ after: AFTER })} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2301')).toBeTruthy();
  });

  it('F-0001 a trip with no event is the day card while the team is away: "On the road", its dates, and it opens on Team Hub', () => {
    phone();
    const days = emptyWeek().week.days.map((d) => ({ ...d, trip: d.date >= '2026-10-13' && d.date <= '2026-10-15' ? 'Fall Invitational' : null }));
    wrap(<CoachHome data={{ ...emptyWeek({ next: TRIP, today: [TRIP] }), week: { ...PREVIEW_HOME.week, agenda: [], days } }} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2309')).toBeNull();
    // Up next in the hero, as Player Home's phone draws it (lay-01).
    const card = document.querySelector('.ch-hm-hero .ch-hm-next') as HTMLElement;
    expect(card.querySelector('.ch-hm-next__type')!.textContent).toBe('Up next · Travel');
    expect(card.querySelector('.ch-hm-next__when')!.textContent).toBe('On the road · back tomorrow');
    expect(card.textContent).toContain('Tue 13 – Thu 15 Oct · Pinehurst');
    expect(card.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=travel&trip=t1');
    expect(within(card).getByRole('heading', { name: 'Fall Invitational' })).toBeTruthy();
    // The week strip marks the trip's days, in words too, as Team Hub's does.
    const strip = screen.getByRole('heading', { name: 'This week' }).closest('section')!;
    expect(strip.querySelectorAll('span.is-trip')).toHaveLength(3);
    expect([...strip.querySelectorAll('.ch-sr-only')].map((n) => n.textContent).filter((t) => t!.includes('on the road'))).toEqual([
      'T 13, Tue 13, 0 events, on the road (Fall Invitational)',
      'W 14, Wed 14, today, 0 events, on the road (Fall Invitational)',
      'T 15, Thu 15, 0 events, on the road (Fall Invitational)',
    ]);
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

  it('20103 links out of the phone Home open what they name', async () => {
    const user = userEvent.setup();
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    // A week day opens Calendar's day view.
    const day = document.querySelector('.ch-hm-week li.is-today a')!;
    expect(day.getAttribute('href')).toBe('/golf/dashboard/calendar?view=day&date=2026-10-14');
    // The latest round's card links to the player's stats while its review isn't rebuilt (CH-2701, lay-01).
    const latest = screen.getByRole('heading', { name: 'Latest rounds' }).closest('section') as HTMLElement;
    expect(within(latest).getByRole('link', { name: 'Theo’s stats' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=theo');
    await user.click(within(latest).getByRole('button', { name: /^Sofia Alvarez, / }));
    expect(within(latest).getByRole('link', { name: 'Sofia’s stats' }).getAttribute('href')).toBe('/golf/dashboard/stats?player=sofia');
  });

  it("20103 on the phone the Latest rounds header opens Team stats (the board's All, Q-79), and only when there are rounds", () => {
    // lay-01: Team stats sits under Team scoring, where Player Home's card keeps its way on; the rounds card has none.
    const { unmount } = wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    const scoring = document.getElementById('ch-ph-tm-scoring')!.closest('section')!;
    expect(within(scoring).getByRole('link', { name: 'Team stats' }).getAttribute('href')).toBe('/golf/dashboard/stats');
    unmount();
    wrap(<CoachHome data={{ ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [] } }} now={PREVIEW_HOME_NOW} />);
    const latest = document.getElementById('ch-ph-tm-latest')!.closest('section')!;
    expect(code('CH-2302')).not.toBeNull();
    expect(within(latest).queryByRole('link')).toBeNull();
  });

  it('20103 on the phone a round with a real id opens its review from the card (Open recap)', () => {
    const [first, ...others] = PREVIEW_HOME.latestRounds.rounds;
    wrap(<CoachHome data={{ ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [{ ...first!, id: '5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c' }, ...others] } }} now={PREVIEW_HOME_NOW} />);
    const latest = screen.getByRole('heading', { name: 'Latest rounds' }).closest('section') as HTMLElement;
    expect(within(latest).getByRole('link', { name: 'Open recap' }).getAttribute('href')).toBe('/golf/dashboard/rounds/5b0c6a1e-2f4d-4c8e-9a7b-1d2e3f4a5b6c?from=home');
    expect(within(latest).queryByRole('link', { name: /’s stats/ })).toBeNull();
  });

  it('20103 an empty day offers Plan, which opens the editor', () => {
    const quietDay = { ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, today: [] } };
    wrap(<CoachHome data={quietDay} now={PREVIEW_HOME_NOW} />);
    expect(screen.getByRole('link', { name: 'Plan' }).getAttribute('href')).toBe('/golf/dashboard/calendar?new=1');
  });

  it('20301 the phone’s Up next line keeps time without a reload', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date(PREVIEW_HOME_NOW));
    wrap(<CoachHome data={PREVIEW_HOME} />);
    const when = () => document.querySelector('.ch-hm-hero .ch-hm-next__when')!.textContent;
    expect(when()).toBe('In 50 min');
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(when()).toBe('In 49 min');
    // The tee time (3:30 PM) arrives.
    act(() => {
      vi.advanceTimersByTime(49 * 60_000);
    });
    expect(when()).toBe('Happening now');
  });

  it('21703 on the phone the empty week’s links are silent (Article XX), and paging rounds ticks', async () => {
    const user = userEvent.setup();
    const none = wrap(<CoachHome data={PREVIEW_HOME_NO_EVENTS} now={PREVIEW_HOME_NOW} />);
    // Finding 24 (10 Dec 2026): the typed adds (silent links) are gone; the page's New event, its primary, is the empty
    // week's one way in, and a primary taps once (HomeActions).
    await user.click(screen.getByRole('link', { name: /^New event/ }));
    expect(hapticSpy.mock.calls).toEqual([]);
    hapticSpy.mockClear();
    await user.click(screen.getByRole('link', { name: 'Message team' }));
    expect(hapticSpy.mock.calls).toEqual([]);
    none.unmount();
    hapticSpy.mockClear();
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    // Paging the latest rounds is a selection (D-70): a face (HOME-8).
    const latest = screen.getByRole('heading', { name: 'Latest rounds' }).closest('section') as HTMLElement;
    await user.click(within(within(latest).getByRole('group', { name: 'Choose a round' })).getAllByRole('button')[1]!);
    expect(hapticSpy.mock.calls).toEqual([['select']]);
  });

  it('22301 a phone section that crashes is reported under its own surface; opening Up next leaves a breadcrumb', async () => {
    const user = userEvent.setup();
    const view = wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    await user.click(document.querySelector('.ch-hm-hero a.ch-hm-next, .ch-hm-hero a.ch-hm-next__open')!);
    expect(chTrail).toHaveBeenCalledWith('home open next event');
    view.unmount();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = PREVIEW_HOME.phone;
    wrap(<CoachHome data={{ ...PREVIEW_HOME, phone: { ...p, next: { ...p.next!, type: 'nope' as never }, today: null as never, form: { ...p.form!, line: null as never } } }} now={PREVIEW_HOME_NOW} />);
    await crashReported();
    for (const surface of ['home.upNext', 'home.today', 'home.form']) {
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
    const { roundPeek } = await import('../screens/home/HomePhone');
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

describe('Home · the team’s game and what’s waiting on the coach (spec B)', () => {
  const real = window.matchMedia;
  const phoneMedia = () => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = real;
  });

  it('20104 Waiting on you sits under the head: each part counted as its screen counts it, and opening that screen', () => {
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    const nav = screen.getByRole('navigation', { name: 'Waiting on you' });
    // Premium plan §3.1: the count cards open the dashboard, first in its left column, right under the head.
    expect(nav.parentElement!.className).toBe('ch-h-dash__col');
    expect(nav.parentElement!.firstElementChild).toBe(nav);
    expect(nav.closest('.ch-h-dash')!.previousElementSibling?.className).toMatch(/ch-h-head/);
    const links = within(nav).getAllByRole('link');
    // Each card's count is its figure; the link is named with the count, its words and its verb.
    expect(links.map((a) => [a.querySelector('.ch-h-qc__n')!.textContent, a.getAttribute('href')])).toEqual([
      ['1', '/golf/dashboard/roster?tab=requests'],
      ['3', '/golf/dashboard/calendar'],
      ['2', '/golf/dashboard/team-hub?tab=tasks'],
      ['1', '/golf/dashboard/team-hub?tab=ann'],
    ]);
    expect(links.map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([
      ['1 join request, Review', '/golf/dashboard/roster?tab=requests'],
      ['3 not accepted, See who', '/golf/dashboard/calendar'],
      ['2 tasks overdue, Review', '/golf/dashboard/team-hub?tab=tasks'],
      ['1 post awaiting acknowledgement, See who', '/golf/dashboard/team-hub?tab=ann'],
    ]);
    expect(links[1]!.getAttribute('title')).toBe('across 2 events');
  });

  it('20104 the loader counts what is waiting, each part on its own: one that fails is null and logged, never 0', async () => {
    tables.current = { golf_team_join_requests: { count: 2 }, golf_tasks: { error: { message: 'boom' } } };
    const data = await loadCoachHome({ teamId: 't1', coachName: 'Maya Reyes', userId: 'u1' });
    expect(data.queue).toMatchObject({ joinRequests: 2, replies: { missing: 0, events: [] }, overdueTasks: null });
    logged('queue tasks');
  });

  it('CH-2220 a part of Waiting on you that didn’t load is left out, and the row says some items didn’t load', async () => {
    wrap(<CoachHome data={PREVIEW_HOME_QUEUE_FAILED} now={PREVIEW_HOME_NOW} />);
    await expectCode('CH-2220', /some items didn’t load/i);
    const nav = screen.getByRole('navigation', { name: 'Waiting on you' });
    expect(within(nav).queryByText(/post/)).toBeNull();
    expect(within(nav).getAllByRole('link')).toHaveLength(3);
  });

  it('CH-2220 CH-2308 the first run shows what is waiting too (join requests above all), on desktop and the phone', () => {
    wrap(<CoachHome data={PREVIEW_HOME_EMPTY} now={PREVIEW_HOME_NOW} />);
    expect(isFirstRun(PREVIEW_HOME_EMPTY)).toBe(true);
    expect(within(screen.getByRole('navigation', { name: 'Waiting on you' })).getByRole('link', { name: '2 join requests' }).getAttribute('href')).toBe('/golf/dashboard/roster?tab=requests');
    cleanup();
    phoneMedia();
    wrap(<CoachHome data={PREVIEW_HOME_EMPTY} now={PREVIEW_HOME_NOW} />);
    expect(document.querySelector('.ch-hm-queue')).not.toBeNull();
  });

  it('CH-2314 no hole-by-hole round in the last 10: the parts say so in place of the ledger', () => {
    wrap(<CoachHome data={PREVIEW_HOME_LEGS_NO_HOLES} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2314')!.textContent).toMatch(/No hole-by-hole rounds in the last 10 yet/);
    expect(screen.queryByRole('table', { name: 'The team’s game' })).toBeNull();
  });

  it('21901 20105 20104 on the phone: Waiting on you in the hero, the four parts after Team scoring as rows, names linking to the Game tab', () => {
    phoneMedia();
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(document.querySelector('.ch-hm-queue')).not.toBeNull();
    // The four parts are Player Home's game cards (lay-01), each naming who gains and who loses most.
    const sec = screen.getByRole('heading', { name: 'The team’s game' }).closest('section') as HTMLElement;
    const cards = [...sec.querySelectorAll('article.ch-ph-leg')] as HTMLElement[];
    expect(cards).toHaveLength(4);
    expect(cards[0]!.textContent).toMatch(/Theo M\. gains most/);
    expect(cards[0]!.textContent).toMatch(/Eli B\. loses most/);
    expect(cards[2]!.textContent).toMatch(/Ava L\. and Sofia A\. gain most/);
    expect(within(cards[0]!).getAllByRole('link', { name: 'Theo M.' })[0]!.getAttribute('href')).toBe('/golf/dashboard/stats?player=theo&tab=game');
    expect(screen.queryByRole('table', { name: 'The team’s game' })).toBeNull();
  });
});

/** The redesign is the only Home: its sections each contain their own crash, and a failed read is told where it landed. */
describe('Home · a section that crashes, and a form that does not load', () => {
  const real = window.matchMedia;
  const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
  const asPhone = (on: boolean) => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: on && q === PHONE })) as typeof window.matchMedia;
  };
  afterEach(() => {
    window.matchMedia = real;
  });

  it('CH-2205 CH-2206 CH-2221 on the phone, a week, a latest round or the team’s game that crashes is contained; the rest of Home stays', () => {
    asPhone(true);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const days = PREVIEW_HOME.week.days;
    const broken = {
      ...PREVIEW_HOME,
      week: { ...PREVIEW_HOME.week, days: [{ ...days[0]!, weekday: null as never }, ...days.slice(1)] },
      latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: null as never },
      legs: { ...PREVIEW_HOME.legs!, rows: null as never },
    };
    wrap(<CoachHome data={broken} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2206')!.textContent).toMatch(/couldn’t be shown/);
    expect(code('CH-2221')!.textContent).toMatch(/The team’s game couldn’t be shown/);
    expect(code('CH-2205')!.textContent).toMatch(/This week couldn’t be shown/);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    quiet.mockRestore();
  });

  it('CH-2206 CH-2221 22301 on the desktop, a latest round or the team’s game that crashes is contained, reported high under its own surface', async () => {
    asPhone(false);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { ...PREVIEW_HOME, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: null as never }, legs: { ...PREVIEW_HOME.legs!, rows: null as never } };
    wrap(<CoachHome data={broken} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2206')!.textContent).toMatch(/The latest round couldn’t be shown/);
    expect(code('CH-2221')!.textContent).toMatch(/The team’s game couldn’t be shown/);
    await crashReported();
    for (const surface of ['home.latestRound', 'home.legs']) {
      expect(chReport).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ surface, severity: 'high' }));
    }
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PREVIEW_HOME.greeting);
    quiet.mockRestore();
  });

  it('CH-2211 the team’s form does not load: the card says so with Try again, never an empty form', () => {
    asPhone(true);
    const failed = { ...PREVIEW_HOME, phone: { ...PREVIEW_HOME.phone, form: null }, latestRounds: { ...PREVIEW_HOME.latestRounds, rounds: [], error: true } };
    wrap(<CoachHome data={failed} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2211')!.textContent).toMatch(/Scoring didn’t load|Team scoring didn’t load/);
    expect(document.querySelector('.ch-hm-form')).toBeNull();
  });
});

describe('Home · the team’s four parts that did not load, and a team nobody is ranked on', () => {
  it('CH-2218 up-and-down figures that didn’t load: one notice above the parts, strokes gained stays', () => {
    wrap(<CoachHome data={PREVIEW_HOME_LEGS_CACHE_FAILED} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2218')!.textContent).toMatch(/Up-and-down figures didn’t load.*Strokes gained is right/);
    expect(code('CH-2219')).toBeNull();
  });
  it('CH-2219 Tour marks that didn’t load: one notice, and the stats stand without their marks', () => {
    wrap(<CoachHome data={PREVIEW_HOME_LEGS_TOUR_FAILED} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2219')!.textContent).toMatch(/Tour marks didn’t load/);
    expect(document.body.textContent).not.toMatch(/· Tour/);
  });
  it('CH-2315 nobody with 3 rounds with hole scores: the parts stay, and the line says no one is ranked', () => {
    wrap(<CoachHome data={{ ...PREVIEW_HOME, legs: { ...PREVIEW_HOME.legs!, ranked: false } }} now={PREVIEW_HOME_NOW} />);
    expect(code('CH-2315')!.textContent).toMatch(/No player has 3 rounds with hole scores yet, so no one is ranked\./);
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
    expect(document.querySelector('.ch-ph-tm .ch-ph-chart')).not.toBeNull();
    expect(document.querySelector('.ch-h-dash__col > .ch-ph-next')).not.toBeNull();
    // The leaderboard left Home: it lives on Roster and Stats.
    expect(screen.queryByRole('table', { name: 'Leaderboard' })).toBeNull();
  });

  it('21901 20301 at 820px and below Home is the phone Home, in its own order, and none of the desktop page', () => {
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
    wrap(<CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />);
    expect(document.querySelector('.ch-h-main--desk')).toBeNull();
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    // Player Home's phone order (lay-01): Up next in the hero, what changed since you looked, the week with today in it, the latest round, scoring, the game.
    expect(heads).toEqual(['Short-game block', 'Since you last looked', 'This week', 'Today', 'Latest rounds', 'Team scoring', 'The team’s game']);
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
