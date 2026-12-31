'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { resolveClientIp } from '@/lib/security/client-ip';
import {
  checkRateLimit,
  resetRateLimit,
  RATE_LIMITS,
  formatTimeRemaining,
} from '@/lib/auth/rate-limit';
import {
  recordFailedLogin,
  checkAccountLockout,
  resetLoginAttempts,
  formatLockoutMessage,
} from '@/lib/auth/account-lockout';
import { validatePassword } from '@/lib/auth/password-validation';
import { grantCoachRole } from '@/lib/auth/grant-coach-role';
import { logSignup, logLogin, logSecurityEvent } from '@/lib/admin-logger';
import { logServerError } from '@/lib/server-error-logger';
import { getAppBaseUrl } from '@/lib/app-base-url';
import { passwordResetMailReady, sendPasswordResetEmail } from '@/lib/auth/send-password-reset';
import { scheduleBridgeWrite, withBoundedTimeout } from '@/lib/admin/schedule-bridge-write';
import { DEMO_ENTER_EVENT } from '@/lib/demo/config';
import { isDemoCoachEmail } from '@/lib/demo/config.server';
import { captureServer } from '@/lib/analytics/posthog-server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { isSuperAdminUserId } from '@/lib/admin/super-admin-shared';
import { resolveAdminPostLoginPath } from '@/lib/golf/admin-redirect';
import { resetSessionIdleMarker } from '@/lib/auth/session-idle-server';
import { verifyStaffInvite } from '@/lib/golf/staff-invite';
import { createAdminClient } from '@/lib/supabase/admin';
import { redeemStaffInvite } from '@/app/golf/actions/teams';
import { resolveStaffInviteCode } from '@/lib/golf/staff-invite-lookup';
import { signInWithPasswordResilient } from '@/lib/auth/resilient-get-user';
import { describeError } from '@/lib/utils/describe-error';
import { verifySignupGate } from '@/lib/golf/signup-gate';
import { resolveGolfCoachEntry } from '@/lib/golf/coach-entry-path';
import { declaredGolfRole } from '@/lib/auth/golf-dashboard-role';
import { recordLoginOutcome } from '@/lib/observability/golf-login-outcome';
import { observeAuthResult } from '@/lib/observability/supabase/observe-auth';

export type LoginResult = {
  success: boolean;
  error?: string;
  redirectTo?: string;
};

// Demo account email — configure via DEMO_ACCOUNT_EMAIL env var.
// Never hardcode credentials; the value is checked server-side only.
const DEMO_ACCOUNT_EMAIL =
  (process.env.DEMO_ACCOUNT_EMAIL ?? 'demo@golfhelmdemo.com').toLowerCase().trim();

// Per-(ip, email) password-reset limit — separate from RATE_LIMITS.PASSWORD_RESET
// (which stays a stricter per-email-only bucket shared with baseball's auth
// action). Sized with the same NAT headroom as RATE_LIMITS.DEMO_GATE in
// lib/auth/rate-limit.ts: several teammates behind one campus egress IP must
// each get their own budget, not share a single global counter.
const PASSWORD_RESET_IP_LIMIT = {
  maxAttempts: 10,
  windowMs: 60 * 60 * 1000,
  blockDurationMs: 60 * 60 * 1000,
};

// Sign-ins from one network: every attempt counts, successes too, so it is sized for a whole team signing in on one
// campus IP at practice (the per-email limit and the lockout guard each account; this only stops a flood).
const LOGIN_IP_LIMIT = {
  maxAttempts: 60,
  windowMs: 60 * 1000,
  blockDurationMs: 5 * 60 * 1000,
};

/** A sign-in refused for the password itself (GoTrue's invalid_credentials), the only failure that counts toward lockout. */
function isRefusedPassword(error: unknown): boolean {
  const e = error as { code?: string; status?: number; message?: string } | null;
  if (!e) return false;
  if (e.code === 'invalid_credentials') return true;
  // Older GoTrue answers carry no code: a 400 whose message says the credentials were wrong.
  return !e.code && e.status === 400 && /invalid login credentials/i.test(e.message ?? '');
}

// Every reset from one network, whatever address it names: bounds how many different inboxes one caller can send reset
// mail to through our domain. Sized for a whole team behind one campus IP (a team forgetting together is rare; 30 an
// hour is far above it).
const PASSWORD_RESET_IP_ALL_LIMIT = {
  maxAttempts: 30,
  windowMs: 60 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
};

// One address's own budget. Kept short-blocking: a stranger who requests resets for someone's address can only hold
// their own resets back for a quarter of an hour, not the full hour RATE_LIMITS.PASSWORD_RESET (shared with Baseball)
// would block for.
const PASSWORD_RESET_EMAIL_LIMIT = {
  maxAttempts: 5,
  windowMs: 60 * 60 * 1000,
  blockDurationMs: 15 * 60 * 1000,
};

/**
 * Sanitize a demo ref param: trim, cap at 80 chars, strip control characters.
 */
function sanitizeRef(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 80);
  return cleaned || undefined;
}

