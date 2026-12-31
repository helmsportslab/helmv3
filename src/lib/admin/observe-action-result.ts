import 'server-only';

import { isExpectedAuthNoise } from '@/lib/admin/data/triage';
import { drainCollapsedCount, shouldEmit } from '@/lib/admin/emit-throttle';
import { EXPECTED_EMPTY_STATE_CODES } from '@/lib/view-state/expected-empty-states';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { scheduleBridgeWrite } from '@/lib/admin/schedule-bridge-write';
// Dependency LEAF (no imports of its own) — safe to pull into this
// 'server-only' module without dragging a graph behind it.
import { classifyProviderFault } from '@/lib/admin/provider-fault';

export type ActionSoftFailureContext = NonNullable<Parameters<typeof logServerError>[1]> & {
  action: string;
};

/**
 * Access denials and missing-context states — logged as handled warnings,
 * hidden from Sentry. These are still real soft *failures*: somebody wanted
 * something and didn't get it, and an operator may care who.
 *
 * Anchors tolerate trailing punctuation. `Not authenticated.` (one period,
 * from `insight-delivery.ts`) used to miss `/^not authenticated$/i` and land
 * in the Bridge at 'error' next to its own identical, correctly-tiered
 * 'warning' sibling — the same outcome filed as two different incidents.
 */
const EXPECTED_SOFT_FAILURE_PATTERNS: readonly RegExp[] = [
  /^not authenticated[.!]?$/i,
  /^unauthorized[.!]?$/i,
  // `Not authorized` is the wording ~30 golf insight actions use for the exact
  // denial `Forbidden` describes below; without the synonym it was the only
  // access denial in the codebase tiered as a hard 'error'.
  /^not authori[sz]ed[.!]?$/i,
  /^forbidden[.!]?$/i,
  /^you must be signed in/i,
  /^coach or team not found$/i,
  /^player profile not found$/i,
  /^only coaches can/i,
  /^you do not have permission/i,
  // createGolfConversationImpl's tenancy gate (src/app/golf/actions/
  // messages.ts): the caller or a requested recipient isn't in the target
  // team's audience (roster + coaches). An ordinary authorization denial —
  // the same class as `you do not have permission` above, just worded for
  // messaging specifically — not a defect.
  /^you do not have access to this team[.!]?$/i,
  /^one or more recipients are not on this team[.!]?$/i,
  // Round submit's single-flight guard (submit_round_atomic, see
  // supabase/migrations/20260821043500_single_flight_round_submit.sql):
  // a same-round auto-save (or a second submit) still held the row past the
  // RPC's bounded 3s wait. `submitGolfRoundComprehensive` is
  // withAdminObserved-wrapped, unlike `savePartialRound`'s identical 'busy'
  // carve-out, so this wrapper's own auto-log is the only thing standing
  // between this outcome and an 'error'-severity admin_events/Sentry write —
  // the golf.ts call sites deliberately skip their own logServerError call
  // for it. Without this pattern, contention that resolves itself on the
  // next tap would page as an incident.
  /^another save for this round is just finishing/i,
  // The coach finished the tournament round while the player was still out (round-submit.ts): theirs to reopen.
  /^your coach closed this round/i,
  // The held submit lock's answer (20261001000000): the round changed since
  // this client read it, and the round screen prompts a reload. Expected
  // concurrency, the same class as 'busy' above (swap audit §16).
  /^conflict$/i,
  // ANNOUNCEMENT_CHANGED (lib/golf/announcement-version.ts): the coach edited the post after this player's page read it.
  // Nothing is saved, and the Hub shows the new words to read before the next tap. The same class as 'conflict'.
  /^this post changed\. read it again[.!]?$/i,
  // A6 (2026-09-02): moved OUT of USER_INPUT_REJECTION_PATTERNS below —
  // unlike the neighbouring qualifier-lifecycle messages there
  // (still-open-with-a-cap, already-submitted), this one is reached while a
  // player is mid-submit or mid-save with real, unsubmitted round data on
  // their device: the coach closed the qualifier out from under them and
  // their round now has nowhere to land. A stuck player is worth an
  // operator's attention, not "you typed something wrong" — 'warning', not
  // 'info'.
  /this qualifier has already been completed/i,
];

