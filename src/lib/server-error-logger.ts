// This module is intentionally NOT `'use server'`. A file-level `'use server'`
// publishes every exported async function as a public, directly-POSTable
// Server Action endpoint — whether or not any client component imports it.
// logServerError/logServerException/logServerEvent write via the service-role
// admin client and must only ever be called from server code. Precedent:
// src/lib/golf/progress-drivers.ts:1-28.
//
// It deliberately does NOT `import 'server-only'`, even though every exported
// function here is server-only in intent. This module is reached from client
// components through admin/rls-denial.ts -> supabase/fetch-all-rows.ts ->
// use-calendar-range-events.ts / use-task-realtime.ts, so the marker hard-fails
// the build for /golf/dashboard/calendar and /golf/dashboard/tasks. A runtime
// `typeof window` guard does not help: the bundler still places the module in
// the client graph, and `server-only` throws at build time, not at call time.
// The security property that matters is already enforced above — dropping the
// file-level `'use server'` is what stops these being public POST endpoints.
// Removing the client-side reachability of this module is tracked separately;
// it needs fetch-all-rows.ts to stop depending on the admin logger.

import * as Sentry from '@sentry/nextjs';
import {
  collapseEmailsForGrouping,
  redactFreeTextForStorage,
} from '@/lib/observability/redact-pii';
import { shouldPersistAdminTables, getRuntimeEnv } from '@/lib/telemetry-gate';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Json } from '@/lib/types/database';
import { buildIncidentSignature, type IncidentSeverity } from '@/lib/admin/incident-grouping';
import { classifyTraceFeature, classifyTraceSurface } from '@/lib/error-trace-classification';
import { markBridgeLogged } from '@/lib/bridge-logged-marker';
import { getRequestId, getRequestUserId, isRequestUserIdUnverified } from '@/lib/admin/request-context';
import {
  collapseEmbeddedHtml,
  collapseEmbeddedRawJsonDump,
  collapseHtmlErrorPages,
  describeError,
} from '@/lib/utils/describe-error';
import { redactSensitiveUrl } from '@/lib/security/redact-url';
import { resolveFeatureKey } from '@/lib/admin/feature-registry';
import { absorbIntoRecentEvent } from '@/lib/admin/durable-collapse';
import { drainCollapsedCount, releaseEmit, shouldEmit } from '@/lib/admin/emit-throttle';
import { ambientIsBackgroundWork, ambientUiSurface, CLUBHOUSE_UI } from '@/lib/observability/ui-surface';

export type ServerTraceSeverity = 'info' | 'warning' | 'error' | 'critical';
export type ServerTraceSource =
  | 'server_action'
  | 'route_handler'
  | 'server_component'
  | 'background_job'
  | 'request_hook'
  | 'rls_denial'
  | 'auth'
  | 'cron'
  | 'integrity';

interface RoundErrorContext {
  action: string;
  title?: string;
  route?: string | null;
  url?: string | null;
  featureArea?: string | null;
  /**
   * Helm Bridge: canonical feature key from
   * src/lib/admin/feature-registry.ts (FEATURE_COVERAGE.md §1). Written to
   * admin_events.feature (W15 Task 1 migration). Distinct from the older
   * free-text `featureArea` — both are kept for continuity of saved Sentry
   * searches tagged on `feature_area`.
   */
  feature?: string | null;
  source?: ServerTraceSource;
  statusCode?: number | null;
  requestId?: string | null;
  /** Sentry trace id. Auto-populated from the active span when not explicitly passed — see enrichTraceContext. */
  traceId?: string | null;
  /** Opaque workflow correlation ID from the flight recorder. Never auth data. */
  helmTraceId?: string | null;
  /** Canonical expected workflow step active when the error was recorded. */
  traceStep?: string | null;
  parentTraceStep?: string | null;
  runtime?: 'nodejs' | 'edge' | 'unknown';
  handled?: boolean;
  roundId?: string | null;
  playerId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  holesCount?: number;
  shotsCount?: number;
  errorCode?: string;
  errorHint?: string;
  errorDetails?: string;
  fingerprint?: string[];
  tags?: Record<string, string | number | boolean | null | undefined>;
  metadata?: Record<string, unknown>;
  extra?: Record<string, unknown>;
  /**
   * When true, suppress the Sentry capture for this trace (the error_logs +
   * admin_events rows are still written). Use for ROUTINE operational telemetry
   * — threshold starvation, philosophy-gate filters, handled-degradation
   * fallbacks — that should stay discoverable in the admin feed + console
   * without creating Sentry issues that drown out real bugs.
   */
  skipSentry?: boolean;
  /** Helm Bridge wayfinding: which product surface emitted this. */
  sport?: 'golf' | 'baseball' | 'shared';
  /** Helm Bridge: owning team (golf_teams.id or baseball_teams.id). */
  teamId?: string | null;
  /**
   * Helm Bridge: single stable DB grouping key written to
   * admin_events.fingerprint. Distinct from the Sentry `fingerprint`
   * string[] above. Defaults to buildIncidentSignature(severity, errorCode,
   * route, message) so identical failures collapse in the triage queue.
   */
  dbFingerprint?: string;
  /**
   * Helm Bridge: absorb this occurrence into the most recent UNRESOLVED
   * admin_events row with the same fingerprint (15-minute window) instead of
   * inserting, bumping that row's `metadata.metadata.collapsed_count`.
   * Defaults to true for `provider_*` error codes — an upstream fault is one
   * incident however many lambdas notice it — and false otherwise. See
   * durable-collapse.ts for why the per-process throttle was not enough.
   */
  durableCollapse?: boolean;
}

