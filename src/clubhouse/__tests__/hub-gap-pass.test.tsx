import { LazyMotion, domAnimation } from 'motion/react';
import { closeWorkspace, openWorkspace, workspace, workspaceTitleOf } from './hub-board-helpers';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Team Hub, the Nov 15 gap pass (GAP-H-02, -03, -04, -14, -15, -16, -20, -25; GAP-S-26 is in hub.test.tsx): what each fix does, on the
 * preview fixtures and through the loader.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const actions = vi.hoisted(() => ({ summary: vi.fn(), playerAnns: vi.fn(), docs: vi.fn(), notifs: vi.fn() }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: actions.summary }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: actions.playerAnns }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: actions.notifs, markAllNotificationsRead: vi.fn(), markNotificationRead: vi.fn() }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: vi.fn(), createEnrichedAnnouncement: vi.fn(), deleteAnnouncement: vi.fn(), updateAnnouncement: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: actions.docs, createGolfDocument: vi.fn(), deleteGolfDocument: vi.fn(), getPreviewUrl: vi.fn(), uploadGolfDocument: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn(), updateGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/tasks', () => ({ completeTask: vi.fn(), uncompleteTask: vi.fn(), createTask: vi.fn(), deleteTask: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ createGolfTravelItinerary: vi.fn(), getTravelerClassConflicts: vi.fn(), updateGolfTravelItinerary: vi.fn(), deleteGolfTravelItinerary: vi.fn() }));

import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../preview/fixtures-hub';
import { formatters, loadTeamHub, weekOf, type ChHubTrip, type ChTeamHub } from '../data/hub';
import { ToastProvider } from '../ui/Toast';
import { TeamHub, type ChHubTab } from '../screens/hub/TeamHub';
import type { ChHubWrites } from '../screens/hub/writes';
import './dialog-polyfill';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const ok = () => Promise.resolve({ success: true });
const writes = (): ChHubWrites =>
  ({
    reply: vi.fn(ok),
    acknowledge: vi.fn(ok),
    completeTask: vi.fn(ok),
    uncompleteTask: vi.fn(ok),
    setTravelers: vi.fn(ok),
    travelerClasses: vi.fn(() => Promise.resolve({ success: true, data: { classes: [], partial: false } })),
    openDocument: vi.fn(ok),
    postAnnouncement: vi.fn(ok),
    editAnnouncement: vi.fn(ok),
    deleteAnnouncement: vi.fn(ok),
    assignTask: vi.fn(ok),
    deleteTask: vi.fn(ok),
    planTrip: vi.fn(ok),
    editTrip: vi.fn(ok),
    deleteTrip: vi.fn(ok),
    uploadDocument: vi.fn(ok),
    editDocument: vi.fn(ok),
    replaceDocument: vi.fn(ok),
    deleteDocument: vi.fn(ok),
  }) as ChHubWrites;

/** Team Hub reads its open workspace from the address, which the test before may have left on one. */
beforeEach(() => window.history.replaceState(null, '', '/'));

function show(data: ChTeamHub, opts: { tab?: ChHubTab; focusTask?: string; focusTrip?: string } = {}) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={writes()} initialTab={opts.tab} focusTask={opts.focusTask} focusTrip={opts.focusTrip} viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return { user };
}

const [CFI, SEA] = PREVIEW_HUB_PLAYER.trips.rows as [ChHubTrip, ChHubTrip];