/**
 * Golf-specific login with rate limiting and account lockout protection
 *
 * Calls `recordLoginOutcome` (src/lib/observability/golf-login-outcome.ts —
 * `helm.auth.*` + one `helmLog` line) at each of this function's EXISTING
 * return branches below, no new branches added and no control flow changed
 * at any call site. That helper lives in its own module rather than here
 * because this file opens with `'use server'`, under which every export
 * must be an async Server Action — see that module's header for what
 * exporting a synchronous helper from here broke.
 */
async function loginActionImpl(
  email: string,
  password: string,
  ref?: string
): Promise<LoginResult> {
  const normalizedEmail = email.toLowerCase().trim();

  const headersList = await headers();
  const ip = resolveClientIp(headersList);
  const userAgent = headersList.get('user-agent') || 'unknown';
  const country = headersList.get('x-vercel-ip-country') ?? undefined;
  const city = headersList.get('x-vercel-ip-city') ?? undefined;

  // The lockout and the email's rate limit go out together (owner, 2026-10-16: the sign-in "stalls for a second"
  // before anything moves). Counting the email while its account is locked only touches that one address. The IP's
  // limit is counted after both pass, as before: on a shared network (school wifi) one person retrying a locked or
  // limited account must not use up everyone else's allowance.
  const [lockoutStatus, emailRateLimit] = await Promise.all([
    checkAccountLockout(normalizedEmail),
    checkRateLimit(`login:email:${normalizedEmail}`, RATE_LIMITS.LOGIN),
  ]);
  if (lockoutStatus.locked && lockoutStatus.lockedUntil) {
    // Security: Account is locked due to too many failed attempts
    recordLoginOutcome('account_locked');
    return {
      success: false,
      error: formatLockoutMessage(lockoutStatus.lockedUntil),
    };
  }

  if (!emailRateLimit.allowed) {
    const remaining = formatTimeRemaining(emailRateLimit.resetAt - Date.now());
    recordLoginOutcome('rate_limited_email');
    return {
      success: false,
      error: `Too many login attempts. Please try again in ${remaining}.`,
    };
  }

  const ipRateLimit = await checkRateLimit(`login:ip:${ip}`, LOGIN_IP_LIMIT);

  if (!ipRateLimit.allowed) {
    const remaining = formatTimeRemaining(ipRateLimit.resetAt - Date.now());
    recordLoginOutcome('rate_limited_ip');
    return {
      success: false,
      error: `Too many login attempts from this location. Please try again in ${remaining}.`,
    };
  }

  // Attempt login
  const supabase = await createClient();

  const { data, error } = await signInWithPasswordResilient(supabase, {
    email: normalizedEmail,
    password,
  });

  if (error) {
    // Additive to `recordLoginOutcome` below, not a replacement: that helper
    // records the PRODUCT outcome (locked / invalid / rate-limited), this
    // records the SUPABASE AUTH failure behind it. A wrong password
    // (`invalid_credentials`) classifies EXPECTED and stays silent; a 429, a
    // GoTrue 5xx, or the resilient helper's own timeout sentinel does not.
    observeAuthResult({
      error,
      feature: 'golf_auth',
      action: 'golf.login',
      operation: 'sign_in',
      sport: 'golf',
    });
  }

  // Only a refused password is a failed attempt. An unconfirmed email, GoTrue's own throttle, a 5xx or the resilient
  // helper's timeout say what happened and count nothing toward the lockout: a coach with the right password must not
  // be told it is wrong (and locked out after retrying) because the auth server blinked.
  if (error && !isRefusedPassword(error)) {
    const code = (error as { code?: string }).code;
    const status = (error as { status?: number }).status;
    // The form's own words for this (getErrorMessage maps "email not confirmed").
    if (code === 'email_not_confirmed') {
      recordLoginOutcome('email_not_confirmed');
      return { success: false, error: 'Email not confirmed' };
    }
    if (status === 429 || code === 'over_request_rate_limit') {
      recordLoginOutcome('rate_limited_auth');
      return { success: false, error: 'Too many requests' };
    }
    // An outage (5xx, no status: the resilient helper's timeout) reads as one; any other refusal (a banned account, a
    // malformed request) is not a connection problem and says only that sign in did not go through.
    if (!status || status >= 500) {
      recordLoginOutcome('auth_unavailable');
      return { success: false, error: 'Network error: sign-in could not be reached' };
    }
    recordLoginOutcome('auth_refused');
    return { success: false, error: 'We couldn’t sign you in. Please try again.' };
  }

  if (error || !data.user) {
    const lockoutResult = await recordFailedLogin(normalizedEmail, ip, userAgent);

    // Log failed login attempt (fire-and-forget)
    logSecurityEvent(
      `Failed login attempt: ${normalizedEmail}`,
      lockoutResult.locked ? 'warning' : 'info',
      { email: normalizedEmail, ip, remainingAttempts: lockoutResult.remainingAttempts }
    ).catch(() => {});

    // Security: Failed login attempt recorded
    if (lockoutResult.locked && lockoutResult.lockedUntil) {
      recordLoginOutcome('account_locked');
      return {
        success: false,
        error: formatLockoutMessage(lockoutResult.lockedUntil),
      };
    }

    const attemptsWarning =
      lockoutResult.remainingAttempts <= 3 && lockoutResult.remainingAttempts > 0
        ? ` (${lockoutResult.remainingAttempts} attempts remaining)`
        : '';

    recordLoginOutcome('invalid_credentials');
    return {
      success: false,
      error: `Invalid email or password${attemptsWarning}`,
    };
  }

  // Replace any stale marker from the previous session in the same response
  // that sets the fresh Supabase auth cookies. Otherwise middleware sees the
  // valid new user plus stale activity and immediately signs them out again.
  await resetSessionIdleMarker();

  // Successful login - reset tracking. Best-effort: resetting the failed-
  // attempt counter must never break a successful login. resetLoginAttempts
  // uses the service-role admin client, which throws when SUPABASE_SERVICE_ROLE_KEY
  // is absent (CI / preview); swallow so auth still succeeds (worst case the
  // counter is left to expire naturally).
  resetRateLimit(`login:email:${normalizedEmail}`);
  resetRateLimit(`login:ip:${ip}`);
  // Awaited with the profile reads below rather than on its own, so it costs no round trip of its own.
  const attemptsReset = resetLoginAttempts(normalizedEmail).catch(() => {});

  // Log successful login event (fire-and-forget)
  // Capture demo-login tracing metadata server-side (is_demo is never trusted from client)
  const is_demo = normalizedEmail === DEMO_ACCOUNT_EMAIL;
  logLogin(data.user.id, normalizedEmail, {
    ip,
    userAgent,
    ref: sanitizeRef(ref),
    country,
    city,
    is_demo,
  }).catch(() => {});

  // Trace demo coach logins server-side (fire-and-forget; never throws)
  if (isDemoCoachEmail(normalizedEmail)) {
    captureServer(DEMO_ENTER_EVENT, data.user.id, { ip }).catch(() => {});
  }

  // Helm Bridge: the allowlist check is a pure env-var parse + Set lookup (same one middleware and requireSuperAdmin
  // already use). A super-admin with no golf profile (the admin account) lands on /admin, ahead of the coach/player
  // onboarding resolution below, which would otherwise send a team-less account into onboarding. A super-admin who is
  // also a coach or a player signs in as that coach or player (the welcome, then their dashboard) and reaches the
  // Bridge from the menu (owner, 2026-11-30: the njrini99 coach account kept landing on the Bridge; the admin is
  // admin@helmsportslabs.com). A caller-supplied returnTo still wins over either default: the client only falls back to
  // `redirectTo` when no returnTo is present (see golf-sign-in-form.tsx).
  const superAdmin = isSuperAdminUserId(data.user.id, process.env.SUPER_ADMIN_USER_IDS);

  // Get user role and profile status to determine redirect: the three reads and the attempts reset go out together.
  const [{ data: userData }, coachResult, playerResult] = await Promise.all([
    supabase
      .from('users')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle(),
    supabase
      .from('golf_coaches')
      .select('id, onboarding_completed')
      .eq('user_id', data.user.id)
      .maybeSingle(),
    supabase
      .from('golf_players')
      .select('id, onboarding_completed')
      .eq('user_id', data.user.id)
      .maybeSingle(),
    attemptsReset,
  ]);

  const coachProfile = coachResult.data;
  const playerProfile = playerResult.data;

  if (superAdmin && !coachProfile && !playerProfile) {
    recordLoginOutcome('success');
    return {
      success: true,
      redirectTo: '/admin',
    };
  }

  let redirectTo = '/golf/dashboard';

  // Admin users go straight to the admin command center
  if (userData?.role === 'admin') {
    recordLoginOutcome('success');
    return {
      success: true,
      redirectTo: resolveAdminPostLoginPath(true),
    };
  }

  // Resolve role using profile presence to avoid misrouting
  // `users.role`, else the role sign-up recorded on the account: an account whose `users` row was never written is
  // still sent to the onboarding it was made for, not to a dashboard that has no profile to show.
  const declaredRole = declaredGolfRole(userData?.role, data.user.user_metadata?.role);
  const resolvedRole = coachProfile && playerProfile
    ? (declaredRole || 'coach')
    : coachProfile
      ? 'coach'
      : playerProfile
        ? 'player'
        : declaredRole;

  if (resolvedRole === 'coach') {
    // NOT `!onboarding_completed -> '/golf/coach'`. That flag is false for both
    // a PENDING and an APPROVED assistant coach, and '/golf/coach' is
    // new-program onboarding — completing it overwrites their
    // organization_id and detaches them from the program they joined. The
    // resolver keys on the golf_team_coach_staff row instead, which is the same
    // thing the RLS access helpers read. See lib/golf/coach-entry-path.ts.
    const entry = await resolveGolfCoachEntry(data.user.id);
    redirectTo = entry.path;
  } else if (resolvedRole === 'player') {
    if (!playerProfile || !playerProfile.onboarding_completed) {
      redirectTo = '/golf/player';
    }
  }

  revalidatePath('/golf/dashboard');

  recordLoginOutcome('success');
  return {
    success: true,
    redirectTo,
  };
}

