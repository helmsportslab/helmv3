import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The player's Roster (docs/clubhouse/catalog/roster.md: CH-3210, CH-3211, CH-3307, CH-3308, CH-3309, CH-3807; contracts 30804
 * to 30806): the coach's screen, read-only, over a loader that reads nothing a teammate could not show.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
// The service-role client reads only the player's own membership statuses: the filters it was given are kept to prove it.
const adminReads = vi.hoisted(() => ({ tests: [] as string[], filters: [] as Array<[string, unknown[]]>, answer: { data: [] as unknown, error: null as unknown } }));
vi.mock('@/lib/supabase/admin', async () => {
  const { fakeServer } = await import('./supabase-fake');
  const { createClient } = fakeServer({ current: { golf_team_members: (f) => ((adminReads.filters = f), adminReads.answer), golf_players: () => ({ data: adminReads.tests.map((id) => ({ id })) }) } });
  const client = await createClient();
  return { createAdminClient: () => client };
});
const teamActions = vi.hoisted(() => ({ requests: vi.fn(), accept: vi.fn(), reject: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ getTeamJoinRequests: teamActions.requests, acceptJoinRequest: teamActions.accept, rejectJoinRequest: teamActions.reject }));
vi.mock('@/app/golf/actions/roster', () => ({ removePlayerFromTeam: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));

import { getGolfSessionProfile } from '@/lib/auth/session';
import { loadPlayerRoster, type ChPlayerRoster, type ChTeammate } from '../data/roster-player';
import { ClubhouseRosterRoute } from '../routes/roster';
import { resolveClubhouseTeam } from '../routes/team';
import { RosterNoTeam } from '../screens/roster/RosterNoTeam';
import { TeamRoster } from '../screens/roster/TeamRoster';
import { sortTeammates } from '../screens/roster/team';
import { ToastProvider } from '../ui/Toast';
import { NO_DATA } from '../lib/format';
import { activeNavItem, isRebuilt, phoneTabsFor } from '../shell/nav';
import './dialog-polyfill';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);

const mate = (id: string, name: string, classYear: string | null, gradYear: number | null, handicap: number | null, isYou = false): ChTeammate => ({ id, name, classYear, gradYear, handicap, isYou });
const TEAM: ChPlayerRoster = {
  teamName: 'Varsity',
  season: 'Fall 2026',
  teamError: false,
  playersError: false,
  players: [
    mate('theo', 'Theo Marchetti', 'Senior', 2027, -0.8, true),
    mate('ava', 'Ava Lindqvist', 'Junior', 2028, 2.4),
    mate('jonah', 'Jonah Okafor', 'Sophomore', 2029, 3.9),
    mate('luca', 'Luca Ferraro', 'Freshman', 2030, null),
  ],
};

function wrap(data: ChPlayerRoster) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamRoster data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
/** The teammates' table (#2955: desk Roster has one layout, the list) and its rows under the header. */
const teammates = () => screen.getByRole('table', { name: 'Roster' });
const teammateRows = () => within(teammates()).getAllByRole('row').slice(1);
/** Anything a person could focus or press. */
const CONTROLS = 'a, button, [role="button"], [role="link"], [tabindex], input, select, textarea, summary';

beforeEach(() => {
  hapticSpy.mockClear();
  router.refresh.mockClear();
  logServer.mockClear();
  teamActions.requests.mockClear();
  localStorage.clear();
  vi.mocked(getGolfSessionProfile).mockReset();
  vi.mocked(resolveClubhouseTeam).mockReset();
});