describe('GAP-H-03 · one failed read of the player’s summary fails only its own sections', () => {
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  const summary = (failed: { events: boolean; travel: boolean; tasks: boolean }) => ({
    failed,
    events: failed.events ? [] : [{ id: 'e1', event_id: 'e1', title: 'Team dinner', event_type: 'team_event', start_time: soon, end_time: null, location: null, is_mandatory: false, rsvp_status: 'pending', going_count: 0, maybe_count: 0 }],
    trips: [],
    tasks: failed.tasks ? [] : [{ id: 'k1', title: 'Sign travel waiver', description: null, due_date: null, category: null, requires_upload: false, status: 'pending', completed_at: null }],
    announcements: [],
    announcementsLoadError: false,
  });
  const load = async (failed: { events: boolean; travel: boolean; tasks: boolean }) => {
    actions.docs.mockResolvedValue({ data: [], error: null });
    actions.notifs.mockResolvedValue({ success: true, data: { items: [] } });
    tables.current = { golf_teams: { data: { name: 'Varsity' } }, golf_team_members: { data: [] }, golf_events: { data: [] } };
    actions.summary.mockResolvedValue(summary(failed));
    return loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
  };

  it('a failed travel read fails the trips, and the replies, the week and the tasks stand', async () => {
    const data = await load({ events: false, travel: true, tasks: false });
    expect(data.trips.error).toBe(true);
    expect(data.rsvps).toMatchObject({ error: false, rows: [{ eventId: 'e1', title: 'Team dinner' }] });
    expect(data.week.error).toBe(false);
    expect(data.tasks).toMatchObject({ error: false, rows: [{ id: 'k1' }] });
  });

  it('a failed tasks read fails the tasks alone', async () => {
    const data = await load({ events: false, travel: false, tasks: true });
    expect(data.tasks.error).toBe(true);
    expect([data.rsvps.error, data.trips.error, data.week.error]).toEqual([false, false, false]);
  });

  it('a failed events read fails the replies and the week, and the tasks and trips stand', async () => {
    const data = await load({ events: true, travel: false, tasks: false });
    expect([data.rsvps.error, data.week.error]).toEqual([true, true]);
    expect([data.tasks.error, data.trips.error]).toEqual([false, false]);
  });

  it('a summary that could not run at all still fails every section it feeds', async () => {
    actions.docs.mockResolvedValue({ data: [], error: null });
    actions.notifs.mockResolvedValue({ success: true, data: { items: [] } });
    actions.playerAnns.mockResolvedValue({ success: true, data: [] });
    tables.current = { golf_teams: { data: { name: 'Varsity' } }, golf_team_members: { data: [] } };
    actions.summary.mockRejectedValue(new Error('Unauthorized'));
    const data = await loadTeamHub({ role: 'player', teamId: 't1', userId: 'u1', playerId: 'p1' });
    expect([data.rsvps.error, data.trips.error, data.week.error, data.tasks.error]).toEqual([true, true, true, true]);
  });
});

describe('GAP-H-02 · the player’s hero is their own trip', () => {
  it('the week marks a day on the road only for a trip that may be the player’s', () => {
    const f = formatters('America/New_York', new Date('2026-11-02T15:00:00Z'));
    const day = (trips: ChHubTrip[]) => weekOf('2026-11-03', f, [], trips)[0]!.trip;
    const on = { ...CFI, departDate: '2026-11-03', returnDate: '2026-11-05' };
    expect(day([{ ...on, mine: false }])).toBeNull();
    expect(day([{ ...on, mine: true }])).toBe(CFI.name);
    expect(day([{ ...on, mine: null }])).toBe(CFI.name);
  });

  const tile = (id: string) => within(document.querySelector<HTMLElement>(`[data-slips-tab="${id}"]`)!);

  it('counts down to the player’s own trip, never to a team trip they aren’t on', () => {
    show(PREVIEW_HUB_PLAYER);
    const trip = tile('travel');
    expect(trip.getByText(CFI.name)).toBeTruthy();
    expect(trip.getByText('days to go')).toBeTruthy();
    expect(trip.getByText('You’re traveling')).toBeTruthy();
    // The team's other trip (the player is not on it) is not a page of the pass.
    expect(trip.queryByText(SEA.name)).toBeNull();
    expect(document.querySelector('[data-slips-tab="travel"]')!.textContent).not.toMatch(/1 of 2/);
  });

  it('with no trip of their own, the pass counts down to nothing and the team’s trip is not the player’s own', () => {
    show({ ...PREVIEW_HUB_PLAYER, trips: { rows: [SEA], error: false } });
    const trip = document.querySelector<HTMLElement>('[data-slips-tab="travel"]')!;
    expect(trip.textContent).not.toContain('You’re traveling');
    // The week's next event is the This week tile's, with no countdown.
    const week = document.querySelector<HTMLElement>('[data-slips-tab="week"]')!;
    expect(within(week).getByText('Short-game block')).toBeTruthy();
    expect(week.querySelector('.ch-hn-count')).toBeNull();
  });

  it('GAP-H-25 with no trips at all a player is told about team travel, and a coach about planning', async () => {
    show({ ...PREVIEW_HUB_PLAYER, trips: { rows: [], error: false } }, { tab: 'travel' });
    expect(within(workspace()!).getByText('No trips planned').closest('[data-ch-code="CH-10308"]')!.textContent).toContain('Trips your coaches plan show here');
    cleanup();
    show({ ...PREVIEW_HUB_COACH, trips: { rows: [], error: false } }, { tab: 'travel' });
    expect(within(workspace()!).getByText('No trips planned').closest('[data-ch-code="CH-10308"]')!.textContent).toContain('Plan a trip and players see the itinerary here.');
  });
});

