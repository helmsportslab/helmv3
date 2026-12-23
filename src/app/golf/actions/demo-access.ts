'use server';

import { after } from 'next/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logLogin } from '@/lib/admin-logger';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import {
  classifyEngagement,
  countsAsHumanEngagement,
  type EngagementClassification,
} from '@/lib/crm/engagement-quality';
import { coachOfDemoLink, isOneOfUs } from '@/lib/crm/demo-guest';
import { LEAD_EMAIL } from '@/lib/crm/lead-email';
import { placeOfSchool } from '@/lib/crm/school-place';
import { oneLine, withoutLinks } from '@/lib/crm/typed-text';
import { sendOpsAlert } from '@/lib/admin/digest/transport';
import { checkRateLimit, RATE_LIMITS, formatTimeRemaining } from '@/lib/auth/rate-limit';
import { isTransientAuthError, signInWithPasswordResilient } from '@/lib/auth/resilient-get-user';
import { resetSessionIdleMarker } from '@/lib/auth/session-idle-server';
import { DEMO_COACHHELM_LANDING_PATH, DEMO_LANDING_PATH } from '@/lib/demo/config';
import { getDemoCoachCredentials } from '@/lib/demo/config.server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { observeAuthResult } from '@/lib/observability/supabase/observe-auth';

// posthog capture handled client-side via ?demo=1

// ---------------------------------------------------------------------------
// Input / result types
// ---------------------------------------------------------------------------

interface Typed {
  name: string;
  email: string;
  school: string;
}

/** What they typed, or the coach their own link names (`guest`, an id): then there is nothing to type. */
export type EnterDemoInput = (Typed | { guest: string }) & {
  /** Closed destination enum — never accept a caller-provided redirect URL. */
  destination?: 'coachhelm';
};

export type EnterDemoResult =
  | { success: true; redirectTo: string }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// Validation helpers (no external dep — avoids adding zod bundle to this path)
// ---------------------------------------------------------------------------

function validateInput(input: Typed): string | null {
  const name = oneLine(input.name);
  const email = input.email.trim();
  const school = oneLine(input.school);

  if (!name) return 'Please enter your name.';
  if (name.length > 120) return 'Name must be 120 characters or fewer.';

  if (!email) return 'Please enter your email address.';
  if (!LEAD_EMAIL.test(email)) return 'Please enter a valid email address.';
  if (email.length > 254) return 'Email address is too long.';

  if (!school) return 'Please enter your school or program.';
  if (school.length > 160) return 'School / Program must be 160 characters or fewer.';

  return null; // valid
}

// ---------------------------------------------------------------------------
// CRM capture: lead creation + scanner-prefetch quarantine
//
// Two defects are fixed here, and they pull in opposite directions, so the
// balance below is deliberate.
//
//   1. A coach could tour the entire product and leave no trace in the
//      pipeline. Entering the gate wrote one `golf_demo_sessions` row and
//      never created or touched a `crm_coaches` row, so 220 recorded tours
//      were invisible to sales.
//
//   2. Most of those tours were not people. Corporate email security scanners
//      follow every link in outbound mail, and the demo-invite email carries
//      an AUTO-SUBMITTING gate link — so a scanner following it manufactures a
//      complete, entirely fake session including name, email and school. 178
//      of the first 220 rows fired under two minutes after that coach's send
//      timestamp. Naively fixing (1) would have converted those 178 fakes into
//      178 fake leads that a human then wastes a week chasing.
//
// The resolution: classify every entry, write the session row either way (the
// evidence is worth keeping), and only ever create or link a coach when the
// entry is NOT classified 'automated'.
// ---------------------------------------------------------------------------

/**
 * A validated, normalized gate entry as the capture path sees it.
 */
interface DemoGateVisit {
  name: string;
  email: string;
  school: string;
  /** The coach whose own link they came in with. Two records can share an address, so the link decides. */
  coachId?: string;
  /** Already defaulted to 'unknown' by the caller — the same value the rate limiter keyed on. */
  ip: string;
  /**
   * Raw `user-agent` header, `null` when absent. Deliberately NOT defaulted to
   * 'unknown' before it reaches the classifier: a missing user-agent and a
   * client that literally calls itself "unknown" are different facts, and the
   * classifier branches on the difference.
   */
  userAgent: string | null;
  referrer: string;
}

