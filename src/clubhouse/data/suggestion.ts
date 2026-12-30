'use server';

import { createClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { getActivePlayerTeamMembership, readTeamForRequest, resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { sendOpsAlert } from '@/lib/admin/digest/transport';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import {
  buildSuggestionEmail,
  SUGGESTION_MAX,
  SUGGESTION_RATE,
  suggestionPlace,
  suggestionText,
  type SuggestionInput,
  type SuggestionResult,
} from '../lib/suggestion';

/**
 * Send a suggestion (CH-1913): what a coach or player thinks would make Clubhouse better, emailed to the owners with who
 * sent it (owner, 2026-12-01: "it'll go to our email and detail who sent it"). No table: email only.
 *
 * Who sent it is read here, from the session, never from the browser: the name, role, team, account email and user id.
 * The browser sends only the words and where it was (page, route key, platform), each checked against a short pattern.
 *
 * The mail goes through the owner-only ops transport (`OPS_DIGEST_RESEND_API_KEY` to `OPS_DIGEST_TO`,
 * src/lib/admin/digest/transport.ts), with Reply-To the sender's account email so the owner can just reply. It is mail
 * TO the owners, not to a customer, so the customer-email kill switch (`gateCustomerEmail`, outbound-gate.ts) does not
 * apply (memory/features/email_outbound.md, "Stays ON"). `HELM_REPLY_TO` (lib/email/reply-to.ts) points the other way,
 * at the owners' inbox, so it is not used here.
 *
 * Players may be minors. The owner asked for the sender's details in the email, so they are in it; nothing else carries
 * them. The logs below name a reason and the role only, never the words or an email address, and the wrapper never logs
 * a returned failure (`observeSoftFailures: false`) or a throw (nothing here throws: every way it fails is a result).
 */

const PLACE = 'clubhouse.suggestion';

async function log(reason: string, role: string | null): Promise<void> {
  try {
    await logServerError(`[${PLACE}] suggestion not sent: ${reason}`, {
      action: PLACE,
      featureArea: 'feedback',
      source: 'server_action',
      title: `Suggestion not sent (${role ?? 'unknown role'})`,
    });
  } catch {
    // Logging never decides the answer.
  }
}

/** The team the shell shows them: the coach's active team, the player's active membership. Null when it can't be read. */
async function teamNameFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  role: 'coach' | 'player',
  coach: { id: string; organization_id: string | null } | null,
  player: { id: string } | null,
): Promise<string | null> {
  try {
    if (role === 'coach' && coach) {
      const team = await resolveCoachActiveTeamForRequest(coach.organization_id ?? null, coach.id);
      if (team.status !== 'ok') return null;
      const { data, error } = await readTeamForRequest(supabase, team.teamId);
      // A read that failed says "No team" rather than lose the suggestion.
      if (error) return null;
      return (data as { name?: string } | null)?.name ?? null;
    }
    if (role === 'player' && player) {
      const { data, error } = await getActivePlayerTeamMembership(player.id);
      if (error) return null;
      return (data as { golf_teams?: { name?: string } | null } | null)?.golf_teams?.name ?? null;
    }
  } catch {
    // A team that can't be read is not a reason to lose the suggestion: it says "No team".
  }
  return null;
}

function releaseLabel(): string | null {
  const r = process.env.NEXT_PUBLIC_SENTRY_RELEASE ?? '';
  return /^[\w.-]{1,64}$/.test(r) ? r : null;
}

function envLabel(): string | null {
  const vercelEnv = process.env.VERCEL_ENV ?? null;
  if (vercelEnv === 'production') return null;
  return vercelEnv ?? process.env.NODE_ENV ?? 'development';
}

async function sendSuggestionImpl(input: SuggestionInput): Promise<SuggestionResult> {
  let role: 'coach' | 'player' | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, reason: 'signed-out' };

    const text = suggestionText(input?.text);
    if (!text) return { ok: false, reason: 'empty' };
    if (text.length > SUGGESTION_MAX) return { ok: false, reason: 'too-long' };

    const [coachRes, playerRes] = await Promise.all([
      supabase.from('golf_coaches').select('id, full_name, organization_id, onboarding_completed').eq('user_id', user.id).maybeSingle(),
      supabase.from('golf_players').select('id, first_name, last_name, onboarding_completed').eq('user_id', user.id).maybeSingle(),
    ]);
    // A profile read that failed is not "no profile": the sheet says it didn't send, and the reason is logged.
    if (coachRes.error || playerRes.error) {
      await log('profile-read-failed', null);
      return { ok: false, reason: 'unavailable' };
    }
    const coach = coachRes.data as { id: string; full_name: string | null; organization_id: string | null; onboarding_completed: boolean | null } | null;
    const player = playerRes.data as { id: string; first_name: string | null; last_name: string | null; onboarding_completed: boolean | null } | null;
    role = pickGolfDashboardRole({ coach, player });
    // Clubhouse only: an account with no golf coach or player profile has no sheet to send from.
    if (!role) return { ok: false, reason: 'signed-out' };

    const limit = await checkRateLimit(`clubhouse-suggestion:${user.id}`, SUGGESTION_RATE);
    if (!limit.allowed) return { ok: false, reason: 'rate-limited' };

    const name =
      role === 'coach'
        ? coach?.full_name?.trim() || 'Coach'
        : [player?.first_name, player?.last_name].filter((p) => p && p.trim()).join(' ').trim() || 'Player';
    const teamName = await teamNameFor(supabase, role, coach, player);
    const place = suggestionPlace(input ?? {});
    const email = typeof user.email === 'string' && /^[^\s@]+@[^\s@]+$/.test(user.email) ? user.email : null;

    const mail = buildSuggestionEmail({
      text,
      name,
      role,
      teamName,
      email,
      userId: user.id,
      page: place.page,
      route: place.route,
      platform: place.platform,
      release: releaseLabel(),
      at: new Date(),
      envLabel: envLabel(),
    });
    const sent = await sendOpsAlert({ ...mail, ...(email ? { replyTo: email } : {}) });
    if (!sent.sent) {
      // A reason code only: the transport's own codes, or a generic one for Resend's message (which can quote an address).
      const reason = sent.skipped ? (sent.reason ?? 'skipped') : 'resend-refused';
      await log(reason, role);
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: true };
  } catch (err) {
    await log(`threw ${err instanceof Error ? err.name : 'unknown'}`, role);
    return { ok: false, reason: 'unavailable' };
  }
}

const observedSendSuggestion = withAdminObserved(
  'clubhouse.sendSuggestion',
  { sport: 'golf', featureArea: 'feedback', observeSoftFailures: false },
  sendSuggestionImpl,
);

/** Emails the owners one suggestion. Never throws: every failure is `{ ok: false, reason }`. */
export async function sendSuggestion(input: SuggestionInput): Promise<SuggestionResult> {
  return observedSendSuggestion(input);
}