/**
 * Correct platform responses to what the visitor typed or clicked: a wrong
 * password, a tripped rate limiter, a failed field validation, a demo-mode
 * guard. Nothing failed — the platform did precisely its job — so these sit
 * at 'info' with the empty states rather than at 'warning' with the denials.
 *
 * They were the single largest source of Bridge incidents that no operator
 * could ever act on (`Invalid email or password` alone, n=18): the incident
 * feed's default view excludes only 'info', so every mistyped password was a
 * warning-tier incident competing with real regressions for attention.
 */
const USER_INPUT_REJECTION_PATTERNS: readonly RegExp[] = [
  // QUALIFIER CONTROL OUTCOMES, NOT DEFECTS.
  //
  // The product refusing a 4th round in a 3-round qualifier is the rule
  // WORKING. It reached Mission Control at error severity — 24 of the 132
  // August golf rows — purely because nothing matched the message, and
  // severityForSoftFailure defaults unmatched text to 'error'. They then
  // compete for attention with real data-loss defects on the same board.
  //
  // Both strings are generated with interpolated counts
  // ("configured 3 rounds. You have submitted 3 of 3"), so these anchor on
  // the stable prose around the numbers rather than the whole sentence.
  /this qualifier is still open, but your coach configured/i,
  /ask a coach to raise the round count/i,
  // "already been completed" moved to EXPECTED_SOFT_FAILURE_PATTERNS above
  // (A6, 2026-09-02) — it is a stuck-player signal, not user-input noise.
  /you have already submitted this qualifier round/i,
  /^invalid email or password/i,
  /^too many login attempts/i,
  // A reset link refused for this network's own limit (golf auth.ts RESET_NOT_SENT). Mail not being set up says the same
  // words, and that one logs its own error.
  /^we couldn’t send a link just now/i,
  /^account (?:is )?locked/i,
  /^this isn't available in the live demo/i,
  /^choose a valid/i,
  /^please (enter|select|provide)/i,
  // Signing up on an address that already has an account. The platform did the
  // right thing and told the visitor where to go; there is nothing to fix. Four
  // call sites word the tail differently ("Please sign in instead." on both
  // sports' auth actions, "…to continue your setup." during onboarding), so
  // match only the invariant head.
  /^an account with this email already exists/i,
  // Already on a roster. A player who opens a second invite link — which
  // happens whenever a program runs a Men's AND a Women's squad and the wrong
  // code gets forwarded — is told they are already placed. That is the
  // one-team-per-player rule working, not a defect. Observed live on
  // 2026-08-05: a Shenandoah player on the women's team opened the men's
  // invite link and the refusal was filed as an error-severity incident.
  /^you are already (?:on|a member of)/i,
  /already a member of this team/i,
  // Field validation the form states up front. The action is telling the user
  // to correct their input, which is the only thing it could do.
  // "on or" was the gap: golf.ts has a matched pair of messages, and only one
  // of them matched here. "End time must be after the start time" tiered as
  // info; "End date must be on or after the start date" fell through to
  // error and paged. Same family, same form, one word apart.
  /must be (?:on or )?after the start/i,
  // A cleared date field. The action is telling the coach to pick a date —
  // the same class of "correct your input" as everything else in this block,
  // and it reached Mission Control as an error only because nothing matched it.
  /^date must be yyyy-mm-dd$/i,
  /^password must /i,
  /^invalid join code/i,
  /^please complete your player profile/i,
  // GoTrue's strength/HIBP rejection at signup. `password must …` above
  // already covers the app's own complexity rules, so the two halves of the
  // SAME check were landing in different severity buckets — the local rules
  // at 'info', the breach-corpus rejection at 'error'. n=5 on 2026-08-06,
  // and auth.signupAction deliberately does not log it itself precisely
  // because it is expected user-facing validation.
  /^please choose a stronger password/i,
  // Mistyped or stale team code on the join form. Same nothing-to-fix class
  // as `invalid join code` above, which only matched the other call site's
  // wording.
  /^invalid team code/i,
];