/** The subset of `crm_coaches` the capture path reads. */
interface ExistingCoach {
  id: string;
  status: string | null;
  last_contacted_at: string | null;
}

/**
 * `coach_status` ladder, lowest first. See
 * src/app/golf/admin/crm/components/automations/AutomationsSeed.ts.
 */
const COACH_STATUS_RANK: Readonly<Record<string, number>> = {
  new_lead: 1,
  contacted: 2,
  engaged: 3,
  proposal: 4,
  won: 5,
  lost: 6,
  nurture: 7,
};

/**
 * Where a confirmed-human demo tour lands a coach who is still behind it.
 * `engaged` is defined by AutomationsSeed.ts as "opened or clicked our email";
 * walking the whole product is strictly stronger evidence than a click.
 */
const DEMO_TOUR_STATUS = 'engaged' as const;

/**
 * Rank on the `coach_status` ladder.
 *
 * An UNRECOGNIZED status returns `Infinity` on purpose: if someone later adds
 * a stage beyond `nurture`, the safe failure is to leave that coach alone, not
 * to rewind them to `engaged`.
 */
function coachStatusRank(status: string | null | undefined): number {
  if (!status) return 0;
  return COACH_STATUS_RANK[status] ?? Number.POSITIVE_INFINITY;
}

/**
 * Escape LIKE/ILIKE metacharacters so an address matches literally.
 *
 * `_` is a legal email character and `%` is legal in a local part, so handing a
 * raw address to `.ilike()` would turn it into a wildcard pattern that can
 * match a different coach entirely.
 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Human-readable justification stored next to the verdict in `quality_reason`.
 *
 * The classifier is heuristic and will be retuned, which makes a bare verdict
 * unauditable after the fact — the reason code plus the measured latency is
 * what lets someone decide whether a specific row was called correctly.
 */
function buildQualityReason(classification: EngagementClassification): string {
  const latency =
    classification.latencyMs === null
      ? 'latency=n/a'
      : `latency=${Math.round(classification.latencyMs / 1000)}s`;
  return `${classification.reason} confidence=${classification.confidence} ${latency}`;
}

/**
 * Case-insensitive coach lookup.
 *
 * `crm_coaches.email` stores whatever casing an import or an admin typed, while
 * the gate lowercases the visitor's address — so an equality match misses every
 * coach whose stored address carries an uppercase character. That is the same
 * defect that makes the Gmail reply cron drop known senders.
 *
 * Returns `null` on any failure: this lookup only supplies the classifier's
 * reference timestamp and decides create-vs-link, and neither is worth failing
 * a visitor over.
 */
async function findCoachByEmail(
  admin: ReturnType<typeof createAdminClient>,
  email: string,
  coachId?: string,
): Promise<ExistingCoach | null> {
  try {
    // nosemgrep: helmv3-server-action-missing-auth-check -- public demo gate; see JSDoc on enterDemoImpl.
    const coaches = admin.from('crm_coaches').select('id, email, status, last_contacted_at');
    const { data, error } = await (coachId ? coaches.eq('id', coachId) : coaches.ilike('email', escapeLikePattern(email)))
      // `email` carries only a plain (non-unique) index, so duplicate rows are
      // possible; oldest-first makes "which row wins" deterministic rather than
      // dependent on heap order.
      .order('created_at', { ascending: true })
      .limit(5);

    if (error) {
      await logServerError(`Demo gate CRM coach lookup failed: ${describeError(error)}`, {
        action: 'enterDemo.findCoachByEmail',
        sport: 'golf',
        feature: 'auth_onboarding',
        errorCode: error.code,
        metadata: { email },
      });
      return null;
    }

    // A `*` is a wildcard here too and can't be escaped, so the address is compared once more.
    return data?.find((coach) => coach.email?.toLowerCase() === email) ?? null;
  } catch (error) {
    await logServerError(`Demo gate CRM coach lookup threw: ${describeError(error)}`, {
      action: 'enterDemo.findCoachByEmail',
      sport: 'golf',
      feature: 'auth_onboarding',
      metadata: { email },
    });
    return null;
  }
}