/** A release as the browser path stores it (api/log-error RELEASE_PATTERN): a commit SHA or a dotted version name. */
const RELEASE_PATTERN = /^[\w.-]{1,64}$/;

/**
 * The deploy that wrote a server row: the stamped release (a CLI deploy stamps NEXT_PUBLIC_SENTRY_RELEASE and leaves
 * VERCEL_GIT_COMMIT_SHA empty, docs/setup/DEPLOY.md), else Vercel's commit SHA, as next.config.mjs picks Sentry's.
 * Browser rows carry the tab's release since #2667; server rows carried none, so a spike on the Bridge (every Clubhouse
 * loader failure is a server row) could not be tied to a deploy.
 */
function serverRelease(): string | null {
  const release = process.env.NEXT_PUBLIC_SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA || '';
  return RELEASE_PATTERN.test(release) ? release : null;
}

const SENTRY_SEVERITY_MAP: Record<ServerTraceSeverity, Sentry.SeverityLevel> = {
  info: 'info',
  warning: 'warning',
  error: 'error',
  critical: 'fatal',
};

// Every sink reads this: error_logs.context, admin_events.metadata and Sentry's
// server_trace context. A gateway HTML page a caller passed in metadata (a
// PostgrestError as `dbError`, 2026-10-22 fae748c7) is collapsed to its title here.
function normalizeContext(context: RoundErrorContext, traceMessage?: string): Record<string, unknown> {
  return collapseHtmlErrorPages(JSON.parse(JSON.stringify({
    action: context.action,
    route: context.route ?? null,
    url: redactSensitiveUrl(context.url ?? null),
    featureArea: context.featureArea ?? null,
    feature: resolveFeatureKey(context.feature, context.featureArea),
    source: context.source ?? 'server_action',
    statusCode: context.statusCode ?? null,
    requestId: context.requestId ?? null,
    traceId: context.traceId ?? null,
    helmTraceId: context.helmTraceId ?? null,
    traceStep: context.traceStep ?? null,
    parentTraceStep: context.parentTraceStep ?? null,
    runtime: context.runtime ?? process.env.NEXT_RUNTIME ?? 'nodejs',
    handled: context.handled ?? true,
    roundId: context.roundId ?? null,
    playerId: context.playerId ?? null,
    userId: context.userId ?? null,
    userEmail: context.userEmail ?? null,
    holesCount: context.holesCount ?? null,
    shotsCount: context.shotsCount ?? null,
    errorCode: context.errorCode ?? null,
    errorHint: context.errorHint ?? null,
    errorDetails: context.errorDetails ?? null,
    tags: context.tags ?? {},
    metadata: context.metadata ?? {},
    extra: context.extra ?? {},
    sport: context.sport ?? null,
    teamId: context.teamId ?? null,
    // The product UI at the top level too, where the browser path writes it (error_logs.context.ui,
    // admin_events.metadata.ui), so the Bridge's Clubhouse-only views read one key for both writers.
    // Present only when tagged, so an untagged row keeps its old shape.
    ...(typeof context.tags?.ui === 'string' && context.tags.ui ? { ui: context.tags.ui } : {}),
    ...(traceMessage ? { trace_message: traceMessage.slice(0, 2000) } : {}),
    // Only reached when shouldPersistAdminTables() is true (writeAdminTables
    // is called after that gate), so this is always 'production' in practice
    // today — tagged explicitly so a future gate regression is visible in
    // the row itself, not just inferred from the gate having passed.
    runtimeEnv: getRuntimeEnv(),
  })));
}

function buildAdminTitle(message: string, context: RoundErrorContext, severity: ServerTraceSeverity): string {
  if (context.title?.trim()) {
    return context.title.trim().slice(0, 500);
  }

  const actionPrefix = context.action ? `[${context.action}] ` : '';
  const fallback = `${actionPrefix}${message}`;

  if (severity === 'critical') {
    return `Critical: ${fallback}`.slice(0, 500);
  }

  return fallback.slice(0, 500);
}

function buildUrl(context: RoundErrorContext): string | null {
  if (context.url) return redactSensitiveUrl(context.url);
  if (context.route) return context.route;
  if (context.action) return `/server/${context.action}`;
  return null;
}

/**
 * The Sentry grouping key. An explicit `context.fingerprint` always wins; the
 * default is the SAME incident signature written to `admin_events.fingerprint`,
 * so one Bridge incident is one Sentry issue and the two surfaces agree.
 *
 * It used to be `[source, featureArea, action, errorCode ?? severity]`. That
 * was stable but unrelated to the Bridge's own grouping, and once the
 * synthetic error below started carrying a real message the default grouping
 * had to be pinned explicitly anyway — so it is pinned to the key the Bridge
 * already uses rather than to a second one.
 */