/**
 * Structural (code-based) counterpart to EXPECTED_SOFT_FAILURE_PATTERNS.
 * Prefer giving an action's `{ success: false }` envelope a stable `code`
 * over adding a new message regex above — codes survive copy edits to the
 * user-facing string, and don't require this shared module to know every
 * caller's exact wording. Same severity bucket as the message patterns
 * ('warning', skipSentry): still a soft failure, just an expected one.
 */
const EXPECTED_SOFT_FAILURE_CODES: ReadonlySet<string> = new Set([
  // Fire-and-forget / cron engine calls run without a user session by
  // design (triggerPlayerInsightsAfterRound's analyzePlayer() call uses a
  // user-scoped client that has nothing to scope to once the request that
  // spawned the background work has completed). Same class as the
  // "not authenticated" patterns above, just engine-side.
  'engine_session_expired',
  // The player isn't on a roster, so the CoachHelm engine has no team →
  // organisation → coach → philosophy chain to run against. A routine roster
  // state (never joined, left, or was removed — removal hard-deletes the
  // golf_team_members row), not a defect: there is no retry that would
  // succeed and no code for an operator to repair. Kept at 'warning' rather
  // than moved into EXPECTED_EMPTY_STATE_CODES because it is still a real
  // soft *failure* — that player's insights genuinely will not generate —
  // whereas the empty-state codes describe an outcome that was never a
  // failure at all.
  'engine_no_team_membership',
  // The player's team has no organisation or the organisation has no coach —
  // the same not-applicable class as a missing roster (repair plan R3,
  // 2026-09-12): nothing to run against until the org is repaired, so the
  // round parks; a warning, not an incident.
  'engine_no_coach',
  // A round-entry client can legitimately retain a shot ID when a concurrent
  // delete (another tab, a recovered retry, or Undo vs. Edit) already removed
  // it. The action keeps returning a failure envelope so callers reconcile
  // explicitly, while the Bridge records it as a handled warning rather than
  // sending a misleading server-error event to Sentry.
  'shot_not_found',
  // Round-entry plausibility (src/lib/golf/round-entry-validation.ts): the
  // submit action refused an impossible hole or round before writing. The
  // player sees the field-level message and corrects it; nothing to repair.
  'hole_invalid',
  'round_implausible',
  // These are server-protected qualifier lifecycle outcomes. The player sees
  // an exact message and keeps all saved round data; they are not production
  // faults and should not mint Sentry incidents.
  'qualifier_closed',
  'qualifier_round_limit_reached',
  'qualifier_round_already_exists',
  // A roster delete was correctly stopped because it would strand an
  // unfinished player round. The action provides the coach's next step and
  // keeps the round intact, so this is a handled warning, not a Sentry error.
  'active_round_in_progress',
]);

/**
 * Success-equivalent outcomes where the caller has already reconciled state
 * locally or will retry after the native session finishes propagating. They
 * are operationally useful at info level, but must not appear as warnings in
 * the operator error queue.
 */
const ROUTINE_RECONCILIATION_CODES: ReadonlySet<string> = new Set([
  // 'shot_not_found' REMOVED (A6, 2026-09-02): it still reconciles the
  // client's local state (the stale shot reference is dropped, not retried
  // or reported as an error), but a shot the server has confirmed absent is
  // a real loss signal worth an operator's attention if it recurs for one
  // player — it now falls through to EXPECTED_SOFT_FAILURE_CODES below,
  // which tiers it 'warning' rather than collapsing it to 'info' here.
  'UNAUTHORIZED_RETRYABLE',
]);