/**
 * Record the tour on a coach we already know, and return their id.
 *
 * Deliberately does NOT copy the gate's name / school over the existing row:
 * that input is unverified free text typed by whoever is at the keyboard, and
 * overwriting curated CRM data with it would be a net loss.
 *
 * The id is returned even when the update fails — the coach exists, so the
 * `crm_coach_id` link on the session row is still correct and still worth
 * writing.
 */
async function recordTourOnExistingCoach(
  admin: ReturnType<typeof createAdminClient>,
  existing: ExistingCoach,
  classification: EngagementClassification,
): Promise<string> {
  // Status only ever moves FORWARD, and only on a MEASURED human. A tour whose
  // verdict is 'unknown' still surfaces the coach (the touch below bumps them
  // in the CRM's recently-active ordering) but must not assert a buying signal
  // we could not measure — `countsAsHumanEngagement` is the module's one
  // predicate for that, and it excludes 'unknown' by design.
  const promote =
    countsAsHumanEngagement(classification) &&
    coachStatusRank(existing.status) < coachStatusRank(DEMO_TOUR_STATUS);

  // `status` is included ONLY when it actually changes: trg_crm_stage_transition
  // fires on UPDATE OF status whether or not the value differs, so sending it
  // unconditionally would write a no-op stage-history row on every tour.
  //
  // `updated_at` is immediately overwritten by trg_crm_coaches_updated_at; it is
  // in the patch so the statement always has at least one column to set and
  // therefore always bumps the row for the CRM's recently-touched ordering.
  const patch = {
    updated_at: new Date().toISOString(),
    ...(promote ? { status: DEMO_TOUR_STATUS } : {}),
  };

  try {
    // nosemgrep: helmv3-server-action-missing-auth-check -- public demo gate; see JSDoc on enterDemoImpl.
    const { error } = await admin // nosemgrep: helmv3-action-missing-revalidate -- redirect-terminated demo flow
      .from('crm_coaches')
      .update(patch)
      .eq('id', existing.id);

    if (error) {
      await logServerError(`Demo gate CRM coach touch failed: ${describeError(error)}`, {
        action: 'enterDemo.recordTourOnExistingCoach',
        sport: 'golf',
        feature: 'auth_onboarding',
        errorCode: error.code,
        metadata: { coachId: existing.id, promoted: promote },
      });
    }
  } catch (error) {
    await logServerError(`Demo gate CRM coach touch threw: ${describeError(error)}`, {
      action: 'enterDemo.recordTourOnExistingCoach',
      sport: 'golf',
      feature: 'auth_onboarding',
      metadata: { coachId: existing.id, promoted: promote },
    });
  }

  return existing.id;
}

/**
 * Create the coach row a walk-in visitor never used to get.
 *
 * Mirrors the lead shape written by the landing-page demo-request action
 * (src/app/actions/demo-request.ts) so both inbound doors produce rows the CRM
 * treats identically — `conference` / `division` / `program` are NOT NULL with
 * no usable default, so they get the same placeholders that path uses.
 * `source` is what distinguishes them.
 */
async function createLeadFromGate(
  admin: ReturnType<typeof createAdminClient>,
  visit: DemoGateVisit,
): Promise<string | null> {
  try {
    const place = await placeOfSchool(admin, visit.school);
    // nosemgrep: helmv3-server-action-missing-auth-check -- public demo gate; see JSDoc on enterDemoImpl.
    const { data, error } = await admin // nosemgrep: helmv3-action-missing-revalidate -- redirect-terminated demo flow
      .from('crm_coaches')
      .insert({
        // name / school are guaranteed non-empty by validateInput above.
        name: visit.name,
        email: visit.email,
        school: visit.school,
        ...place,
        program: 'both',
        status: 'new_lead',
        source: 'demo_gate',
        notes: 'Entered the GolfHelm demo gate',
      })
      .select('id')
      .single();

    if (error) {
      await logServerError(`Demo gate CRM lead creation failed: ${describeError(error)}`, {
        action: 'enterDemo.createLeadFromGate',
        sport: 'golf',
        feature: 'auth_onboarding',
        errorCode: error.code,
        metadata: { email: visit.email },
      });
      return null;
    }

    return data?.id ?? null;
  } catch (error) {
    await logServerError(`Demo gate CRM lead creation threw: ${describeError(error)}`, {
      action: 'enterDemo.createLeadFromGate',
      sport: 'golf',
      feature: 'auth_onboarding',
      metadata: { email: visit.email },
    });
    return null;
  }
}

