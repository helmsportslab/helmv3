import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Settings, the parts that are not the screen: the server loader, the route and
 * the three addresses that hand it a section, the live writes (with a fake
 * Supabase client), and the loading files. The screen itself is settings.test.tsx.
 * Docs: docs/clubhouse/pages/P008-settings/.
 */

const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

// The server client: the shared table fake, plus the auth call the loader makes.
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
const auth = vi.hoisted(() => ({ user: { email: 'maya.reyes@unc.edu' } as { email: string } | null }));
vi.mock('@/lib/supabase/server', async () => {
  const fake = (await import('./supabase-fake')).fakeServer(tables);
  return { createClient: async () => ({ ...(await fake.createClient()), auth: { getUser: async () => ({ data: { user: auth.user }, error: null }) } }) };
});

// The browser client the live writes use.
const clientTables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
const client = vi.hoisted(() => ({
  updateUser: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  upload: vi.fn(),
  getPublicUrl: vi.fn(),
}));
// The service-role read of a player's own inactive place (login-04) answers from the same tables.
vi.mock('@/lib/supabase/admin', async () => {
  const server = (await import('@/lib/supabase/server')) as unknown as { createClient: () => Promise<{ from: (t: string) => unknown }> };
  const client = await server.createClient();
  return { createAdminClient: () => client };
});
vi.mock('@/lib/supabase/client', async () => {
  const fake = await (await import('./supabase-fake')).fakeServer(clientTables).createClient();
  return {
    createClient: () => ({
      from: fake.from,
      auth: { updateUser: client.updateUser, signInWithPassword: client.signInWithPassword, signOut: client.signOut },
      storage: { from: () => ({ upload: client.upload, getPublicUrl: client.getPublicUrl }) },
    }),
  };
});

const actions = vi.hoisted(() => ({
  getNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
  getTeamCoachHelmAccess: vi.fn(),
  getOrCreateTeamCoachHelmSettings: vi.fn(),
  updateTeamCoachHelmSettings: vi.fn(),
  getPlayerJoinRequests: vi.fn(),
  cancelJoinRequest: vi.fn(),
  createTeamJoinRequest: vi.fn(),
  regenerateJoinCode: vi.fn(),
  leaveGolfTeam: vi.fn(),
  haveILeftGolfTeam: vi.fn(),
  saveCoachingPhilosophy: vi.fn(),
  clearActiveTeam: vi.fn(),
  clearAllCachedResources: vi.fn(),
}));
vi.mock('@/app/actions/notification-preferences', () => ({ getNotificationPreferences: actions.getNotificationPreferences, updateNotificationPreferences: actions.updateNotificationPreferences }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({
  getTeamCoachHelmAccess: actions.getTeamCoachHelmAccess,
  getOrCreateTeamCoachHelmSettings: actions.getOrCreateTeamCoachHelmSettings,
  updateTeamCoachHelmSettings: actions.updateTeamCoachHelmSettings,
}));
vi.mock('@/app/golf/actions/teams', () => ({
  getPlayerJoinRequests: actions.getPlayerJoinRequests,
  cancelJoinRequest: actions.cancelJoinRequest,
  createTeamJoinRequest: actions.createTeamJoinRequest,
  regenerateJoinCode: actions.regenerateJoinCode,
  leaveGolfTeam: actions.leaveGolfTeam,
  haveILeftGolfTeam: actions.haveILeftGolfTeam,
}));
const routing = vi.hoisted(() => ({ load: vi.fn(), setAll: vi.fn() }));
vi.mock('@/app/golf/actions/v3/notification-prefs', () => ({ loadMyNotificationPrefs: routing.load, setAllChannels: routing.setAll, setCategoryChannel: vi.fn(), setQuietMode: vi.fn() }));
vi.mock('@/app/golf/actions/coaching-philosophy', () => ({ revalidateCoachingPhilosophyPaths: vi.fn(), saveCoachingPhilosophy: actions.saveCoachingPhilosophy }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ clearActiveTeam: actions.clearActiveTeam }));
vi.mock('@/lib/golf/client-resource-cache', () => ({ clearAllCachedResources: actions.clearAllCachedResources }));
vi.mock('@/lib/utils/push-registration', () => ({ teardownDeviceTokenOnSignOut: vi.fn() }));
const native = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => native.on, triggerHaptic: vi.fn(), triggerSelectionHaptic: vi.fn() }));