const observedLoginAction = withAdminObserved(
  'loginAction',
  { sport: 'golf', feature: 'auth_onboarding' },
  loginActionImpl,
);

export async function loginAction(
  email: string,
  password: string,
  ref?: string
): Promise<LoginResult> {
  return observedLoginAction(email, password, ref);
}

export type SignupResult = {
  success: boolean;
  error?: string;
  redirectTo?: string;
  /**
   * Set only when a staff invite code opened signup: true when the account was
   * attached to the inviting program, false when redemption failed and the
   * redirect points at the accept screen to retry. Lets a caller say "you're
   * on staff" without parsing the redirect.
   */
  staffJoined?: boolean;
};

/**
 * Golf-specific signup with rate limiting
 */
/**
 * What the signup form may ask for. There is no assistant role here: a team
 * join code is shared with the whole roster, so it signs up players only, and
 * assistants join with a staff invite code whose role is sealed in a signed
 * token (see the staff-invite branch in signupActionImpl).
 */
export type GolfSignupRole = 'player' | 'coach';

/**
 * Whether a staff invite's single-use nonce has been claimed. Both sign-up paths ask before signUp, so a forwarded,
 * reused or already-redeemed invite creates no account (an account made first would be a coach login with no program).
 * Fails closed: `error` when the claim table cannot be read.
 */