function buildFingerprint(context: RoundErrorContext, dbFingerprint: string): string[] {
  if (context.fingerprint?.length) {
    return context.fingerprint;
  }
  return ['helm-server-trace', dbFingerprint];
}

/**
 * The single stable DB grouping key for this trace — `admin_events.fingerprint`
 * and, by default, the Sentry fingerprint. Provider faults hash on their code
 * alone (see buildIncidentSignature), so the same fault is one key across
 * call sites, routes, wording and severity.
 */
function resolveDbFingerprint(
  message: string,
  context: RoundErrorContext,
  severity: ServerTraceSeverity,
): string {
  return (
    context.dbFingerprint ??
    buildIncidentSignature({
      severity: severity as IncidentSeverity,
      errorCode: context.errorCode ?? null,
      route: context.route ?? context.url ?? null,
      // Collapsed, not masked: see the note at the message assignment in
      // captureServerTrace. A per-address mask still fragments a grouping key.
      message: collapseEmailsForGrouping(message),
    })
  );
}

/** Whether this trace should be absorbed into an open row rather than inserted. */
/**
 * Database-saturation signals: the database (or PostgREST's pool in front of
 * it) is overloaded, so every caller that touches it fails the same way at
 * once. 57014 = statement timeout, PGRST003 = timed out acquiring a pool
 * connection, PGRST002 = could not load the schema cache, 53300 = too many
 * connections. Most call sites log only the message, so the message shapes
 * are matched too.
 */
const DB_SATURATION_CODES = new Set(['57014', 'PGRST003', 'PGRST002', '53300']);
const DB_SATURATION_MESSAGE =
  /canceling statement due to statement timeout|could not query the database for the schema cache|timed out acquiring connection from connection pool|too many connections/i;

/**
 * Per-process window for identical database-saturation rows. During the
 * 2026-09-24 pool-exhaustion brownout every failing read also wrote an
 * error_logs row and an admin_events row, so the logger itself added load to
 * the saturated database it was reporting on. Within this window a repeat of
 * the SAME fingerprint writes nothing; the next row that does get written
 * carries the suppressed count in `metadata.collapsed_count`, which the
 * Bridge already reads (Noise Charter N4, emit-throttle.ts). Sentry capture
 * is unaffected.
 */
export const DB_SATURATION_WRITE_WINDOW_MS = 60_000;

function isDbSaturationTrace(message: string, context: RoundErrorContext): boolean {
  const extraCode = (context.extra as { errorCode?: unknown } | undefined)?.errorCode;
  const codes = [context.errorCode, typeof extraCode === 'string' ? extraCode : null];
  if (codes.some((code) => code != null && DB_SATURATION_CODES.has(code))) return true;
  return DB_SATURATION_MESSAGE.test(message);
}

function shouldCollapseDurably(context: RoundErrorContext): boolean {
  return context.durableCollapse ?? Boolean(context.errorCode?.startsWith('provider_'));
}

/** Infer sport when legacy emitters omit context.sport (most baseball actions pre-withBaseballAction). */
function inferSport(message: string, context: RoundErrorContext): NonNullable<RoundErrorContext['sport']> | null {
  if (context.sport) return context.sport;
  const probe = `${context.route ?? ''} ${context.url ?? ''} ${context.action ?? ''}`;
  const classified = classifyTraceSurface(probe, context.action ?? null);
  if (classified.sport) return classified.sport;
  if (/baseball/i.test(message)) return 'baseball';
  if (/\bgolf\b|coachhelm/i.test(message)) return 'golf';
  return null;
}

