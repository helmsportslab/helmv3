<!-- markdownlint-disable MD013 MD022 MD032 MD034 MD037 MD040 MD060 -->
# Feature flags + kill switches

> **STATUS: STALE — the authority, approval and deploy sections are superseded by AGENTS.md (2026-10-07)** wherever this doc says agents
> must not deploy, merge or migrate, or must wait for owner approval. Read it as
> design history; `AGENTS.md` and `config/*.yml` are current.
>
> **2026-12-10: the registry is empty.** Every flag was removed in one pass:
> the 31 on in production were baked in
> on, `coachhelm_miss_compass_v1` shipped on, and the never-live
> `coachhelm_reads_v1`, `coachhelm_reads_written_v1`,
> `coachhelm_v2_writer_stop_v1` (the writer it would have stopped was retired
> the same day, `docs/features/coachhelm/README.md`) and `golf_demo_refresh_v1` were deleted. Flags
> named below are history. The schema,
> reader and CI gate stay for the next flag.

Governance for `config/feature-flags.yml`, `src/lib/flags/**`, and the CI
gate. Built against Phase F.4.2 of
[`CONTROL_PLANE_IMPLEMENTATION_PLAN_2026-09-03.md`](CONTROL_PLANE_IMPLEMENTATION_PLAN_2026-09-03.md)
(§4 "Feature flags as a config file + a thin reader") and §14-15 of
`GOLFHELM_ADVANCED_RELIABILITY_EXTENSION.md`, under owner decision
`FEATURE_FLAG_INFRASTRUCTURE_NET_NEW` in
`docs/decisions/ADR-2026-09-03-control-plane-owner-decisions.md`
("Flags yes"). `CANARY_ROLLOUT_MECHANISM` in the same ADR ("Canary later")
is the reason this system has no percentage rollout: `environment` below is
booleans only, deliberately.

## Why this exists

Before this, every ops toggle in this repo was a bare `process.env.FOO`
read, scattered across call sites with no registry, no owner, no expiry, and
no record of what it was for once whoever added it moved on. Two real
examples — `HELM_FLIGHT_RECORDER_ENABLED`
(`src/app/golf/actions/golf-action-shared.ts`,
`src/lib/observability/helm-flight-recorder.ts`) and
`NEXT_PUBLIC_COACHHELM_ENABLED` (`src/lib/coachhelm/core/gate.ts`) — are still
bare env reads and are not in the registry (see "What is, and isn't, wired"
below).

## The pieces

```text
config/feature-flags.yml           source of truth (hand-edited YAML)
        │  npm run flags:generate
        ▼
src/lib/flags/registry.generated.ts   typed constant, checked into git
        │
        ▼
src/lib/flags/is-enabled.ts        isFlagEnabled(name, ctx?) — the reader
src/lib/flags/sentry.ts            attaches name+value to Sentry events
src/lib/flags/never-gate.ts        the NEVER-GATE keyword check

scripts/flags/lib.mjs              shared parse/validate/render (plain ESM)
scripts/flags/generate-flags.mjs   the generator (refuses on a violation)
scripts/checks/check-feature-flags.mjs    the CI governance gate (npm run flags:check)
```

**Why two checkers instead of one.** The generator and `flags:check` both
call `validateFlags` in `scripts/flags/lib.mjs`, but independently — the
generator re-parses `config/feature-flags.yml` from disk, and so does
`flags:check`. Neither trusts `registry.generated.ts`. This is deliberate:
`.claude/rules/shipping.md` §1 records a real incident where a
"DO NOT EDIT — regenerated" stamp sat on a silently-wrong file for months
because nothing re-checked the source it claimed to be generated from. A
hand-edited `registry.generated.ts` — adding a flag, or quietly removing a
NEVER-GATE violation — passes neither `tsc` nor `npm run flags:generate --
--check` (byte-for-byte drift comparison, same pattern as
`npm run docs:inventory-check`), and `flags:check` still catches a
governance violation in the *source* YAML regardless of what the generated
file says.

**No YAML parsing at runtime.** `isFlagEnabled()` only ever reads the
compiled `FLAG_REGISTRY` constant — never `config/feature-flags.yml`, never
`process.env.HELM_FLIGHT_RECORDER_ENABLED` or any other raw env var for an
individual flag's value. That is a real limitation, not just an
implementation detail: see "What is, and isn't, wired" below.

## Schema

One entry per flag in `config/feature-flags.yml`'s `flags:` array:

| Field | Required | Notes |
| --- | --- | --- |
| `feature_id` | always | stable id; the string passed to `isFlagEnabled()`; unique |
| `owner` | always | who to ask before flipping/removing this flag |
| `purpose` | always | one sentence: what it controls and why |
| `type` | always | `release` \| `experiment` \| `operations_kill_switch` \| `temporary_migration` |
| `status` | always | `active` \| `archived` |
| `created_at` | always | ISO date |
| `expires_at` | conditional | ISO date or `null`. **Required for `temporary_migration`** (missing = CI failure). Optional for `release`/`experiment` (norm: set one anyway). May be `null` for a permanent `operations_kill_switch`. |
| `default` | always | boolean fallback when the running environment's rollout key is somehow absent |
| `environment` | always | `{ production, preview, development }` — **booleans only, never a percentage** |
| `kill_switch_behavior` | conditional | required (non-empty) when `type: operations_kill_switch`; `null` otherwise |
| `cleanup_plan` | always | how/when this flag gets removed — "no planned removal" is a valid, honest answer for a permanent kill switch |

## The NEVER-GATE list

A flag may never gate: **auth, RLS, tenancy, membership, or required
persistence.** Owner-approved, `FEATURE_FLAG_INFRASTRUCTURE_NET_NEW` in the
ADR above; mirrors `GOLFHELM_ADVANCED_RELIABILITY_EXTENSION.md` §14-15's
kill-switch contract ("never auth, data-corruption concealment, critical
observability, RLS, required persistence").

Enforced by case-insensitive substring match over a vocabulary of auth,
authorization/tenancy and persistence terms (`auth`, `login`, `signin`,
`signup`, `session`, `sso`, `oauth`, `password`, `credential`, `token`,
`mfa`, `rls`, `policy`, `permission`, `role`, `tenant`, `organization`,
`membership`, `persist`, `autosave`, `save`, `submit`, ... — the list in
`never-gate.ts` is authoritative) against both `feature_id` and `purpose`,
case-insensitive — `src/lib/flags/never-gate.ts` is the TypeScript source of
truth for the keyword list; `scripts/flags/lib.mjs` mirrors it verbatim
because Node scripts here run un-transpiled and cannot import `.ts`
directly. Both are covered by the same fixture-style tests
(`src/lib/flags/__tests__/never-gate.test.ts`,
`scripts/flags/__tests__/lib.test.mjs`) so the two copies cannot drift
silently.

This is deliberately over-inclusive: the first version shipped five fragments
and a review on 2026-09-03 showed `ops_login_kill_switch`, `ops_session_kill_switch`,
`ops_sso_kill_switch` and `ops_password_reset_kill` all passing it, so the
vocabulary now carries the synonyms. A legitimate flag whose purpose text
happens to contain a fragment (e.g. "author", "commit", "saved you a click")
should be reworded, not exempted — there is no exemption field on purpose. That bias toward rejection matches this repo's
stated risk philosophy (`CONTROL_PLANE_IMPLEMENTATION_PLAN_2026-09-03.md`
§F.7: "a risk score wrong in the low direction is dangerous; wrong in the
high direction is merely annoying").

Two enforcement points, checked independently (see "Why two checkers"
above):

1. `scripts/flags/generate-flags.mjs` refuses to write
   `registry.generated.ts` at all while any flag has a NEVER-GATE hit.
2. `scripts/checks/check-feature-flags.mjs` (`npm run flags:check`, CI) reports the
   same violation directly against the YAML, independent of the generated
   file.

## The expiry / governance gate — `npm run flags:check`

Runs `flags:generate -- --check` (registry.generated.ts must be current)
then `scripts/checks/check-feature-flags.mjs`, which fails the build on:

- an **expired flag still `active`** — `expires_at` in the past, `status`
  not moved to `archived`
- a flag **missing `owner` or `cleanup_plan`**
- a **`temporary_migration` flag with no `expires_at`**, or one past its
  `expires_at`
- a **NEVER-GATE violation**

Wired into `.github/workflows/ci.yml`'s `Static checks` job as its own
named, `continue-on-error: true` step (same pattern as every other check in
that job — one failure never hides another; the aggregate step fails the
job and prints every non-`success` step by name).

`scripts/checks/check-feature-flags.mjs`'s exit codes follow this repo's
`guards`/`control-plane:verify` convention: `0` clean, `1` a real governance
violation (printed by `feature_id` and rule), `2` the YAML itself could not
be read or parsed — an infrastructure failure, never presented as a pass.

## Runtime evaluation — `isFlagEnabled`

```ts
import { isFlagEnabled } from '@/lib/flags';

if (isFlagEnabled('some_flag')) { /* ... */ }
```

Fail-closed contract (`src/lib/flags/is-enabled.ts`):

- a `feature_id` absent from the registry evaluates to `false` — never
  assume a typo means "on";
- an `archived` flag evaluates to `false` regardless of `default`/
  `environment`;
- a flag past its own `expires_at` evaluates to `false` at runtime too —
  `flags:check` is supposed to catch an expired-but-`active` flag before
  merge, but this is the backstop for a flag that ages past `expires_at` on
  a long-lived deploy between CI runs;
- otherwise, the resolved environment's rollout column applies
  (`environment.production`/`.preview`/`.development`, resolved from
  `VERCEL_ENV`/`NODE_ENV` — see `src/lib/flags/environment.ts`), falling
  back to `default` if that column is somehow absent.

Every evaluation is reported to Sentry — see below.

## Sentry correlation

`src/lib/flags/sentry.ts`'s `recordFlagEvaluationToSentry(name, value)` is
called on every `isFlagEnabled()` evaluation (opt out with
`{ skipTelemetry: true }`, mainly for tests). It records **only the flag
name and its boolean value** — never user-derived data.

`@sentry/nextjs` 10.71.0 ships a real `featureFlagsIntegration` (confirmed
at runtime — `getClient().getIntegrationByName('FeatureFlags')` is the
documented lookup), but `Sentry.init()` lives in `src/instrumentation.ts`
and `src/instrumentation-client.ts`, both owned by the parallel Sentry
session (see `HANDOFF_BRIDGE_CONTROL_PLANE_2026-09-03.md`'s ownership
table) — this PR does not register the integration. Until it is registered,
`recordFlagEvaluationToSentry` falls back to a bounded per-event tag,
`flag.<feature_id>` = `"true" | "false"`. Bounded by construction: the only
names that ever reach this function come from `FLAG_REGISTRY`, so tag
cardinality is capped at the size of `config/feature-flags.yml`, never user
input. When the Sentry session adds `Sentry.featureFlagsIntegration()` to
its `integrations: [...]` array, this helper starts using the real buffered
API with no caller-side change.

## What is, and isn't, wired

Nothing in the registry describes an env toggle without a call site. Two
seed entries once did (`flight_recorder` for `HELM_FLIGHT_RECORDER_ENABLED`,
`coachhelm_v2_availability` for `NEXT_PUBLIC_COACHHELM_ENABLED`); plan phase 7b
removed them because no code called `isFlagEnabled()` for either. Both toggles
still work, as bare env reads:

- `HELM_FLIGHT_RECORDER_ENABLED`: `shouldEmitHelmTraceContext()` in
  `src/app/golf/actions/golf-action-shared.ts` and
  `src/lib/observability/helm-flight-recorder.ts`. Production off, preview and
  development on.
- `NEXT_PUBLIC_COACHHELM_ENABLED`: `src/lib/coachhelm/core/gate.ts`. Any value
  except the literal string `false` leaves CoachHelm on.

Add a registry entry back only together with an `isFlagEnabled()` call site.
A static per-environment boolean cannot mirror an env var that is changed
without touching `config/feature-flags.yml`, so a descriptive-only entry would
drift from the real toggle.

## How to add a flag

1. Add an entry to `config/feature-flags.yml` following the schema above.
2. `npm run flags:generate` to regenerate `registry.generated.ts`. If the
   generator refuses, it printed exactly which rule failed (NEVER-GATE or
   schema) and on which `feature_id`.
3. `npm run flags:check` — should be clean. Commit both files together.
4. Read the flag with `isFlagEnabled('your_flag_id')` from server-only code.
   Never call it from a Client Component — `src/lib/flags/is-enabled.ts`
   imports `server-only`.

## How to expire / retire a flag

- **Time-boxed and done:** set `status: archived` (keeps the row as a
  historical record — evaluates to `false` everywhere from that point on)
  or delete the row entirely.
- **Rollback = delete the flag row.** There is no separate "rollback"
  mechanism for a flag — removing its entry from `config/feature-flags.yml`
  and regenerating is the rollback. `isFlagEnabled()` on a name no longer in
  the registry fails closed to `false` (see "Runtime evaluation" above), so
  deleting the row is safe by construction even before every call site is
  cleaned up.
- **`temporary_migration` flags must carry `expires_at`.** `flags:check`
  fails a `temporary_migration` row with no `expires_at`, and fails one past
  its `expires_at` — there is no way to ship an eternal "temporary"
  migration flag through this gate.

## The Bridge surface

`/admin/releases` (`src/app/admin/releases/page.tsx`, admin-gated via
`requireSuperAdmin()`) renders every registered flag with its computed
rollout status (`src/lib/admin/data/feature-flags.ts`'s `fetchFeatureFlags`)
— `active` / `expiring_soon` (within 14 days) / `expired` / `archived` /
`no_expiry`. Deliberately does not duplicate `/admin/deploys`' `ReleaseLedger`
or the change-risk-scoring/rollback-recommendation surface a different
track owns (`CONTROL_PLANE_IMPLEMENTATION_PLAN_2026-09-03.md` §F.6).

## Not built here

**Percentage/cohort canary rollout is explicitly out of scope.**
`CANARY_ROLLOUT_MECHANISM` in the ADR: "Canary later." `environment` fields
are booleans only — `scripts/flags/lib.mjs#validateFlag` rejects a numeric
or string rollout value at generation time with an explicit "no
percentages — canary is deferred" message, so a future contributor cannot
quietly reinterpret a boolean column as an implicit 0/1 percentage.