async function staffInviteClaim(nonce: string, action: string): Promise<'open' | 'spent' | 'error'> {
  const { data, error } = await createAdminClient()
    .from('golf_staff_invite_redemptions')
    .select('nonce')
    .eq('nonce', nonce)
    .maybeSingle();
  if (error) {
    await logServerError(`[Golf Staff Invite Signup] replay check failed: ${describeError(error)}`, { action });
    return 'error';
  }
  return data ? 'spent' : 'open';
}

async function signupActionImpl(
  email: string,
  password: string,
  role: GolfSignupRole,
  firstName?: string,
  lastName?: string
): Promise<SignupResult> {
  const normalizedEmail = email.toLowerCase().trim();

  const authRole: 'player' | 'coach' = role;

  // Validate password strength FIRST (before rate limiting to provide immediate feedback)
  const passwordValidation = validatePassword(password);
  if (!passwordValidation.valid) {
    return {
      success: false,
      error: passwordValidation.feedback[0] || 'Password does not meet security requirements',
    };
  }

  const headersList = await headers();
  const ip = resolveClientIp(headersList);

  // Check rate limit
  const rateLimit = await checkRateLimit(`signup:ip:${ip}`, RATE_LIMITS.GOLF_SIGNUP);

  if (!rateLimit.allowed) {
    const remaining = formatTimeRemaining(rateLimit.resetAt - Date.now());
    return {
      success: false,
      // This limit runs before the server re-checks the code, but the screen's own check already matched it by now, so
      // this says what is wrong: the network, not the code.
      error: `Too many sign-ups from this network right now. Please try again in ${remaining}.`,
    };
  }

  // B8-1: the access-code gate was enforced ONLY in the signup page's client
  // component — nothing server-side ever re-checked it, so this action was
  // directly POST-able and the gate was decorative. verifySignupGate re-runs
  // the FULL check (global SIGNUP_ACCESS_CODE or a live golf_teams.join_code)
  // against the grant the gate recorded, so a coach-invited player using only
  // their team's join code still gets through exactly as before.
  //
  // Placed AFTER the IP rate limit deliberately: a miss falls through to a
  // service-role join_code lookup, which must stay behind a throttle.
  const gate = await verifySignupGate();
  if (!gate.passed) {
    logSecurityEvent('Golf signup attempted without a valid access-code grant', 'warning', {
      email: normalizedEmail,
      ip,
      sport: 'golf',
    }).catch(() => {});
    return {
      success: false,
      error: 'Your access code could not be verified. Please reload this page and enter your invite code again.',
    };
  }

  // A ROSTER CODE SIGNS UP PLAYERS ONLY (owner decision 2026-09-30).
  //
  // The team join_code is handed to every player on the roster, so letting it
  // mint a coach of any kind lets any player self-promote to staff and read
  // every teammate's rounds and PII. Assistants join with a staff invite code,
  // whose role is sealed in a signed token. `role` arrives from the browser, so
  // this is checked here, BEFORE signUp, rather than trusted from the form: a
  // refusal after signUp would strand an account with no team.
  if (gate.teamJoinCode && role !== 'player') {
    logSecurityEvent('Golf signup tried a non-player role with a team join code', 'warning', {
      email: normalizedEmail,
      ip,
      sport: 'golf',
    }).catch(() => {});
    return {
      success: false,
      error: 'A team code is for players. Assistant coaches need a staff invite code from their head coach.',
    };
  }

  // A STAFF CODE MUST STILL RESOLVE BEFORE AN ACCOUNT EXISTS. The code maps to
  // a signed invite token, and that token (not the short code) is what the
  // accept screen and redeemStaffInvite read. Resolving it here means an
  // expired or revoked code fails without creating an account, and the retry
  // link below carries the real token.
  let staffToken: string | null = null;
  if (gate.staffInviteCode) {
    try {
      staffToken = await resolveStaffInviteCode(gate.staffInviteCode);
    } catch {
      // Not looked up, so nothing is known about the code (the lookup logs it).
      return { success: false, error: 'Could not verify that staff code. Please try again.' };
    }
    if (!staffToken) {
      return {
        success: false,
        error: 'That staff code is no longer valid. Ask your head coach for a new one.',
      };
    }
    // The code resolves to a token whether or not its invite was already redeemed, so the token's own expiry and its
    // nonce are checked here too: a code passed to a second assistant, or used once already, creates nothing.
    const verified = verifyStaffInvite(staffToken);
    if (!verified.ok) {
      return {
        success: false,
        error:
          verified.reason === 'expired'
            ? 'That staff code has expired. Ask your head coach for a new one.'
            : 'That staff code is no longer valid. Ask your head coach for a new one.',
      };
    }
    const claim = await staffInviteClaim(verified.payload.n, 'auth.signupAction');
    if (claim === 'error') return { success: false, error: 'Could not verify that staff code. Please try again.' };
    if (claim === 'spent') {
      return {
        success: false,
        error: 'That staff code has already been used. Ask your head coach for a new one.',
      };
    }
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        role: authRole,
        sport: 'golf',
        first_name: firstName || '',
        last_name: lastName || '',
        // The team code travels with the account, not only with this browser: a player who confirms their email on
        // another device, or abandons and signs in later, still finishes onboarding on the team they signed up for.
        ...(role === 'player' && gate.teamJoinCode ? { join_code: gate.teamJoinCode } : {}),
      },
      // Skip email confirmation redirect - user will be auto-confirmed if disabled in Supabase.
      // When confirmation is on, the link opens the account where it left off: a player who joined with their coach's
      // team code lands in onboarding with that code (the same parameter the invite link uses), so the team survives
      // the trip through the inbox.
      emailRedirectTo:
        role === 'player' && gate.teamJoinCode
          ? `${getAppBaseUrl()}/golf/player?joinCode=${encodeURIComponent(gate.teamJoinCode)}`
          : `${getAppBaseUrl()}/golf/dashboard`,
    },
  });

  if (error) {
    // `email_exists`, `weak_password` and `validation_failed` all classify
    // EXPECTED, so the three user-facing branches below stay silent. What
    // this catches is the fourth case those branches fall through on: a
    // GoTrue 5xx or a 429 burst that presents to the user as a generic
    // "Failed to create account".
    observeAuthResult({
      error,
      feature: 'golf_auth',
      action: 'golf.signup',
      operation: 'sign_up',
      sport: 'golf',
    });
    // Handle Supabase rate limiting with user-friendly message
    if (error.message.includes('security purposes') || error.message.includes('rate limit')) {
      // Extract seconds from error message like "...after 57 seconds"
      const match = error.message.match(/after (\d+) seconds/);
      const seconds = match ? match[1] : '60';
      return {
        success: false,
        error: `Please wait ${seconds} seconds before trying again.`,
      };
    }

    // Handle duplicate email
    // DS: this branch is a deliberate account-existence oracle — an
    // unauthenticated caller can learn whether an email is already
    // registered. That's an intentional UX tradeoff (clear "sign in instead"
    // guidance beats a vague generic error here) and is inconsistent with
    // requestPasswordResetAction's always-generic response below on purpose,
    // not by accident. Revisit only as a deliberate product decision, not a
    // silent fix — see 2026-08-01 audit finding on signup enumeration.
    if (error.message.includes('already registered') || error.message.includes('already exists')) {
      return {
        success: false,
        error: 'An account with this email already exists. Please sign in instead.',
      };
    }

    // Handle weak / leaked password — Supabase GoTrue rejects passwords that
    // fail its strength policy or appear in the HIBP breach corpus. This is
    // expected user-facing validation, NOT a system fault, so surface the
    // reason directly WITHOUT paging Sentry/admin (matching the rate-limit and
    // duplicate-email branches above). Previously these fell through to the
    // generic logServerError below and surfaced as escalating Sentry
    // "[Golf Auth Error]" issues that drowned out real signup failures.
    if (
      error.message.toLowerCase().includes('weak') ||
      error.message.toLowerCase().includes('easy to guess')
    ) {
      return {
        success: false,
        error: 'Please choose a stronger password — this one is too common or has appeared in a data breach.',
      };
    }

    // Log unknown errors and return generic message
    await logServerError(`[Golf Auth Error]: ${describeError(error)}`, { action: 'auth.signupAction' });
    return {
      success: false,
      error: 'Failed to create account. Please try again.',
    };
  }

  if (!data.user) {
    return {
      success: false,
      error: 'Failed to create account',
    };
  }

  // The code or invite passed above, so the server makes this account a coach. Before the session check: a coach who still
  // has to confirm their e-mail comes back signed in, with no second sign-up to do it in.
  if (authRole === 'coach') await grantCoachRole(data.user.id, 'auth.signupAction');

  // If no session returned, Supabase may not have auto-confirmed the user.
  // Email confirmation should be DISABLED in Supabase dashboard settings.
  // If we get here without a session, something is misconfigured.
  if (!data.session) {
    return {
      success: false,
      error: 'Account created but session could not be established. Please try signing in.',
    };
  }

  // Same reason as loginAction: a stale idle marker from an earlier session
  // would make middleware sign the brand-new account straight back out.
  await resetSessionIdleMarker();

  // Log signup event (fire-and-forget)
  logSignup(data.user.id, normalizedEmail, authRole, { ip }).catch(() => {});

  // Auth state changed (session established) — revalidate dashboard like loginAction
  // so server components re-read the new authenticated session.
  revalidatePath('/golf/dashboard');

  // Redirect based on role - coaches go to coach onboarding, players go to player onboarding.
  //
  // A PLAYER who cleared the gate with their coach's team join code carries it
  // into onboarding as `?joinCode=`, which completePlayerOnboarding already
  // consumes to auto-join the inviting team on completion (the same parameter
  // the /golf/join/[code] invite link uses).
  //
  // Without this the code was verified and then thrown away in the same
  // breath: a coach-invited player cleared the gate, finished onboarding with
  // no team attached, and had to be invited a second time. Coaches keep going
  // to their own onboarding — a join code is meaningless for them, since they
  // create the team rather than join one.
  // A STAFF INVITE CODE cleared the gate: attach them to the inviting program
  // instead of running new-program onboarding (which would mint a duplicate
  // organization — the failure the owner's assistant would otherwise hit).
  //
  // The role is NOT taken from `role` above. It is read from the signed token
  // the code resolves to, inside redeemStaffInvite. That is the whole reason
  // this is safe to expose at signup: typing a code cannot choose a role, and
  // the roster join_code lives in a different namespace entirely, so a player
  // credential can still only ever produce a player.
  if (staffToken) {
    const redeemed = await redeemStaffInvite(
      staffToken,
      [firstName, lastName].filter(Boolean).join(' ').trim() || undefined,
    );
    if (redeemed.success) {
      return { success: true, redirectTo: '/golf/dashboard', staffJoined: true };
    }
    // The account EXISTS at this point, so failing the whole signup would
    // strand them with credentials and no program. Send them to the accept
    // screen, which states the real reason (expired / already used) and lets
    // them retry with a fresh code once signed in.
    await logServerError(
      `[signupAction] staff invite redemption failed after account creation: ${redeemed.error ?? 'unknown'}`,
      { action: 'auth.signupAction' },
      'warning',
    );
    return {
      success: true,
      redirectTo: `/golf/staff/join/${encodeURIComponent(staffToken)}`,
      staffJoined: false,
    };
  }

  // A roster code with any role but 'player' was refused before signUp above,
  // so a team code here always belongs to a player: carry it into onboarding.
  const carryJoinCode = role === 'player' && gate.teamJoinCode;
  const redirectTo = role === 'coach'
    ? '/golf/coach'
    : carryJoinCode
      ? `/golf/player?joinCode=${encodeURIComponent(gate.teamJoinCode as string)}`
      : '/golf/player';

  return {
    success: true,
    redirectTo,
  };
}