function enrichTraceContext(message: string, rawContext: RoundErrorContext, severity?: ServerTraceSeverity): RoundErrorContext {
  // Default requestId from the ambient correlation scope opened by
  // withAdminObserved. Done HERE, centrally, because the per-call-site
  // approach is the one that demonstrably failed: the field existed for
  // months and not one of ~60 call sites ever passed it. An explicitly
  // supplied requestId always wins.
  const ambientRequestId = getRequestId();
  // Same defaulting shape as requestId above, and the same reasoning: a
  // per-call-site "please pass traceId" convention is the design that
  // already failed once for requestId. getActiveSpan() reads whatever trace
  // is live on the current async context — the request-action span opened
  // by Sentry's own Next.js instrumentation, or a roundStage() child span
  // when one is active — so this line is what lets a Golf Tracer /
  // admin_events row be joined back to its Sentry trace with no call-site
  // changes anywhere.
  // Defensive: several test suites mock '@sentry/nextjs' with a partial
  // surface that predates this field (getActiveSpan undefined on the mock).
  // Observability must never be able to throw inside a logging call itself —
  // same rule as withSupabaseTracing.
  let ambientTraceId: string | null;
  try {
    ambientTraceId = Sentry.getActiveSpan()?.spanContext().traceId ?? null;
  } catch {
    ambientTraceId = null;
  }
  const withRequestId: RoundErrorContext =
    rawContext.requestId || !ambientRequestId
      ? rawContext
      : { ...rawContext, requestId: ambientRequestId };
  const withTraceId: RoundErrorContext =
    withRequestId.traceId || !ambientTraceId
      ? withRequestId
      : { ...withRequestId, traceId: ambientTraceId };

  // Same defaulting shape, same reasoning, as requestId and traceId above —
  // and the same measured failure. `userId` was plumbed to both Bridge tables,
  // the Sentry scope and the /admin/errors detail view, but only 38% of
  // production error rows carried one (server actions: 39%), because it
  // depended on ~583 auth call sites each remembering to pass it. The ambient
  // value is written once by createClient()'s auth wrapper. An explicitly
  // supplied userId always wins.
  //
  // ATTRIBUTION ONLY. `userIdUnverified` is surfaced so an operator can see
  // that a subject came from a session GoTrue rejected — which is the normal
  // case for "session expired mid-round" — rather than silently presenting it
  // as a confirmed identity.
  //
  // `user_id_unverified` means "getUser() did not return this id", NOT "this
  // session is bad". It also fires when the auth check itself failed in
  // transit (the `isTransientAuthCheckFailure` case), where the user's session
  // is very likely fine. Read it as a confidence marker on the ATTRIBUTION,
  // never as evidence about the user's auth state.
  const ambientUserId = getRequestUserId();
  const context: RoundErrorContext =
    withTraceId.userId || !ambientUserId
      ? withTraceId
      : {
          ...withTraceId,
          userId: ambientUserId,
          ...(isRequestUserIdUnverified()
            ? { tags: { ...(withTraceId.tags ?? {}), user_id_unverified: 'true' } }
            : {}),
        };

  const ambient = withAmbientUi(context);
  const sport = inferSport(message, ambient);
  const tagged = withGolfBackgroundUi(ambient, sport, severity);
  if (!sport) return tagged;
  const classified = classifyTraceFeature(
    { route: context.route ?? null, url: context.url ?? null, action: context.action ?? null },
    message,
  );
  return {
    ...tagged,
    sport,
    feature: tagged.feature ?? classified.feature ?? resolveFeatureKey(null, tagged.featureArea),
  };
}

/**
 * Default `tags.ui` from the request being served, the same way requestId, traceId and userId are defaulted above:
 * a server action, a CoachHelm chat turn or a round save that fails while serving Clubhouse logs with no `ui` tag of
 * its own, and the Bridge's Clubhouse-only views (src/lib/admin/bridge-scope.ts) would not see it. The ambient read
 * is in-memory and never throws (see ambientUiSurface). An explicit `tags.ui` from the caller always wins, and an
 * unknown UI leaves the context exactly as it was.
 */
function withAmbientUi(context: RoundErrorContext): RoundErrorContext {
  if (context.tags?.ui) return context;
  const ui = ambientUiSurface();
  if (!ui) return context;
  return { ...context, tags: { ...(context.tags ?? {}), ui } };
}

/**
 * A golf warning or error from background work (a cron, the job queue, a webhook, or work that outlived its request)
 * is tagged Clubhouse too: Clubhouse is the only golf coach and player UI, so the person it failed for is a Clubhouse
 * user. Without this, a push that failed for 9 golf people on 2026-11-18 was hidden from the Bridge's Clubhouse-only
 * views whenever the queue sent it, and shown when a Clubhouse request did. Info rows (integrity passes, sweep
 * chatter) stay untagged, an admin page's request is not background, and an explicit or ambient tag always wins.
 */
function withGolfBackgroundUi(
  context: RoundErrorContext,
  sport: RoundErrorContext['sport'] | null,
  severity: ServerTraceSeverity | undefined,
): RoundErrorContext {
  if (context.tags?.ui || sport !== 'golf' || !severity || severity === 'info') return context;
  if (!ambientIsBackgroundWork()) return context;
  return { ...context, tags: { ...(context.tags ?? {}), ui: CLUBHOUSE_UI } };
}

// Ceiling on 'bridge_write_failed' Sentry alerts (mirrors instrumentation.ts's
// BRIDGE_PROCESS_WRITE_LIMIT for the process-level fallback path). Without
// this, a Supabase outage — the exact scenario the Bridge exists to surface —
// turns every failed error_logs/admin_events insert across the whole app
// into its own unbounded Sentry issue.
const BRIDGE_WRITE_FAILURE_ALERT_LIMIT = 5;
let bridgeWriteFailureWindowStart = Date.now();
let bridgeWriteFailureCount = 0;

function allowBridgeWriteFailureAlert(): boolean {
  const now = Date.now();
  if (now - bridgeWriteFailureWindowStart > 60_000) {
    bridgeWriteFailureWindowStart = now;
    bridgeWriteFailureCount = 0;
  }
  bridgeWriteFailureCount += 1;
  return bridgeWriteFailureCount <= BRIDGE_WRITE_FAILURE_ALERT_LIMIT;
}

type BridgeWriteResult = {
  error?: { code?: string; message?: string } | null;
};