describe('GAP-H-20 · a page of the trip pager is said once', () => {
  it('the counter is not a live region; one polite line names the trip after a turn', async () => {
    const { user } = show(PREVIEW_HUB_COACH);
    const trip = screen.getByRole('region', { name: CFI.name });
    const counter = within(trip).getByText('1 of 2');
    expect(counter.getAttribute('aria-live')).toBeNull();
    const live = trip.querySelectorAll('[aria-live]');
    expect(live).toHaveLength(1);
    expect(live[0]!.textContent).toBe('');
    await user.click(within(trip).getByRole('button', { name: 'Next trip' }));
    const later = screen.getByRole('region', { name: SEA.name });
    expect(later.querySelector('[aria-live]')!.textContent).toBe('Trip 2 of 2: Seahawk Intercollegiate, Fri, Nov 14 – Sun 16');
  });

  it('the arrows are a 44 key on the desk and the phone', () => {
    const css = readFileSync(join(__dirname, '../styles/team-hub.css'), 'utf8');
    const rule = (sel: string) => css.match(new RegExp(`^${sel.replace(/[.:]/g, '\\$&')} \\{([^}]*)\\}`, 'm'))?.[1] ?? '';
    expect(rule('.ch-hn-pager button')).toMatch(/inline-size: 44px;\s*block-size: 44px;/);
    // Nothing narrows them on a phone.
    expect(css).not.toMatch(/\.is-phone \.ch-hn-pager button \{/);
  });
});

describe('GAP-H-04 · one place to accept, and no stack of filled keys', () => {
  it('a pending event offers Accept once, in the This week workspace, where an answered event reads as its state', async () => {
    const { user } = show(PREVIEW_HUB_PLAYER);
    // The board asks for no reply: Accept lives in This week alone.
    expect(screen.queryAllByRole('button', { name: /^Accept / })).toHaveLength(0);
    await openWorkspace(user, 'Week');
    const week = within(workspace()!);
    expect(week.getAllByRole('button', { name: 'Accept Team dinner' })).toHaveLength(1);
    // Accept is a row's secondary key, as Got it is.
    expect(week.getByRole('button', { name: 'Accept Team dinner' }).className).toContain('ch-btn--secondary');
    // An answer given before this visit reads as its state on the week.
    const prep = week.getByText('Course prep · 9 holes').closest('li')!;
    expect(prep.textContent).toContain('Accepted');
    expect(within(prep).queryByRole('button', { name: /^Accept / })).toBeNull();
  });

  it('Got it is a secondary key in its workspace, and the board holds at most one filled primary', async () => {
    const { user } = show(PREVIEW_HUB_PLAYER);
    expect(document.querySelectorAll('.ch-btn--primary').length).toBeLessThanOrEqual(1);
    await openWorkspace(user, 'Announcements');
    const got = screen.getByRole('button', { name: 'Got it' });
    expect(got.className).toContain('ch-btn--secondary');
    expect(document.querySelectorAll('.ch-btn--primary').length).toBeLessThanOrEqual(1);
  });
});

describe('GAP-H-14 · the Documents tile’s file is the newest across every folder', () => {
  it('the newest, whatever folder it is in', () => {
    const folders = PREVIEW_HUB_PLAYER.documents.folders.map((f, i, all) =>
      i === all.length - 1 ? { ...f, files: [...f.files, { id: 'dz', title: 'Bus seating chart', type: 'PDF', size: '12 KB', date: 'Oct 15', at: '2026-10-15T09:00:00Z', isPublic: true }] } : f,
    );
    // The sheet on top of the stack; the two after it are listed under it.
    const docs = () => document.querySelector<HTMLElement>('[data-slips-tab="docs"] .ch-sl-paper.is-top')!;
    show({ ...PREVIEW_HUB_PLAYER, documents: { ...PREVIEW_HUB_PLAYER.documents, folders } });
    expect(docs().textContent).toContain('Bus seating chart');
    expect(docs().textContent).not.toContain('Pairings and tee times');
    cleanup();
    show(PREVIEW_HUB_PLAYER);
    expect(docs().textContent).toContain('Pairings and tee times');
  });
});

describe('GAP-H-15 · a folder with a space in its name keeps its accessible name', () => {
  it('the section is named by its heading', () => {
    show({ ...PREVIEW_HUB_PLAYER, documents: { error: false, folders: [{ name: 'Travel forms', files: [{ id: 'x1', title: 'Waiver', type: 'PDF', size: null, date: null, isPublic: true }] }] } }, { tab: 'docs' });
    expect(screen.getByRole('region', { name: 'Travel forms' })).toBeTruthy();
  });
});

describe('GAP-H-16 · a player’s finished tasks are in their own Done section', () => {
  // SPEC 7: two sections, To do then Done; "Next up" draws Done open instead of behind a "Done (N)" key.
  it('open tasks first; the finished ones sit under Done', () => {
    show(PREVIEW_HUB_PLAYER, { tab: 'tasks' });
    // The workspace's own title, its two sections, and between them the replies and posts still open.
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['To do', 'To do', 'Also waiting on you', 'Done']);
    const todo = screen.getByRole('region', { name: 'To do' });
    const done = screen.getByRole('region', { name: 'Done' });
    expect(within(todo).getByText('Submit eligibility form')).toBeTruthy();
    expect(within(todo).queryByText('Upload class schedule')).toBeNull();
    expect(within(done).getByText('Upload class schedule')).toBeTruthy();
  });

  it('a link to a finished task opens Tasks with it in view', () => {
    show(PREVIEW_HUB_PLAYER, { focusTask: 't3' });
    expect(workspaceTitleOf()).not.toBeNull();
    expect(within(screen.getByRole('region', { name: 'Done' })).getByText('Upload class schedule')).toBeTruthy();
  });

  it('a coach’s list is one list: no Done section', () => {
    show(PREVIEW_HUB_COACH, { tab: 'tasks' });
    expect(screen.queryByRole('heading', { name: 'Done' })).toBeNull();
  });
});