const observedSignupAction = withAdminObserved(
  'signupAction',
  { sport: 'golf', feature: 'auth_onboarding' },
  signupActionImpl,
);

export async function signupAction(
  email: string,
  password: string,
  role: GolfSignupRole,
  firstName?: string,
  lastName?: string
): Promise<SignupResult> {
  return observedSignupAction(email, password, role, firstName, lastName);
}

export type PasswordResetResult = {
  success: boolean;
  error?: string;
  message?: string;
};

/** Said only for a failure that is the same for every address (see where it is returned). */
/** How long the mail may take, after the reply, before it is logged as unfinished. */
const RESET_MAIL_LIMIT_MS = 20_000;

const RESET_NOT_SENT: PasswordResetResult = {
  success: false,
  error: 'We couldn’t send a link just now. Try again in a little while.',
};

/**
 * Password reset request with rate limiting (shared logic)
 */
async function requestPasswordResetActionImpl(
  email: string
): Promise<PasswordResetResult> {
  const normalizedEmail = email.toLowerCase().trim();

  const resetIp = resolveClientIp(await headers());
  const ipAll = await checkRateLimit(`password-reset:ip-all:${resetIp}`, PASSWORD_RESET_IP_ALL_LIMIT);
  // Counted for this network whatever address was typed, so saying nothing was sent tells nobody whether one has an account.
  if (!ipAll.allowed) return RESET_NOT_SENT;

  // Check rate limit
  const rateLimit = await checkRateLimit(
    `password-reset:email:${normalizedEmail}`,
    PASSWORD_RESET_EMAIL_LIMIT
  );

  if (!rateLimit.allowed) {
    // Return generic message to prevent email enumeration
    return {
      success: true,
      message: 'If an account exists with this email, a password reset link will be sent.',
    };
  }

  // DS: this endpoint is unauthenticated and previously had no per-IP limit —
  // the per-email bucket above bounds requests to ANY ONE address, but a
  // single caller could still email-bomb an unbounded number of DIFFERENT
  // addresses. Mirror loginAction/signupAction's IP-keyed check.
  //
  // Keyed on ip+email (not ip alone), sized like DEMO_GATE: college teams
  // share one campus-wifi egress IP, so a plain ip-only bucket lets the
  // 4th teammate to forget their password in an hour exhaust the whole
  // team's budget and get told a reset link was sent when it wasn't. Keying
  // on ip+email gives each teammate their own budget at that IP while still
  // bounding how many times any single (ip, email) pair can be hammered.
  const headersList = await headers();
  const ip = resolveClientIp(headersList);
  const ipRateLimit = await checkRateLimit(
    `password-reset:ip:${ip}:${normalizedEmail}`,
    PASSWORD_RESET_IP_LIMIT,
  );
  if (!ipRateLimit.allowed) {
    // Same generic response as the email-keyed branch above — don't reveal
    // which limit tripped.
    return {
      success: true,
      message: 'If an account exists with this email, a password reset link will be sent.',
    };
  }

  // Sent through OUR Resend account, not Supabase's built-in mailer.
  //
  // That mailer is rate limited to a couple of messages an hour: on
  // 2026-08-05 two resets ~7 minutes apart produced one logged /recover, one
  // that never reached the auth log at all, and NEITHER email arrived — while
  // the UI said "Check your email" both times. A coach locked out the night
  // their team signs up would have had no way back in, and nothing in the
  // incident queue would have shown a failure.
  //
  // Resend is already the transport for every other email here, on a verified
  // domain, and it writes to public.emails — so a reset that fails to deliver
  // is now visible instead of silent.
  const report = (outcome: string) =>
    logServerError(`[Golf Auth Error]: password reset delivery: ${outcome}`, {
      action: 'auth.requestPasswordResetAction',
      source: 'auth',
      sport: 'golf',
    });
  // Read before the address is looked at, so it is the same for every one and can be said.
  const mailReady = passwordResetMailReady();
  if (!mailReady) await report('unconfigured');
  else {
    // The rest runs once the reply has gone, and how it ended is logged there: the reply is the same for every address
    // and waits for none of it.
    await scheduleBridgeWrite(async () => {
      const outcome = await withBoundedTimeout(
        sendPasswordResetEmail(normalizedEmail, `${getAppBaseUrl()}/golf/reset-password`, 'GolfHelm').catch((err: unknown) => ({ broke: describeError(err) })),
        RESET_MAIL_LIMIT_MS,
      );
      // Nobody is waiting by now, so a mail that broke or never finished is only ever known from here.
      if (outcome === undefined) await report('no answer in time');
      else if (typeof outcome === 'object') await report(outcome.broke);
      else if (outcome === 'send-failed' || outcome === 'link-failed' || outcome === 'unconfigured') await report(outcome);
    });
  }

  // Log password-reset request (fire-and-forget) — closes the golf auth
  // capture gap: logins/failed-logins/signups were already tracked, but
  // reset requests were invisible to the admin auth feed.
  logSecurityEvent('Password reset requested', 'info', { email: normalizedEmail, sport: 'golf' }).catch(() => {});

  if (!mailReady) return RESET_NOT_SENT;

  // Generic response - don't reveal if email exists
  return {
    success: true,
    message: 'If an account exists with this email, a password reset link will be sent.',
  };
}