function isTransientBridgeWriteFailure(error: unknown): boolean {
  const message = error instanceof Error
    ? error.message
    : (error as { message?: string } | null)?.message ?? String(error);
  return /fetch failed|network|load failed|timed? ?out|econnreset|socket/i.test(message);
}

async function retryTransientBridgeWrite(
  write: () => PromiseLike<BridgeWriteResult>,
): Promise<BridgeWriteResult> {
  try {
    const first = await write();
    if (!first.error || !isTransientBridgeWriteFailure(first.error)) return first;
  } catch (error) {
    if (!isTransientBridgeWriteFailure(error)) throw error;
  }

  // Rows carry a caller-generated UUID and are upserted below, making this
  // one retry idempotent even if the first HTTP response was lost after the
  // database committed it.
  return await write();
}

/** Max `error.cause` levels walked. Bounded so a pathological (or cyclic)
 *  chain can never turn one log write into an unbounded string build. */
const MAX_CAUSE_DEPTH = 5;
const STACK_BUDGET = 8000;

/**
 * Report a redaction failure without ever becoming one. Passed as the
 * `onError` hook to the shared `redactFreeTextForStorage`, which returns a
 * withheld-content placeholder regardless — so this is telemetry about the
 * failure, never the thing that decides whether the row gets written.
 */
function reportRedactionFailure(error: unknown, field: 'stack' | 'message'): void {
  console.error(
    `[ServerErrorLogger] ${field} redaction failed; persisting a placeholder instead of the raw value`,
    describeError(error),
  );
  try {
    Sentry.captureException(error, {
      tags: { component: 'server-error-logger-redaction', field },
    });
  } catch {
    // Sentry must never block this path either.
  }
}

/**
 * Serialises `error.stack` PLUS its `error.cause` chain into the single
 * `stack` string persisted to error_logs.stack / admin_events.stack_trace.
 *
 * Why: `new Error('save failed', { cause: pgError })` is the standard V8
 * wrapping idiom, but `Error.prototype.stack` does NOT include the cause —
 * so the Bridge's own tables (the ones /admin/errors actually reads) were
 * keeping only the wrapper's stack and silently dropping the root cause.
 * Sentry chains `.cause` natively, which is exactly why this was invisible:
 * Sentry had the real cause and the Bridge did not.
 *
 * Cycle-safe (a `cause` that points back at an ancestor stops the walk) and
 * budget-bounded — never returns more than STACK_BUDGET characters.
 */
function buildStackWithCauseChain(error: unknown): string | null {
  const root = error instanceof Error ? error : null;
  if (!root) return null;

  const parts: string[] = [root.stack ?? `${root.name}: ${root.message}`];
  const seen = new Set<unknown>([root]);

  let current: unknown = (root as { cause?: unknown }).cause;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current != null; depth++) {
    if (seen.has(current)) {
      parts.push('Caused by: [circular cause reference]');
      break;
    }
    seen.add(current);

    if (current instanceof Error) {
      parts.push(`Caused by: ${current.stack ?? `${current.name}: ${current.message}`}`);
      current = (current as { cause?: unknown }).cause;
      continue;
    }

    // Supabase/Postgres reject with plain objects ({ code, message, details,
    // hint }), not Error instances — that shape is the single most valuable
    // cause in this codebase, so serialise it rather than skipping it.
    if (typeof current === 'object') {
      let rendered: string;
      try {
        rendered = JSON.stringify(current);
      } catch {
        rendered = '[unserialisable cause]';
      }
      parts.push(`Caused by: ${rendered}`);
    } else {
      parts.push(`Caused by: ${String(current)}`);
    }
    break;
  }

  return redactFreeTextForStorage(parts.join('\n'), STACK_BUDGET, (err) =>
    reportRedactionFailure(err, 'stack'),
  );
}