describe('Player roster · what the loader reads (30805)', () => {
  // The roster read and the names are two reads: the active members' ids from golf_team_members, the display profiles of the
  // team's roster (any status) from golf_player_profiles (security review S4: a player may not read a teammate's golf_players row).
  const MEMBER_ROWS = [{ player_id: 'p1' }, { player_id: 'p2' }, { player_id: 'p-unseen' }];
  const PROFILE_ROWS = [
    // The function hands back whatever it is asked for; the extra fields prove nothing here depends on them.
    { id: 'p1', first_name: 'Theo', last_name: 'Marchetti', graduation_year: 2027, handicap: 1.2, handicap_index: -0.8, email: 'theo@school.edu', phone: '555-0100' },
    { id: 'p2', first_name: 'Ava', last_name: 'Lindqvist', graduation_year: 2028, handicap: 2.4, handicap_index: null, email: 'ava@school.edu' },
    // On the roster but no longer active: never a teammate on this page.
    { id: 'p-gone', first_name: 'Gone', last_name: 'Player', graduation_year: 2026, handicap: null, handicap_index: null },
  ];

  it('EAR-C54 a test account is not a teammate; the one looking still sees their own row', async () => {
    tables.current = { golf_team_members: { data: MEMBER_ROWS }, 'rpc:golf_player_profiles': { data: PROFILE_ROWS } };
    adminReads.tests = ['p2'];
    expect((await loadPlayerRoster({ teamId: 't1', playerId: 'p1' })).players.map((p) => p.id)).toEqual(['p1']);
    expect((await loadPlayerRoster({ teamId: 't1', playerId: 'p2' })).players.map((p) => p.id)).toEqual(['p1', 'p2']);
    adminReads.tests = [];
  });

  it('asks only for the team row, the team\'s active members and its coaches\' names and roles, with no join code, request, note or round', async () => {
    const asked: string[] = [];
    const filters: Record<string, Array<[string, unknown[]]>> = {};
    const profileArgs: unknown[] = [];
    const answer = (table: string, data: unknown) => (f: Array<[string, unknown[]]>) => {
      asked.push(table);
      filters[table] = f;
      return { data };
    };
    tables.current = {
      golf_teams: answer('golf_teams', { name: 'Varsity', season: 'Fall 2026', join_code: 'JOINME', head_coach_notes: 'private' }),
      golf_team_members: answer('golf_team_members', MEMBER_ROWS),
      'rpc:golf_player_profiles': (f) => {
        profileArgs.push(...f.map(([, a]) => a[0]));
        return { data: PROFILE_ROWS };
      },
      golf_team_coach_staff: answer('golf_team_coach_staff', [
        { role: 'assistant', is_primary: false, coach: { id: 'c2', full_name: 'Dan Whitfield', title: 'Assistant coach', email: 'dan@school.edu' } },
        { role: 'head_coach', is_primary: true, coach: { id: 'c1', user_id: 'u-maya', full_name: 'Maya Reyes', title: null } },
        { role: 'assistant', is_primary: false, coach: { id: 'c3', full_name: 'Ben Ortiz', title: null } },
        { role: 'assistant', is_primary: false, coach: { id: 'c4', full_name: ' ', title: null } },
      ]),
    };
    const data = await loadPlayerRoster({ teamId: 't1', playerId: 'p1' });
    expect([...new Set(asked)].sort()).toEqual(['golf_team_coach_staff', 'golf_team_members', 'golf_teams']);
    // Wave 7 (decision D): the staff of this team, by name and role, head coach first; a coach with no name is left out.
    expect(String(filters['golf_team_coach_staff']!.find(([k]) => k === 'select')![1][0])).toBe('role, is_primary, coach:golf_coaches(id, user_id, full_name, title)');
    expect(filters['golf_team_coach_staff']).toContainEqual(['eq', ['team_id', 't1']]);
    // ROS-9: each coach's account id, so a player's Message opens a conversation with them (null when the row has none).
    expect(data.coaches).toEqual([
      { id: 'c1', name: 'Maya Reyes', role: 'Head coach', userId: 'u-maya' },
      { id: 'c3', name: 'Ben Ortiz', role: 'Coach', userId: null },
      { id: 'c2', name: 'Dan Whitfield', role: 'Assistant coach', userId: null },
    ]);
    expect(JSON.stringify(data)).not.toContain('dan@school.edu');
    expect(teamActions.requests).not.toHaveBeenCalled();
    // The selects name the columns shown and no others: no email, phone, avatar, hometown, join code or notes.
    const selected = (t: string) => String(filters[t]!.find(([k]) => k === 'select')![1][0]);
    // The season is computed (F-0002), so the stored free-text column is no longer read.
    expect(selected('golf_teams')).toBe('name');
    // Teammates may read every column of their team's rows (select_v5), so the player's roster never asks for
    // availability or its coach-only note (P003 availability, v1: players do not see it).
    expect(selected('golf_team_members')).toBe('player_id');
    // Teammates' names come from the profile function for this team only, never from the table.
    expect(profileArgs).toEqual([{ p_team_ids: ['t1'] }]);
    // Active members of this team only (a pending invite or a removed player is no teammate).
    expect(filters['golf_team_members']).toContainEqual(['eq', ['team_id', 't1']]);
    expect(filters['golf_team_members']).toContainEqual(['eq', ['status', 'active']]);
    // And nothing outside the projection reaches the screen, whatever the rows carried.
    const json = JSON.stringify(data);
    for (const leaked of ['theo@school.edu', 'ava@school.edu', '555-0100', 'JOINME', 'private']) expect(json).not.toContain(leaked);
    expect(data.players).toEqual([
      { id: 'p1', name: 'Theo Marchetti', lastName: 'Marchetti', classYear: expect.any(String), gradYear: 2027, handicap: -0.8, isYou: true },
      { id: 'p2', name: 'Ava Lindqvist', lastName: 'Lindqvist', classYear: expect.any(String), gradYear: 2028, handicap: 2.4, isYou: false },
    ]);
    expect(Object.keys(data.players[0]!).sort()).toEqual(['classYear', 'gradYear', 'handicap', 'id', 'isYou', 'lastName', 'name']);
    expect(data.teamName).toBe('Varsity');
    // From 1 August in the team's zone, never the row's 'Fall 2026' (F-0002).
    expect(data.season).toMatch(/^\d{4}–\d{2}$/);
  });

  it('CH-3808 a coaching staff read that fails leaves the Coaches group out, never "no coaches", and is logged; the players stand', async () => {
    tables.current = { golf_teams: { data: { name: 'Varsity', season: null } }, golf_team_members: { data: MEMBER_ROWS }, 'rpc:golf_player_profiles': { data: PROFILE_ROWS }, golf_team_coach_staff: { error: { message: 'boom' } } };
    const data = await loadPlayerRoster({ teamId: 't1', playerId: 'p1' });
    expect(data.coaches).toBeNull();
    expect(data.players).toHaveLength(2);
    expect(logServer).toHaveBeenCalledWith('roster', 'playerCoaches', expect.anything(), 'teams');
  });

  it('CH-3210 a members read that fails is a failed roster, never an empty team, and is logged', async () => {
    tables.current = { golf_teams: { data: { name: 'Varsity', season: null } }, golf_team_members: { error: { message: 'boom' } } };
    const data = await loadPlayerRoster({ teamId: 't1', playerId: 'p1' });
    expect(data.playersError).toBe(true);
    expect(data.players).toEqual([]);
    expect(logServer).toHaveBeenCalledWith('roster', 'playerMembers', expect.anything(), 'teams');
  });

  it('a profiles read that fails is a failed roster, never an empty team, and is logged', async () => {
    tables.current = { golf_teams: { data: { name: 'Varsity', season: null } }, golf_team_members: { data: MEMBER_ROWS }, 'rpc:golf_player_profiles': { error: { message: 'boom' } } };
    const data = await loadPlayerRoster({ teamId: 't1', playerId: 'p1' });
    expect(data.playersError).toBe(true);
    expect(data.players).toEqual([]);
    expect(logServer).toHaveBeenCalledWith('roster', 'playerMembers', expect.anything(), 'teams');
  });

  it('a team row that does not load leaves the name as "Your team", and the list stands', async () => {
    tables.current = { golf_teams: { error: { message: 'boom' } }, golf_team_members: { data: MEMBER_ROWS }, 'rpc:golf_player_profiles': { data: PROFILE_ROWS } };
    const data = await loadPlayerRoster({ teamId: 't1', playerId: 'p1' });
    expect(data.teamError).toBe(true);
    expect(data.teamName).toBe('Your team');
    expect(data.players).toHaveLength(2);
    expect(logServer).toHaveBeenCalledWith('roster', 'playerTeam', expect.anything(), 'teams');
  });
});