describe('from one workspace to another (1 Jan 2027)', () => {
  it('a late task in a trip’s Before you leave opens in Tasks, on the same history entry, and Close returns to the board', async () => {
    window.history.replaceState(null, '', '/golf/dashboard/team-hub');
    const ledger = PREVIEW_HUB_COACH.ledger!;
    const owing = ledger.find((r) => r.tasks?.length)!;
    const task = owing.tasks![0]!;
    const trips = { ...PREVIEW_HUB_COACH.trips, rows: PREVIEW_HUB_COACH.trips.rows.map((t) => ({ ...t, phase: 'before' as const, wholeTeam: false, travelerIds: [owing.id] })) };
    const { user } = show({ ...PREVIEW_HUB_COACH, trips });
    await openWorkspace(user, 'Travel');
    const entries = window.history.length;
    const before = within(workspace()!).getByRole('region', { name: 'Before you leave' });
    await user.click(within(before).getByRole('button', { name: new RegExp(owing.name) }));
    await user.click(within(before).getByRole('button', { name: new RegExp(task.title) }));
    expect(workspaceTitleOf()?.textContent).toBe('Tasks');
    expect(window.history.length).toBe(entries);
    expect(new URL(window.location.href).searchParams.get('tab')).toBe('tasks');
    const rows = within(workspace()!).getAllByRole('button', { expanded: true });
    expect(rows.some((r) => r.textContent?.includes(task.title))).toBe(true);
    await closeWorkspace(user);
  });
});