async function writeAdminTables(
  message: string,
  error: Error | null,
  context: RoundErrorContext,
  severity: ServerTraceSeverity
) {
  const enriched = enrichTraceContext(message, context, severity);
  const admin = createAdminClient();
  const normalizedContext = normalizeContext(enriched);
  const url = buildUrl(enriched);
  const title = buildAdminTitle(message, enriched, severity);
  const stack = buildStackWithCauseChain(error);
  const timestamp = new Date().toISOString();
  const errorLogId = crypto.randomUUID();
  const adminEventId = crypto.randomUUID();

  const dbFingerprint = resolveDbFingerprint(message, context, severity);

  // Database-saturation write throttle (see DB_SATURATION_WRITE_WINDOW_MS).
  // `throttleKey` stays null for every other trace, which writes as before.
  let throttleKey: string | null = null;
  let throttledCount = 0;
  if (isDbSaturationTrace(message, context)) {
    throttleKey = `db-saturation::${dbFingerprint}`;
    if (!shouldEmit(throttleKey, DB_SATURATION_WRITE_WINDOW_MS)) return;
    throttledCount = drainCollapsedCount(throttleKey);
    if (throttledCount > 0) {
      const meta = (normalizedContext.metadata ?? {}) as Record<string, unknown>;
      const prior = typeof meta.collapsed_count === 'number' && Number.isFinite(meta.collapsed_count)
        ? meta.collapsed_count
        : 0;
      normalizedContext.metadata = { ...meta, collapsed_count: prior + throttledCount };
    }
  }

  const writeErrorLog = () => admin.from('error_logs').upsert({
    id: errorLogId,
    message: message.slice(0, 2000),
    severity,
    stack,
    context: normalizedContext as Json,
    // `enriched`, not `context` — so both Bridge writers read one value.
    // Not a live bug: the sole caller already passes an enriched context and
    // enrichment is idempotent, so `context.userId` matched today. It matched
    // only by that coincidence, and userId is now centrally defaulted, so pin
    // the two writers to the same source rather than to the caller's habit.
    user_id: enriched.userId ?? null,
    url,
    timestamp,
  }, { onConflict: 'id' });

  // Durable flood collapse. The per-process throttle at the call sites
  // collapses repeats within ONE lambda; this absorbs the occurrence into the
  // open row across lambdas. Fails open: any read/update problem falls
  // through to the inserts below, so the signal is never lost to the
  // de-duplication of it.
  if (shouldCollapseDurably(context)) {
    const throttled = context.metadata?.collapsed_count;
    const by = 1 + (typeof throttled === 'number' && Number.isFinite(throttled) ? throttled : 0);
    const outcome = await absorbIntoRecentEvent(admin, { fingerprint: dbFingerprint, by: by + throttledCount });
    if (outcome.collapsed) return;
  }

  const writeAdminEvent = () => admin.from('admin_events').upsert({
    id: adminEventId,
    event_type: 'error',
    title,
    severity,
    message: message.slice(0, 10000),
    metadata: normalizedContext as Json,
    user_id: enriched.userId ?? null,
    user_email: enriched.userEmail ?? null,
    url,
    stack_trace: stack,
    browser_info: null,
    sport: enriched.sport ?? null,
    team_id: enriched.teamId ?? null,
    fingerprint: dbFingerprint,
    source: enriched.source ?? 'server_action',
    feature: resolveFeatureKey(enriched.feature, enriched.featureArea),
    release: serverRelease(),
  }, { onConflict: 'id' });

  const [errorLogResult, adminEventResult] = await Promise.allSettled([
    retryTransientBridgeWrite(writeErrorLog),
    retryTransientBridgeWrite(writeAdminEvent),
  ]);

  // A throttled saturation row that did not land must not silence the next
  // one for a whole window: give the window (and the count it carried) back.
  if (throttleKey) {
    const adminEventLanded = adminEventResult.status === 'fulfilled' && !adminEventResult.value?.error;
    if (!adminEventLanded) releaseEmit(throttleKey, throttledCount);
  }

  // The Bridge's own persistence must never depend on itself to notice it's
  // failing — this only ever falls through to console + Sentry, never back
  // into logServerError/logServerException (that would recurse).
  for (const [table, result] of [
    ['error_logs', errorLogResult],
    ['admin_events', adminEventResult],
  ] as const) {
    const writeError =
      result.status === 'rejected'
        ? result.reason
        : (result.value as { error?: { code?: string; message?: string } } | undefined)?.error;
    if (!writeError) continue;

    const code = (writeError as { code?: string })?.code ?? null;
    const failureMessage = (writeError as { message?: string })?.message ?? String(writeError);
    // console.error is itself captured as a Sentry issue by the client/server
    // console integration. Use warn for the log stream and emit exactly one
    // explicit, stably-grouped issue below.
    console.warn('[ServerErrorLogger] Bridge write failed', { table, code, message: failureMessage });
    if (allowBridgeWriteFailureAlert()) {
      Sentry.captureMessage('bridge_write_failed', {
        level: 'error',
        tags: { table },
        // Stable fingerprint (not per-message) so repeated failures during
        // an outage collapse into one Sentry issue instead of fanning out.
        fingerprint: ['bridge_write_failed'],
      });
    }
  }
}

/** Static Sentry title — user/error copy lives in scope context, not the format string. */
function sentryCaptureTitle(context: RoundErrorContext): string {
  if (context.title?.trim()) {
    return context.title.trim().slice(0, 200);
  }
  return `[${context.action}] server trace`;
}

/**
 * The Error Sentry receives when a caller logged a MESSAGE rather than an
 * exception. Its message is the Sentry issue TITLE, and it used to be the
 * constant 'Server trace error' — six issues in one week all titled
 * "Error: Server trace error", distinguishable only by opening each. Now:
 * `<errorCode>: <short summary>` (the summary is the already-redacted trace
 * message, whitespace-collapsed and capped). Grouping does not depend on this
 * text — buildFingerprint pins it — so a varying title cannot fragment issues.
 */
const SENTRY_TITLE_SUMMARY_CHARS = 160;

function syntheticTraceError(message: string, context: RoundErrorContext): Error {
  const summary = message.replace(/\s+/g, ' ').trim().slice(0, SENTRY_TITLE_SUMMARY_CHARS) || 'server trace';
  const err = new Error(context.errorCode ? `${context.errorCode}: ${summary}` : summary);
  err.name = 'ServerTrace';
  err.cause = message;
  return err;
}

