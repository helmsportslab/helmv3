'use client';

import { validateAccessCode } from '@/app/golf/actions/access-code';
import { signupAction } from '@/app/golf/actions/auth';
import { completeCoachOnboarding, completePlayerOnboarding } from '@/app/golf/actions/onboarding';
import { createTeamJoinRequest } from '@/app/golf/actions/teams';
import { submitDemoRequest } from '@/app/actions/demo-request';
import { DemoAuthProbeTimeoutError, raceWithTimeout } from '@/lib/demo/gate-probe';
import { shrinkPhoto } from '@/lib/storage/shrink-photo';
import { createClient } from '@/lib/supabase/client';
import { chReport } from '../../lib/track';
import { deviceTeamZone, REQUEST_INTEREST, requestMessage, type CodeKind, type ProgramDetails, type RequestDetails } from './logic';
import { AUTH_FAILURE_COPY } from '../../ui/auth-copy';

/**
 * Every server call sign-up makes. These are today's actions, called the way
 * today's sign-up calls them, so the new screens change presentation and
 * nothing the server decides: the gate cookie, the rate limits, the roster and
 * staff namespaces, the join, the age of the account.
 */

const offlineLike = (e: unknown) => /fetch|network|load failed/i.test(e instanceof Error ? e.message : String(e));

export type CodeCheck = { kind: 'ok'; code: CodeKind; teamName: string | null } | { kind: 'bad' } | { kind: 'net' };

/** Past the server's own limit on the check (8 s), for a request that never comes back at all. */
const CODE_ANSWER_MS = 12_000;

/**
 * The gate. A throttled caller reads as "no match" on purpose (the server never
 * says which namespace a code belongs to when it refuses), so the design's
 * "Too many attempts" state cannot be told apart and is not drawn (Q-99).
 * The global access code opens no path here: head coaches are created by the
 * owner (Q-96), so only a roster or staff code goes on.
 */
export async function checkCode(code: string): Promise<CodeCheck> {
  try {
    const r = await raceWithTimeout(validateAccessCode(code), CODE_ANSWER_MS);
    if (r.scope === 'roster') return { kind: 'ok', code: 'roster', teamName: r.teamName };
    if (r.scope === 'staff') return { kind: 'ok', code: 'staff', teamName: null };
    // The server could not look the code up: that is not a wrong code.
    if (r.scope === 'unchecked') return { kind: 'net' };
    return { kind: 'bad' };
  } catch (e) {
    if (!offlineLike(e) && !(e instanceof DemoAuthProbeTimeoutError)) chReport(e, { surface: 'onboard.code', severity: 'medium' });
    return { kind: 'net' };
  }
}

export type AccountResult = { ok: true; redirectTo: string; staffJoined: boolean } | { ok: false; error: string };

/**
 * Creates the account. The role is the code's: a roster code signs up a player,
 * a staff code an assistant (the role inside the staff token wins; 'coach' here
 * only keeps the player-only checks off). The team is never sent: the server
 * reads it from the gate cookie.
 */
export async function createAccount(input: { kind: CodeKind; email: string; password: string; first: string; last: string }): Promise<AccountResult> {
  try {
    const r = await signupAction(input.email.trim(), input.password, input.kind === 'staff' ? 'coach' : 'player', input.first.trim(), input.last.trim());
    if (!r.success) return { ok: false, error: r.error || 'Signup failed' };
    const redirectTo = r.redirectTo || (input.kind === 'staff' ? '/golf/dashboard' : '/golf/player');
    // A staff code that could not be redeemed still makes the account and sends it elsewhere; only the dashboard means staff access.
    return { ok: true, redirectTo, staffJoined: input.kind === 'staff' && redirectTo === '/golf/dashboard' };
  } catch (e) {
    if (!offlineLike(e)) chReport(e, { surface: 'onboard.account', severity: 'high' });
    return { ok: false, error: e instanceof Error ? e.message : 'Signup failed' };
  }
}

export interface ProfileInput {
  first: string;
  last: string;
  grad: number | null;
  hcp: number | null;
  city: string;
  state: string;
  avatarUrl: string | null;
}

export type ProfileResult = { ok: true; joinedTeam: boolean | null; joinError?: string | null } | { ok: false; error: string };

/** Finishes a player: the same action and fields as today's /golf/player, with the join code the link or gate carried. */
export async function finishPlayer(p: ProfileInput, joinCode: string | null): Promise<ProfileResult> {
  try {
    const r = await completePlayerOnboarding(
      {
        firstName: p.first.trim(),
        lastName: p.last.trim(),
        ...(p.grad != null ? { gradYear: p.grad } : {}),
        // "I don't have one yet" sends nothing, so a handicap is never stored as 0.
        ...(p.hcp != null ? { handicap: p.hcp } : {}),
        ...(p.city.trim() ? { hometown: p.city.trim() } : {}),
        ...(p.state ? { state: p.state } : {}),
        ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
      },
      joinCode ?? undefined,
    );
    if (!r.success) return { ok: false, error: ('error' in r && r.error) || AUTH_FAILURE_COPY.profile };
    const joinedTeam = joinCode ? ('joinedTeam' in r ? r.joinedTeam === true : false) : null;
    return { ok: true, joinedTeam, joinError: joinedTeam === false && 'joinError' in r ? (r.joinError ?? null) : null };
  } catch (e) {
    if (!offlineLike(e)) chReport(e, { surface: 'onboard.profile', severity: 'high' });
    return { ok: false, error: AUTH_FAILURE_COPY.network };
  }
}

const PHOTO_FAILED = 'That photo didn’t upload. Try again, or skip it for now.';
/** Long enough to open and send a photo on a slow phone; past it the person gets their buttons back. */
const PHOTO_ANSWER_MS = 60_000;