const observedRequestPasswordResetAction = withAdminObserved(
  'requestPasswordResetAction',
  { sport: 'golf', feature: 'auth_onboarding' },
  requestPasswordResetActionImpl,
);

export async function requestPasswordResetAction(
  email: string
): Promise<PasswordResetResult> {
  return observedRequestPasswordResetAction(email);
}


// ---------------------------------------------------------------------------
// Staff-invite signup (invited assistant coaches / program admins)
// ---------------------------------------------------------------------------

/**
 * Create an account for someone holding a coach-issued STAFF INVITE.
 *
 * WHY THIS EXISTS SEPARATELY FROM signupAction
 * --------------------------------------------
 * `signupAction` is gated by `verifySignupGate()` — a global access code or a
 * live `golf_teams.join_code`. Neither is something an invited assistant coach
 * has: the join code is the PLAYER code, handed to the whole roster, and the
 * product deliberately does not let a join code confer staff access (see the
 * header of src/lib/golf/staff-invite.ts). So an invited assistant had no way
 * to create an account at all — the failure a customer hit on 2026-08-18.
 *
 * The invite token replaces the gate, and is strictly STRONGER than the one it
 * replaces: it is HMAC-signed, expiry-bounded, and can only have been minted by
 * someone already holding head_coach on that team. The role is NOT taken from
 * this call — it travels inside the signed payload and is read again by
 * `redeemStaffInvite`, which the caller invokes next to actually attach the
 * staff row.
 *
 * This account is created with NO profile row (same as signupAction, which only
 * writes auth metadata); `redeemStaffInvite` creates the golf_coaches row bound
 * to the INVITING organization. That ordering is what stops an invited coach
 * from minting a duplicate phantom program, which is what the old
 * "pick Coach at signup" path did.
 *
 * The error branches below intentionally mirror signupActionImpl's. They are
 * duplicated rather than shared because this landed as a customer-facing
 * hotfix and refactoring the live signup path was the larger risk; if a third
 * caller appears, extract them.
 */
