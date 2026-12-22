<!-- markdownlint-disable MD013 MD022 MD032 MD034 MD037 MD040 MD060 -->
<!-- schema-drift-absent: golf_action, baseball_action -->
<!-- `golf_action`/`baseball_action` below are Sentry metric `feature`
     dimension LITERALS (the fixed string withGolfAction/withBaseballAction
     pass to recordWorkflow) — never database objects, and were never meant
     to be. They only match the golf_*/baseball_* schema-drift identifier
     pattern by naming coincidence with the sport prefix convention. -->
# Feature: Sentry Observability

## Status

- active (platform infrastructure, not a product feature — see
  `memory/registry.yml`'s `integrations.sentry` entry; `npm run
  knowledge:map` only walks the `features:` map, so these files
  legitimately show zero product-feature impact)

## Current State

Two phases of the same "maximum observability" build, on the same files,
documented together because a reader touching `instrumentation-client.ts`
or `instrumentation.ts` needs both halves.

### Client experience (browser `Sentry.init`)

`src/instrumentation-client.ts` builds its `Sentry.init()` options from a
pure function, `src/lib/sentry-client-options.ts`'s
`buildClientSentryOptions(env, hostname)`, so sample rates,
`ignoreErrors`, and `tracePropagationTargets` are unit-testable without
booting the SDK.

Every `tracePropagationTargets` entry is an anchored regex built in
`src/lib/observability/trace-targets.ts`: Sentry matches a string target
anywhere in a URL, so a bare `'localhost'` or Supabase origin would also send
trace headers to look-alike hosts. Datadog RUM's `allowedTracingUrls` uses
the same helper. The server and edge inits (`src/instrumentation.ts`) list only
our app and Supabase origins: with no list, the SDK sends trace headers, the
release and the route name to every site the server fetches. The browser
transport sets
`transportOptions.fetchOptions.credentials: 'omit'`: envelopes go to the
same-origin `/monitoring` tunnel, which Next rewrites to sentry.io, and a
same-origin fetch would otherwise carry the Supabase auth cookie there.

Browser UI profiling reads `NEXT_PUBLIC_SENTRY_PROFILES_SAMPLE_RATE` but
maps it into `profileSessionSampleRate` + `profileLifecycle: 'trace'` —
the installed SDK's `profilesSampleRate` field is deprecated and, verified
by reading the shipped profiler source, never consulted at runtime.
Requires the `Document-Policy: js-profiling` response header, already set
for every route in `next.config.mjs`. Chromium-only — Safari/iOS never
profiles.

Session Replay masks all text and all input values by default
(`maskAllText`/`maskAllInputs: true`), never sets
`networkDetailAllowUrls` (no request/response bodies or headers are ever
captured), and additionally masks two identifying components by a shared
`data-sentry-mask` attribute as defense in depth: `FairwayPlayerCard`
(roster) and `FairwayRecruitCard` (recruiting — name, email, phone).
`blockAllMedia: false` is a deliberate, kept choice.

Third-party error filtering (`thirdPartyErrorFilterIntegration`) drops
events whose stack is entirely third-party script, keyed on
`applicationKey: 'helm-web'` in `next.config.mjs`'s `withSentryConfig`
options — that key only tags first-party modules on PRODUCTION builds
(`withSentryConfig` itself is skipped in dev), so the filter is gated
`!isDev` the same way Replay is, or every dev-mode client error would be
silently dropped.

In-app feedback: `feedbackIntegration({autoInject: false, ...})` — no
floating widget. `ReportProblemButton`
(`src/components/fairway/feedback/ReportProblemButton.tsx`, mounted in
golf Settings) is the only entry point, calling
`Sentry.getFeedback()?.createForm()` and falling back to a plain
`mailto:` + a toast (never a crash) when the SDK/integration is
unavailable.

Breadcrumbs: `recordHelmBreadcrumb(category, message, data?)`
(`src/lib/observability/client-breadcrumbs.ts`) enforces an allow-listed
`data` shape (feature/action/result/count/round_ordinal — never an id,
name, or email) both at the type level and again at runtime, and never
throws. Wired at three round-entry outcome sites: autosave
(`use-shot-state-machine.ts`), per-shot edit save
(`use-edit-shot-modal.ts`), and round submit (`use-continue-round-session.ts`, moved out of `continue-round-client.tsx`).

Tags: `beforeSend` sets the existing coarse `sport` bucket
(admin/lifting/baseball/golf/marketing — untouched, Sentry alert rules key
on these exact values) AND now also sets `feature` via
`error-trace-classification.ts`'s `classifyTraceSurface` — the SAME
classifier `error-logging.ts`'s `logError()` already used to tag its own
events — closing the gap for events that reach Sentry without going
through `logError` (raw exceptions, non-bridge-logged console errors).

Full reference: `docs/observability/SENTRY_CLIENT_EXPERIENCE.md`. Every
`ignoreErrors` pattern is individually justified in
`docs/observability/SENTRY_IGNORE_ERRORS.md`.

### Telemetry vocabulary (server + shared)

The typed telemetry vocabulary Helm's other features instrument against —
not a product feature with user-facing behavior, but the shared layer
`memory/registry.yml`'s other entries route their observability through.

Both `instrumentation.ts` (server) and `instrumentation-client.ts`
(browser) now wire `beforeSendMetric: enforceMetricAttributeAllowlist` and
`beforeSendLog: enforceLogAttributeAllowlist` as a second, independent
line of defence beyond `metrics.ts`'s/`structured-log.ts`'s own
sanitization at the call site — each fails CLOSED on an internal error.
The client `beforeSend` also scrubs a defensive `Set-Cookie`/`set-cookie`
header pair alongside the existing `Cookie`/`Authorization` scrub (a
response header that should never appear on `event.request`, but costs
nothing to strip and the privacy-sentinel suite checks for it explicitly).

Full detail: `docs/observability/SENTRY_TELEMETRY_TAXONOMY.md` (metric
catalogue + dimensions, span ops + `WorkflowOutcome`, the `helmLog`
structured-log schema, the privacy rules that gate all three, and the
Sentry-trace-id <-> Helm-trace-id correlation model). `docs/observability/
SENTRY_SUPABASE_TRACING.md` covers the request-tracing layer this sits
alongside (not duplicated here).

## Primary Entry Points

### Client experience code

- `src/instrumentation-client.ts`
- `src/lib/sentry-client-options.ts`
- `src/lib/observability/client-breadcrumbs.ts`
- `src/components/fairway/feedback/ReportProblemButton.tsx`
- `next.config.mjs` (`withSentryConfig` options block + `headers()`)

### Telemetry vocabulary services

- `src/instrumentation.ts` — server (Node + Edge) `Sentry.init`, `scrubPii`
  (`beforeSend`), `beforeSendMetric`/`beforeSendLog` wiring, `onRequestError`.
- `src/lib/observability/metrics.ts` — the only place a Helm metric name or
  dimension lives; `record{Workflow,Job,Ai,Push,Auth,DbFailure}` +
  `sanitizeMetricAttributes`/`enforceMetricAttributeAllowlist`.
- `src/lib/observability/structured-log.ts` — `helmLog.*` +
  `sanitizeLogAttributes`/`enforceLogAttributeAllowlist`.
- `src/lib/observability/correlation.ts` — `getSentryCorrelation()` /
  `attachHelmTrace()`.
- `src/lib/observability/spans.ts` — the span/attribute vocabulary
  (`roundStage`, `finishWorkflowSpan`, the op constants, `RoundStageOutcome`/
  `WorkflowOutcome`), `safeAttributes`, `describeDbErrorForSpan`.
- `src/lib/observability/redact-pii.ts` — `maskEmails`/`redactEventPii`,
  reused by `structured-log.ts` rather than duplicated.
- `src/lib/observability/supabase-tracing.ts`,
  `src/lib/observability/helm-flight-recorder.ts` — pre-existing; the
  flight recorder's own Sentry-trace-id correlation
  (`sentry_trace_id`/`root_span_id` in `trace_runs.metadata`) predates this
  module and was left as-is (see the taxonomy doc §6.3 for why).

### Tests

- `src/lib/observability/__tests__/**` — `spans.test.ts`, `metrics.test.ts`,
  `structured-log.test.ts`, `correlation.test.ts`,
  `helm-flight-recorder.test.ts`, `client-breadcrumbs.test.ts`, plus the
  pre-existing `supabase-tracing.test.ts`/`golf-round-flight-workflow.test.ts`/
  `vercel-wait-until.test.ts`/`register-process-error-handlers.test.ts`.
- `src/test/observability/**` — `redact-pii.test.ts`,
  `instrumentation-register.test.ts`,
  `instrumentation-privacy-sentinel.test.ts` (server),
  `instrumentation-client-privacy-sentinel.test.ts` (client). The last two
  push a sentinel string through every `beforeSend*` hook and assert it
  never survives.
- `src/lib/__tests__/sentry-client-options.test.ts`,
  `src/lib/security/__tests__/sentry-application-key.test.ts`,
  `sentry-profiling-header.test.ts`, `sentry-replay-privacy.test.ts`,
  `src/components/fairway/feedback/ReportProblemButton.test.tsx` — client
  experience.
- `src/__tests__/instrumentation-held-migration-ignore.test.ts` — the
  server `ignoreErrors` entries for objects whose migration is HELD: each
  drops its exact object on both runtimes, a live object of the same shape
  still pages, and the suite fails once the migration's `HELD.md` row is no
  longer `**HOLD**`.

## Consumers (who instruments AGAINST the telemetry vocabulary)

- `golf_round_lifecycle`/`shot_tracking` — `roundStage`/`classifyAutosaveOutcome`
  (pre-existing, sparse: one `roundStage` call in
  `submitGolfRoundComprehensiveImpl`'s post-submit stats-cache step, one
  `classifyAutosaveOutcome`/`OPERATION` pairing in `savePartialRoundImpl`'s
  RPC call — not a full per-step span vocabulary, and NOT extended by the
  work below). On top of that, `recordWorkflow`/`helmLog`/`attachHelmTrace`
  (metrics.ts / structured-log.ts / correlation.ts, all three listed above)
  are now wired into `createHelmFlightRecorder`'s `finalize` — one shared
  hook covering all four flight-recorder workflows
  (`golf.round.submit`/`golf.round.autosave`/`golf.shot.delete`/
  `golf.shot.add_or_edit`) from every one of `finalize`'s three return
  paths (the real recorder, the disabled-mode no-op, and the
  start-timeout degrade path) — plus `deleteInProgressRoundImpl` ("recover")
  via a local `recordDiscardRoundOutcome` helper, since that action never
  constructs a flight recorder. See
  `memory/ledgers/changes/observability_sentry.md`'s Deliverable 6 entries
  for commits/tests.
- `coachhelm_ai` — `recordAi()`, wired into all 5 production AI SDK call
  sites per Deliverable 5 (see the ledger) via per-call
  `experimental_telemetry`; the `OP_COACHHELM_REQUEST`/
  `OP_COACHHELM_PERSIST` span ops remain a separate, pre-existing surface
  this feature's own commits did not touch.
- `auth_onboarding_join` — `recordAuth()` via
  `src/lib/observability/golf-login-outcome.ts`'s `recordLoginOutcome`,
  called from every one of `loginActionImpl`'s 8 return branches
  (`src/app/golf/actions/auth.ts`).
- Push delivery — `recordPush()`, wired into
  `src/lib/notifications/push.ts`'s `sendPushNotification` (the single-user
  delivery function; `sendBulkPushNotification` is covered transitively,
  since it calls the former per recipient — not separately instrumented).
- The three generic action wrappers — `withGolfAction`/`withBaseballAction`/
  `withLiftingAction` (`src/lib/{golf,baseball,lifting}/with-*-action.ts`)
  each call `recordWorkflow` at their own success/expected-error/unexpected-
  error exit points, dimensioned by `sport`+`action` only (a fixed
  `feature` literal per wrapper — `golf_action`/`baseball_action`/
  `lifting_action` — never a per-call identity dimension like
  round/team/org id, since these wrappers are shared across every action
  they wrap). `withLiftingAction` matched no `feature_id` in
  `memory/registry.yml` as of this writing — a registry gap, not fixed
  here; see that file's own `features:` map before assuming lifting has no
  telemetry-consuming code at all.
- Job/cron surfaces — `recordJobRun`/Sentry Cron Monitor check-ins
  (`src/lib/observability/cron-monitors.ts`,
  `docs/observability/SENTRY_CRON_MONITORS.md`), added in Deliverable 3.
- **Coverage-gaps pass (2026-09-03)** — closed the remaining call-site
  silence Findings §(e) named but Deliverables 1-6 didn't reach:
  `agent-tools.ts`, once in the CoachHelm v3 `chat` folder (this file was removed in the 2026-11-10 CoachHelm chat rebuild)'s five tool-build/read catches
  (`guarded`/`proposeGated`/`executeGated` + their `create_recurring_practice`
  twins) now call `logServerError`; `src/lib/notifications/push.ts`'s
  per-token invoke-failure, per-token thrown-exception, and outermost
  catches now call `logServerEvent`/`logServerException` (previously
  console.error-only); `actions/golf.ts (pre-split)`'s
  `updateGolfEventImpl`/`deleteGolfEventImpl` outer catches (one fully
  bare, one ZodError-only) now call `logServerException`, and
  `updateShotImpl`'s `putt_details`/`approach_miss_details` writes now
  check the resolved `{error}` instead of swallowing every failure
  identically to "table doesn't exist" (CRITICAL per Findings — a real
  write failure previously returned `success:true`);
  `src/app/api/cron/log-retention/route.ts`'s `runAutoResolve` catch now
  calls `logServerException` (previously console.error-only, relying
  solely on the Cron Monitor check-in Deliverable 3 already added for
  visibility). See `memory/ledgers/changes/observability_sentry.md`'s
  matching entry and `docs/observability/SENTRY_COVERAGE_MATRIX.md`
  rows 6, 11, 21, 22, 24, 26 for the corrected per-cell verdicts.

## Business Rules

- A HELD migration's missing RPC, table or column is an environment fact,
  not an incident, when the calling code already handles it. The Supabase
  integration still captures it at the driver, so the server
  `sharedIgnoreErrors` (`src/instrumentation.ts`) lists it by exact object
  name, never as a generic "Could not find" pattern, and the entry is
  deleted in the change that applies the migration (the held-migration test
  enforces it against `supabase/migrations/HELD.md`).
- `ui:clubhouse` is the tag the Bridge's Clubhouse-only views search Sentry by
  (`src/lib/admin/bridge-scope.ts`). The browser session carries it
  (`chTagSession`), a Clubhouse render carries it (`gate.ts`), every
  `server-error-logger` capture carries it when the request was serving
  Clubhouse (`ambientUiSurface`, `src/lib/observability/ui-surface.ts`), and
  `onRequestError` adds it to an unhandled Clubhouse request error. Golf work
  with no Clubhouse request behind it (a cron, job or webhook route, or no
  request at all) carries it too when the row is golf and warning or worse
  (`withGolfBackgroundUi`, `ambientIsBackgroundWork`), because Fairway is
  retired and those failures only reach Clubhouse users. A new capture path
  that bypasses these loses the tag and drops out of the Bridge.
- `ui:bridge` is the Bridge's own pages (`/admin/**` and `/golf/admin/**`,
  `isBridgePath`), written by the same paths from the page address (or, for an
  `/api` route, its Referer). The scoped views list Clubhouse and Bridge rows
  together (owner, 2026-12-01: the Bridge was blind to its own failures);
  Sentry is searched with one list token, `ui:[clubhouse,bridge]`, because two
  `ui:` tokens AND to nothing. BaseballHelm and Lift Lab stay untagged and out
  of the scoped views. E9 (`clubhouseServerHalf`) stays Clubhouse-only.
- Server rows in `admin_events` carry `release` (`serverRelease()` in
  `server-error-logger.ts`: `NEXT_PUBLIC_SENTRY_RELEASE`, else
  `VERCEL_GIT_COMMIT_SHA`, null when neither is a safe short id), the same
  field the client stamps through `/api/log-error`.
- Never capture request/response bodies or auth headers in Replay —
  `networkDetailAllowUrls` stays unset.
- Breadcrumb `data` is allow-listed; never an id, name, or email.
- `tracesSampleRate` is out of scope for the client-experience surface —
  do not change it there; it is owned by the broader Sentry rollout
  decision, not that file.
- The workflow-op instrumentation of actual call sites
  (`actions/golf.ts (pre-split)` etc.) is NOT part of the telemetry
  vocabulary's own code — that vocabulary is what those call sites will
  use, not the instrumentation of them.

## Known Gaps / Deliberate Non-Coverage

- No `admin_events.feature` key for this feature itself — see the
  `observability` block in `memory/registry.yml`'s `integrations.sentry`
  entry for why.
- **The Supabase tracing instrumentation reports a failed query to Sentry
  independently of how the calling code handles it.**
  `import '@supabase/supabase-js/tracing'` +
  `Sentry.instrumentSupabaseClient()` (wired in
  `src/instrumentation-client.ts` and `src/lib/supabase/admin.ts`) flags a
  failed query `handled: no` even when the caller caught the error, logged
  it, and returned a clean result. A Sentry error naming a Supabase
  operation is therefore not evidence of an unhandled bug on its own — the
  question is whether the failing call could be avoided (check a session
  before an RPC, use `.maybeSingle()` where a missing row is expected), not
  whether the catch block is good enough. The one deliberately suppressed
  case is the `TimeoutError: signal timed out` emitted from
  `usePresence.sendHeartbeat`: the hook has no round mutation, serializes
  refreshes, and retries on its next interval. The client `beforeSend` filter
  requires that exact error and source frame, so other Supabase timeouts remain
  visible. See `memory/features/admin-platform.md`'s Known Risk Areas for the companion "most unresolved
  Sentry issues are noise" triage note. (STU, source:
  `supabase-tracing-reports-handled-errors.md`, no date field.)
- **Those auto-captures are regrouped by their Postgres code.** The
  integration (mechanism `auto.db.supabase.postgres`) hangs the code only on
  `hint.originalException.code`, so `fingerprintByPostgresCode` never saw it.
  `src/lib/observability/supabase-error-grouping.ts`, called from both
  `beforeSend` hooks, groups INFRASTRUCTURE codes (PGRST000-003, 08*, 53*,
  57014, 57P0*, 55P03) on the code alone, so one database incident is one
  issue rather than one per call site (2026-09-18: one schema-cache reload
  became 15+ issues). Query-specific codes keep default grouping plus
  `pg:<code>`, and uncoded transport failures group by kind. A deliberate
  fingerprint is never overridden. Measured 2026-09-23: 35 of the top 100
  unresolved issues were these auto-captures.
- **A gateway HTML error page groups on its HTTP status.** When Cloudflare
  answers for Supabase with an HTML page (502, 522, 504), the integration
  throws the whole document as the message, with no code. Each page carries
  its own Ray ID, timestamp and client IP, so default grouping made one issue
  per event (2026-10-22 15:29-15:33Z: one 502 became JAVASCRIPT-NEXTJS-1D6,
  -1D7 and -1D8, all titled "Error: <!DOCTYPE html>"). `gatewayErrorPage`
  keeps the page's `<title>`, tags `http_status`, fingerprints
  `['supabase-gateway', 'http:<status>']`, and replaces the message with
  `Supabase gateway error page: <title>` so the page body (including the
  client IP) is not stored.
- **A gateway HTML page in a server trace's metadata is collapsed too.**
  `logServerError(..., { metadata: { dbError: error } })` passes the
  PostgrestError as is, and on a gateway failure its `message` is the page.
  `normalizeContext` in `src/lib/server-error-logger.ts` runs
  `collapseHtmlErrorPages` (`src/lib/utils/describe-error.ts`) over the whole
  context, so `error_logs.context`, `admin_events.metadata` and Sentry's
  `server_trace` context hold `upstream returned an HTML error page (HTTP
  <status>): <title>` instead (2026-10-22, /admin/errors/fae748c7: 6.8KB of
  markup with the egress IP). Only a string that starts as a page is replaced.
- **The readiness probe's own Supabase timeouts are dropped.** `/api/health`
  already records a slow database as a throttled `admin_events` degraded row
  and a 503, and passes `skipSentry`, but the integration still raised its
  query timeouts (JAVASCRIPT-NEXTJS-YY, 29 of the 31 on 2026-10-21; real
  pages raised 2). `isReadinessProbeTimeoutCapture` drops an auto-captured
  timeout whose transaction or URL is `/api/health`, in the server
  `beforeSend` (`src/instrumentation.ts`). Every other route, PostgREST error
  and abort still reports.
- **The browser connectivity check pings `/api/ping`, not `/api/health`.**
  `use-connection-status` sent a HEAD every 30s from every mounted instance,
  and each one cost a proxy `getUser` plus readiness reads, so a slow
  Supabase window showed online players "Unable to reach server". `/api/ping`
  is a 204 liveness route with no database and no auth: `src/proxy.ts`
  returns before `updateSession` for that exact path. `/api/health` stays the
  readiness probe for `scripts/crm/warm-edge.ts`, `StaleDeploymentRecoveryScript`
  and the Sentry uptime monitor.

## Rollback

Every client-experience env override degrades independently to 0/off (see
`SENTRY_CLIENT_EXPERIENCE.md`); reverting the integration wiring itself is
a normal revert of the commits that added it.