function captureSentryTrace(
  message: string,
  error: Error | null,
  context: RoundErrorContext,
  severity: ServerTraceSeverity,
  forceException: boolean,
) {
  const dbFingerprint = resolveDbFingerprint(message, context, severity);
  Sentry.withScope((scope) => {
    scope.setLevel(SENTRY_SEVERITY_MAP[severity] ?? 'error');
    scope.setTag('action', context.action);
    // The admin_events.fingerprint this trace lands under — lets a Sentry
    // issue be opened at /admin/errors/<fingerprint> without a second lookup.
    scope.setTag('bridge_fingerprint', dbFingerprint);
    scope.setTag('error_source', context.source ?? 'server_action');
    scope.setTag('feature_area', context.featureArea ?? 'unknown');
    scope.setTag('feature', resolveFeatureKey(context.feature, context.featureArea) ?? 'unknown');
    if (context.sport) scope.setTag('sport', context.sport);
    scope.setTag('handled', String(context.handled ?? true));
    if (context.errorCode) scope.setTag('pg_error_code', context.errorCode);
    if (context.statusCode) scope.setTag('http_status', String(context.statusCode));
    if (context.requestId) scope.setTag('request_id', context.requestId);
    if (context.helmTraceId) scope.setTag('helm.trace_id', context.helmTraceId);
    if (context.traceStep) scope.setTag('helm.trace_step', context.traceStep);

    if (context.tags) {
      for (const [key, value] of Object.entries(context.tags)) {
        if (value != null) {
          scope.setTag(key, String(value));
        }
      }
    }

    if (context.userId || context.userEmail) {
      // `user_id_unverified` (set above via context.tags, same source as the
      // admin_events/error_logs rows) is a tag — it doesn't appear on
      // Sentry's User panel, only in the Tags list, so an operator glancing
      // at "User: <id>" would otherwise see no difference from a verified
      // getUser() attribution. `username` IS rendered on the User panel, so
      // mirror the marker there rather than relying on the tag alone.
      scope.setUser({
        id: context.userId ?? undefined,
        email: context.userEmail ?? undefined,
        username: context.tags?.user_id_unverified === 'true' ? 'unverified' : undefined,
      });
    }

    scope.setContext('server_trace', normalizeContext(context, message));
    scope.setFingerprint(buildFingerprint(context, dbFingerprint));

    // Route by severity: info/warning are messages (control-flow signals,
    // skipped-record counters, threshold starvation), error/critical are
    // exceptions. Without this split every logServerEvent(..., 'warning')
    // surfaced in Sentry as an Error issue, drowning out real bugs.
    // forceException=true preserves the original exception path for
    // logServerException callers who explicitly handed us an Error.
    const isMessage =
      !forceException && (severity === 'info' || severity === 'warning');
    const sentryTitle = sentryCaptureTitle(context);
    if (isMessage) {
      Sentry.captureMessage(sentryTitle, SENTRY_SEVERITY_MAP[severity] ?? 'warning');
    } else {
      Sentry.captureException(error ?? syntheticTraceError(message, context));
    }
  });
}

/**
 * Next.js control-flow "errors" (redirect(), notFound(), cookies() during
 * static prerender) are framework signals, not incidents. Logging them
 * produced 130 phantom "Dynamic server usage" admin_events on 2026-07-02/03
 * — one burst per preview build. Match on digest when the original error is
 * intact, and on the message when a wrapper already stringified it.
 */
function isNextControlFlowError(message: string, error: Error | null): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  if (typeof digest === 'string' && (digest === 'DYNAMIC_SERVER_USAGE' || digest.startsWith('NEXT_'))) {
    return true;
  }
  const controlFlowMarker = 'Dynamic server usage:';
  return message.indexOf(controlFlowMarker) !== -1;
}