export interface StaffInviteSignupResult {
  success: boolean;
  error?: string;
}

async function signupWithStaffInviteActionImpl(
  token: string,
  email: string,
  password: string,
  fullName: string,
): Promise<StaffInviteSignupResult> {
  // The invite IS the authorization — verify it before anything else, so an
  // invalid token cannot even consume the signup rate limit.
  const verified = verifyStaffInvite(token);
  if (!verified.ok) {
    return {
      success: false,
      error:
        verified.reason === 'expired'
          ? 'That invitation has expired. Ask your head coach for a new one.'
          : verified.reason === 'unconfigured'
            ? 'Staff invites are unavailable right now.'
            : 'That invitation link is not valid.',
    };
  }

  const normalizedEmail = email.trim().toLowerCase();

  const passwordValidation = validatePassword(password);
  if (!passwordValidation.valid) {
    return {
      success: false,
      error: passwordValidation.feedback[0] || 'Password does not meet security requirements',
    };
  }

  const headersList = await headers();
  const ip = resolveClientIp(headersList);

  const rateLimit = await checkRateLimit(`signup:ip:${ip}`, RATE_LIMITS.GOLF_SIGNUP);
  if (!rateLimit.allowed) {
    const remaining = formatTimeRemaining(rateLimit.resetAt - Date.now());
    return {
      success: false,
      // This limit runs before the server re-checks the code, but the screen's own check already matched it by now, so
      // this says what is wrong: the network, not the code.
      error: `Too many sign-ups from this network right now. Please try again in ${remaining}.`,
    };
  }

  // A SPENT INVITE CREATES NOTHING. redeemStaffInvite refuses a replayed nonce,
  // but only after this function has already created the account, which left a
  // coach login attached to no program. Checking the claim table first means a
  // forwarded or reused link fails before any account exists. Fails closed: if
  // the check itself cannot run, no account is created.
  const claim = await staffInviteClaim(verified.payload.n, 'auth.signupWithStaffInviteAction');
  if (claim === 'error') return { success: false, error: 'Could not verify that invitation. Please try again.' };
  if (claim === 'spent') {
    return {
      success: false,
      error: 'That invitation has already been used. Ask your head coach for a new one.',
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        role: 'coach',
        sport: 'golf',
        first_name: fullName.trim().split(/\s+/)[0] ?? '',
        last_name: fullName.trim().split(/\s+/).slice(1).join(' '),
      },
      emailRedirectTo: `${getAppBaseUrl()}/golf/dashboard`,
    },
  });

  if (error) {
    observeAuthResult({
      error,
      feature: 'golf_auth',
      action: 'golf.signup_with_staff_invite',
      operation: 'sign_up',
      sport: 'golf',
    });
    if (error.message.includes('security purposes') || error.message.includes('rate limit')) {
      const match = error.message.match(/after (\d+) seconds/);
      return {
        success: false,
        error: `Please wait ${match ? match[1] : '60'} seconds before trying again.`,
      };
    }
    if (error.message.includes('already registered') || error.message.includes('already exists')) {
      return {
        success: false,
        error: 'An account with this email already exists. Sign in first, then open this invite link again.',
      };
    }
    if (
      error.message.toLowerCase().includes('weak') ||
      error.message.toLowerCase().includes('easy to guess')
    ) {
      return {
        success: false,
        error: 'Please choose a stronger password — this one is too common or has appeared in a data breach.',
      };
    }
    await logServerError(`[Golf Staff Invite Signup]: ${describeError(error)}`, {
      action: 'auth.signupWithStaffInviteAction',
    });
    return { success: false, error: 'Failed to create account. Please try again.' };
  }

  if (!data.user) return { success: false, error: 'Failed to create account' };
  // The signed invite passed above, so the server makes this account a coach.
  await grantCoachRole(data.user.id, 'auth.signupWithStaffInviteAction');
  if (!data.session) {
    return {
      success: false,
      error: 'Account created but session could not be established. Please try signing in.',
    };
  }

  // Same reason as loginAction: a stale idle marker from an earlier session
  // would make middleware sign the brand-new account straight back out.
  await resetSessionIdleMarker();

  logSignup(data.user.id, normalizedEmail, 'coach', { ip }).catch(() => {});
  revalidatePath('/golf/dashboard');

  return { success: true };
}

const observedSignupWithStaffInviteAction = withAdminObserved(
  'signupWithStaffInviteAction',
  { sport: 'golf', feature: 'auth_onboarding' },
  signupWithStaffInviteActionImpl,
);

export async function signupWithStaffInviteAction(
  token: string,
  email: string,
  password: string,
  fullName: string,
): Promise<StaffInviteSignupResult> {
  return observedSignupWithStaffInviteAction(token, email, password, fullName);
}