/** The alerts share a mailbox and a sender with the safety ones, so nobody can flood them from the demo page. */
const ALERTS = { maxAttempts: 10, windowMs: 60 * 60 * 1000 };

/** Whether they were in the demo in the last day. A mail filter that opened the link first isn't them. */
async function cameLately(admin: ReturnType<typeof createAdminClient>, email: string): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the table isn't in the generated types
  const { data, error } = await (admin as any)
    .from('golf_demo_sessions')
    .select('id')
    .eq('email', email)
    .or('traffic_quality.is.null,traffic_quality.neq.automated')
    .gte('entered_at', new Date(Date.now() - 86_400_000).toISOString())
    .limit(1);
  // Two emails about one person are better than none.
  if (error) await logServerError(`Demo visits could not be checked: ${error.message}`, { action: 'enterDemo.cameLately', sport: 'golf', feature: 'golf_demo_access', featureArea: 'golf-demo-access' });
  return !error && data.length > 0;
}

/**
 * Someone is in the demo now, which is the best moment to write to them. One email a day per person, only from the
 * live site, and nothing here may keep them out of the demo.
 */
async function tellTeam(visit: DemoGateVisit, lead: 'known' | 'added' | 'failed'): Promise<void> {
  try {
    if (!(await checkRateLimit('demo-alert', ALERTS)).allowed) return;
    const name = withoutLinks(visit.name);
    const school = withoutLinks(visit.school);
    const sent = await sendOpsAlert({
      subject: `In the demo now: ${name}, ${school}`,
      text: [
        'Someone just opened the GolfHelm demo. What they typed:',
        `Name: ${name}`,
        `School: ${school}`,
        `Email: ${visit.email}`,
        '',
        { known: 'They were in the CRM already.', added: 'They are new, and the CRM has added them.', failed: 'They are new, and adding them to the CRM failed. Add them from the Inbox.' }[lead],
        '',
        'Write to them: https://helmsportslabs.com/golf/admin/crm',
      ].join('\n'),
    });
    if (!sent.sent && !sent.skipped) throw new Error(sent.reason);
  } catch (error) {
    await logServerError(`Demo visit alert failed: ${describeError(error)}`, {
      action: 'enterDemo.tellTeam',
      sport: 'golf',
      feature: 'golf_demo_access',
      featureArea: 'golf-demo-access',
    });
  }
}

/**
 * Classify a gate entry, create or link its CRM lead, and persist the
 * `golf_demo_sessions` row.
 *
 * Fail-soft by contract: every failure path logs and returns, and the caller
 * ignores the result. A tracking or CRM failure must never stop a real coach
 * from entering the demo. What is no longer acceptable is the bare
 * `try {} catch {}` this replaces — it discarded every error silently, so a
 * broken capture path was indistinguishable from a quiet week.
 */