// The route and the three addresses.
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: async () => session.current }));
const teamFor = vi.hoisted(() => ({ current: null as unknown, resolve: vi.fn() }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: teamFor.resolve }));
vi.mock('../screens/settings/Settings', () => ({ Settings: () => null }));
const gate = vi.hoisted(() => ({ on: true }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: (role: string | null) => gate.on && (role === 'coach' || role === 'player') }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock('@/lib/redesign/flag', () => ({ fairwayScope: (c: string) => c }));
vi.mock('@/components/fairway', () => ({
  FeatureUnavailable: () => <div data-fw="unavailable" />,
  Skeleton: () => <i data-fw="skeleton" />,
  Surface: ({ children }: { children?: React.ReactNode }) => <div data-fw="surface">{children}</div>,
  ViewHeader: () => <h1 data-fw="header">Settings</h1>,
}));
vi.mock('@/components/fairway/feedback/Skeleton', () => ({ Skeleton: () => <i data-fw="skeleton" /> }));

import type { GolfSessionProfile } from '@/lib/auth/session';
import GolfSettingsPage from '@/app/golf/(dashboard)/dashboard/settings/page';
import NotificationPrefsPage from '@/app/golf/(dashboard)/dashboard/settings/notifications/page';
import CoachingIntelligenceLayout from '@/app/golf/(dashboard)/dashboard/settings/coaching-intelligence/layout';
import SettingsLoading from '@/app/golf/(dashboard)/dashboard/settings/loading';
import NotificationSettingsLoading from '@/app/golf/(dashboard)/dashboard/settings/notifications/loading';
import { loadSettings } from '../data/settings';
import { friendlyReason } from '../lib/use-action';
import { ClubhouseSettingsRoute } from '../routes/settings';
import { Settings } from '../screens/settings/Settings';
import { createLiveWrites, afterDeleteHref } from '../screens/settings/writes';
import { ClubhouseMarker } from '../shell/context';
import type { ChFakeTables } from './supabase-fake';

const coachSession = { userId: 'u-maya', role: 'coach', coach: { id: 'c1', organization_id: 'org1' }, player: null } as unknown as GolfSessionProfile;
const playerSession = { userId: 'u-jonah', role: 'player', coach: null, player: { id: 'p1' } } as unknown as GolfSessionProfile;

type Loaded = Awaited<ReturnType<typeof loadSettings>>;
const selects = (f: Array<[string, unknown[]]>, col: string) => f.some(([k, a]) => k === 'select' && String(a[0]).startsWith(col));

function coachTables(over: ChFakeTables = {}): ChFakeTables {
  return {
    golf_coaches: { data: { full_name: 'Maya Reyes', avatar_url: null, title: 'Assistant coach' } },
    golf_teams: (f) =>
      selects(f, 'name')
        ? { data: { name: 'Varsity' } }
        : {
            data: {
              id: 't1',
              name: 'Varsity',
              season: '2026–27',
              join_code: 'K7M2Q9XA',
              organization_id: 'org1',
              organization: { id: 'org1', name: 'UNC', location_city: 'Chapel Hill', location_state: 'NC', division: 'NCAA D1', conference: 'ACC' },
            },
          },
    golf_coach_philosophy: (f) => (selects(f, 'email_digest_enabled') ? { data: { email_digest_enabled: true } } : { data: null }),
    golf_team_settings: { data: { scoring_format: 'match_play', handicap_system: 'world', default_tees: 'gold', timezone: 'America/Chicago', event_reminders_enabled: true, event_reminder_early_hours: 48, event_reminder_late_minutes: 120 } },
    golf_coachhelm_settings: { data: { enabled: true } },
    golf_team_coachhelm_settings: { data: { enabled: false, disabled_at: '2026-10-01T00:00:00Z' } },
    ...over,
  };
}

function playerTables(over: ChFakeTables = {}): ChFakeTables {
  return {
    golf_players: { data: { first_name: 'Jonah', last_name: 'Okafor', avatar_url: null, handicap: 2.4, handicap_index: 2.1, graduation_year: 2029, hometown: 'Charlotte', state: 'NC', phone: null } },
    golf_teams: (f) => (selects(f, 'name') ? { data: { name: 'Varsity' } } : { data: { id: 't1', name: 'Varsity', organization: { name: 'UNC' } } }),
    golf_player_notification_state: { data: { prefs: { new_insight: { push: true, email: false, in_app: true } }, quiet_mode: true } },
    golf_rounds: { count: 29 },
    // The player's own phone comes through golf_player_private_fields (security review 2026-11-11, finding 1); none on file here.
    'rpc:golf_player_private_fields': { data: [] },
    ...over,
  };
}

beforeEach(() => {
  logServer.mockClear();
  Object.values(actions).forEach((f) => f.mockReset());
  auth.user = { email: 'maya.reyes@unc.edu' };
  actions.getNotificationPreferences.mockResolvedValue({ data: { email_messages: true, quiet_mode: false } });
  actions.getTeamCoachHelmAccess.mockResolvedValue({ success: true, isHeadCoach: true });
  actions.getOrCreateTeamCoachHelmSettings.mockResolvedValue({ success: true, settings: { enabled: true, disabled_at: null } });
  actions.getPlayerJoinRequests.mockResolvedValue({
    success: true,
    data: [
      { id: 'r1', status: 'pending', team: { name: 'Wake Forest Golf' }, created_at: '2026-10-12T15:00:00Z' },
      { id: 'r2', status: 'approved', team: { name: 'Duke Golf' }, created_at: '2026-09-01T15:00:00Z' },
    ],
  });
  native.on = false;
  gate.on = true;
  session.current = coachSession;
  teamFor.resolve.mockReset();
  teamFor.resolve.mockImplementation(async () => teamFor.current);
  teamFor.current = { role: 'coach', teamId: 't1', coachId: 'c1' };
});

describe('Settings · the server loader', () => {
  it('82101 a coach: everything the page shows is read on the server, and nothing is logged when every read works', async () => {
    tables.current = coachTables();
    const data = await loadSettings(coachSession, 't1');
    expect(data).toMatchObject({ role: 'coach', userId: 'u-maya', email: 'maya.reyes@unc.edu', teamId: 't1', teamName: 'Varsity', playerRouting: null, golf: null, membership: null });
    expect(data.profile).toEqual({ value: { firstName: '', lastName: '', fullName: 'Maya Reyes', avatarUrl: null, title: 'Assistant coach' }, error: false });
    expect(data.scoring).toEqual({ value: { defaultTees: 'gold', timezone: 'America/Chicago' }, error: false });
    expect(data.reminders).toEqual({ value: { enabled: true, earlyHours: 48, lateMinutes: 120 }, error: false });
    expect(data.joinCode).toEqual({ value: 'K7M2Q9XA', error: false });
    expect(data.digest).toEqual({ value: false, error: false });
    expect(data.team).toMatchObject({ error: false, value: { id: 't1', name: 'Varsity', season: '2026–27', org: { name: 'UNC', state: 'NC' } } });
    expect(data.coachhelm).toMatchObject({ error: false, value: { coach: { enabled: true }, team: { enabled: true, isHeadCoach: true }, teamFailed: false } });
    expect(logServer).not.toHaveBeenCalled();
  });

  it('82101 a coach: the profile read is their own golf_coaches row, name, photo and title (P008 Title)', async () => {
    const base = coachTables();
    let filters: Array<[string, unknown[]]> = [];
    tables.current = {
      ...base,
      golf_coaches: (f) => {
        filters = f;
        return { data: { full_name: 'Maya Reyes', avatar_url: null, title: null } };
      },
    };
    const data = await loadSettings(coachSession, 't1');
    expect(filters).toEqual([
      ['select', ['full_name, avatar_url, title']],
      ['eq', ['id', 'c1']],
    ]);
    // No title on record reads as an empty field.
    expect(data.profile.value).toMatchObject({ fullName: 'Maya Reyes', title: '' });
  });

  it('82101 a coach: the team row and the CoachHelm philosophy row are each read once (they were read twice)', async () => {
    const base = coachTables();
    const calls: Record<string, number> = { golf_teams: 0, golf_coach_philosophy: 0 };
    const counted = (name: 'golf_teams' | 'golf_coach_philosophy') => (f: Array<[string, unknown[]]>) => {
      calls[name] = (calls[name] ?? 0) + 1;
      const v = base[name] as unknown;
      return typeof v === 'function' ? (v as (f: Array<[string, unknown[]]>) => unknown)(f) : v;
    };
    tables.current = { ...base, golf_teams: counted('golf_teams'), golf_coach_philosophy: counted('golf_coach_philosophy') } as ChFakeTables;
    const data = await loadSettings(coachSession, 't1');
    expect(calls).toEqual({ golf_teams: 1, golf_coach_philosophy: 1 });
    expect(data.teamName).toBe('Varsity');
    expect(data.digest).toEqual({ value: false, error: false });
  });

  it('82101 the weekly team email shows on for a coach who turned it on', async () => {
    tables.current = coachTables({ golf_coach_philosophy: { data: { email_digest_enabled: true } } });
    expect((await loadSettings(coachSession, 't1')).digest).toEqual({ value: true, error: false });
  });

  // SET-C10: the page said On while the Monday email read the same row as off.
  it.each([
    ['no saved row', null],
    ['a row the coach never chose it on', { email_digest_enabled: null }],
    ['a row that says off', { email_digest_enabled: false }],
  ])('82101 the weekly team email shows off with %s, as the email jobs read it', async (_, row) => {
    tables.current = coachTables({ golf_coach_philosophy: { data: row } });
    expect((await loadSettings(coachSession, 't1')).digest).toEqual({ value: false, error: false });
  });

  it('82101 CH-8901 the loader says email is paused unless the outbound gate is exactly on', async () => {
    tables.current = coachTables();
    try {
      vi.stubEnv('HELM_CUSTOMER_EMAIL_ENABLED', '');
      expect((await loadSettings(coachSession, 't1')).emailPaused).toBe(true);
      vi.stubEnv('HELM_CUSTOMER_EMAIL_ENABLED', 'TRUE');
      expect((await loadSettings(coachSession, 't1')).emailPaused).toBe(true);
      vi.stubEnv('HELM_CUSTOMER_EMAIL_ENABLED', 'true');
      expect((await loadSettings(coachSession, 't1')).emailPaused).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('82101 event pushes an account never saved read as on, as the sender treats them; a saved off stays off', async () => {
    // The action fills a missing key with its own default (push_events off); the sender merges the delivery default (on).
    actions.getNotificationPreferences.mockResolvedValue({ data: { email_messages: true, push_messages: false, push_events: false, quiet_mode: false } });
    tables.current = coachTables({ users: { data: { notification_preferences: { email_messages: true } } } });
    const untouched = await loadSettings(coachSession, 't1');
    expect(untouched.delivery).toEqual({ value: expect.objectContaining({ push_events: true, push_messages: false }), error: false });

    tables.current = coachTables({ users: { data: { notification_preferences: { push_events: false } } } });
    expect((await loadSettings(coachSession, 't1')).delivery.value).toMatchObject({ push_events: false });

    // No users row at all is the same untouched account.
    tables.current = coachTables({ users: { data: null } });
    expect((await loadSettings(coachSession, 't1')).delivery.value).toMatchObject({ push_events: true });
  });

  it('SET-C9 whether a phone is set up comes from this account’s own active phones; a failed read says nothing and is logged', async () => {
    const phones = vi.fn((_: Array<[string, unknown[]]>) => ({ data: [] as unknown[] }));
    tables.current = coachTables({ device_tokens: phones });
    expect((await loadSettings(coachSession, 't1')).phoneSetUp).toBe(false);
    expect(phones.mock.calls[0]![0]).toEqual(expect.arrayContaining([['eq', ['user_id', coachSession.userId]], ['eq', ['active', true]]]));
    tables.current = coachTables({ device_tokens: { data: [{ id: 'd1' }] } });
    expect((await loadSettings(coachSession, 't1')).phoneSetUp).toBe(true);
    tables.current = coachTables({ device_tokens: { error: { message: 'boom' } } });
    expect((await loadSettings(coachSession, 't1')).phoneSetUp).toBeNull();
    expect(logServer).toHaveBeenCalledWith('settings', 'phones', { message: 'boom' }, 'notifications');
  });

  it('82101 a failed read of the saved keys keeps the action’s values and is logged', async () => {
    actions.getNotificationPreferences.mockResolvedValue({ data: { push_events: false } });
    tables.current = coachTables({ users: { error: { message: 'boom' } } });
    const data = await loadSettings(coachSession, 't1');
    expect(data.delivery.value).toMatchObject({ push_events: false });
    expect(logServer).toHaveBeenCalledWith('settings', 'savedPrefs', { message: 'boom' }, 'notifications');
  });

  it('82101 a coach with no team still loads: the team sections are null, not failed', async () => {
    tables.current = coachTables();
    const data = await loadSettings(coachSession, null);
    expect(data.teamId).toBeNull();
    expect(data.team).toBeNull();
    expect(data.joinCode).toBeNull();
    expect(data.scoring).toBeNull();
    expect(data.reminders).toBeNull();
    expect(data.profile.error).toBe(false);
    // CH-8217: no team is no team row, not a team row that didn't load.
    expect(data.coachhelm).toMatchObject({ error: false, value: { team: null, teamFailed: false } });
    expect(actions.getTeamCoachHelmAccess).not.toHaveBeenCalled();
  });

  const boom = { error: { message: 'boom' } };

  it.each([
    ['profile read fails', () => (tables.current = coachTables({ golf_coaches: boom })), 'profile', 'settings', (d: Loaded) => d.profile.error],
    ['profile row missing', () => (tables.current = coachTables({ golf_coaches: { data: null } })), 'profile', 'settings', (d: Loaded) => d.profile.error],
    // One read of the philosophy row serves both the weekly email and CoachHelm (2026-10-17), so its failure flags both.
    ['weekly email read fails', () => (tables.current = coachTables({ golf_coach_philosophy: boom })), 'digest', 'notifications', (d: Loaded) => d.digest!.error && d.coachhelm!.error],
    ['team settings read fails', () => (tables.current = coachTables({ golf_team_settings: boom })), 'teamSettings', 'teams', (d: Loaded) => d.scoring!.error && d.reminders!.error],
    [
      'team row read fails',
      () => (tables.current = coachTables({ golf_teams: (f) => (selects(f, 'name') ? { data: { name: 'Varsity' } } : boom) })),
      'team',
      'teams',
      (d: Loaded) => d.team!.error && d.joinCode!.error,
    ],
    [
      'team row missing',
      () => (tables.current = coachTables({ golf_teams: (f) => (selects(f, 'name') ? { data: { name: 'Varsity' } } : { data: null }) })),
      'team',
      'teams',
      (d: Loaded) => d.team!.error && d.joinCode!.error,
    ],
    ['CoachHelm dashboards read fails', () => (tables.current = coachTables({ golf_coachhelm_settings: boom })), 'coachhelmCoach', 'coachhelm_ai', (d: Loaded) => d.coachhelm!.error],
    [
      'CoachHelm philosophy read fails',
      () => (tables.current = coachTables({ golf_coach_philosophy: (f) => (selects(f, 'email_digest_enabled') ? { data: { email_digest_enabled: true } } : boom) })),
      'philosophy',
      'coachhelm_ai',
      (d: Loaded) => d.coachhelm!.error,
    ],
    [
      'notification settings fail',
      () => {
        tables.current = coachTables();
        actions.getNotificationPreferences.mockResolvedValue({ data: null, error: 'boom' });
      },
      'deliveryPrefs',
      'notifications',
      (d: Loaded) => d.delivery.error,
    ],
    [
      'notification settings throw',
      () => {
        tables.current = coachTables();
        actions.getNotificationPreferences.mockRejectedValue(new Error('boom'));
      },
      'deliveryPrefs',
      'notifications',
      (d: Loaded) => d.delivery.error,
    ],
  ])('82101 a coach: %s, so that section is flagged and logged, and the page still loads', async (_name, arrange, read, area, flagged) => {
    arrange();
    const data = await loadSettings(coachSession, 't1');
    expect(flagged(data)).toBe(true);
    expect(logServer).toHaveBeenCalledWith('settings', read, expect.anything(), area);
    expect(data.role).toBe('coach');
  });

  it('82101 CH-8217 a coach: the team CoachHelm access check that throws is logged and the team row says it didn’t load, instead of failing the page', async () => {
    tables.current = coachTables();
    actions.getTeamCoachHelmAccess.mockRejectedValue(new Error('rpc down'));
    const data = await loadSettings(coachSession, 't1');
    expect(data.coachhelm).toMatchObject({ error: false, value: { team: null, teamFailed: true } });
    expect(logServer).toHaveBeenCalledWith('settings', 'teamCoachhelm', expect.anything(), 'coachhelm_ai');
  });

  it('82101 80804 CH-8217 a coach whose head-coach check fails is not treated as an assistant: the failure is logged and the team row says it didn’t load', async () => {
    tables.current = coachTables();
    actions.getTeamCoachHelmAccess.mockResolvedValue({ success: false, error: 'rpc down' });
    const data = await loadSettings(coachSession, 't1');
    expect(data.coachhelm).toMatchObject({ error: false, value: { team: null, teamFailed: true } });
    expect(logServer).toHaveBeenCalledWith('settings', 'teamCoachhelmAccess', 'rpc down', 'coachhelm_ai');
    expect(actions.getOrCreateTeamCoachHelmSettings).not.toHaveBeenCalled();
  });

  it('82101 CH-8217 a coach: the team row that will not create is logged and the team row says it didn’t load', async () => {
    tables.current = coachTables();
    actions.getOrCreateTeamCoachHelmSettings.mockRejectedValue(new Error('insert failed'));
    const data = await loadSettings(coachSession, 't1');
    expect(data.coachhelm).toMatchObject({ error: false, value: { team: null, teamFailed: true } });
    expect(logServer).toHaveBeenCalledWith('settings', 'teamCoachhelm', expect.anything(), 'coachhelm_ai');
  });

  it('82101 80804 an assistant coach reads the team CoachHelm row and cannot create it', async () => {
    tables.current = coachTables();
    actions.getTeamCoachHelmAccess.mockResolvedValue({ success: true, isHeadCoach: false });
    const data = await loadSettings(coachSession, 't1');
    expect(data.coachhelm).toMatchObject({ error: false, value: { team: { enabled: false, isHeadCoach: false }, teamFailed: false } });
    expect(actions.getOrCreateTeamCoachHelmSettings).not.toHaveBeenCalled();
  });

  it('CH-8217 an assistant coach whose team row read fails sees the team row didn’t load, never the assistant’s switch', async () => {
    tables.current = coachTables({ golf_team_coachhelm_settings: boom });
    actions.getTeamCoachHelmAccess.mockResolvedValue({ success: true, isHeadCoach: false });
    const data = await loadSettings(coachSession, 't1');
    expect(data.coachhelm).toMatchObject({ error: false, value: { team: null, teamFailed: true } });
    expect(logServer).toHaveBeenCalledWith('settings', 'teamCoachhelm', boom.error, 'coachhelm_ai');
  });

  it('82101 a player: the rows, the pending requests only, and the team they are on', async () => {
    tables.current = playerTables();
    auth.user = { email: 'jonah.okafor@unc.edu' };
    const data = await loadSettings(playerSession, 't1');
    expect(data).toMatchObject({ role: 'player', playerId: 'p1', coachId: null, teamId: 't1', digest: null, scoring: null, team: null, coachhelm: null });
    // A player has no title: the field is '' and never shown.
    expect(data.profile).toEqual({ value: { firstName: 'Jonah', lastName: 'Okafor', fullName: 'Jonah Okafor', avatarUrl: null, title: '' }, error: false });
    expect(data.golf).toEqual({ value: { handicap: '2.4', handicapIndex: '2.1', graduationYear: '2029', hometown: 'Charlotte', state: 'NC', phone: '' }, error: false });
    expect(data.playerRouting).toEqual({ value: { prefs: { new_insight: { push: true, email: false, in_app: true } }, quiet: true }, error: false });
    expect(data.membership).toEqual({
      value: { team: { id: 't1', name: 'Varsity', orgName: 'UNC', rounds: 29 }, requests: [{ id: 'r1', teamName: 'Wake Forest Golf', createdAt: '2026-10-12T15:00:00Z' }] },
      error: false,
    });
    expect(logServer).not.toHaveBeenCalled();
  });

  it.each([
    ['CoachHelm updates read fails', () => (tables.current = playerTables({ golf_player_notification_state: boom })), 'playerRouting', 'notifications', (d: Loaded) => d.playerRouting!.error],
    [
      'join requests fail',
      () => {
        tables.current = playerTables();
        actions.getPlayerJoinRequests.mockResolvedValue({ success: false, error: 'boom' });
      },
      'joinRequests',
      'teams',
      (d: Loaded) => d.membership!.error,
    ],
    [
      'join requests throw',
      () => {
        tables.current = playerTables();
        actions.getPlayerJoinRequests.mockRejectedValue(new Error('boom'));
      },
      'joinRequests',
      'teams',
      (d: Loaded) => d.membership!.error,
    ],
    [
      'team row read fails',
      () => (tables.current = playerTables({ golf_teams: (f) => (selects(f, 'name') ? { data: { name: 'Varsity' } } : boom) })),
      'membershipTeam',
      'teams',
      (d: Loaded) => d.membership!.error,
    ],
    ['profile read fails', () => (tables.current = playerTables({ golf_players: boom })), 'profile', 'settings', (d: Loaded) => d.profile.error && d.golf!.error],
  ])('82101 a player: %s, so that section is flagged and logged, and the page still loads', async (_name, arrange, read, area, flagged) => {
    arrange();
    const data = await loadSettings(playerSession, 't1');
    expect(flagged(data)).toBe(true);
    expect(logServer).toHaveBeenCalledWith('settings', read, expect.anything(), area);
    expect(data.role).toBe('player');
  });

  it('82101 a player with no team loads with no team and no request that was already answered', async () => {
    tables.current = playerTables();
    const data = await loadSettings(playerSession, null);
    expect(data.teamId).toBeNull();
    expect(data.membership).toMatchObject({ error: false, value: { team: null } });
  });

  it('login-04 a player whose only place is inactive is told which team still has them', async () => {
    tables.current = playerTables({ golf_team_members: { data: { team_id: 't9', team: { name: 'Duke Golf' } } } });
    const data = await loadSettings(playerSession, null);
    expect(data.membership).toMatchObject({ error: false, value: { team: null, inactiveOn: { name: 'Duke Golf' } } });
  });
});

describe('Settings · the route and the addresses that open it', () => {
  const props = (el: unknown) => (el as ReactElement<Record<string, unknown>>).props;

  it('80803 the route renders nothing for a session with neither a coach nor a player profile, and reads nothing', async () => {
    session.current = null;
    expect(await ClubhouseSettingsRoute({})).toBeNull();
    session.current = { userId: 'u-x', role: null, coach: null, player: null };
    expect(await ClubhouseSettingsRoute({})).toBeNull();
    expect(teamFor.resolve).not.toHaveBeenCalled();
  });

  it('80101 80405 a coach with no team still gets Settings, with no team read and the section they asked for', async () => {
    teamFor.current = null;
    tables.current = coachTables();
    const el = (await ClubhouseSettingsRoute({ section: 'team' })) as ReactElement;
    expect(el.type).toBe(Settings);
    expect(props(el).section).toBe('team');
    expect(props(el).data).toMatchObject({ role: 'coach', teamId: null, team: null, scoring: null });
  });

  it('80801 the route gives a player Account for a section only coaches have', async () => {
    session.current = playerSession;
    teamFor.current = { role: 'player', teamId: 't1', playerId: 'p1' };
    tables.current = playerTables();
    expect(props(await ClubhouseSettingsRoute({ section: 'coachhelm' })).section).toBe('account');
    expect(props(await ClubhouseSettingsRoute({ section: 'golf' })).section).toBe('golf');
    expect(props(await ClubhouseSettingsRoute({})).section).toBe('account');
  });

  it('80102 /settings?section= opens that section for a coach or a player', async () => {
    const el = await GolfSettingsPage({ searchParams: Promise.resolve({ section: 'notifications' }) });
    expect((el as ReactElement).type).toBe(ClubhouseSettingsRoute);
    expect(props(el).section).toBe('notifications');
    session.current = playerSession;
    expect(props(await GolfSettingsPage({ searchParams: Promise.resolve({}) })).section).toBeUndefined();
  });

  it('80102 the old /settings/notifications link opens Notifications for a coach and a player', async () => {
    const coach = await NotificationPrefsPage();
    expect((coach as ReactElement).type).toBe(ClubhouseSettingsRoute);
    expect(props(coach).section).toBe('notifications');
    session.current = playerSession;
    expect(props(await NotificationPrefsPage()).section).toBe('notifications');
    session.current = null;
    await expect(NotificationPrefsPage()).rejects.toThrow('redirect:/golf/login');
  });

  it('80802 the old /settings/coaching-intelligence link opens CoachHelm for a coach, and a player lands on their own Settings', async () => {
    const children = <p>old page</p>;
    const coach = await CoachingIntelligenceLayout({ children });
    expect((coach as ReactElement).type).toBe(ClubhouseSettingsRoute);
    expect(props(coach).section).toBe('coachhelm');
    session.current = playerSession;
    const player = await CoachingIntelligenceLayout({ children });
    expect((player as ReactElement).type).toBe(ClubhouseSettingsRoute);
    expect(props(player).section).toBeUndefined();
    session.current = null;
    await expect(CoachingIntelligenceLayout({ children })).rejects.toThrow('redirect:/golf/login');
  });

});

describe('Settings · the loading files', () => {
  // /settings/coaching-intelligence has no loading file of its own: its layout draws Settings directly.
  const skeletons = [
    ['/settings', SettingsLoading],
    ['/settings/notifications', NotificationSettingsLoading],
  ] as const;

  it.each(skeletons)('CH-8401 %s shows the Settings skeleton', (_route, Loading) => {
    const inside = render(
      <ClubhouseMarker>
        <Loading />
      </ClubhouseMarker>,
    );
    expect(inside.container.querySelector('[data-ch-code="CH-8401"]')).not.toBeNull();
    expect(inside.container.querySelector('[data-fw]')).toBeNull();
  });
});

describe('Settings · the live writes', () => {
  const seen: Array<{ table: string; filters: Array<[string, unknown[]]> }> = [];
  const record = (table: string, answer: object = {}) => (filters: Array<[string, unknown[]]>) => {
    seen.push({ table, filters });
    return answer;
  };
  const called = (table: string) => seen.filter((s) => s.table === table).map((s) => s.filters);
  const coachWrites = (over: Partial<Parameters<typeof createLiveWrites>[0]> = {}) =>
    createLiveWrites({ role: 'coach', userId: 'u-maya', email: 'maya.reyes@unc.edu', coachId: 'c1', playerId: null, teamId: 't1', refresh: () => {}, ...over });
  const playerWrites = (over: Partial<Parameters<typeof createLiveWrites>[0]> = {}) =>
    createLiveWrites({ role: 'player', userId: 'u-jonah', email: 'jonah.okafor@unc.edu', coachId: null, playerId: 'p1', teamId: 't1', refresh: () => {}, ...over });

  beforeEach(() => {
    seen.length = 0;
    clientTables.current = {};
    Object.values(client).forEach((f) => f.mockReset());
    client.updateUser.mockResolvedValue({ error: null });
    client.signInWithPassword.mockResolvedValue({ error: null });
    client.signOut.mockResolvedValue({ error: null });
    client.upload.mockResolvedValue({ data: { path: 'u-maya/avatar-1.png' }, error: null });
    client.getPublicUrl.mockReturnValue({ data: { publicUrl: 'https://cdn.test/avatar-1.png' } });
    actions.clearActiveTeam.mockResolvedValue(undefined);
  });

  it('SET-C29 saving the team defaults leaves the stored scoring format and handicap system alone', async () => {
    clientTables.current = { golf_team_settings: record('golf_team_settings') };
    expect((await coachWrites().saveScoring({ defaultTees: 'gold', timezone: 'America/Denver' })).success).toBe(true);
    const row = called('golf_team_settings')[0]!.find(([k]) => k === 'upsert')![1][0] as Record<string, unknown>;
    expect(row).toMatchObject({ team_id: 't1', default_tees: 'gold', timezone: 'America/Denver' });
    expect(row).not.toHaveProperty('scoring_format');
    expect(row).not.toHaveProperty('handicap_system');
  });

  it('80806 a coach saves their own profile row, a player their own, by the signed-in user', async () => {
    clientTables.current = { golf_coaches: record('golf_coaches'), golf_players: record('golf_players') };
    await coachWrites().saveProfile({ firstName: '', lastName: '', fullName: ' Maya R ', avatarUrl: null, title: ' Assistant coach ' });
    expect(called('golf_coaches')[0]).toEqual([
      ['update', [{ full_name: 'Maya R', avatar_url: null, title: 'Assistant coach' }, { count: 'exact' }]],
      ['eq', ['user_id', 'u-maya']],
    ]);
    // A blank title is cleared, not saved as an empty string.
    await coachWrites().saveProfile({ firstName: '', lastName: '', fullName: 'Maya R', avatarUrl: null, title: '   ' });
    expect(called('golf_coaches')[1]![0]).toEqual(['update', [{ full_name: 'Maya R', avatar_url: null, title: null }, { count: 'exact' }]]);
    // A player has no title: their write never names the column.
    await playerWrites().saveProfile({ firstName: ' Jonah ', lastName: 'Okafor', fullName: '', avatarUrl: 'https://cdn.test/a.png', title: '' });
    expect(called('golf_players')[0]).toEqual([
      ['update', [{ first_name: 'Jonah', last_name: 'Okafor', avatar_url: 'https://cdn.test/a.png' }, { count: 'exact' }]],
      ['eq', ['user_id', 'u-jonah']],
    ]);
  });

  it('80806 the team and its school are saved by their own ids, the school first, and a blank school field is cleared', async () => {
    clientTables.current = { organizations: record('organizations'), golf_teams: record('golf_teams') };
    const org = { id: 'org1', name: ' UNC ', city: ' Chapel Hill ', state: '', division: 'D1', conference: ' ' };
    expect(await coachWrites().saveTeam({ id: 't1', name: ' Varsity ', season: '', org })).toEqual({ success: true });
    expect(called('organizations')[0]).toEqual([
      ['update', [{ name: 'UNC', location_city: 'Chapel Hill', location_state: null, division: 'D1', conference: null, updated_at: expect.any(String) }, { count: 'exact' }]],
      ['eq', ['id', 'org1']],
    ]);
    expect(called('golf_teams')[0]).toEqual([
      ['update', [{ name: 'Varsity', season: null, updated_at: expect.any(String) }, { count: 'exact' }]],
      ['eq', ['id', 't1']],
    ]);
    expect(await coachWrites().saveTeam({ id: 't1', name: 'Varsity', season: '', org: { ...org, name: ' ' } })).toEqual({ success: false, error: 'The school needs a name.' });
    expect(called('organizations')).toHaveLength(1);
  });

  it('80806 two pages open on one team save different settings and both are kept: only what changed is sent', async () => {
    clientTables.current = { organizations: record('organizations'), golf_teams: record('golf_teams'), golf_team_settings: record('golf_team_settings') };
    const org = { id: 'org1', name: 'UNC', city: 'Chapel Hill', state: 'NC', division: 'D1', conference: 'ACC' };
    const team = { id: 't1', name: 'Varsity', season: '', org };
    // Page one renames the team, page two the conference, each from what it showed.
    expect(await coachWrites().saveTeam({ ...team, name: 'Varsity A' }, team)).toEqual({ success: true });
    expect(called('organizations')).toHaveLength(0);
    expect(called('golf_teams')[0]![0]![1][0]).toEqual({ name: 'Varsity A', updated_at: expect.any(String) });
    expect(await coachWrites().saveTeam({ ...team, org: { ...org, conference: 'SEC' } }, team)).toEqual({ success: true });
    expect(called('golf_teams')).toHaveLength(1);
    expect(called('organizations')[0]![0]![1][0]).toEqual({ conference: 'SEC', updated_at: expect.any(String) });

    const sent = () => called('golf_team_settings').map((f) => f.find(([k]) => k === 'upsert')![1][0]);
    const scoring = { defaultTees: 'blue', timezone: 'America/New_York' };
    await coachWrites().saveScoring({ ...scoring, defaultTees: 'gold' } as never, scoring as never);
    await coachWrites().saveScoring({ ...scoring, timezone: 'America/Denver' } as never, scoring as never);
    const reminders = { enabled: true, earlyHours: 24, lateMinutes: 60 };
    await coachWrites().saveReminders({ ...reminders, lateMinutes: 30 }, reminders);
    const at = { team_id: 't1', updated_at: expect.any(String) };
    expect(sent()).toEqual([{ ...at, default_tees: 'gold' }, { ...at, timezone: 'America/Denver' }, { ...at, event_reminder_late_minutes: 30 }]);

    // Nothing changed: nothing is sent, and it is a save.
    expect(await coachWrites().saveTeam(team, team)).toEqual({ success: true });
    expect(await coachWrites().saveScoring(scoring as never, scoring as never)).toEqual({ success: true });
    expect(await coachWrites().saveReminders(reminders, reminders)).toEqual({ success: true });
    expect([called('golf_teams').length, called('organizations').length, sent().length]).toEqual([1, 1, 3]);
  });

  it('80806 two devices save different golf details, or different parts of a profile, and both are kept: only what changed is sent (I-7)', async () => {
    clientTables.current = { golf_coaches: record('golf_coaches'), golf_players: record('golf_players') };
    const row = (table: string, i: number) => called(table)[i]![0]![1][0];
    const golf = { handicap: '2.4', handicapIndex: '', graduationYear: '2029', hometown: 'Charlotte', state: 'NC', phone: '555-0100' };
    expect(await playerWrites().saveGolf({ ...golf, hometown: 'Durham' }, golf)).toEqual({ success: true });
    expect(row('golf_players', 0)).toEqual({ hometown: 'Durham', updated_at: expect.any(String) });
    // A new number is the index alone; clearing the field clears both.
    await playerWrites().saveGolf({ ...golf, handicapIndex: '+1.2' }, golf);
    expect(row('golf_players', 1)).toEqual({ handicap_index: -1.2, updated_at: expect.any(String) });

    const player = { firstName: 'Jonah', lastName: 'Okafor', fullName: 'Jonah Okafor', avatarUrl: null, title: '' };
    await playerWrites().saveProfile({ ...player, avatarUrl: 'https://cdn.test/a.png' }, player);
    expect(row('golf_players', 2)).toEqual({ avatar_url: 'https://cdn.test/a.png' });
    const coach = { firstName: 'Maya', lastName: 'Reyes', fullName: 'Maya Reyes', avatarUrl: null, title: 'Head coach' };
    await coachWrites().saveProfile({ ...coach, title: 'Director' }, coach);
    expect(row('golf_coaches', 0)).toEqual({ title: 'Director' });

    // Nothing changed: nothing is sent, and it is a save. A row that is hidden is still a failure.
    expect(await playerWrites().saveGolf(golf, golf)).toEqual({ success: true });
    expect(await coachWrites().saveProfile(coach, coach)).toEqual({ success: true });
    expect([called('golf_players').length, called('golf_coaches').length]).toEqual([3, 1]);
    clientTables.current = { golf_players: { count: 0 } };
    expect((await playerWrites().saveGolf({ ...golf, phone: '' }, golf)).success).toBe(false);
  });

  it('80806 one channel of a kind, or a whole channel muted, is put on top of what is stored now, not on what this page read', async () => {
    const stored = { goal_missed: { in_app: true, push: false, email: true } };
    const answers = (a: import('./supabase-fake').ChFakeAnswer) => (clientTables.current = { golf_player_notification_state: record('golf_player_notification_state', a) });
    answers({ data: { prefs: stored, quiet_mode: false } });
    routing.setAll.mockReset().mockResolvedValue({ ok: true });
    const page = { goal_missed: { in_app: true, push: true, email: false }, goal_achieved: { in_app: true, push: true, email: true } };
    const only = { categories: ['goal_achieved' as const], channel: 'email' as const, on: true };
    await playerWrites().setRoutingAll(page, only);
    expect(called('golf_player_notification_state')[0]).toContainEqual(['eq', ['player_id', 'p1']]);
    const sent = routing.setAll.mock.calls[0]![0];
    expect(sent.goal_missed).toEqual(stored.goal_missed);
    expect(sent.goal_achieved.email).toBe(true);
    // Reset is the whole list, by its nature.
    await playerWrites().setRoutingAll(page);
    expect(routing.setAll.mock.calls[1]![0]).toEqual(page);
    // Nobody has chosen anything yet: the change goes on top of the defaults.
    answers({ data: null });
    await playerWrites().setRoutingAll(page, only);
    expect(Object.keys(routing.setAll.mock.calls[2]![0])).toEqual(['goal_achieved']);
  });

  it('80806 a channel change never writes over choices that could not be read', async () => {
    routing.setAll.mockReset().mockResolvedValue({ ok: true });
    // The action drops a failed read and answers "ok, no choices", so its answer can't be trusted for this.
    routing.load.mockResolvedValue({ ok: true, prefs: { prefs: {}, quiet_mode: false } });
    clientTables.current = { golf_player_notification_state: { error: { message: 'canceling statement due to statement timeout' } } };
    const r = await playerWrites().setRoutingAll({}, { categories: ['goal_achieved'], channel: 'email', on: true });
    expect(r).toEqual({ success: false, error: 'Your saved choices didn’t load, so nothing was changed.' });
    expect(routing.setAll).not.toHaveBeenCalled();
  });

  it('80806 the coaching settings are updated on the row the screen holds, and the first save creates that coach’s row', async () => {
    clientTables.current = { golf_coach_philosophy: record('golf_coach_philosophy', { data: { id: 'ph-new' } }) };
    expect(await coachWrites().savePhilosophy('ph1', { minInsightConfidence: 0.8 })).toEqual({ success: true, data: { id: 'ph1' } });
    expect(called('golf_coach_philosophy')[0]).toEqual([
      ['update', [{ min_insight_confidence: 0.8 }, { count: 'exact' }]],
      ['eq', ['id', 'ph1']],
    ]);
    expect(await coachWrites().savePhilosophy(null, { minInsightConfidence: 0.8 })).toEqual({ success: true, data: { id: 'ph-new' } });
    const [insert] = called('golf_coach_philosophy')[1]!;
    expect(insert![0]).toBe('insert');
    // The column starts as true, so the row says off: only the weekly email switch turns it on (SET-C10).
    expect(insert![1][0]).toMatchObject({ coach_id: 'c1', min_insight_confidence: 0.8, email_digest_enabled: false });
  });

  it('80808 an update the database hides the row from is a failure that says so, not a save', async () => {
    const none = (what: string) => ({ success: false, error: `Nothing was saved. ${what} was not found, or you are not allowed to change it.` });
    clientTables.current = { golf_coaches: { count: 0 }, golf_players: { count: 0 } };
    expect(await coachWrites().saveProfile({ firstName: '', lastName: '', fullName: 'Maya R', avatarUrl: null, title: '' })).toEqual(none('Your profile'));
    expect(await playerWrites().saveProfile({ firstName: 'Jonah', lastName: 'Okafor', fullName: '', avatarUrl: null, title: '' })).toEqual(none('Your profile'));
    expect(await playerWrites().saveGolf({ handicap: '', handicapIndex: '', graduationYear: '', hometown: '', state: '', phone: '' })).toEqual(none('Your golf profile'));

    // The team and its school are the head coach's: an assistant's save says so. The school stops it; the team row is not touched.
    const headOnly = { success: false, error: 'Only the head coach can change this.' };
    clientTables.current = { organizations: { count: 0 }, golf_teams: record('golf_teams') };
    const org = { id: 'org1', name: 'UNC', city: '', state: '', division: '', conference: '' };
    expect(await coachWrites().saveTeam({ id: 't1', name: 'Varsity', season: '', org })).toEqual(headOnly);
    expect(called('golf_teams')).toHaveLength(0);
    // The school saved and the team didn't: it says which half is left, never that nothing was kept (settings-43).
    clientTables.current = { organizations: { count: 1 }, golf_teams: { count: 0 } };
    const half = await coachWrites().saveTeam({ id: 't1', name: 'Varsity', season: '', org });
    expect(half).toEqual({ success: false, error: 'Your school details were saved, but the team name wasn’t. Try again.' });
    expect(friendlyReason(half.error)).toBe(half.error);
    expect(friendlyReason(headOnly.error)).toBe(headOnly.error);

    clientTables.current = { golf_coach_philosophy: { count: 0 } };
    expect(await coachWrites().savePhilosophy('ph1', { minInsightConfidence: 0.8 })).toEqual(none('Your coaching settings'));

    // The toast turns that into a sentence about access, not the connection hint a policy message gets.
    expect(friendlyReason(none('Your profile').error)).toBe('Your account doesn’t have access to do this.');

    // A real error still reads as itself, and a row that changed is a save.
    clientTables.current = { golf_players: { error: { message: 'boom' } } };
    expect(await playerWrites().saveGolf({ handicap: '', handicapIndex: '', graduationYear: '', hometown: '', state: '', phone: '' })).toEqual({ success: false, error: 'boom' });
    clientTables.current = { golf_players: { count: 1 } };
    expect(await playerWrites().saveGolf({ handicap: '', handicapIndex: '', graduationYear: '', hometown: '', state: '', phone: '' })).toEqual({ success: true });
  });

  it('80806 a player saves golf details on their own player row; a blank number is null and the state is upper case', async () => {
    clientTables.current = { golf_players: record('golf_players') };
    await playerWrites().saveGolf({ handicap: '2.4', handicapIndex: '', graduationYear: '2029', hometown: ' Charlotte ', state: 'nc', phone: '' });
    const [update, eq] = called('golf_players')[0]!;
    expect(eq).toEqual(['eq', ['id', 'p1']]);
    expect(update![1][0]).toMatchObject({ handicap: 2.4, handicap_index: null, graduation_year: 2029, hometown: 'Charlotte', state: 'NC', phone: null });
  });

  it('80806 a plus handicap typed as "+1.2" is stored negative, as onboarding stores it', async () => {
    clientTables.current = { golf_players: record('golf_players') };
    await playerWrites().saveGolf({ handicap: '-0.8', handicapIndex: '+1.2', graduationYear: '', hometown: '', state: '', phone: '' });
    const [update] = called('golf_players')[0]!;
    expect(update![1][0]).toMatchObject({ handicap: -0.8, handicap_index: -1.2 });
  });

  it('80806 leaving is one server step for this team, and an open round comes back with its id', async () => {
    const refused = { success: false, error: 'You have a round in progress. Finish or discard it, then leave.', data: { roundId: 'r1' } };
    actions.leaveGolfTeam.mockResolvedValueOnce({ success: true }).mockResolvedValueOnce(refused);
    expect(await playerWrites().leaveTeam()).toMatchObject({ success: true });
    expect(await playerWrites().leaveTeam()).toEqual({ success: false, error: refused.error, openRoundId: 'r1' });
    expect(actions.leaveGolfTeam).toHaveBeenCalledWith('t1');
  });

  it('80806 when the answer to leaving is lost, the server says whether they left', async () => {
    const lost = new TypeError('Failed to fetch');
    actions.leaveGolfTeam.mockRejectedValue(lost);
    actions.haveILeftGolfTeam.mockResolvedValueOnce(true);
    expect(await playerWrites().leaveTeam()).toEqual({ success: true });
    expect(actions.haveILeftGolfTeam).toHaveBeenCalledWith('t1');
    // Still there (an inactive place counts), or no answer again: the failure stands.
    actions.haveILeftGolfTeam.mockResolvedValueOnce(false).mockRejectedValueOnce(lost);
    await expect(playerWrites().leaveTeam()).rejects.toBe(lost);
    await expect(playerWrites().leaveTeam()).rejects.toBe(lost);
  });

  it('80806 the server actions get the caller’s own ids: the player for a join request, the team for a new code and the team switch, the coach for the weekly email', async () => {
    actions.createTeamJoinRequest.mockResolvedValue({ success: true });
    actions.cancelJoinRequest.mockResolvedValue({ success: true });
    actions.regenerateJoinCode.mockResolvedValue({ success: true, data: { joinCode: 'R4T8W2PL' } });
    actions.updateTeamCoachHelmSettings.mockResolvedValue({ success: true });
    actions.saveCoachingPhilosophy.mockResolvedValue({ success: true });
    await playerWrites().requestJoin(' abc123 ', ' hello ');
    await playerWrites().requestJoin('abc123', '  ');
    expect(actions.createTeamJoinRequest).toHaveBeenNthCalledWith(1, 'ABC123', 'p1', 'hello');
    expect(actions.createTeamJoinRequest).toHaveBeenNthCalledWith(2, 'ABC123', 'p1', undefined);
    await playerWrites().cancelRequest('r1');
    expect(actions.cancelJoinRequest).toHaveBeenCalledWith('r1');
    await coachWrites().regenerateCode();
    expect(actions.regenerateJoinCode).toHaveBeenCalledWith('t1');
    await coachWrites().setCoachHelmTeam(false);
    expect(actions.updateTeamCoachHelmSettings).toHaveBeenCalledWith('t1', { enabled: false });
    await coachWrites().setDigest(false);
    expect(actions.saveCoachingPhilosophy).toHaveBeenCalledWith('c1', { email_digest_enabled: false });
    expect(await playerWrites().setDigest(true)).toEqual({ success: false, error: 'No coach profile' });
  });

  it('80806 the CoachHelm dashboards row is updated by coach id, and created with the defaults when the coach has none yet', async () => {
    const w = coachWrites();
    clientTables.current = {
      golf_coachhelm_settings: (filters) => {
        seen.push({ table: 'golf_coachhelm_settings', filters });
        return filters.some(([k]) => k === 'insert') ? {} : { data: [] };
      },
    };
    expect(await w.setCoachHelmCoach({ enabled: false })).toEqual({ success: true });
    const [update, insert] = called('golf_coachhelm_settings');
    expect(update).toEqual([
      ['update', [{ enabled: false }]],
      ['eq', ['coach_id', 'c1']],
      ['select', ['id']],
    ]);
    expect(insert).toEqual([['insert', [{ coach_id: 'c1', enabled: false, auto_insights: true, weekly_summary: true, trend_alerts: true }]]]);
  });

  it('80807 a new password is set only after the current one signs in, and a wrong current password changes nothing', async () => {
    const w = coachWrites();
    expect(await w.changePassword('old-pass', 'new-password')).toEqual({ success: true });
    expect(client.signInWithPassword).toHaveBeenCalledWith({ email: 'maya.reyes@unc.edu', password: 'old-pass' });
    expect(client.updateUser).toHaveBeenCalledWith({ password: 'new-password' });
    expect(client.signInWithPassword.mock.invocationCallOrder[0]!).toBeLessThan(client.updateUser.mock.invocationCallOrder[0]!);

    client.updateUser.mockClear();
    client.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    expect(await w.changePassword('wrong', 'new-password')).toEqual({ success: false, error: 'Your current password is incorrect.' });
    expect(client.updateUser).not.toHaveBeenCalled();

    expect(await coachWrites({ email: null }).changePassword('old-pass', 'new-password')).toEqual({ success: false, error: 'Your account has no email to confirm with.' });
    expect(client.updateUser).not.toHaveBeenCalled();
  });

  it('CH-8002 a photo over 2 MB is made to fit and uploaded; a file that is no photo, or won’t open, is refused before anything is uploaded', async () => {
    const w = coachWrites();
    const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });
    expect(await w.uploadAvatar(file('a.txt', 'text/plain'))).toEqual({ success: false, error: 'Choose an image file.' });
    // jsdom has no image decoder, so anything that needs one reads as a photo that won't open.
    const unopened = { success: false, error: 'That photo wouldn’t open. Try a JPEG or PNG.' };
    expect(await w.uploadAvatar(file('a.svg', 'image/svg+xml'))).toEqual(unopened);
    expect(await w.uploadAvatar(file('big.png', 'image/png', 2 * 1024 * 1024 + 1))).toEqual(unopened);
    expect(client.upload).not.toHaveBeenCalled();
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4000, height: 3000, close })));
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() } as never);
    const blob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob([new Uint8Array(500)], { type: 'image/jpeg' })));
    try {
      expect((await w.uploadAvatar(file('IMG_1.png', 'image/png', 5 * 1024 * 1024))).success).toBe(true);
      const [path, sent] = client.upload.mock.calls[0]! as unknown as [string, File];
      expect(path).toMatch(/^u-maya\/avatar-\d+\.jpg$/);
      expect([sent.type, sent.size]).toEqual(['image/jpeg', 500]);
    } finally {
      vi.unstubAllGlobals();
      context.mockRestore();
      blob.mockRestore();
      client.upload.mockClear();
    }
    const ok = await w.uploadAvatar(file('me.png', 'image/png'));
    expect(ok).toEqual({ success: true, data: { url: 'https://cdn.test/avatar-1.png' } });
    expect(client.upload.mock.calls[0]![0]).toMatch(/^u-maya\/avatar-\d+\.png$/);
  });

  it('80903 after a delete this device is cleaned up first (caches, then the session and active team in one request) and then sent to the sign-in page in the app or the home page on the web', async () => {
    const assign = vi.fn();
    const real = window.location;
    let fetchSpy: { mockRestore: () => void } | undefined;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...real, assign } });
    try {
      const order: string[] = [];
      actions.clearAllCachedResources.mockImplementation(() => order.push('caches'));
      client.signOut.mockImplementation(async () => void order.push('browser session'));
      fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        order.push(`session ${String(url)}`);
        return new Response('{"success":true}', { status: 200 });
      });
      await coachWrites().cleanupAfterDelete();
      // The session and the active team end in one request (the sign-out route), so nothing re-renders under the redirect.
      expect(order).toEqual(['caches', 'session /api/golf/auth/sign-out']);
      expect(assign).toHaveBeenLastCalledWith('/');
      native.on = true;
      expect(afterDeleteHref()).toBe('/golf/login');
      await coachWrites().cleanupAfterDelete();
      expect(assign).toHaveBeenLastCalledWith('/golf/login');
    } finally {
      fetchSpy?.mockRestore();
      Object.defineProperty(window, 'location', { configurable: true, value: real });
    }
  });
});