type PhotoAnswer = { ok: true; url: string } | { ok: false; error: string };

/** Uploads a photo to the avatars bucket in the player's own folder, as today's avatar upload does, made to fit first (I-6). */
export async function uploadPhoto(chosen: File): Promise<PhotoAnswer> {
  try {
    return await raceWithTimeout(sendPhoto(chosen), PHOTO_ANSWER_MS);
  } catch (e) {
    if (!offlineLike(e)) chReport(e, { surface: 'onboard.photo', severity: 'medium' });
    return { ok: false, error: e instanceof DemoAuthProbeTimeoutError ? PHOTO_FAILED : AUTH_FAILURE_COPY.network };
  }
}

async function sendPhoto(chosen: File): Promise<PhotoAnswer> {
  const supabase = createClient();
  const { data: s, error: se } = await supabase.auth.getSession();
  if (se) {
    chReport(se, { surface: 'onboard.photo', action: 'session', severity: 'low' });
    return { ok: false, error: 'Couldn’t check your session just now. Try again.' };
  }
  const uid = s.session?.user?.id;
  if (!uid) return { ok: false, error: 'Your session has expired. Sign in again to add a photo.' };
  const file = await shrinkPhoto(chosen);
  // Not reported: a file that is not a picture is an ordinary mistake, and the page says so.
  if (!file) return { ok: false, error: 'We couldn’t open that photo. Choose a JPG, PNG or WebP image.' };
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const { data, error } = await supabase.storage.from('avatars').upload(`${uid}/avatar-${Date.now()}.${ext}`, file, { cacheControl: '3600', upsert: true });
  if (error || !data) {
    chReport(error ?? new Error('avatar upload returned no path'), { surface: 'onboard.photo', action: 'upload', severity: 'medium' });
    return { ok: false, error: PHOTO_FAILED };
  }
  return { ok: true, url: supabase.storage.from('avatars').getPublicUrl(data.path).data.publicUrl };
}

/**
 * A finished player with no team asks to join one by its code: the same server step as Settings, so the coach answers it
 * on the roster and nothing here puts anyone on a team.
 */
export async function askToJoin(code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const failed = 'Your request didn’t send. Your code is still here. Try again.';
  try {
    const supabase = createClient();
    const { data: s, error: se } = await supabase.auth.getSession();
    if (se) throw se;
    const uid = s.session?.user?.id;
    if (!uid) return { ok: false, error: 'Your session has expired. Sign in again to send your request.' };
    const { data: me, error } = await supabase.from('golf_players').select('id').eq('user_id', uid).maybeSingle();
    if (error || !me) throw error ?? new Error('no player for this account');
    const r = await createTeamJoinRequest(code, me.id);
    return r.success ? { ok: true } : { ok: false, error: r.error || failed };
  } catch (e) {
    if (!offlineLike(e)) chReport(e, { surface: 'onboard.join', severity: 'medium' });
    return { ok: false, error: failed };
  }
}

/** Request access reaches the owner's inbound list (admin CRM), the same table the landing page's form writes. */
export async function sendRequest(d: RequestDetails): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await submitDemoRequest(d.email.trim(), {
      name: `${d.first.trim()} ${d.last.trim()}`.trim(),
      school: d.school.trim(),
      message: requestMessage(d),
      source: 'signup',
      ...(d.who ? { interestType: REQUEST_INTEREST[d.who] } : {}),
    });
    return r.success ? { ok: true } : { ok: false, error: r.error || 'Your request didn’t send. Try again.' };
  } catch (e) {
    if (!offlineLike(e)) chReport(e, { surface: 'onboard.request', severity: 'medium' });
    return { ok: false, error: 'Your request didn’t send. Your details are still here. Try again.' };
  }
}

export type CoachResult = { ok: true; joinCode: string | null } | { ok: false; error: string; href?: string };

/** Where a refused program setup sends the coach instead: only the two places the server names for this, never anything else. */
const COACH_REFUSAL_HREF = new Set(['/golf/dashboard', '/golf/coach/pending']);

/**
 * Makes a new head coach's program: the same action and fields as today's /golf/coach (organization, team, then the
 * coach on it, rolled back together if any step fails). It answers with the team's join code, which the last screen
 * hands to the coach to share.
 */
export async function finishCoach(p: ProgramDetails, name: string, title: string, avatarUrl: string | null): Promise<CoachResult> {
  try {
    const r = await completeCoachOnboarding({
      orgName: p.org.trim(),
      division: p.division || undefined,
      conference: p.conference.trim() || undefined,
      city: p.city.trim() || undefined,
      state: p.state || undefined,
      teamName: p.team.trim() || undefined,
      gender: p.gender,
      timezone: p.timezone || deviceTeamZone(),
      fullName: name.trim(),
      title: title.trim() || undefined,
      avatarUrl: avatarUrl || undefined,
    });
    if (!r.success) {
      const to = 'redirectTo' in r && typeof r.redirectTo === 'string' && COACH_REFUSAL_HREF.has(r.redirectTo) ? r.redirectTo : undefined;
      return { ok: false, error: ('error' in r && r.error) || 'Couldn’t finish setting up your program. What you entered is kept. Try again.', ...(to ? { href: to } : {}) };
    }
    return { ok: true, joinCode: ('data' in r && r.data?.joinCode) || null };
  } catch (e) {
    if (!offlineLike(e)) chReport(e, { surface: 'onboard.coach', severity: 'high' });
    return { ok: false, error: offlineLike(e) ? AUTH_FAILURE_COPY.network : 'Couldn’t finish setting up your program. What you entered is kept. Try again.' };
  }
}