async function captureDemoGateVisit(visit: DemoGateVisit): Promise<void> {
  const admin = createAdminClient();

  // --- a. Resolve the coach BEFORE classifying -----------------------------
  //    `last_contacted_at` — when WE last reached out — is the reference the
  //    classifier measures entry latency against, because the prefetch we are
  //    trying to catch is a scanner walking the links in that very message.
  //    With no known coach there is no reference, and the classifier is
  //    required to answer 'unknown' rather than guess: a wrong reference
  //    produces a confident wrong answer.
  const existing = await findCoachByEmail(admin, visit.email, visit.coachId);

  const signal = { occurredAt: new Date(), referenceAt: existing?.last_contacted_at ?? null, userAgent: visit.userAgent, ip: visit.ip };
  const measured = classifyEngagement(signal);
  //    Being quick is no proof any more. When the page sent its own form, a
  //    filter that opened the link made a whole visit within two minutes. Now
  //    somebody has to press, and whoever does that right after our email is
  //    the keenest coach there is, so they are 'unknown', which is kept, and
  //    not 'automated', which is dropped. What calls itself a robot still is one.
  const classification = measured.verdict === 'automated' && measured.reason === 'prefetch_latency'
    ? classifyEngagement({ ...signal, referenceAt: null })
    : measured;

  // --- b. Create or link the CRM lead --------------------------------------
  //    The gate is the one surface where 'unknown' must still produce a lead.
  //    An organic walk-in from the public /golf/demo page has no outreach to
  //    measure against BY CONSTRUCTION, so gating on countsAsHumanEngagement()
  //    here — the module's normal advice, and correct everywhere a reference
  //    timestamp exists — would reject 100% of genuine walk-ins and re-create
  //    the exact defect this change fixes. 'automated' is the only verdict that
  //    blocks lead capture; 'unknown' is admitted at the lowest status and
  //    countsAsHumanEngagement() still gates the status promotion below.
  //
  //    Known gap, worth naming: a scanner prefetching the invite link for a
  //    coach whose `last_contacted_at` is NULL classifies 'unknown' and will
  //    create a lead. Latency cannot see that case; the batch IP fan-out
  //    helper (detectUserAgentIpFanOut) is what catches it, and it needs a
  //    sweep across rows rather than a single-request decision.
  let crmCoachId: string | null = null;
  if (classification.verdict !== 'automated') {
    crmCoachId = existing
      ? await recordTourOnExistingCoach(admin, existing, classification)
      : await createLeadFromGate(admin, visit);
  }

  //    Asked before the row below is written, so it finds earlier visits only.
  const tell = process.env.VERCEL_ENV === 'production' && classification.verdict !== 'automated' && !(await cameLately(admin, visit.email));

  // --- c. Persist the session row ------------------------------------------
  //    Written for automated entries too. They are the evidence that the
  //    invite link is being prefetched, and dropping them would only hide the
  //    problem again — they are simply never linked to a coach.
  try {
    // `golf_demo_sessions` isn't in the generated Database type until the
    // migration + `npm run db:types` land; cast through unknown until then.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyAdmin = admin as unknown as { from: (table: string) => any };
    // nosemgrep: helmv3-server-action-missing-auth-check -- public demo gate; see JSDoc below.
    const { error } = await anyAdmin.from('golf_demo_sessions').insert({ // nosemgrep: helmv3-action-missing-revalidate -- redirect-terminated demo flow
      name: visit.name,
      email: visit.email,
      school: visit.school,
      ip: visit.ip,
      user_agent: visit.userAgent ?? 'unknown',
      referrer: visit.referrer,
      traffic_quality: classification.verdict,
      quality_reason: buildQualityReason(classification),
      crm_coach_id: crmCoachId,
      // The full verdict is kept machine-readable alongside the two summary
      // columns so a retuned classifier can be re-scored against old rows.
      metadata: { engagement: classification },
    });

    if (error) {
      await logServerError(`Demo gate session capture failed: ${describeError(error)}`, {
        action: 'enterDemo.captureDemoGateVisit',
        sport: 'golf',
        feature: 'auth_onboarding',
        errorCode: error.code,
        metadata: { email: visit.email, verdict: classification.verdict },
      });
    }
  } catch (error) {
    await logServerError(`Demo gate session capture threw: ${describeError(error)}`, {
      action: 'enterDemo.captureDemoGateVisit',
      sport: 'golf',
      feature: 'auth_onboarding',
      metadata: { email: visit.email, verdict: classification.verdict },
    });
  }

  // --- d. Tell the team ----------------------------------------------------
  //    Once they are in, so nobody waits for an email, and the wait can't show who has been here before.
  if (tell) after(() => tellTeam(visit, existing ? 'known' : crmCoachId ? 'added' : 'failed'));
}