describe('Player roster · who gets it (30804)', () => {
  it('a player is handed their own team\'s roster; with no team, the player\'s no-team page; no session, nothing', async () => {
    tables.current = { golf_teams: { data: { name: 'Varsity', season: null } }, golf_team_members: { data: [] } };
    vi.mocked(getGolfSessionProfile).mockResolvedValue({ coach: null, player: { id: 'p1' } } as never);
    vi.mocked(resolveClubhouseTeam).mockResolvedValue({ role: 'player', teamId: 't1', playerId: 'p1' });
    const el = (await ClubhouseRosterRoute()) as React.ReactElement<{ data: ChPlayerRoster }>;
    expect(el.type).toBe(TeamRoster);
    expect(el.props.data.teamName).toBe('Varsity');
    expect(teamActions.requests).not.toHaveBeenCalled();

    vi.mocked(resolveClubhouseTeam).mockResolvedValue(null);
    const none = (await ClubhouseRosterRoute()) as React.ReactElement<{ viewer?: string }>;
    expect(none.type).toBe(RosterNoTeam);
    expect(none.props.viewer).toBe('player');

    vi.mocked(getGolfSessionProfile).mockResolvedValue(null);
    expect(await ClubhouseRosterRoute()).toBeNull();
  });

  // roster-10: four made-up players, one per reason, each told their own.
  it.each([
    ['waiting', [], [{ status: 'pending' }], 'You aren’t on a team yet', 'Your request to join is waiting for the coach. Your teammates appear here once it’s approved.', true],
    ['inactive', [{ status: 'inactive' }], [{ status: 'approved' }], 'You aren’t on a team right now', 'Your coach has marked you inactive. Ask your coach to make you active to see your teammates again.', false],
    ['removed', [], [{ status: 'approved' }], 'You aren’t on a team right now', 'You’re no longer on your last team’s roster. To join a team, enter its code in Golf profile.', true],
    ['never', [], [], 'You aren’t on a team yet', 'Ask your coach for the team code, then enter it in Golf profile. Your teammates appear here once you’re on the team.', true],
  ])('CH-3308 a player with no team is told why: %s', async (_why, members, requests, title, body, button) => {
    tables.current = { golf_team_join_requests: { data: requests } };
    adminReads.answer = { data: members, error: null };
    vi.mocked(getGolfSessionProfile).mockResolvedValue({ coach: null, player: { id: 'p1' } } as never);
    vi.mocked(resolveClubhouseTeam).mockResolvedValue(null);
    render(<div className="ch-root" data-ui="clubhouse">{await ClubhouseRosterRoute()}</div>);
    expect(code('CH-3308')!.textContent).toContain(title);
    expect(code('CH-3308')!.textContent).toContain(body);
    // Only this player's own statuses are read with the service-role client.
    expect(adminReads.filters).toEqual([['select', ['status']], ['eq', ['player_id', 'p1']]]);
    // A player joins a team from Golf profile (CH-8302).
    const link = screen.queryByRole('link', { name: 'Open team settings' });
    expect(link?.getAttribute('href') ?? null).toBe(button ? '/golf/dashboard/settings?section=golf' : null);
  });

  it('CH-3308 a reason that does not load is logged, and the page says only what it knows', async () => {
    tables.current = { golf_team_join_requests: { data: [] } };
    adminReads.answer = { data: null, error: { message: 'boom' } };
    vi.mocked(getGolfSessionProfile).mockResolvedValue({ coach: null, player: { id: 'p1' } } as never);
    vi.mocked(resolveClubhouseTeam).mockResolvedValue(null);
    render(<div className="ch-root" data-ui="clubhouse">{await ClubhouseRosterRoute()}</div>);
    expect(code('CH-3308')!.textContent).toContain('Your teammates appear here while you’re on a team.');
    expect(logServer).toHaveBeenCalledWith('roster', 'noTeamMemberships', expect.anything(), 'teams');
  });

  it('the Roster is rebuilt for players: a sidebar entry under Team and a row in the phone More sheet, not a tab', () => {
    expect(isRebuilt('/golf/dashboard/roster', 'player')).toBe(true);
    expect(activeNavItem('/golf/dashboard/roster', 'player')).toMatchObject({ id: 'roster', section: 'Team', href: '/golf/dashboard/roster' });
    const { tabs, more } = phoneTabsFor('player');
    expect(tabs.map((t) => t.id)).not.toContain('roster');
    expect(more.map((t) => t.id)).toContain('roster');
  });
});