async function captureServerTrace(
  rawMessage: string,
  context: RoundErrorContext,
  severity: ServerTraceSeverity,
  error?: Error | null,
  forceException = false,
): Promise<void> {
  // Collapse an embedded gateway HTML page HERE, at the single sink, rather
  // than at the 155 call sites that interpolate a raw `error.message` into a
  // template string. One of them (cron.refresh-engagement) put ~6KB of
  // Cloudflare markup into admin_events on 2026-07-29.
  //
  // The size is the lesser problem. That markup carries a unique Ray ID, client
  // IP and to-the-second timestamp, and admin_events fingerprints hash the
  // message — so every occurrence of one outage mints a NEW incident group.
  // collapseEmbeddedHtml keeps the caller's prefix (which says WHICH call
  // failed) and replaces only the HTML with a byte-stable summary, so an outage
  // collapses to one incident with a count instead of dozens of singletons.
  //
  // Same fix, same shape, different upstream failure: collapseEmbeddedRawJsonDump
  // covers postgrest-js's OTHER fallback for an unparseable 2xx body — a
  // truncated JSON response, which puts the raw (near-complete) row payload into
  // `error.message` instead of a page of markup. Found 2026-08-03:
  // `getInsightsForCoach failed: [{"id":"0138a7f6-…` dumped an entire coach's
  // insight feed — a player's putting stats, coaching evidence — into
  // error_logs because the response body simply failed to finish streaming.
  // Then mask email addresses in the message. Measured 2026-08-19: 11 files
  // interpolate a raw address into a trace message, among them
  // send-password-reset.ts, task-reminders.ts, webhooks/resend/route.ts and
  // cron/ingest-gmail-replies.
  //
  // TWO DIFFERENT REDACTIONS, DELIBERATELY, because one form cannot do both
  // jobs. The stored message keeps `a***@school.edu`, since the domain is the
  // diagnostically useful half. But that form is still UNIQUE PER ADDRESS, so
  // it does nothing for the fingerprint -- which groups by string equality, and
  // would still mint a new incident group per recipient. That is exactly the
  // Cloudflare Ray ID fragmentation the HTML collapse above was written to
  // stop. The fingerprint therefore gets the fully-collapsed `<email>` form.
  //
  // Privacy is the secondary benefit and deliberately only that. The acting
  // user's address is stored ON PURPOSE in admin_events.user_email, a
  // structured admin-only column that retention prunes. That is a design
  // decision and is left exactly as it is -- this masks free text, never the
  // columns built to hold identity.
  //
  // Also strips a URL-shaped secret embedded anywhere in the text (a failed
  // fetch/redirect target, a Postgres error echoing an offending value) —
  // this `message` becomes admin_events.message AND, via buildAdminTitle,
  // admin_events.title. See redactFreeTextForStorage's doc comment for why
  // that stopped being purely internal data. 10000 matches
  // writeAdminTables's admin_events.message slice, the larger of its two
  // downstream bounds.
  const message = redactFreeTextForStorage(
    collapseEmbeddedHtml(rawMessage) ?? collapseEmbeddedRawJsonDump(rawMessage) ?? rawMessage,
    10000,
    (err) => reportRedactionFailure(err, 'message'),
  );
  const enriched = enrichTraceContext(message, context, severity);
  const normalizedError = error ?? syntheticTraceError(message, enriched);

  // Skip, don't rethrow: callers already decide how the original error
  // propagates; our only job is to not record framework signals as incidents.
  if (isNextControlFlowError(message, error ?? null)) return;

  if (!enriched.skipSentry) {
    try {
      captureSentryTrace(message, normalizedError, enriched, severity, forceException);
    } catch {
      // Sentry should never block request handling.
    }
  }

  if (!shouldPersistAdminTables()) {
    // `captureServerTrace` already sent the real exception/message to Sentry.
    // The server console integration captures console.error as a *second*
    // issue, and its structured payload becomes an unreadable `[object Object]`
    // title. Keep this diagnostic in the log stream without manufacturing a
    // duplicate issue.
    console.warn('[ServerErrorLogger] not persisted off-prod', {
      severity,
      traceMessage: message,
      action: enriched.action ?? '',
    });
    return;
  }

  try {
    await writeAdminTables(message, normalizedError, enriched, severity);
  } catch {
    console.error('[ServerErrorLogger] Failed to persist trace', {
      traceMessage: message,
      context: enriched,
    });
  }
}

/**
 * Log an error from a server action, route handler, or server component.
 * Writes to Sentry, error_logs, and admin_events so the admin dashboard gets
 * the same incident signal as Sentry.
 */
export async function logServerError(
  message: string,
  context: RoundErrorContext,
  severity: Exclude<ServerTraceSeverity, 'info'> = 'error'
): Promise<void> {
  await captureServerTrace(message, context, severity);
}

/**
 * Capture an exception object while preserving the original stack trace.
 */
export async function logServerException(
  error: Error | unknown,
  context: RoundErrorContext,
  severity: Exclude<ServerTraceSeverity, 'info'> = 'error'
): Promise<void> {
  // `String(error)` on a PostgrestError-shaped object yields the useless
  // '[object Object]' — which is exactly what landed in admin_events for the
  // calendar-load and getCoachDashboardData rows on 2026-09-09, destroying the
  // diagnostic content of the incident. describeError() (already imported
  // above) is this repo's convention for turning an unknown into readable
  // 'code=… msg=… details=… hint=…' text, and is a no-op for real Errors,
  // which take the left branch anyway.
  const normalizedError = error instanceof Error ? error : new Error(describeError(error));
  // Caller explicitly handed us an Error — preserve the exception path so
  // the stack trace is captured even at warning severity.
  await captureServerTrace(normalizedError.message, context, severity, normalizedError, true);
  // Mark the ORIGINAL error object (not normalizedError, which may be a
  // freshly-constructed wrapper) so a subsequent `throw error;` by the
  // caller is recognized by onRequestError as already-logged.
  if (error instanceof Error) {
    markBridgeLogged(error);
  }
}

/**
 * Record non-error server-side signals that should still page the admin team.
 */
export async function logServerEvent(
  message: string,
  context: RoundErrorContext,
  severity: ServerTraceSeverity = 'info'
): Promise<void> {
  await captureServerTrace(message, context, severity);
}
