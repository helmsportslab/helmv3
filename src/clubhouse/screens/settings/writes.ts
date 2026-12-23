'use client';

import type { SoleCoachTeam } from '@/lib/golf/sole-coach';
import { createClient } from '@/lib/supabase/client';
import { updateNotificationPreferences } from '@/app/actions/notification-preferences';
import { setAllChannels, setCategoryChannel, setQuietMode } from '@/app/golf/actions/v3/notification-prefs';
import { revalidateCoachingPhilosophyPaths, saveCoachingPhilosophy } from '@/app/golf/actions/coaching-philosophy';
import {
  approvePendingAssistantCoach,
  cancelJoinRequest,
  cancelStaffInvite,
  createStaffInvite,
  createTeamJoinRequest,
  declinePendingAssistantCoach,
  haveILeftGolfTeam,
  leaveGolfTeam,
  listOpenStaffInvites,
  listPendingAssistantCoaches,
  listTeamCoachingStaff,
  regenerateJoinCode,
  removeTeamCoach,
  setTeamCoachRole,
} from '@/app/golf/actions/teams';
import { updateTeamCoachHelmSettings } from '@/app/golf/actions/insights-coachhelm';
import { PHILOSOPHY_DEFAULTS } from '@/lib/coachhelm/constants';
import { tsToDb } from '@/lib/coachhelm/philosophy-map';
import { WEEKLY_TEAM_EMAIL_OFF } from '@/lib/coachhelm/weekly-team-email';
import { isNativeApp } from '@/lib/utils/capacitor';
import { fromUntyped } from '@/lib/supabase/untyped';
import { chEndSession, chSignOut } from '../../lib/sign-out';
import { HEAD_COACH_ONLY, parseHcp, type ChResult, type ChSettingsWrites, type ChStaffWrites } from './model';

/**
 * The live writes. Each keeps the table, columns and server action the
 * current Settings page uses, and returns `{success, error}` so every one
 * runs through useAction (toast, haptic, Sentry). Supabase errors are read,
 * never dropped.
 */

const res = <T = unknown,>(error: { message?: string } | null | undefined): ChResult<T> => (error ? { success: false, error: error.message || 'failed' } : { success: true });
/**
 * An UPDATE whose row a policy hides does not fail: it comes back with no error and no row. `count: 'exact'` tells
 * the two apart, so a refused save is a failure the person sees rather than a card that says "saved".
 */
const changed = <T = unknown,>(error: { message?: string } | null | undefined, count: number | null, what: string): ChResult<T> =>
  error ? res<T>(error) : count === 0 ? { success: false, error: `Nothing was saved. ${what} was not found, or you are not allowed to change it.` } : { success: true };
/** The team's name and school are the head coach's to change, so a save that changed no row says that. */
const headCoachChange = (error: { message?: string } | null | undefined, count: number | null): ChResult =>
  !error && count === 0 ? { success: false, error: HEAD_COACH_ONLY } : res(error);
/** The columns that differ from what the page showed: null when none do, all of them when what it showed isn't known. So two people
 * saving different fields both keep theirs (settings-44). */
const onlyChanged = <R extends Record<string, unknown>>(next: R, was: R | undefined): Partial<R> | null => {
  if (!was) return next;
  const cols = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== was[k])) as Partial<R>;
  return Object.keys(cols).length > 0 ? cols : null;
};
const num = (s: string) => (s.trim() === '' ? null : Number(s));

/**
 * The coaching staff, on the actions Fairway's Team page calls. They answer in their own shapes (`staff`, `pending`,
 * `token`); these give `{success, data, error}` like every other write here. Who may do what is the server's call.
 */