// 1 Jan 2027 review: a list that stands on its own must not vanish with the tasks.
describe('Team Hub · what is open besides the tasks', () => {
  const asked = { ...PREVIEW_HUB_PLAYER, tasks: { ...PREVIEW_HUB_PLAYER.tasks, rows: [], older: [], total: 0 } };

  it('a player with no tasks still finds the events to accept in To do', async () => {
    const { user } = show(asked);
    await openWorkspace(user, 'Tasks');
    expect(within(workspace()!).getByRole('region', { name: 'Also waiting on you' })).toBeTruthy();
    expect(within(workspace()!).getByText('No tasks right now')).toBeTruthy();
    expect(within(workspace()!).queryByText('Nothing to do')).toBeNull();
  });

  it('and still finds them when the tasks did not load', async () => {
    const { user } = show({ ...asked, tasks: { rows: [], error: true } });
    await openWorkspace(user, 'Tasks');
    expect(within(workspace()!).getByRole('region', { name: 'Also waiting on you' })).toBeTruthy();
  });

  it('a declined invitation is never "All accepted", and the coach sees whose it is', async () => {
    const rows = PREVIEW_HUB_COACH.rsvps.rows.map((r) => ({ ...r, counts: { going: 4, maybe: 0, no: 1, none: 0 }, notAccepted: ['Ann Reed'] }));
    const { user } = show({ ...PREVIEW_HUB_COACH, rsvps: { ...PREVIEW_HUB_COACH.rsvps, rows } });
    await openWorkspace(user, 'Week');
    expect(within(workspace()!).queryByText('All accepted')).toBeNull();
    expect(within(workspace()!).getAllByText('1 not accepted').length).toBeGreaterThan(0);
    expect(within(workspace()!).getAllByText('Ann R.').length).toBeGreaterThan(0);
  });

  it('a day opens its own trip when a past one has the same name', async () => {
    const week = { ...PREVIEW_HUB_COACH.week, days: PREVIEW_HUB_COACH.week.days.map((d, i) => (i === 1 ? { ...d, trip: 'Winter Invitational' } : d)) };
    const day = week.days[1]!;
    const trip = PREVIEW_HUB_COACH.trips.rows[0]!;
    const rows = [
      { ...trip, id: 'old', name: day.trip!, phase: 'past' as const, destination: 'Last year', departDate: '2020-01-01', returnDate: '2020-01-02' },
      { ...trip, id: 'now', name: day.trip!, departDate: day.date, returnDate: day.date },
    ];
    const { user } = show({ ...PREVIEW_HUB_COACH, week, trips: { ...PREVIEW_HUB_COACH.trips, rows } });
    await openWorkspace(user, 'Week');
    await user.click(within(workspace()!).getAllByRole('button', { name: `Open ${day.trip} in Travel` })[0]!);
    expect(document.getElementById('ch-ws-trip-now')).toBeTruthy();
    expect(document.getElementById('ch-ws-trip-old')).toBeNull();
  });
});
