import 'server-only';
import { createClient } from '@/lib/supabase/server';
import type { GolfSessionProfile } from '@/lib/auth/session';
import { pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { getNotificationPreferences } from '@/app/actions/notification-preferences';
import { getOrCreateTeamCoachHelmSettings, getTeamCoachHelmAccess } from '@/app/golf/actions/insights-coachhelm';
import { getPlayerJoinRequests } from '@/app/golf/actions/teams';
import { ownInactiveTeam } from '@/lib/golf/own-inactive-team';
import { PHILOSOPHY_DEFAULTS } from '@/lib/coachhelm/constants';
import { dbToTs, START_INSIGHT_DETAIL, type PhilosophyDbRow } from '@/lib/coachhelm/philosophy-map';
import { wantsWeeklyTeamEmail } from '@/lib/coachhelm/weekly-team-email';
import { resolveEventReminderSettings } from '@/lib/golf/event-reminder-settings';
import type { PrefsByCategory } from '@/lib/coachhelm/v3/notifications/router';
import type { CoachPhilosophy } from '@/lib/coachhelm/types';
import { isCustomerEmailEnabled } from '@/lib/email/outbound-gate';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';
import { chLogServer } from '../lib/track-server';
import { currentSeasonLabel } from './season';
import { loadSettingsFacts } from './settings-facts';
import { readPlayerPrivateFields } from '@/lib/golf/player-private-fields';
import type { ChCoachHelmSettings, ChProgramCode, ChScoring, ChSettingsData } from '../screens/settings/model';

/**
 * Settings (Clubhouse). Every read the page needs, in one server pass, each
 * with its own error flag. Reads the same tables the current Settings page
 * reads. The only write is the existing team CoachHelm row create, and only
 * for the head coach (the one role RLS lets create it); every other default
 * row is created on the first save instead.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

const ok = <T,>(value: T) => ({ value, error: false as const });
/** A read started early: its rejection is heard now (no unhandled rejection if an earlier await throws) and again where it is awaited. */
const handled = <T,>(p: Promise<T>): Promise<T> => {
  p.catch(() => {});
  return p;
};
const failed = { value: null, error: true as const };

function log(read: string, error: unknown, area = 'settings') {
  chLogServer('settings', read, error, area);
}

const str = (v: unknown) => (v == null ? '' : String(v));

/**
 * The switches an account that never saved them reads as. `getNotificationPreferences` fills a missing key with its own default
 * (off for event pushes), but the sender merges the key's delivery default, which is on (`push.ts` through
 * `getUserNotificationPreferences`). So an untouched account was sent event and reminder pushes while Settings showed them off.
 * Settings shows what the sender does: a key the account has not saved reads as the delivery default. Messages stay as
 * they were: their fan-out gates on the raw saved value, whose default is off, so the switch already agrees.
 */
const PUSH_KEYS_WITH_DELIVERY_DEFAULT = ['push_events'] as const;

export function withDeliveryDefaults(delivery: Record<string, boolean>, saved: Record<string, unknown> | null): Record<string, boolean> {
  const out = { ...delivery };
  for (const key of PUSH_KEYS_WITH_DELIVERY_DEFAULT) {
    if (saved == null || !(key in saved)) out[key] = DEFAULT_NOTIFICATION_PREFERENCES[key];
  }
  return out;
}

export async function loadSettings(session: GolfSessionProfile, teamId: string | null): Promise<ChSettingsData> {
  const supabase = await createClient();
  // The dashboard layout's role (golf-dashboard-role.ts), so Settings never draws the coach form for a player-shell user.
  const role: 'coach' | 'player' = pickGolfDashboardRole(session) ?? 'player';
  const coachId = role === 'coach' ? (session.coach?.id ?? null) : null;
  const playerId = session.player?.id ?? null;

  // The team's name comes from the team row each role reads below, and the digest from the CoachHelm philosophy row: each
  // table is read once (the loader read golf_teams and golf_coach_philosophy twice each; readiness audit, 2026-10-17).
  // The player's own phone comes through golf_player_private_fields: e-mail and phone are not readable from golf_players by a
  // signed-in session (security review 2026-11-11, finding 1).
  // The role's own reads need only the ids and the team, so they start with the first wave instead of after it (PMAC-12:
  // Settings took 750 ms to its first byte in production; this was two database round trips, one after the other). Each is
  // marked handled at once, so a first wave that throws never leaves one rejecting unheard; they are awaited below.
  const playerReads =
    role === 'player'
      ? handled(
          Promise.all([
            supabase.from('golf_player_notification_state').select('prefs, quiet_mode').eq('player_id', playerId!).maybeSingle(),
            getPlayerJoinRequests(playerId!).catch((e: unknown) => ({ success: false as const, error: String(e), data: undefined })),
            teamId
              ? supabase.from('golf_teams').select('id, name, organization:organizations(name)').eq('id', teamId).maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            // The rounds they keep if they leave, for the question that asks.
            teamId
              ? supabase.from('golf_rounds').select('id', { count: 'exact', head: true }).eq('player_id', playerId!).eq('status', 'completed').eq('is_test', false)
              : Promise.resolve({ count: null, error: null }),
          ]),
        )
      : null;
  const coachReads =
    role === 'player'
      ? null
      : handled(
          Promise.all([
            teamId
              ? supabase
                  .from('golf_team_settings')
                  .select('default_tees, timezone, event_reminders_enabled, event_reminder_early_hours, event_reminder_late_minutes')
                  .eq('team_id', teamId)
                  .maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            teamId
              ? supabase
                  .from('golf_teams')
                  .select('id, name, season, join_code, organization_id, organization:organizations(id, name, location_city, location_state, division, conference)')
                  .eq('id', teamId)
                  .maybeSingle()
              : Promise.resolve({ data: null, error: null }),
            supabase.from('golf_coachhelm_settings').select('enabled').eq('coach_id', coachId!).maybeSingle(),
            supabase.from('golf_coach_philosophy').select('*').eq('coach_id', coachId!).maybeSingle(),
            // Every team this coach is staffed on, with its code: a men's and women's coach sees both codes, each named.
            supabase.from('golf_team_coach_staff').select('team:golf_teams(id, name, gender, join_code)').eq('coach_id', coachId!),
          ]),
        );
  const userRead = handled(supabase.auth.getUser());
  // What the lead cards are drawn from: beside everything else, so the page waits for it once.
  const factsRead = handled(loadSettingsFacts(supabase, { role, userId: session.userId, coachId, teamId }, userRead));
  const [userRes, deliveryRes, savedPrefsRes, profileRes, contactRes, phonesRes] = await Promise.all([
    userRead,
    getNotificationPreferences().catch((e: unknown) => ({ data: null, error: String(e) })),
    // Which switches this account has saved, to tell a saved "off" from one never touched (see withDeliveryDefaults).
    supabase.from('users').select('notification_preferences').eq('id', session.userId).maybeSingle(),
    role === 'coach'
      ? supabase.from('golf_coaches').select('full_name, avatar_url, title').eq('id', coachId!).maybeSingle()
      : supabase
          .from('golf_players')
          .select('first_name, last_name, avatar_url, handicap, handicap_index, graduation_year, hometown, state')
          .eq('id', playerId!)
          .maybeSingle(),
    role === 'player' && playerId ? readPlayerPrivateFields(supabase, [playerId]) : Promise.resolve(null),
    // The phones push is sent to (`push.ts` reads the same rows): with none, Settings says so beside the push switches.
    supabase.from('device_tokens').select('id').eq('user_id', session.userId).eq('active', true).limit(1),
  ]);
  if (phonesRes.error) log('phones', phonesRes.error, 'notifications');
  if (contactRes?.error) log('contact', contactRes.error);
  if (userRes.error) log('user', userRes.error, 'auth');
  if (deliveryRes.error || !deliveryRes.data) log('deliveryPrefs', deliveryRes.error ?? 'no data', 'notifications');
  if (savedPrefsRes.error) log('savedPrefs', savedPrefsRes.error, 'notifications');
  if (profileRes.error) log('profile', profileRes.error);
  else if (!profileRes.data) log('profile', 'no profile row');

  const p = profileRes.error ? null : (profileRes.data as Record<string, unknown> | null);
  const profile =
    p == null
      ? failed
      : ok({
          firstName: str(p.first_name),
          lastName: str(p.last_name),
          fullName: role === 'coach' ? str(p.full_name) : [p.first_name, p.last_name].filter(Boolean).join(' '),
          avatarUrl: (p.avatar_url as string | null) ?? null,
          // A coach's title ("Assistant coach"), shown with their name in Messages, announcements and Team; '' for players.
          title: role === 'coach' ? str(p.title) : '',
        });

  const base: ChSettingsData = {
    role,
    userId: session.userId,
    email: userRes.data.user?.email ?? null,
    coachId,
    playerId,
    teamId,
    teamName: null,
    seasonLabel: currentSeasonLabel(),
    profile,
    // A failed read of the saved keys leaves the action's own values (the reason it is logged above): the switches then may show a default.
    delivery:
      deliveryRes.error || !deliveryRes.data
        ? failed
        : ok(savedPrefsRes.error ? (deliveryRes.data as Record<string, boolean>) : withDeliveryDefaults(deliveryRes.data as Record<string, boolean>, (savedPrefsRes.data?.notification_preferences as Record<string, unknown> | null) ?? null)),
    phoneSetUp: phonesRes.error ? null : (phonesRes.data ?? []).length > 0,
    playerRouting: null,
    digest: null,
    // CH-8901: no customer email leaves while the outbound gate is off, so the email switches would control nothing.
    emailPaused: !isCustomerEmailEnabled(),
    scoring: null,
    reminders: null,
    team: null,
    joinCode: null,
    golf: null,
    membership: null,
    coachhelm: null,
    facts: await factsRead,
  };

  if (role === 'player') {
    // A failed phone read fails the card, like a failed profile read: a blank phone on a save surface would be written back.
    base.golf =
      p == null || contactRes?.error
        ? failed
        : ok({
            handicap: str(p.handicap),
            handicapIndex: str(p.handicap_index),
            graduationYear: str(p.graduation_year),
            hometown: str(p.hometown),
            state: str(p.state),
            phone: str(contactRes?.data.get(playerId!)?.phone ?? null),
          });
    const [routingRes, requestsRes, teamRes, roundsRes] = await playerReads!;
    if (routingRes.error) log('playerRouting', routingRes.error, 'notifications');
    base.playerRouting = routingRes.error
      ? failed
      : ok({ prefs: (routingRes.data?.prefs as PrefsByCategory | null) ?? {}, quiet: routingRes.data?.quiet_mode ?? false });
    if (!requestsRes.success) log('joinRequests', requestsRes.error, 'teams');
    if (teamRes.error) log('membershipTeam', teamRes.error, 'teams');
    if (roundsRes.error) log('roundsKept', roundsRes.error, 'teams');
    const t = teamRes.data as { id: string; name: string; organization: { name: string } | null } | null;
    base.teamName = t?.name ?? null;
    // No active team: a place marked inactive still refuses a join, so the page says so instead of offering the code.
    const inactiveRes = t || teamRes.error ? null : await ownInactiveTeam(playerId!);
    if (inactiveRes?.error) log('inactiveTeam', inactiveRes.error, 'teams');
    base.membership =
      !requestsRes.success || teamRes.error
        ? failed
        : ok({
            team: t ? { id: t.id, name: t.name, orgName: t.organization?.name ?? null, rounds: roundsRes.error ? null : roundsRes.count } : null,
            ...(inactiveRes?.data ? { inactiveOn: { name: inactiveRes.data.name } } : {}),
            requests: (requestsRes.data ?? [])
              .filter((r) => r.status === 'pending')
              .map((r) => ({ id: r.id, teamName: r.team?.name ?? 'A team', createdAt: r.created_at })),
          });
    return base;
  }

  // ── Coach ──
  const [settingsRes, teamRes, chCoachRes, philosophyRes, staffTeamsRes] = await coachReads!;

  // A failed read of the other teams only loses the second code: the active team's code below still shows.
  if (staffTeamsRes.error) log('programCodes', staffTeamsRes.error, 'teams');
  else base.programCodes = programCodesFrom(staffTeamsRes.data);

  // The digest is a column of the philosophy row. A coach who never chose it gets no email, so it shows off (SET-C10).
  if (philosophyRes.error) log('digest', philosophyRes.error, 'notifications');
  base.digest = philosophyRes.error ? failed : ok(wantsWeeklyTeamEmail(philosophyRes.data as { email_digest_enabled?: boolean | null } | null));
  base.teamName = (teamRes.data as { name?: string } | null)?.name ?? null;

  if (teamId) {
    if (settingsRes.error) log('teamSettings', settingsRes.error, 'teams');
    const s = settingsRes.data;
    const scoring: ChScoring = {
      defaultTees: (['black', 'blue', 'white', 'gold'] as const).find((t) => t === s?.default_tees) ?? 'blue',
      timezone: s?.timezone || 'America/New_York',
    };
    base.scoring = settingsRes.error ? failed : ok(scoring);
    base.seasonLabel = currentSeasonLabel(new Date(), scoring.timezone);
    const r = resolveEventReminderSettings(s ?? null);
    base.reminders = settingsRes.error ? failed : ok({ enabled: r.enabled, earlyHours: r.earlyHours, lateMinutes: r.lateMinutes });

    if (teamRes.error) log('team', teamRes.error, 'teams');
    else if (!teamRes.data) log('team', 'no team row', 'teams');
    type OrgRow = { id: string; name: string | null; location_city: string | null; location_state: string | null; division: string | null; conference: string | null };
    const t = teamRes.data as { id: string; name: string; season: string | null; join_code: string | null; organization: OrgRow | null } | null;
    base.team =
      teamRes.error || !t
        ? failed
        : ok({
            id: t.id,
            name: t.name,
            season: t.season ?? '',
            org: t.organization
              ? {
                  id: t.organization.id,
                  name: str(t.organization.name),
                  city: str(t.organization.location_city),
                  state: str(t.organization.location_state),
                  division: str(t.organization.division),
                  conference: str(t.organization.conference),
                }
              : null,
          });
    base.joinCode = teamRes.error || !t?.join_code ? failed : ok(t.join_code);
  }

  base.coachhelm = await loadCoachHelm(supabase, teamId, chCoachRes, philosophyRes, coachId!);
  return base;
}

type StaffTeamRow = { team: { id: string; name: string; gender: string | null; join_code: string | null } | null };

/** Each staffed team once, with a code; null unless there are at least two to show. */
export function programCodesFrom(rows: unknown): ChProgramCode[] | null {
  const seen = new Set<string>();
  const out: ChProgramCode[] = [];
  for (const r of (rows as StaffTeamRow[] | null) ?? []) {
    const t = r.team;
    if (!t?.join_code || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push({ teamId: t.id, name: t.name, gender: t.gender, code: t.join_code });
  }
  return out.length > 1 ? out : null;
}

async function loadCoachHelm(
  _supabase: Supabase,
  teamId: string | null,
  chCoachRes: { data: { enabled: boolean | null } | null; error: unknown },
  philosophyRes: { data: unknown; error: unknown },
  coachId: string,
): Promise<ChSettingsData['coachhelm']> {
  if (chCoachRes.error) log('coachhelmCoach', chCoachRes.error, 'coachhelm_ai');
  if (philosophyRes.error) log('philosophy', philosophyRes.error, 'coachhelm_ai');
  if (chCoachRes.error || philosophyRes.error) return failed;

  let team: ChCoachHelmSettings['team'] = null;
  if (teamId) {
    // These team actions throw where the loader's other reads return an error; a throw here must not
    // take the whole page down (82101), so it is logged and the team row says it didn't load, as a failed read does.
    try {
      const access = await getTeamCoachHelmAccess(teamId);
      // A failed check is not "an assistant": that would tell a head coach only the head coach may change this (80804).
      if (!access.success) log('teamCoachhelmAccess', access.error ?? 'unknown', 'coachhelm_ai');
      else if (access.isHeadCoach) {
        // The head coach may create the team row on first read, as the current page does.
        const settings = await getOrCreateTeamCoachHelmSettings(teamId);
        if (!settings.success || !settings.settings) log('teamCoachhelm', settings.error ?? 'no settings', 'coachhelm_ai');
        else team = { enabled: settings.settings.enabled, disabledAt: settings.settings.disabled_at, isHeadCoach: true };
      } else {
        // Assistants only read; with no row yet, CoachHelm is on for the team (the default).
        const { data, error } = await _supabase.from('golf_team_coachhelm_settings').select('enabled, disabled_at').eq('team_id', teamId).maybeSingle();
        if (error) log('teamCoachhelm', error, 'coachhelm_ai');
        else team = { enabled: data?.enabled ?? true, disabledAt: data?.disabled_at ?? null, isHeadCoach: false };
      }
    } catch (err) {
      log('teamCoachhelm', err, 'coachhelm_ai');
    }
  }
  // With a team, every path that answered set `team`: still null means a check or read failed (CH-8217). Without a
  // team there is no team row to show.
  const teamFailed = !!teamId && team === null;

  const c = chCoachRes.data;
  const row = philosophyRes.data as PhilosophyDbRow | null;
  const now = new Date().toISOString();
  const philosophy = (row
    ? dbToTs(row)
    : {
        ...(PHILOSOPHY_DEFAULTS as unknown as CoachPhilosophy),
        id: null,
        coachId,
        alertScoringDecline: true,
        alertStatRegression: true,
        alertTournamentPressure: true,
        alertPlateau: false,
        alertBubblePlayer: true,
        alertSurgePlayer: true,
        alertStreaks: true,
        alertRecurringWeakness: true,
        alertClosingHoles: false,
        alertPar3Issues: false,
        showStrokesGained: true,
        showAdvancedStats: true,
        insightVerbosity: START_INSIGHT_DETAIL,
        createdAt: now,
        updatedAt: now,
      }) as CoachPhilosophy & { id: string | null };
  return ok({
    coach: { enabled: c?.enabled ?? true },
    team,
    teamFailed,
    philosophy,
  });
}