/*
 * Genuinely empty, nothing-failed outcomes ('info', skipSentry — one tier
 * quieter than EXPECTED_SOFT_FAILURE_CODES: those are still benign soft
 * *failures*; these were never a failure to begin with) are classified via
 * EXPECTED_EMPTY_STATE_CODES imported from
 * src/lib/view-state/expected-empty-states.ts — ONE registry shared with the
 * UI empty-state surfaces, so user-facing copy and telemetry classification
 * key off the same codes and cannot drift apart. The global-classification
 * CONTRACT lives there too. Severity plumbing: incident-feed's default view
 * excludes only 'info'; overview KPIs count severity IN ('error','critical').
 */

export function extractActionSoftFailure(
  result: unknown,
): { message: string; code: string | null } | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
  const record = result as Record<string, unknown>;

  if (record.success === false) {
    const message =
      (typeof record.error === 'string' && record.error.trim()) ||
      (typeof record.message === 'string' && record.message.trim()) ||
      'Action returned success: false';
    const code = typeof record.code === 'string' ? record.code : null;
    return { message, code };
  }

  if (record.ok === false) {
    const message =
      (typeof record.error === 'string' && record.error.trim()) ||
      (typeof record.message === 'string' && record.message.trim()) ||
      'Action returned ok: false';
    const code = typeof record.code === 'string' ? record.code : null;
    return { message, code };
  }

  // { data: null, error: '...' } result envelopes without an explicit success flag.
  if (
    record.data === null &&
    typeof record.error === 'string' &&
    record.error.trim().length > 0
  ) {
    return { message: record.error.trim(), code: null };
  }

  return null;
}

export function isExpectedSoftFailureMessage(message: string, code?: string | null): boolean {
  if (code && EXPECTED_SOFT_FAILURE_CODES.has(code)) return true;
  if (isExpectedAuthNoise(message)) return true;
  if (isUserInputRejection(message)) return true;
  return EXPECTED_SOFT_FAILURE_PATTERNS.some((pattern) => pattern.test(message.trim()));
}