// ---------------------------------------------------------------------------
// Main action
// ---------------------------------------------------------------------------

/**
 * Public demo gate server action.
 *
 * 1. Validates name / email / school, typed or read from the coach their own link names.
 * 2. Captures the visitor: classifies the entry as human vs. security-scanner
 *    prefetch, creates or links the `crm_coaches` lead for anything not
 *    classified 'automated', and writes the `golf_demo_sessions` row (via the
 *    admin client, fail-soft but never silent).
 * 3. Logs a 'login' admin_event titled "Demo entered" (fire-and-forget).
 * 4. Signs the visitor into the shared demo coach account server-side so the
 *    session cookie is set for this browser.
 * 5. Redirects to the allowlisted destination with ?demo=1 on success.
 *
 * The shared account holds many concurrent sessions — that is expected.
 *
 * INTENTIONALLY PUBLIC / unauthenticated. This is the pre-auth demo gate: the
 * visitor has no session yet (acquiring one is the whole point), so the
 * "every server action must call supabase.auth.getUser()" hard rule
 * (helmv3-server-action-missing-auth-check) does not apply here and is
 * suppressed inline at the single DB write below. Abuse is bounded by the
 * per-IP rate limit above (RATE_LIMITS.DEMO_GATE).
 */
async function enterDemoImpl(input: EnterDemoInput): Promise<EnterDemoResult> {
  // --- 1. Validate input ---------------------------------------------------
  //    What was typed, that is: a coach's own link is looked up once the caller is within the limit below.
  const typedError = 'guest' in input ? null : validateInput(input);
  if (typedError) {
    return { success: false, error: typedError };
  }
  const landingPath = input.destination === 'coachhelm' ? DEMO_COACHHELM_LANDING_PATH : DEMO_LANDING_PATH;

  // --- 2. Read request metadata -------------------------------------------
  const headersList = await headers();
  const ip =
    headersList.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headersList.get('x-real-ip') ??
    'unknown';
  // Kept nullable here: the capture path needs to tell "no header" apart from
  // a client whose user-agent is the literal string 'unknown'. The stored
  // column still falls back to 'unknown' at the insert, unchanged.
  const userAgent = headersList.get('user-agent');
  const referrer = headersList.get('referer') ?? headersList.get('referrer') ?? '';

  // --- 2b. Rate limit by IP ------------------------------------------------
  //    The gate is public and signs into a shared account, so without this a
  //    single client could flood golf_demo_sessions and hammer signInWithPassword.
  const rateLimit = await checkRateLimit(`demo:ip:${ip}`, RATE_LIMITS.DEMO_GATE);
  if (!rateLimit.allowed) {
    const remaining = formatTimeRemaining(rateLimit.resetAt - Date.now());
    return {
      success: false,
      error: `Too many demo attempts. Please try again in ${remaining}.`,
    };
  }

  // --- 2c. Who is it? ------------------------------------------------------
  //    One of us trying a coach's link goes in like anybody, and leaves no trace on the coach.
  const [guest, ours] = 'guest' in input ? await Promise.all([coachOfDemoLink(input.guest), isOneOfUs()]) : [null, false];
  const who = 'guest' in input ? guest : input;
  if (!who || validateInput(who)) return { success: false, error: 'That link has run out. Tell us who you are, and you’re in.' };
  const name = oneLine(who.name);
  const email = who.email.trim().toLowerCase();
  const school = oneLine(who.school);

  // --- 3. Check demo credentials are configured ----------------------------
  const creds = getDemoCoachCredentials();
  if (!creds) {
    return {
      success: false,
      error: 'The demo is not available right now. Please try again later.',
    };
  }

  // --- 4. Capture + sign in concurrently -----------------------------------
  //    The CRM capture and Supabase Auth sign-in are independent network
  //    chains. Starting them together removes a full waterfall from the public
  //    gate. Capture is still awaited before redirect so serverless teardown
  //    cannot drop the write, and the outer catch preserves the fail-soft
  //    contract if even client construction unexpectedly throws.
  const capturePromise = ours ? Promise.resolve() : captureDemoGateVisit({
    name,
    email,
    school,
    coachId: guest?.id,
    ip,
    userAgent,
    referrer,
  }).catch(async (error) => {
    await logServerError(`Golf demo gate capture failed unexpectedly: ${describeError(error)}`, {
      action: 'enterDemo.captureDemoGateVisit',
      sport: 'golf',
      feature: 'golf_demo_access',
      featureArea: 'golf-demo-access',
    });
  });

  // --- 5. Sign visitor into the shared demo account server-side ------------
  //    Retried on 429/5xx/network: mass-send bursts funnel every sign-in
  //    through Vercel's egress IPs into Supabase's per-IP auth limits, and a
  //    throttled sign-in is congestion — not a reason to fail the visitor.
  const supabase = await createClient();
  const [{ data, error: signInError }] = await Promise.all([
    signInWithPasswordResilient(supabase, {
      email: creds.email,
      password: creds.password,
    }),
    capturePromise,
  ]);

  if (signInError || !data.session || !data.user) {
    // The 429/5xx congestion this whole retry path exists for, made visible.
    // `isTransientAuthError` already decides what the VISITOR is told; this
    // records what Supabase Auth actually returned so a mass-send burst shows
    // as a rate, not as a support ticket.
    observeAuthResult({
      error: signInError,
      feature: 'golf_demo_access',
      action: 'golf.demo_shared_account_sign_in',
      operation: 'sign_in',
      sport: 'golf',
    });
    return {
      success: false,
      error: isTransientAuthError(signInError)
        ? 'The demo is getting a lot of traffic right now — please try again in a minute.'
        : 'Unable to start the demo session. Please try again or contact support.',
    };
  }

  await resetSessionIdleMarker();

  // --- 5b. Stamp the session as a demo session ------------------------------
  //    `user_metadata.is_demo` is readable by BOTH client and server code
  //    (unlike the demo email, which stays a server-only secret) — the shared
  //    idle-timeout flow (middleware + useSessionActivity) reads it to route
  //    an expired demo session back to /golf/demo instead of the password
  //    login (#918). Best-effort: a failure here must never block entry.
  //    Skipped once stamped: the flag persists on the shared account and the
  //    fresh session's JWT already carries it, so re-stamping per visitor is
  //    a pure extra auth-server round-trip (bad under mass-send load).
  if (data.user.user_metadata?.is_demo !== true) {
    try {
      const { error: stampError } = await supabase.auth.updateUser({ data: { is_demo: true } });
      // Best-effort by design, but not invisible: the demo gates sign every
      // visitor in from Vercel's shared egress IPs, so a 429 here under a
      // mass-send burst is precisely the "Auth 429 spike" brief §10 names.
      // The `catch` below still swallows a thrown failure; this observes the
      // returned one. Nothing about the control flow changes.
      observeAuthResult({
        error: stampError,
        feature: 'golf_demo_access',
        action: 'golf.demo_stamp_is_demo',
        operation: 'other',
        sport: 'golf',
      });
    } catch {
      // Worst case the session_expired redirect falls back to /golf/login.
    }
  }

  // --- 6. Mirror into the admin_events feed --------------------------------
  //    userId is the shared demo account's real uuid; userEmail is the
  //    visitor's email so admins can identify them. The golf_demo_sessions
  //    row above remains the source of truth. Best-effort.
  if (!ours) await logLogin(data.user.id, email, {
    source: 'demo_gate',
    name,
    school,
    ip,
  }).catch(() => {});

  // --- 7. Redirect with ?demo=1 so the client fires the PostHog event ------
  redirect(`${landingPath}?demo=1`);
}

// enterDemo's redirect() throws a NEXT_REDIRECT digest, which
// isNextControlFlowError (observed-action.ts:10-15) already skips from
// logging while still rethrowing — confirmed safe to wrap (W15 plan Batch 5
// note).
const observedEnterDemo = withAdminObserved(
  'enterDemo',
  { sport: 'golf', feature: 'auth_onboarding' },
  enterDemoImpl,
);

export async function enterDemo(input: EnterDemoInput): Promise<EnterDemoResult> {
  return observedEnterDemo(input);
}