function staffWrites(ctx: { teamId: string | null }): ChStaffWrites {
  const noTeam = { success: false, error: 'You are not on a team yet.' } as const;
  return {
    async list() {
      if (!ctx.teamId) return noTeam;
      const r = await listTeamCoachingStaff(ctx.teamId);
      return r.success ? { success: true, data: r.staff ?? [] } : { success: false, error: r.error };
    },
    async pending() {
      if (!ctx.teamId) return noTeam;
      const r = await listPendingAssistantCoaches(ctx.teamId);
      return r.success ? { success: true, data: r.pending ?? [] } : { success: false, error: r.error };
    },
    async invite(role) {
      if (!ctx.teamId) return noTeam;
      const r = await createStaffInvite(ctx.teamId, role);
      if (!r.success || !r.token) return { success: false, error: r.error ?? 'Could not create an invitation.' };
      const hours = r.expiresAt ? Math.round((Date.parse(r.expiresAt) - Date.now()) / 3_600_000) : NaN;
      return { success: true, data: { token: r.token, code: r.code ?? null, role, hours: hours > 0 ? hours : null } };
    },
    approve: async (coachId) => (ctx.teamId ? approvePendingAssistantCoach(coachId, ctx.teamId) : noTeam),
    decline: async (coachId) => (ctx.teamId ? declinePendingAssistantCoach(coachId, ctx.teamId) : noTeam),
    async change(coachId, to) {
      if (!ctx.teamId) return noTeam;
      return to === 'remove' ? removeTeamCoach(coachId, ctx.teamId) : setTeamCoachRole(coachId, ctx.teamId, to === 'head' ? 'head_coach' : 'assistant_coach');
    },
    async openInvites() {
      if (!ctx.teamId) return noTeam;
      const r = await listOpenStaffInvites(ctx.teamId);
      if (!r.success) return { success: false, error: r.error };
      return { success: true, data: (r.invites ?? []).map((i) => ({ code: i.code, role: i.role, hoursLeft: Math.max(0, Math.floor((Date.parse(i.expiresAt) - Date.now()) / 3_600_000)) })) };
    },
    cancelInvite: async (code) => (ctx.teamId ? cancelStaffInvite(code, ctx.teamId) : noTeam),
  };
}