describe('Player roster · desktop', () => {
  it('CH-3808 wave 7: the coaches head the page as plain text (name and role), and are left out when their read failed', () => {
    const coaches = [
      { id: 'c1', name: 'Maya Reyes', role: 'Head coach' },
      { id: 'c2', name: 'Dan Whitfield', role: 'Assistant coach' },
    ];
    const { unmount } = wrap({ ...TEAM, coaches });
    const table = screen.getByRole('table', { name: 'Coaches' });
    expect(within(table).getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(['Maya ReyesHead coach', 'Dan WhitfieldAssistant coach']);
    // The coins' initials are drawn by CSS from data-mark (ui/Avatar, 10 Dec 2026).
    expect(within(table).getAllByRole('row').slice(1).map((r) => r.querySelector('.ch-avatar')?.getAttribute('data-mark'))).toEqual(['MR', 'DW']);
    expect(table.querySelectorAll(CONTROLS)).toHaveLength(0);
    // Above the players.
    expect(table.compareDocumentPosition(teammates()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    wrap({ ...TEAM, coaches: null });
    expect(screen.queryByRole('table', { name: 'Coaches' })).toBeNull();
    expect(code('CH-3808')).toBeNull();
  });

  it('is the coach\'s page header with the player\'s words: Your team, the count, no invite, export or requests', () => {
    wrap(TEAM);
    expect(screen.getByRole('heading', { level: 1, name: 'Roster' })).toBeTruthy();
    // More detail (Nick, 1 Jan 2027): the season and the count are on the season card, once.
    expect(document.querySelector('.ch-rs-team')!.textContent).toBe('Varsity');
    expect(document.querySelector('.ch-rs-tcard')!.getAttribute('aria-label')).toBe('Fall 2026 season. 4 players.');
    for (const gone of [/Invite players/, /Export/, /Approve/, /Decline/, /join request/i, /Needs a look/, /Actions for/, /Remove/])
      expect(screen.queryByText(gone) ?? screen.queryByRole('button', { name: gone })).toBeNull();
  });

  it('CH-3807 30804 a teammate is text, not a control: no row is a link or a button, and nothing leads to a profile, stats or an action', async () => {
    const user = userEvent.setup();
    wrap(TEAM);
    const table = teammates();
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Player', 'Class', 'Handicap']);
    expect(teammateRows()).toHaveLength(4);
    expect(table.querySelectorAll(CONTROLS)).toHaveLength(0);
    expect(document.querySelectorAll('a[href]')).toHaveLength(0);
    // Clicking a row does nothing: no panel, no navigation.
    await user.click(screen.getByText('Ava Lindqvist'));
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(table.querySelectorAll('[aria-pressed]')).toHaveLength(0);
  });

  it('#2955 desk Roster has one layout, the list: no card grid and no layout toggle, even on a device that kept the cards', () => {
    localStorage.setItem('ch-roster-view', 'faces');
    wrap(TEAM);
    expect(teammates()).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Players' })).toBeNull();
    expect(document.querySelector('.ch-rs-faces, .ch-rs-face, .ch-rs-vt')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Layout' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Team view|List view/ })).toBeNull();
  });

  it('#2955 every teammate keeps the facts the card showed: their class year and handicap', () => {
    wrap(TEAM);
    const cells = teammateRows().map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    // The list opens sorted by last name (team.ts sortTeammates, the 'name' default).
    expect(cells.map((c) => c[0])).toEqual(['Luca Ferraro', 'Ava Lindqvist', 'Theo MarchettiYou', 'Jonah Okafor']);
    // Every row names its class year: none is the no-data mark (NoData reads "—" plus a screen-reader "No data").
    for (const c of cells) {
      expect(c[1]).toMatch(/\w/);
      expect(c[1]).not.toMatch(/No data/);
      expect(c[1]).not.toContain(NO_DATA);
    }
    // And its handicap; Luca has none on record, so his is the no-data mark.
    expect(cells.map((c) => c[2])).toEqual([NO_DATA, '2.4', '+0.8', '3.9']);
  });

  it('search narrows the list, and a search with no match says so and clears (CH-3302)', async () => {
    const user = userEvent.setup();
    wrap(TEAM);
    await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'okaf');
    expect(teammateRows()).toHaveLength(1);
    await user.clear(screen.getByRole('searchbox', { name: 'Search players' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search players' }), 'zzz');
    expect(code('CH-3302')!.textContent).toMatch(/No players match “zzz”/);
    await user.click(screen.getByRole('button', { name: 'Show everyone' }));
    expect(teammateRows()).toHaveLength(4);
  });

  it('sorts by name, class (seniors first) and handicap (lowest first, none last); changing it is a selection tick', async () => {
    const user = userEvent.setup();
    wrap(TEAM);
    const names = () => teammateRows().map((r) => r.querySelector('b')!.textContent);
    await user.click(screen.getByRole('radio', { name: 'Class' }));
    expect(names()).toEqual(['Theo Marchetti', 'Ava Lindqvist', 'Jonah Okafor', 'Luca Ferraro']);
    await user.click(screen.getByRole('radio', { name: 'Handicap' }));
    expect(names()).toEqual(['Theo Marchetti', 'Ava Lindqvist', 'Jonah Okafor', 'Luca Ferraro']);
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(sortTeammates(TEAM.players, 'hcp').map((p) => p.handicap)).toEqual([-0.8, 2.4, 3.9, null]);
  });

  it('CH-3210 a roster that did not load says so with Try again, never "no players"', async () => {
    const user = userEvent.setup();
    wrap({ ...TEAM, players: [], playersError: true });
    expect(code('CH-3210')!.querySelector('.ch-notice__title')!.textContent).toBe('The roster didn’t load');
    expect(screen.queryByText(/No one on the roster/)).toBeNull();
    expect(screen.queryByText(/players on the roster/)).toBeNull();
    await user.click(within(code('CH-3210') as HTMLElement).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-3307 a team with nobody on it says so, with no action to take', () => {
    wrap({ ...TEAM, players: [] });
    expect(code('CH-3307')!.textContent).toMatch(/No one on the roster yet/);
    // ROS-10: players join themselves with the code their coach shares (CH-3307 said the coach adds them).
    expect(code('CH-3307')!.textContent).toMatch(/Teammates show here once they join with your team’s code\. Your coach can share it with them\./);
    expect(code('CH-3307')!.textContent).not.toMatch(/adds players/);
    expect(code('CH-3307')!.querySelectorAll(CONTROLS)).toHaveLength(0);
    // Wave 10 (B): no "0 players on the roster."; the team and season stay.
    expect(document.querySelector('.ch-rs-head p')).toBeNull();
    expect(screen.getByText('Varsity · Fall 2026')).toBeTruthy();
  });

  it('CH-3309 a roster of one (the player, on a new team): their row, one quiet line, and no search, layout or sort', () => {
    wrap({ ...TEAM, players: [mate('theo', 'Theo Marchetti', 'Senior', 2027, -0.8, true)] });
    expect(teammateRows()).toHaveLength(1);
    expect(code('CH-3309')!.textContent).toBe('You’re the first one here. Teammates show up as they join.');
    expect(screen.queryByRole('searchbox', { name: 'Search players' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Layout' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Sort players' }) ?? screen.queryByRole('radio', { name: 'Class' })).toBeNull();
    expect(document.querySelector('.ch-rs-tcard')!.getAttribute('aria-label')).toBe('Fall 2026 season. 1 player.');
  });

  it('CH-3309 one teammate who is not you is an ordinary roster, controls and all', () => {
    wrap({ ...TEAM, players: [mate('ava', 'Ava Lindqvist', 'Junior', 2028, 2.4)] });
    expect(code('CH-3309')).toBeNull();
    expect(screen.getByRole('searchbox', { name: 'Search players' })).toBeTruthy();
  });

  it('CH-3211 a crash in the list stays in the list: the header and the controls remain', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    wrap({ ...TEAM, players: [mate('x', 'Broken Player', 'Senior', 2027, 'x' as never)] });
    expect(code('CH-3211')!.textContent).toMatch(/The roster couldn’t be shown/);
    expect(screen.getByRole('heading', { name: 'Roster' })).toBeTruthy();
    expect(screen.getByRole('searchbox', { name: 'Search players' })).toBeTruthy();
    quiet.mockRestore();
  });
});