/** True when the message is a correct response to user input, not a failure. */
export function isUserInputRejection(message: string): boolean {
  const text = message.trim();
  return USER_INPUT_REJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

/** True for a stable `code` marking a routine empty-state, not a failure. */
export function isExpectedEmptyStateCode(code: string | null): boolean {
  return code != null && EXPECTED_EMPTY_STATE_CODES.has(code);
}

type SoftFailureSeverity = 'info' | 'warning' | 'error';

function severityForSoftFailure(message: string, code: string | null): SoftFailureSeverity {
  if (code != null && ROUTINE_RECONCILIATION_CODES.has(code)) return 'info';
  if (isExpectedEmptyStateCode(code)) return 'info';
  if (isUserInputRejection(message)) return 'info';
  return isExpectedSoftFailureMessage(message, code) ? 'warning' : 'error';
}

/**
 * The shared verdict for one soft-failure outcome, for consumers OUTSIDE this
 * module's own `observeActionSoftFailure` path.
 *
 * A single engine outcome is observed by several independent consumers — the
 * withAdminObserved wrapper below, `postRoundTrigger`, and the CoachHelm
 * safety-net cron. They must all reach the SAME severity for the same
 * `code`, or one routine outcome is logged as 'info' by one consumer and as
 * a live 'error' (plus a Sentry capture) by the next, which is how expected
 * roster/empty states kept surfacing as incidents. Exported from here — not
 * from any one consumer — so no consumer has to depend on another, and so
 * adding a code to the sets above updates every verdict at once.
 */
export function classifySoftFailure(
  message: string,
  code: string | null,
): { severity: SoftFailureSeverity; skipSentry: boolean } {
  const severity = severityForSoftFailure(message, code);
  // 'info' and 'warning' are both routine — never worth a Sentry capture.
  return { severity, skipSentry: severity !== 'error' };
}

/**
 * True when a returned envelope says its impl already wrote the Bridge row for
 * this outcome: `details.bridgeLogged === true`.
 */
function isBridgeLoggedByImpl(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false;
  const details = (result as Record<string, unknown>).details;
  return (
    !!details &&
    typeof details === 'object' &&
    (details as Record<string, unknown>).bridgeLogged === true
  );
}

/**
 * Helm Bridge capture class #3 — server actions that return `{ success: false }`
 * instead of throwing. Never changes the action result.
 *
 * Returns a promise that resolves once the Bridge write is SCHEDULED past the
 * response (request scope) or has been awaited under a bound (elsewhere) —
 * never rejects. Callers that cannot await it lose nothing: on the awaited
 * path the write is started synchronously, and on the scheduled path Next
 * owns its completion.
 */
export function observeActionSoftFailure(
  result: unknown,
  context: ActionSoftFailureContext,
): Promise<void> {
  const failure = extractActionSoftFailure(result);
  if (!failure) return Promise.resolve();
  // The impl already filed this expected empty state under its own fingerprint
  // (e.g. `round-floor:<player>`); a second envelope row is Bridge noise.
  // Honored only at 'info' — a real failure is never hidden by the flag.
  if (
    severityForSoftFailure(failure.message, failure.code) === 'info' &&
    isBridgeLoggedByImpl(result)
  ) {
    return Promise.resolve();
  }

  const throttleKey = `soft:${context.action}:${failure.code ?? failure.message.slice(0, 120)}`;
  if (!shouldEmit(throttleKey)) return Promise.resolve();

  const collapsedCount = drainCollapsedCount(throttleKey);
  const severity = severityForSoftFailure(failure.message, failure.code);

  // A provider fault can reach this capture class through a RETURNED envelope
  // rather than a throw, and arrive with no `code` — because for these the
  // summary IS the payload. `schedule-image.ts` classifies the fault itself,
  // logs `provider_vercel_ai_gateway_credit_exhausted`, then returns
  // `{ success: false, error: <summary> }`; the withAdminObserved wrapper
  // observes that envelope and filed the SAME outage a second time with
  // errorCode null.
  //
  // The cost is not double-counting. `auto-resolve.ts` exempts a fingerprint
  // from release-based resolution only via isOperatorGatedFaultCode(errorCode),
  // so the unclassified copy is eligible to be auto-closed by the next deploy
  // while the account behind it is still out of credit — and no deploy has ever
  // topped up a billing account. Production, 2026-08-09: fingerprint 1ace6e9f
  // carried the code, 737d7332 carried null, one outage.
  //
  // Recovering it from the message is sound because that message was PRODUCED
  // by `summarise()` in provider-fault.ts, so it is the module's own wording
  // being read back — not a guess at arbitrary prose. An envelope that already
  // carries its own `code` keeps it: the impl's classification wins over ours.
  const providerCode = failure.code
    ? null
    : (classifyProviderFault(failure.message)?.code ?? null);
  // 'info' (expected empty-state) and 'warning' (expected soft failure) are
  // both routine — never worth a Sentry capture. Only real 'error' outcomes
  // get sent.
  const skipSentry = severity !== 'error';
  const logContext = {
    ...context,
    title: `[${context.action}] ${failure.message}`.slice(0, 500),
    handled: true,
    skipSentry,
    errorCode: failure.code ?? providerCode ?? undefined,
    fingerprint: ['server_action_soft', context.feature ?? context.featureArea ?? 'unknown', context.action],
    metadata: {
      ...(context.metadata ?? {}),
      soft_failure: true,
      ...(collapsedCount > 0 ? { collapsed_count: collapsedCount } : {}),
    },
  };

  // logServerError's severity param intentionally excludes 'info' (that
  // tier belongs to logServerEvent) — route empty-state outcomes there so
  // they land in admin_events at 'info' without widening logServerError's
  // contract for every other caller of this shared capture class.
  //
  // Scheduled, not `void`ed: observability must never change action results,
  // and a detached promise is also one Vercel drops once the response is sent.
  return scheduleBridgeWrite(() =>
    severity === 'info'
      ? logServerEvent(failure.message, logContext, 'info')
      : logServerError(failure.message, logContext, severity),
  ).then(() => undefined);
}