export function createLiveWrites(ctx: {
  role: 'coach' | 'player';
  userId: string;
  email: string | null;
  coachId: string | null;
  playerId: string | null;
  teamId: string | null;
  refresh: () => void;
}): ChSettingsWrites {
  const sb = createClient();
  /**
   * Whether the player's place is gone. The server answers: a player's own access hides a place a coach made inactive, so
   * from here it would look gone. An answer that doesn't arrive is never taken for having left.
   */
  const offTheTeam = async (): Promise<boolean> => {
    try {
      return await haveILeftGolfTeam(ctx.teamId!);
    } catch {
      return false;
    }
  };
  return {
    refresh: ctx.refresh,
    staff: staffWrites(ctx),

    async saveProfile(p) {
      const { error, count } =
        ctx.role === 'coach'
          ? await sb.from('golf_coaches').update({ full_name: p.fullName.trim(), avatar_url: p.avatarUrl, title: p.title.trim() || null }, { count: 'exact' }).eq('user_id', ctx.userId)
          : await sb.from('golf_players').update({ first_name: p.firstName.trim(), last_name: p.lastName.trim(), avatar_url: p.avatarUrl }, { count: 'exact' }).eq('user_id', ctx.userId);
      return changed(error, count, 'Your profile');
    },

    async uploadAvatar(file) {
      if (!file.type.startsWith('image/')) return { success: false, error: 'Choose an image file.' };
      // The avatars bucket caps uploads at 2 MB (JPEG, PNG, GIF, WebP).
      if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) return { success: false, error: 'Use a JPEG, PNG, GIF or WebP photo.' };
      if (file.size > 2 * 1024 * 1024) return { success: false, error: 'Photos must be under 2 MB.' };
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      // Same bucket and folder rule as the current avatar upload (storage RLS keys on the user folder).
      const path = `${ctx.userId}/avatar-${Date.now()}.${ext}`;
      const { data, error } = await sb.storage.from('avatars').upload(path, file, { cacheControl: '3600', upsert: true });
      if (error || !data) return res(error ?? { message: 'upload failed' });
      const { data: pub } = sb.storage.from('avatars').getPublicUrl(data.path);
      return { success: true, data: { url: pub.publicUrl } };
    },

    async changeEmail(email) {
      // The link is checked by Supabase, then lands on our own page, which says what happened on any device. The sign-in
      // callback can only finish in the browser that asked (settings-13).
      const { error } = await sb.auth.updateUser(
        { email: email.trim() },
        typeof window !== 'undefined' ? { emailRedirectTo: `${window.location.origin}/golf/confirm-email` } : undefined,
      );
      if (error && (error as { code?: string }).code === 'email_exists') return { success: false, error: 'That email is already on another GolfHelm account.' };
      if (error && (error as { code?: string }).code === 'over_email_send_rate_limit') return { success: false, error: 'A link went out a moment ago. Wait a minute, then try again.' };
      return res(error);
    },

    async changePassword(current, next) {
      if (!ctx.email) return { success: false, error: 'Your account has no email to confirm with.' };
      // Re-authenticate first, as the current page does.
      const check = await sb.auth.signInWithPassword({ email: ctx.email, password: current });
      if (check.error) {
        // Only a refused password is "incorrect": a throttle or a dropped connection says so, so nobody retries into a lockout.
        const status = (check.error as { status?: number }).status;
        const code = (check.error as { code?: string }).code;
        if (status === 429 || code === 'over_request_rate_limit') return { success: false, error: 'Too many tries just now. Wait a few minutes, then try again.' };
        const said = (check.error as { message?: string }).message ?? '';
        if (code === 'invalid_credentials' || status === 400 || /invalid login credentials/i.test(said)) return { success: false, error: 'Your current password is incorrect.' };
        return { success: false, error: 'We couldn’t check your current password just now. Nothing was changed. Try again.' };
      }
      const { error } = await sb.auth.updateUser({ password: next });
      if (error && (error as { code?: string }).code === 'same_password') return { success: false, error: 'Choose a password you don’t already use.' };
      if (error && (error as { code?: string }).code === 'weak_password') return { success: false, error: 'Choose a stronger password. That one is too common or has appeared in a data breach.' };
      return res(error);
    },

    setDelivery: (key, value) => updateNotificationPreferences({ [key]: value }),

    async setDigest(on) {
      if (!ctx.coachId) return { success: false, error: 'No coach profile' };
      return saveCoachingPhilosophy(ctx.coachId, { email_digest_enabled: on });
    },

    setRoutingCell: (c, channel, on) => setCategoryChannel(c, channel, on),
    setRoutingAll: (prefs) => setAllChannels(prefs),
    setRoutingQuiet: (on) => setQuietMode(on),

    async saveScoring(s, was) {
      const row = (x: typeof s) => ({ default_tees: x.defaultTees, timezone: x.timezone });
      const cols = onlyChanged(row(s), was && row(was));
      if (!cols) return { success: true };
      const { error } = await sb.from('golf_team_settings').upsert({ team_id: ctx.teamId!, ...cols, updated_at: new Date().toISOString() }, { onConflict: 'team_id' });
      return res(error);
    },

    async changeTimezone(timezone) {
      // Not in the generated types until 20261223234500 is applied. Until then the function isn't there, and nothing is saved.
      const call = sb as unknown as { rpc: (name: string, args: { p_team_id: string; p_timezone: string }) => PromiseLike<{ error: { message?: string; code?: string } | null }> };
      const { error } = await call.rpc('golf_team_change_timezone', { p_team_id: ctx.teamId!, p_timezone: timezone });
      if (error?.code === 'PGRST202' || error?.code === '42883') return { success: false, error: 'Keeping the clock times isn’t ready yet. Nothing was changed.' };
      if (error?.code === '42501') return { success: false, error: 'Only this team’s coaches can change its timezone.' };
      return res(error);
    },

    async comingEvents() {
      const { data, count, error } = await sb
        .from('golf_events')
        .select('start_time', { count: 'exact' })
        .eq('team_id', ctx.teamId!)
        .is('cancelled_at', null)
        // A class is saved in the player's own timezone, so the team's never moves it.
        .neq('event_type', 'class')
        .or('all_day.is.null,all_day.eq.false')
        .gt('start_time', new Date().toISOString())
        .order('start_time')
        .limit(1);
      return error || count === null ? { success: false, error: error?.message || 'The coming events did not load.' } : { success: true, data: { count, next: data?.[0]?.start_time ?? null } };
    },

    async saveReminders(r, was) {
      const row = (x: typeof r) => ({ event_reminders_enabled: x.enabled, event_reminder_early_hours: x.earlyHours, event_reminder_late_minutes: x.lateMinutes });
      const cols = onlyChanged(row(r), was && row(was));
      if (!cols) return { success: true };
      const { error } = await sb.from('golf_team_settings').upsert({ team_id: ctx.teamId!, ...cols, updated_at: new Date().toISOString() }, { onConflict: 'team_id' });
      return res(error);
    },

    async saveTeam(t, was) {
      const at = new Date().toISOString();
      if (t.org && !t.org.name.trim()) return { success: false, error: 'The school needs a name.' };
      // Blank clears the field (the current page couldn't clear one once set).
      const blank = (v: string) => (v.trim() === '' ? null : v.trim());
      const orgRow = (o: NonNullable<typeof t.org>) => ({ name: o.name.trim(), location_city: blank(o.city), location_state: blank(o.state), division: blank(o.division), conference: blank(o.conference) });
      const teamRow = (x: typeof t) => ({ name: x.name.trim(), season: x.season.trim() || null });
      const org = t.org && onlyChanged(orgRow(t.org), was?.org ? orgRow(was.org) : undefined);
      const team = onlyChanged(teamRow(t), was && teamRow(was));
      if (t.org && org) {
        const { error, count } = await sb.from('organizations').update({ ...org, updated_at: at }, { count: 'exact' }).eq('id', t.org.id);
        const school = headCoachChange(error, count);
        if (!school.success) return school;
      }
      if (!team) return { success: true };
      const { error, count } = await sb.from('golf_teams').update({ ...team, updated_at: at }, { count: 'exact' }).eq('id', t.id);
      const name = headCoachChange(error, count);
      // The school is its own save and already kept: say which half is left, never that nothing was saved (settings-43).
      return name.success || !org ? name : { success: false, error: 'Your school details were saved, but the team name wasn’t. Try again.' };
    },

    regenerateCode: () => regenerateJoinCode(ctx.teamId!),

    async saveGolf(d) {
      const { error, count } = await sb
        .from('golf_players')
        .update(
          {
            // Plus handicaps ("+1.2") are stored negative (model parseHcp).
            handicap: parseHcp(d.handicap),
            handicap_index: parseHcp(d.handicapIndex),
            graduation_year: num(d.graduationYear),
            hometown: d.hometown.trim() || null,
            state: d.state.trim().toUpperCase() || null,
            phone: d.phone.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { count: 'exact' },
        )
        .eq('id', ctx.playerId!);
      return changed(error, count, 'Your golf profile');
    },

    async leaveTeam() {
      try {
        const r = await leaveGolfTeam(ctx.teamId!);
        return { success: r.success, error: r.error, openRoundId: r.data?.roundId ?? undefined };
      } catch (lost) {
        // The answer never arrived, which says nothing about whether they left. The team does.
        if (await offTheTeam()) return { success: true };
        throw lost;
      }
    },

    requestJoin: (code, message) => createTeamJoinRequest(code.trim().toUpperCase(), ctx.playerId!, message.trim() || undefined),
    cancelRequest: (id) => cancelJoinRequest(id),

    async setCoachHelmCoach(patch) {
      const cols: { enabled?: boolean } = {};
      if (patch.enabled !== undefined) cols.enabled = patch.enabled;
      const { data, error } = await sb.from('golf_coachhelm_settings').update(cols).eq('coach_id', ctx.coachId!).select('id');
      if (error) return res(error);
      if (data && data.length) return { success: true };
      const ins = await sb.from('golf_coachhelm_settings').insert({ coach_id: ctx.coachId!, enabled: true, auto_insights: true, weekly_summary: true, trend_alerts: true, ...cols });
      return res(ins.error);
    },

    setCoachHelmTeam: (enabled) => updateTeamCoachHelmSettings(ctx.teamId!, { enabled }),

    async savePhilosophy(id, patch) {
      const cols = tsToDb(patch);
      if (id) {
        const { error, count } = await fromUntyped(sb, 'golf_coach_philosophy').update(cols, { count: 'exact' }).eq('id', id);
        const done = changed<{ id: string }>(error, count, 'Your coaching settings');
        if (!done.success) return done;
        await revalidateCoachingPhilosophyPaths();
        return { success: true, data: { id } };
      }
      // First save: create the row with the app's priority defaults, then the change.
      const { data, error } = await fromUntyped(sb, 'golf_coach_philosophy')
        .insert({
          coach_id: ctx.coachId!,
          priority_ball_striking: PHILOSOPHY_DEFAULTS.priorityBallStriking,
          priority_short_game: PHILOSOPHY_DEFAULTS.priorityShortGame,
          priority_putting: PHILOSOPHY_DEFAULTS.priorityPutting,
          priority_course_management: PHILOSOPHY_DEFAULTS.priorityCourseManagement,
          priority_mental_game: PHILOSOPHY_DEFAULTS.priorityMentalGame,
          ...WEEKLY_TEAM_EMAIL_OFF,
          ...cols,
        })
        .select('id')
        .single();
      if (error || !data) return res(error ?? { message: 'insert failed' });
      await revalidateCoachingPhilosophyPaths();
      return { success: true, data: { id: data.id } };
    },

    async deleteAccount(anyway = false) {
      const r = await fetch(anyway ? '/api/account/delete?anyway=1' : '/api/account/delete', { method: 'DELETE' });
      // A body that is not JSON (a proxy's error page): the status goes into the error the toast shows.
      const body = (await r.json().catch(() => ({}))) as { success?: boolean; error?: string; soleCoachOf?: SoleCoachTeam[] };
      // Nothing was removed yet: they are the only coach, and are asked about it (hooks.ts, useDeleteAccount).
      if (r.status === 409 && body.soleCoachOf?.length) return { success: true, soleCoachOf: body.soleCoachOf };
      return r.ok && body.success ? { success: true } : { success: false, error: body.error || `Delete failed (${r.status})` };
    },

    async cleanupAfterDelete() {
      // The account is gone server-side; clear this device too before leaving.
      await chEndSession('settings.session');
      window.location.assign(afterDeleteHref());
    },

    // The same sign-out as the phone's More sheet (lib/sign-out.ts).
    signOut: chSignOut,
  };
}

export function afterDeleteHref(): string {
  return isNativeApp() ? '/golf/login' : '/';
}
