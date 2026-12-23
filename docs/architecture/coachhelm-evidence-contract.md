# CoachHelm Evidence Contract

Status: **ACTIVE** as of 2026-05-17.
Source: closes audit Findings 1, Q-NEW-1/2/3/5/12, A-NEW-3, S-HIGH-1 from
`.full-review-2026-05-17-golfhelm-audit/05-final-report.md`.

## Promise

Every insight emitted to `golf_coach_insights` carries an `evidence` JSON that
is internally consistent: when `comparison_source = X`, the `comparison_label`
and `comparison_value` originated from a single `BaselineRegistry` entry for X.
The three fields cannot disagree.

## Allowed `comparison_source` values

`InsightComparisonSource` is the discriminated union at
`src/lib/coachhelm/core/insights/types.ts`. `peer_percentile` was removed in
2026-05-17.

| Source | Meaning | Example |
| --- | --- | --- |
| `your_baseline` | Player's own rolling history | last-N rounds putting make% |
| `team_avg` | Teammates' aggregated stats | team median scrambling rate |
| `d1_avg` / `d2_avg` / `d3_avg` / `naia_avg` / `juco_avg` | College-division benchmarks. As of 2026-09-23 (N16) none has a live producer, and none is backed by a cited, measured division-population figure — see the provenance section below before adding one. | D2-style putting target (approx.) from 5ft |
| `pga_baseline` | PGA Tour reference | PGA avg fairway% |
| `absolute_target` | Fixed reference point | par, uniform-25% distribution |
| `estimated_target` | A derived coaching target, not a measured population average (women's-college anchors in `v3/counterfactual/cohort-baselines.ts`: LPGA/NCAA figures discounted to college). Rendered as "Estimated target". Labels built by `cohortAnchorLabel()` say `target (est.)`. | Women's college sand save target (est.) 38% |

A static test at `src/test/coachhelm/core/insights/comparison-source-guard.test.ts`
fails CI if any miner emits a `comparison_source` outside this set.
(`baseline-registry.ts` had no caller and was deleted on 2026-12-10; the
registry examples below are history.)

## Provenance: measured vs. derived (repair plan N16, 2026-09-23)

A `comparison_source` name alone is not a promise the number behind it was
measured. The 2026-05-17 audit that created this contract stopped at
label/source/value *agreement*; a later audit (N16) found the agreed-upon
label could itself overclaim — `baseline-registry.ts`'s `d2_avg.*` entries
were labeled "Division II average" for numbers the file that originated them
(the deleted `putt-analytics.ts`) called "reasonable D2 averages" with no
citation. The label and source agreed with each other; both were wrong about
what the number was.

Every `BaselineEntry` in `baseline-registry.ts`, and every anchor in
`v3/counterfactual/cohort-baselines.ts`, now carries two additional fields
next to the value:

- `provenance: 'measured' | 'derived'` — `'measured'` means a cited,
  verified population statistic (e.g. the men's putt/scrambling/GIR anchors
  in `cohort-baselines.ts`, cross-checked against `golf_pga_standards` on
  2026-06-06). `'derived'` means scaled, discounted, hand-adjusted, or
  otherwise computed from a measured figure rather than itself measured — a
  defensible estimate, never a norm.
- `sourceNote` — a one-line citation, or an honest statement of how the
  value was derived when there is no citation.

Rule: a `'derived'` entry's `label` must read as a target or an estimate
("D2-style putting target (approx.)", "Women's college sand save target
(est.)") and must never contain "average", "avg", "norm", or "measured".
the retired registry test's
`N16: derived entries never carry measured-sounding wording` block (gone
with the registry, 2026-12-10) and
`src/test/coachhelm/v3/cohort-baselines.test.ts`'s
`typed provenance metadata (repair plan N16)` block enforce this — both fail
CI if a new `'derived'` entry ships with measured-sounding wording, or with
no `provenance`/`sourceNote` at all.

This does not change any benchmark number. `d1_avg`, `d3_avg`, `naia_avg`,
and `juco_avg` currently have zero producers anywhere in the codebase — see
the note in the table above before wiring one up.

## How a generator emits a comparison

Generators do **not** hard-code labels. They look up an entry by `BaselineKey`
(`${source}.${bucket}`) and spread the result:

```ts
import { baselineRegistry } from '@/lib/coachhelm/core/insights/baseline-registry';
import type { BaselineKey } from '@/lib/coachhelm/core/insights/types';

const baselineKey: BaselineKey = `d2_avg.putting_make_pct_${agg.label}`;
const baseline = baselineRegistry.get(baselineKey);  // { source, label, value }

const evidence: InsightEvidence = {
  // ...
  comparison_value: baseline.value,
  comparison_label: baseline.label,
  comparison_source: baseline.source,
  // ...
};
```

If a generator needs a comparison that doesn't yet have a registry entry, add
the entry to `baseline-registry.ts` and reference it. Adding a stand-alone
`comparison_label: '…'` string is forbidden.

## `sample_n` floor

- `MIN_SAMPLE_N = 5` is enforced at the typed `upsertInsight` entry point
  (`src/lib/coachhelm/core/insights/upsert.ts`).
- The legacy `toInsightInput` adapter **returns `null`** when the inbound record
  lacks sufficient `sample_n` rather than clamping it up. Callers
  (`triggerPlayerInsightsAfterRound`, `generateInsightsForTeam`) filter `null`
  results and log skipped records via `logServerError`.
- A pattern with one real observation MUST NOT become an insight claiming
  `sample_n: 5`.

## Cross-coach dedup

`upsertInsight` dedups on `(signature, player_id, coach_id, team_id)` — the
full scope of the `golf_coach_insights_dedup_key` UNIQUE NULLS NOT DISTINCT
constraint, with **no date cutoff** (DI-1, 2026-06-06: the old 30-day window
made rows older than 30 days miss the lookup, hit the conflict, and freeze
forever). Two coaches at different organizations on the same transferred
athlete cannot silently overwrite each other's evidence — they each get a
distinct row.

## Confidence method (`honest_v2`, 2026-09-12)

`calcConfidence` (`src/lib/coachhelm/core/insights/types.ts`) is recomputed by
`upsertInsight` on every write; generators cannot drift. Three modes, keyed
by `confidence_factors.factors_measured`:

- `undefined` — legacy blend `0.4·sa + 0.3·recency + 0.3·variance`. Written
  by the v2 miners.
- `true` — the same blend with all three factors genuinely measured. Written
  by `generator-base.run()` when the aggregate carries per-round dispersion
  and round dates.
- `false` — **`sa · (1 − (3/7)·(1 − recency))`**: sample adequacy scaled by
  freshness; exactly `sa` when fresh, monotone non-increasing in age. Written
  by `generator-base.run()` for every placeholder-factor row (851 of 883 v3
  rows in production).

The previous honest-mode rule switched formulas at `recency < 1` and was
discontinuous: sample adequacy 0.24 scored 0.24 fresh and 0.56 one day into
decay, so 41 of the 208 tentative rows above the visibility floor in
production had cleared it only by ageing. Every write now stamps
`confidence_factors.method_version` (`CONFIDENCE_METHOD_VERSION`) so a reader
can tell which rule produced the stored number. This is a **support score**,
not a calibrated probability: at recency 1 it is literally
`attempts / target`.

## Lifecycle (Rule 3) — one evaluator

All lifecycle decisions live in
`src/lib/coachhelm/core/insights/lifecycle-policy.ts`; `upsertInsight` only
persists them.

```text
insert ──(conf ≥ 0.4)──► detected ──(3 movements)──► matured ► addressed
  │                          ▲                                    ► resolved
  └──(conf < 0.4)──► tentative ──(conf ≥ 0.4, team gate open)──┘
                                              ← edge added 2026-09-12 (RC0)
archived ──(re-emitted)──► tentative | detected   (same gate)
```

- **Promotion** (`tentative → detected`) happens on either write branch
  (refresh or movement) when the *freshly recomputed* confidence clears
  `TENTATIVE_CONFIDENCE_FLOOR`. It writes `metadata.promoted_at`,
  `metadata.promotion_reason = 'confidence_floor'` and
  `metadata.first_visible_at`; it never rewrites `created_at` (a recovered
  row keeps its original feed date) and never touches `status` (a coach
  dismissal keeps hiding the row). `first_visible_at` is stamped from
  2026-09-12 onward (insert-as-detected and promotion); rows that were
  already visible carry none until the recovery backfill copies `created_at`
  into it, so any reader must fall back to `created_at` when the key is
  absent. Before this edge existed, a row born on a thin first sample stayed
  invisible forever — production held 326 tentative v3 rows, 167 with real
  sample support.
- **Maturation (`detected → matured`)** requires `MATURATION_CONFIRMATIONS`
  (3) DISTINCT evidence revisions, not raw ≥5% value swings.
  `metadata.movement_count` still counts every ≥5% swing (read only by the
  cron's Rule 2 "never moved" archive check); maturation separately tracks
  `metadata.maturation_keys`, a list of `${sample_n}|${window_end}`
  fingerprints, appended to only when a write both moves ≥5% AND carries an
  evidence revision not already in the list — so a duplicate analysis run
  over the identical underlying rounds (the post-round trigger and the
  nightly safety net both firing on the same data) never counts twice. The
  list resets to `[]` on every `promoted` and `resurrected` transition: a
  movement counted while the row was `tentative` (invisible) or `archived`
  must never carry over and mature the row on its first post-promotion write
  (2026-09-22 — the pre-fix counter could do exactly that).
- **Team gate**:
  `golf_team_coachhelm_settings.preferences.tentative_promotion_enabled` —
  same JSONB blob and opt-OUT convention as the generator toggles; only an
  explicit `false` pauses promotion (used to canary the 2026-09 recovery one
  team at a time by SQL). Fails open with a logged warning.
- **The lifecycle cron never promotes.** Only a write carrying freshly
  recomputed evidence may. The cron's Rule 4 decays `recency` from the
  *liveness anchor* (`max(created_at, metadata.last_refreshed_at,
  metadata.redetected_at)` — the same anchor Rules 2/3 use), not from
  `created_at`: a row the engine refreshed last night carries last night's
  window and is fresh however old the row is. Rule 1 counts a healthy cycle
  once per distinct evidence snapshot
  (`metadata.healthy_cycle_evidence_key`); two scans over the same numbers
  are one observation. Rule 1's healthy band is **direction-aware**
  (2026-09-22): a player at least as good as `comparison_value` per the
  metric's polarity (`isNegativePolarityMetric`,
  `src/lib/coachhelm/tone-derivation.ts` — the same
  table insight-card tone uses, not a second one) is always healthy
  regardless of gap size; only the adverse direction (still behind) is
  gated by the 20% closeness threshold. A symmetric `|gap| ≤ 20%` used to
  call a player who had overshot the target unresolved for having improved
  too much.
- **Optimistic compare-and-set** (2026-09-22): every lifecycle write —
  `upsertInsight`'s `updateExisting` and the cron's per-row update — guards
  its `UPDATE` with `.eq('lifecycle_state', <value read at SELECT time>)`
  (matching the pattern `generator-base.ts`'s and `synthesis.ts`'s
  stale-scope sweeps already used) and inspects the returned rows. Zero rows
  back means a concurrent write — a coach dismiss/acknowledge/archive/
  resolve, or another concurrent engine write — already moved
  `lifecycle_state` off the observed value; the write is abandoned (logged
  as a warning, never retried, never clobbers) and the row is re-evaluated
  fresh on the next run. This closes the lost-update race the design
  contract's R1 item 6 called out: a decision computed from a stale read
  must never overwrite a concurrent transition.

The `triggerPlayerInsightsAfterRound` flow always passes an explicit `coach_id`
/ `team_id`. Bootstrap paths that don't know the coach yet (cron sweeps over
unowned rounds) fall through to `resolvePlayerOwnership` in `upsert.ts` — see
that function for ownership rules.

## Failure surface

- The orchestrator runs 9 tier-1 generators via `Promise.allSettled`. Every
  rejected result goes through `logServerError` with
  `action='analyzePlayer.tier1Generator'`, `featureArea='coachhelm'`,
  `playerId`, and `extra: { generator, reason }`.
- `analyzePlayer` returns `generatorSummary: { successes, failures }` on the
  `PlayerAnalysis` payload so callers can react to partial failure.
  `src/app/golf/actions/insights-coachhelm.ts` reads
  `generatorSummary.failures` off
  this in-process return value directly.
- `/api/coachhelm/analyze-player` was deleted (`d282423ed`, "close
  runtime-broken refs" — it was orphaned, calling nothing that still
  existed). There is no HTTP surface returning `generatorSummary` directly;
  do not point new work at the deleted route.
- The post-round trigger path has its own typed contract instead of reading
  `generatorSummary` text: `AnalysisOutcome`
  (`src/lib/coachhelm/v3/engine/analysis-outcome.ts`, #1960/repair Package
  4). `outcomeFromTriggerResult` maps a `partial: true` trigger result to
  `{ kind: 'partial', code: 'engine_partial_failure' }` — one of seven typed
  kinds (`succeeded | partial | waiting_for_data | not_applicable |
  disabled | retryable_failure | permanent_failure`), each with its own
  retry policy and terminal-state mapping, so an expected state (below the
  round floor, no membership, analysis disabled) is parked rather than
  stamped failed like a crash. Audit Q-NEW-6 (platform-level observability
  for partial failure) is closed for this path by `AnalysisOutcome`'s
  `partial` kind; `analyzePlayer`'s direct `generatorSummary` consumer above
  is a separate, still-untyped surface.

## Claim honesty fields (2026-09-12, repair plan Package 2)

Three additive evidence fields let a row say what its numbers are without
renaming a metric id (a rename needs a compatibility map and signature migration
— deferred to addendum A2):

- `evidence.polarity` (`InsightEvidence`): Producer-declared direction of
  `your_value` (`higher_better` / `lower_better`). Set whenever `your_value` is
  not the registry quantity for `evidence.metric`. `tone-derivation.ts` resolves
  polarity as: `polarity` → registry direction (only when `evidence.unit` equals
  the registry unit) → name-pattern fallback on the metric **label** when the
  unit disagreed, else on the id. Rows written before the field existed resolve
  through the unit/label path.
- `DiagnosisDriver.label` (`evidence.diagnosis.drivers[]`): Human label for the
  driver's value; `DiagnosisPanel` prefers it over the registry display label.
  `buildDiagnosis` sets it from `evidence.metric_label`.
- `ComposedInsight.rankScore` (v2 round-review builders, `orchestrator.ts`):
  Diagnostic ranking magnitude for heuristic severities (severe rate × sample
  factor, leave gap / 10, …). Ordering reads `rankScore ?? strokeImpact`;
  nothing renders it as strokes. `strokeImpact` is reserved for stroke
  measurements.

Two generator-level flags on `BaseGenerator` keep a counterfactual or Tour
marker off a row whose player value is measured on a different basis than its
benchmark: `counterfactualComparable` (false → `counterfactual: null`) and
`standingTourComparable` (false → injected standing block carries `pga_omitted:
true`, the same render path the women's gender-anchor omission uses).
`ApproachMissGenerator` sets both false.

## Delivered vs. viewed (N11, 2026-09-23)

`recordExposureForReturned` (`insight-delivery.ts:312-330`) writes a
`golf_insight_exposure` row on every server render that returns an insight to
a surface — post-rank, post-dedupe, post-overlay, pre-return. This proves
the insight reached a CoachHelm screen. It does not prove a coach looked at
it: there is no client-observed "the coach actually saw this" signal today.

The `TrustSignal.shown` field (`event-ledger.ts`) and its DB columns are
unchanged by this note — this is a copy fix only. Everywhere the count
reaches a coach (Fairway effectiveness page, trust chip tooltips,
aria-labels), the label reads "Delivered", never "Shown", with a short hint
that it counts delivery, not a confirmed view
(src/components/fairway/pages/coachhelm/FairwayEffectiveness.tsx).

A real "viewed" signal — a client-reported, debounced, in-viewport
confirmation distinct from delivery — is deferred future work (Package
9/11), not something this fix adds. Until it exists, "Delivered" is the
honest ceiling: it is evidence of reach, not of attention.

## Typed claim validator (2026-09-23, Package 8 slice 1)

`src/lib/coachhelm/v3/llm/citations.ts`'s numeric scan checks every number
the model emits against a FLAT evidence value set — it has no concept of
which metric a number was cited for, so a real value cited under the
wrong metric, player, or window passes unnoticed. `claim-validator.ts`
closes that gap for a `compose()` caller that opts in.

- `EvidencePacket` scopes the check to ONE `player_id` and ONE window
  (`window_start`/`window_end`), matching how round_review composes: one
  player, one round. Each `EvidencePacketEntry` carries `metric_id`,
  `value`, `sample_n`, and an optional `causal_support` (reused
  `CausalityLevel` + `DiagnosisDriver[]` from `v2/insights/types.ts`).
- `ClaimReference` is the model's typed assertion: claim id, metric id,
  value, player id, window, and an optional `claim_type: 'causal'` for a
  claim that asserts a cause rather than a fact.
- `validateClaims(claims, packet, prose)` checks each claim in a FIXED
  order — player, then window, then metric existence, then value, then
  the `sample_n` floor (reused `MIN_SAMPLE_N`, see the section above),
  then causal backing — so a claim broken in more than one way always
  reports the first check it fails, not whichever check happened to run
  last. A value that matches a DIFFERENT metric's entry in the same
  packet is `wrong_field`, distinct from `value_mismatch` (matches
  nothing at all). A causal claim needs BOTH a `causality_level` and at
  least one driver on its entry, else `unsupported_cause`.
- Vacuous-pass guard: a numeric token in the prose that no claim
  (accepted or rejected) ever attempted to cite is its own
  `uncited_number` rejection — a response with zero claims cannot
  trivially pass just because nothing was rejected.
- `compose.ts` wires this in as an EXTRA gate, after the existing numeric
  scan, when the caller supplies `evidence_packet` on `ComposeRequest`.
  The model is asked to append a delimited `<<<CLAIMS>>>...<<<END_CLAIMS>>>`
  JSON block; it is parsed with zod `safeParse`, never the AI SDK's own
  structured-output API, and is ALWAYS stripped before either verifier
  runs or before any text reaches a player. A missing or unparsable block
  is `malformed`, not an exception. Both gates share the SAME single
  corrective retry (still budget re-gated); on final failure the call log
  records `citations.reason: 'claim_validation_failed'` (taking priority
  over `'verification_failed'` when the typed gate is the one that
  failed) with a `claim_validation: { malformed, rejected: [{claim_id,
  metric_id, reason}] }` payload — fields only, no prose, mirroring the
  existing `evidence_offered` no-prose contract.
- Not wired in slice 1: `round-review.ts` does not build or pass an
  `evidence_packet`, so this gate stays dormant there. `round-review.ts`
  itself has zero callers in production (`round-regime.ts` documents
  this) and this stays true — no persistence path from
  `composeRoundReview` into `golf_round_reviews` was added; that remains
  a product/cost decision for the owner, not a slice.
- Wired in slice 2 (2026-09-23, Package 8 slice 2): `round-recap.ts`'s
  `generateLLMRecap` was the only live, persisted (`golf_rounds.ai_recap`)
  LLM-text surface among every `compose()`/LLM-text caller surveyed
  (`round-review.ts`, `hero-narrative.ts`, `practice-rx/composer.ts` all
  have zero production callers; the coach-chat stream route has no
  persisted output to gate). `buildRecapEvidencePacket()`
  (`recap-evidence.ts`) builds the packet from the SAME `fir`/`gir`
  `pct()`-rounded values the prompt's `facts` block already shows the
  model — recomputing them independently would risk a rounding-drift
  `wrong_field`/`value_mismatch` false rejection over the same true
  percentage. Every round-level fact (`total_score`, `score_to_par`,
  `total_putts`, `fairways_hit_pct`, `gir_pct`, `front_nine`,
  `back_nine`) is `kind: 'measurement'`; the season aggregates
  (`season_scoring_average`, `season_best_round`, sample_n =
  `stats.rounds_played`) are `kind: 'aggregate'` and are withheld
  entirely for a non-18-hole round, mirroring the prompt's own
  18-hole-only gating for those same figures.
  Runs on every recap (its flag, `coachhelm_recap_claim_packet`, was
  removed 2026-12-10 with this behaviour kept); the existing flat numeric
  scan (`buildRecapEvidence`/`citations.ts`) runs alongside it.
  `round-recap-claim-gate.test.ts` exercises the REAL
  `compose()` → `claim-validator.ts` pipeline (not a mocked `compose()`),
  proving a rejected typed claim and a
  malformed claims block each fall back to the deterministic recap and
  that only the deterministic text — never the discarded prose — reaches
  the `save_round_ai_recap` RPC.
- `EvidencePacketEntry.kind: 'measurement' | 'aggregate'` (2026-09-23
  review fix): the `sample_n` floor only applies to `'aggregate'` (a
  value computed over multiple observations — a rate, an average).
  `'measurement'` (a direct single-round fact: this round's own score,
  putts, fairways hit) is exempt — there is no "n" to sample when the
  count IS the fact. Unlabeled entries default to `'aggregate'` so an
  entry a producer forgot to classify still fails safe (floored).
- Delimiter handling is defense-in-depth against the model itself, not
  just malformed JSON (2026-09-23 review fix): more than one
  `<<<CLAIMS>>>`/`<<<END_CLAIMS>>>` pair, or an opener with no matching
  closer, is `malformed` — every delimiter occurrence is stripped
  regardless (global, not "replace the first"), so a duplicated or
  unterminated block can never leave a literal delimiter or raw JSON
  fragment in text a player reads.
- The `uncited_number` guard also exempts (2026-09-23 review fix): a
  number that appears in ANY packet entry's value, even if no claim
  formally cited it, and numbers in narrow structural context — hole
  numbers (`hole 14`), par values (`par 4`), and written dates
  (`September 12`) — so accurate prose doesn't fall back just because
  nothing registered a course-structure number as an "evidence value".
  A bare number with no structural keyword beside it is still
  scrutinised.
- Causal language is checked in the PROSE independent of what a claim
  declares (2026-09-23 review fix): a model can tag its own claim
  `claim_type: 'fact'` (or omit the field) while still writing a causal
  sentence ("because", "due to", "led to", "as a result", "which is
  why", …) — the model's own label is not trusted. Causal prose with no
  ACCEPTED claim actually tagged and backed `'causal'` is its own
  `unsupported_cause` rejection, distinct from (and not duplicating) a
  properly-tagged causal claim that already failed its own backing
  check.
- A successful packet-engaged call now logs `citations.claim_validation:
  { accepted, rejected: 0 }` (2026-09-23 review fix) — previously only a
  discard told you the typed gate had run at all.
- Revision-keyed provenance + single-flight (2026-09-23, Package 8 repair
  plan §14.10, migration `20260923080000_recap_provenance_and_single_flight`).
  Two findings from a round-recap cache-provenance review: (1) two
  concurrent `generateRoundRecap()` calls for the same round previously
  both passed the `ai_recap IS NULL` cache check, both billed a full LLM
  call, and whichever `save_round_ai_recap` RPC call committed second
  silently overwrote the first — no error, no coordination; (2) nothing
  recorded which path (LLM vs. deterministic), which
  `golf_coachhelm_llm_calls` row, whether the typed claim packet was
  engaged, or which `golf_player_stats_cache.rounds_played` snapshot
  produced a stored recap, even though `compose()` already returns
  `used_llm`/`call_log_id` and `generateLLMRecap` was discarding all of it
  but the text.
  - Single-flight (cheap half only — the tighter fix, a lock taken BEFORE
    the LLM call, is deferred as an owner product/cost decision):
    `save_round_ai_recap`'s UPDATE now guards `AND ai_recap IS NULL`, so
    a call that loses the race persists nothing instead of overwriting
    the winner. The RPC's `success:true` return is unchanged either way —
    a losing caller's own in-memory `recap` text can still differ from
    what's actually stored in that rare concurrent case.
  - Provenance: a new table,
    <!-- schema-drift-absent: golf_round_recap_provenance -->
    `golf_round_recap_provenance` (round_id PK/FK, not new `golf_rounds`
    columns — keeps this off golf_rounds' RLS/trigger-guarded surface),
    with `source: 'llm' | 'deterministic'`, `call_log_id` (FK into
    `golf_coachhelm_llm_calls`), `claim_packet_engaged`, and
    `stats_rounds_played_at_generation` — the season-stats snapshot the
    prose was generated against, since `golf_player_stats_cache` is a
    live, mutable, separately-recomputed cache even though a completed
    round's own score/shot data is permanent
    (`helm_private.guard_golf_round_lifecycle()` blocks any other
    mutation). This makes staleness queryable ("recap generated over N
    rounds; player now has M > N") without new invalidation machinery;
    whether to act on it is a separate, deferred product decision.
    `round-recap.ts` writes this best-effort through the admin
    (service_role) client after a successful persist — a write failure,
    including this migration not yet being applied in an environment, is
    logged and swallowed, never blocking or throwing the recap itself.
    RLS mirrors `golf_rounds`' own read policies (self player, team
    coach, admin); only the service role writes it (`authenticated` gets
    `SELECT` only, nothing to `anon`/`PUBLIC`).
- **Chat gates on both mechanisms, with chat's own rules on two checks
  (updated 2026-11-05).** Recap/`compose()` gates on `claim-validator.ts`'s
  typed `validateClaims` alone. The coach-chat stream route
  (`src/app/api/coachhelm/v3/chat/stream/route.ts`) runs
  `chat/provenance.ts`'s `auditNumericClaims` first, then, with
  player figures in the turn (no flag since 2026-12-10),
  `chat/claims-packet.ts`'s `extractAndValidateChatClaims`. A rejected turn
  stores `status: 'failed'` and a `data-grounding-flag` part carrying the
  reason and tokens (`chat/verdict.ts`), which `chat/restore.ts` replays.
  Chat differs from recap in two places, and recap is unchanged:
  - **Sample floor.** A figure under `MIN_SAMPLE_N` passes when its own
    sentence states the measurement's exact sample, nearest to the figure if
    it states more than one ("72.5 over his 2 rounds"). The value has matched
    by then, as `checkClaim` checks it first. No sample, another count, a zero
    sample or a claim tagged `causal` is refused. A thin figure the model leaves
    out of the block is held to the same rule when it is plainly that figure:
    its sentence names the player (or, in a one-player turn, says he or she), no
    other measurement holds that value, and it is not a whole number of 12 or
    under.
  - **Causal wording.** Checked sentence by sentence
    (`unbackedCausalSentences`), not on the whole prose, since chat figures
    never carry `causal_support`. A cause about play that names nothing
    measured is refused. A cause naming a measured part of the game with a
    figure, a reason a figure is missing and a calendar reason pass. A claim
    tagged `causal` still needs backing.
- **Numeric audit matching (2026-11-05).** A written number matches at its own
  precision: half a unit of its last decimal against the raw value, so 72.55
  supports 72.55, 72.5, 72.6 and 73, and not 72.95. A hedged number ("about")
  keeps its 10%. A hyphen straight after a number is a range, with both ends
  audited as positives. A bracketed name after a number ("-3.83 (Bo Ray)") is
  whose number it is. The second day of a pair ("September 25 and 26") needs an
  exact evidence date, and a stat unit after it makes it a count.
- **Dates a chat turn may state (2026-11-05):** tool evidence, the day on a
  draft card, and the days the coach's own messages name
  (`coachRequestDates`: today, tomorrow, a weekday, "next" a weekday as the
  nearest or the following one, or a written date). These support dates only,
  never a number. Player Ask reads the same set (`chat/player-audit.ts`), and
  its answer streams live, so its audit records to `golf_coachhelm_llm_calls`
  rather than withholding.
- **Season figures (2026-11-05).** `get_season_scoring`, `compare_seasons` and
  `get_team_rounds` count what Roster counts: a full 18-hole round that counts
  in a score (`isScoreCountable`, so a total-only round too), practice left out
  unless practice was asked for. `get_season_scoring` and `compare_seasons` use
  Roster's own reader (`loadSeasonRounds`, `countsForScoring`,
  `seasonStartDate`). The stats cache's windows run across seasons and are not
  a season figure.
- **Package 8 addendum checklist item (f), "a concise evidence-backed
  review narrative," remains UNBUILT** (audited 2026-09-23): no caller
  and no persistence path. `round-review.ts`'s `composeRoundReview` had a
  server-action wrapper, `generateLlmRoundReview`, with zero callers; it
  was deleted as dead code on 2026-12-10. No persistence path from
  `composeRoundReview` into `golf_round_reviews` exists either. Building
  this needs its own spec (an owner decision, not
  a slice) — see the "Not wired in slice 1" bullet above for the same
  finding at the `round-review.ts` level.

## Standing read rules (2026-09-12, repair deferrals)

Two rules every reader of `golf_player_standing` and `golf_coach_insights`
follows; both are pure functions with tests.

- Tour basis (addendum A2, read level; Package 7B, 2026-09-22). `standing/
  tour-basis.ts` names the metric ids whose `player_value` and `pga_value`
  CAN measure different quantities (the three `approach_proximity_*` ids)
  and gates comparability per-row via `isStandingTourComparable(metricId,
  basis)`: comparable only when `basis === 'all_shot'`; `null`/`'on_green'`/
  absent fail closed. `refresh_player_standing_shot_metrics` (migration
  `20260922120000_v3_standing_shot_metrics_all_shot_proximity.sql`) writes
  `basis: 'all_shot'` and computes `player_value` as all-shot proximity
  (misses included, 175+ yd par-5 approaches missing the green excluded as
  likely lay-ups into `layup_excluded_n`), matching `pga_value`'s basis; the
  pre-migration on-green-only figure is preserved in
  `on_green_proximity_feet`. A row this RPC hasn't (re)written keeps
  `basis: null` and stays withheld exactly as before. The three loaders in
  `standing/loader.ts` apply `applyTourBasis` after the gender anchor, so a
  comparable row reaches every surface with the Tour marker intact, and a
  non-comparable row gets `pga_omitted: true` /
  `pga_omitted_reason: 'basis_mismatch'`. `StandingStrip` / `StandingBar`
  render "—" plus a caption from `pgaOmissionNote()` and narrate it in the
  aria label when omitted; `pgaTickPct` draws no tick; `suggestGoalTarget`
  returns the baseline with `no_target_reason`; the suggestion writer's
  `rowSeverity` returns null and `WriterResult.rows_skipped_basis_mismatch`
  counts the rows it refused (also basis-aware now — its `golf_player_
  standing` select carries `basis` and passes it through
  `StandingRowWithDirection.basis`). The women's no-anchor omission carries
  `'no_womens_anchor'` the same way. Two consequences worth knowing: the
  snapshot frozen into `evidence.standing` now also carries `basis` (added
  to the injected object in `generator-base.ts` and to `EvidenceStanding` in
  `v2/insights/standing-injection.ts`) so `EvidencePanel`'s read-time
  `applyTourBasis` re-check reproduces the same comparability the row had at
  generation time; a snapshot frozen before this field existed has no
  `basis` and renders the same (safe) omission it always did. Every card
  that receives a live `PlayerStanding` (goal card, focus-area card, home
  insights drill, standing drills, filmstrip) forwards both omission fields
  to the strip — a consumer that passes `pga_value` alone redraws the
  comparison. `ApproachMissGenerator.standingTourComparable` no longer
  force-overrides the loader's decision (removed the `= false` override);
  it defers to the base class default (`true`, trust `standing.pga_omitted`
  as already basis-aware).
- No backwards target. `suggestGoalTarget` offers the Tour midpoint only
  when the player is behind the anchor (`isWorseThanAnchor`); a player
  already ahead gets `no_target_reason: 'already_ahead'` and sets their own
  number. Production 2026-09-12: 135 of 823 comparable standings are ahead
  (28 of 44 `sg_ott`, 22 of 36 `opening_hole_delta`, 17 of 44 `gir_pct`);
  those previously received a midpoint below their current value.
- Severity ordering (N5). `golf_coach_insights.priority` is TEXT, so a
  database `.order('priority')` is alphabetical (high < low < medium <
  urgent). No reader orders by that column. Feeds rank the full visible set
  with `scoreInsight` (`rankEvidenceInsights`); a "sort by priority" read
  (`searchInsights`) pages the full matching set, sorts it with
  `compareBySeverity` (`v3/ranking/score.ts`: urgent → high → medium → low,
  newest first within a band) and slices afterwards. `getTeamInsightsSummary`
  (`intelligence-dashboard.ts`) walks a SEPARATE full-team fetch in that
  order to compute `topInsight`/`activeInsights`/`urgentInsights` (A6, below)
  — the paginated page it also returns is only the table body.

### Top-N selection audit (addendum A6, 2026-09-23)

Every surface that picks a top-N or top-1 `golf_coach_insights` row must (a)
apply eligibility (`applyInsightVisibility` — v3 engine, visible
`lifecycle_state`, not coach-dismissed; plus the player-feedback overlay on
player-facing surfaces) BEFORE any DB `.limit()`/client `.slice()`, and (b)
rank survivors with the canonical composite (`scoreInsight`, reached via
`rankEvidenceInsights`/`rankEvidenceInsightsScored` in
`app/golf/actions/insight-delivery-ranking.ts`), not an ad-hoc formula.
Truncating before ranking can silently drop a genuinely higher-priority row
that happens to be older than the truncation cutoff — the same class of bug
`getTopInsightForPlayer`'s exhaustive pass already fixed for its own
non-urgent ranking (the "old newest-20/100 created_at pre-trim" note above).

Audited surfaces and outcome:

- **Hub single-pick, urgent-priority fast path** (`getTopInsightForPlayer`,
  `insight-delivery.ts`). Before: `.limit(1)` ordered by `created_at DESC` —
  with 2+ open urgent rows, always returned the NEWEST one, not the best by
  composite (the URGENT_SHORT_CIRCUIT band lifts all urgent rows equally;
  among urgent rows the composite still decides). After: fetches up to 20
  urgent candidates (urgent rows are rare; effectively exhaustive), ranks
  them with the player's real weights/goals through the SAME
  `rankEvidenceInsights` → `collapseParScoring` → `dedupeBySubject`
  pipeline, then applies the feedback overlay.
- **Hub single-pick, non-urgent ranked pass**. Already correct pre-A6 (full
  paginated fetch, canonical rank/collapse/dedupe/overlay). No change.
- **Player feed** (`getInsightsForPlayer`). Already correct (full fetch,
  canonical rank/collapse/dedupe/overlay, THEN slice). No change.
- **Coach feed** (`getInsightsForCoachWithMeta`). Already correct (full
  fetch both branches, canonical rank, THEN slice, honest `total`/`capped`).
  No change.
- **Round-review takeaway** (`getRoundTakeawayInsight`). Before:
  `.order('updated_at' desc).limit(20)` inside the ±24h window BEFORE
  ranking; ranked with neutral `{}`/`[]` weights/goals; no collapse/dedupe;
  no player-feedback overlay (a player-dismissed row in-window could still
  surface). After: paginates the FULL window via `fetchAllRowsResult`; ranks
  with the player's real weights/goals; applies
  `collapseParScoring`/`dedupeBySubject`; applies the player-feedback
  overlay (player-facing surface, same as the Hub).
- **Roster card** (`getTopInsightsForPlayers`). Before: docblock claimed the
  sweep "guarantees the roster card's top insight agrees with the
  per-player feed's head." After: ranking is unchanged (still neutral
  weights/goals — a deliberate batched-sweep tradeoff, one query for the
  whole roster instead of N); the docblock is corrected — agreement is NOT
  guaranteed whenever a player has an active goal or a non-default coach
  weight, matching the coach team-sweep's own documented tradeoff.
- **Team dashboard `topInsight`** (`getTeamInsightsSummary`,
  `intelligence-dashboard.ts`). Before: `topInsight`/`activeInsights`/
  `urgentInsights` derived from the SAME paginated page (newest ≤100 rows
  for the WHOLE team) the table body renders — a player's true worst row,
  or a player with zero rows on that page, could be missed or wrong. After:
  a separate full-team fetch (`fetchAllRowsResult`, no `.range()` cap) feeds
  `topInsight`/counts/trend; the table-body page is unchanged and still
  paginated.
- **Chat tool `getPlayerInsights`** (`v3/chat/read-tools.ts`). Before:
  `.order('created_at' desc).limit(input.limit)` at the DB — an ad-hoc,
  recency-only "ranking"; no eligibility floor matching the feed's mapper.
  After: fetches a generous bounded window (100 rows; a single player's
  eligible set), routes through the SAME canonical pipeline (via the new
  `mapRowToRankable`/`RawInsightRowForRanking` in
  `insight-delivery-ranking.ts`) with the player's real weights/goals, THEN
  slices — coach-facing, so no player-feedback overlay (matches the coach
  feed's documented rule).

Out of scope for A6's top-N audit above (need addendum A1–A4 evidence-packet
work first): issue grouping and parent/child claim links. See "Issue grouping
and ranking-input unification" below for the slice that picks this up.

### Issue grouping and ranking-input unification (A6 slice 1, 2026-09-23)

`ranking/situational-ranking.ts`'s `groupIssues(packets: IssueSourcePacket[])
: Issue[]` is the slice deferred by the top-N audit above. A3
(`par-opportunities.ts`), A2's `distance-profile.ts`, A4's
`sequence-attribution.ts`, and A5's `hypothesis-policy.ts` each look at a
round's shots from a different angle and can each surface something about
the SAME underlying shots (a par-5 approach that came up short can be
flagged by a par-opportunity row, a distance-band row, AND a
sequence-attribution finding at once) — `par-opportunities.ts`'s own file
header calls out that reconciling this is deliberately deferred: "Neither
family computes a strokes_impact/counterfactual number — that would double
the impact `par-type.ts`'s existing per-par cards already own... reconciling
impact ownership when that happens[, wiring this into a generator,] is a
later slice." This module is that slice, for the new v3 pure-core families.

- **Packets, not raw family output.** `groupIssues` consumes a flat
  `IssueSourcePacket[]` — each one adapted from its own family into a common
  shape by whatever wires it up (a LATER slice's job, not this one's). The
  one field every adapter must populate honestly is `sourceShotIds`
  (`shotClaimId`-shaped strings, matching A5's own format exactly for a
  fully-known shot so ids from both modules interoperate without
  translation — defined locally in `situational-ranking.ts` since #1993
  had not merged as of this slice). Grouping never infers overlap from
  `metricId`, `dimensions`, or label text — only from this explicit,
  adapter-stated shot set. A `null` hole/shot number is never rendered as
  the literal string `'null'` (two different unknown shots would
  otherwise stringify identically and silently merge) — instead every
  unknown-numbered shot renders to the SAME fixed marker
  (`shot:<round_id>:unknown:unknown`, deterministic and pure, unlike a
  per-call counter, so the issue's own `id` stays reproducible), and
  `groupIssues` never uses that marker as a union-find join key, so two
  packets sharing it still never merge on that basis alone. Each packet's
  own (now globally unique, see below) `claimId` disambiguates its marker
  when an issue's own `sourceShotIds`/`id` are built, so two different
  packets' unknown shots landing in the same issue via some other, real,
  shared id still don't collapse into one entry. A5's own `shotClaimId`
  (#1993) picked up this same fixed-marker fix in its slice 2.
- **Connectivity before eligibility, eligibility before ownership/scoring,
  scoring before any future truncation** (revised 2026-09-23 review fix,
  refining — not reversing — the A6 top-N audit's ordering rule:
  eligibility still gates ownership and scoring exactly as before; only
  WHERE it applies relative to connectivity has moved). `groupIssues` runs
  union-find over EVERY packet with at least one source shot, eligible or
  not, then only AFTER grouping filters each connected group down to its
  eligible members to decide what surfaces. Filtering eligibility first
  would silently split a chain that runs through an ineligible packet as a
  bridge (`A ↔ ineligible ↔ C`, where A and C share no shot directly) into
  two issues instead of one. The ineligible bridge itself never appears in
  a `claims` list, never owns, and never contributes a shot to the
  surfaced issue's own `sourceShotIds` — it only keeps the real claims on
  either side of it correctly grouped. A connected group with no eligible
  member at all surfaces no issue. Any future top-N truncation must still
  happen strictly after ownership/scoring, never before, per the A6 top-N
  audit above.
- **Grouping is transitive shot overlap** (union-find): two packets sharing
  even one shot land in the same issue, and the closure is transitive (A↔B,
  B↔C ⇒ A, B, C together) even when A and C share no shot directly.
- **`groupIssues` rejects a duplicate `claimId`** across the input packets
  outright (throws) rather than silently letting one of the two colliding
  packets vanish from a `claims`/`nonOwningClaimIds` list — `claimId` is
  documented as reused verbatim from the originating family and must be
  globally unique per packet.
- **An accepted issue carries five things**: a **stable issue identity**
  (`id`, content-addressed from the sorted deduplicated union of its own
  ELIGIBLE members' source shots — the same evidence always yields the
  same id regardless of packet input order); **parent/child claim links**
  (`claims` — the issue is the parent, every eligible member packet's
  `claimId`/`origin`/`label` survives unmerged, owner first (when one
  exists) then the rest sorted by `claimId`, so a consumer can always
  drill back down); **non-overlapping impact ownership**
  (`impactOwnership` — **signed strokes-impact convention** (revised
  2026-09-23 review fix): `strokesImpact` is negative for strokes LOST (a
  weakness/opportunity) and positive for strokes GAINED (a strength).
  Only a real NEGATIVE number is eligible to own an issue at all — a
  strength, an exact `0`, or `null` never owns, however large its
  magnitude, because "impact ownership" here specifically means the loss
  this issue represents an opportunity to fix. Among loss candidates,
  `pickOwner` picks the largest magnitude of loss; ties break by a fixed
  origin priority `par > distance > sequence > hypothesis` then by
  `claimId`. A group with no loss at all has `ownerClaimId: null` and
  every member listed as non-owning. Every other member (when an owner
  exists) contributes NO additional impact, which is what keeps three
  perspectives on the same shots from tripling the estimate);
  **opportunity frequency** (`opportunityFrequency` — distinct source-shot
  count and distinct-round count across every ELIGIBLE member, i.e. the
  union); and **effective policy inputs** (`policyInput` —
  `strokesImpact`/`confidence`/`sampleSize` a later `ranking/score.ts`-
  shaped policy would consume, mirroring ONLY the impact owner's own
  numbers, including the owner's OWN sample size — never
  `opportunityFrequency`'s union, so a much larger or smaller non-owning
  claim's sample can never inflate or dilute the sample size backing the
  owner's own number. Every field is `0` when there is no owner —
  "one underlying issue yields one leading priority" holds by
  construction, not convention).
- **Tested against real A2/A3/A4 metric values**, not hand-picked numbers —
  `situational-ranking.test.ts` calls the real `computeParOpportunities`
  (A3), `computeDistanceProfile` (A2, #1989), and `attributeSequence` (A4,
  #1988 — the one family here whose real `SequenceEvent.
  measuredContribution` is an honest non-null, signed strokes-gained-style
  number, unlike A2/A3's rate/count-only rows) on ONE shared par-5
  fixture, and wraps each real result into a packet via a small test-local
  adapter. `sourceShotIds` — the actual join key `groupIssues` reads — is
  still test-supplied for every packet, not derived from any of the three
  real functions' own return values: neither `MetricResult` (A2/A3) nor
  `SequenceAttributionResult` (A4) carries per-shot provenance yet (see
  `metrics/types.ts`'s own doc comment), so an honest adapter must supply
  it from outside the family's own output — this is not a claim about
  what a real production adapter's `sourceShotIds` derivation will look
  like, only that the metric values/statuses driving eligibility and
  ownership are real. The suite also covers the sign convention (a
  strength never owns, a pure-strength/null group has no owner), the
  eligibility-after-grouping bridge case, a null-hole/shot-number
  collision, a duplicate `claimId`, and determinism across many random
  input-order permutations, not just one reversal.
- **Not wired into `ranking/score.ts` or any delivery surface** — building
  the real A2/A3/A4/A5-to-`IssueSourcePacket` adapters and feeding
  `groupIssues`'s output into scoring/delivery is later-slice work, per
  this slice's explicit scope.

### Issue grouping and ranking-input unification (A6 slice 2, 2026-09-23)

Three additions on top of slice 1's `groupIssues`, all still pure core —
still no `ranking/score.ts` policy change, no flag needed, because nothing
wires into a live ranking read yet:

- **Sequence packets now gate `eligible` on the #2020 rollup
  (`computeSequenceAttribution`'s per-`event_kind` `MetricResult.status`),
  never on a single event's own resolution.** Slice 1's test-local
  `sequencePacketFromEvent` let one hole's one `measuredContribution !==
  null` event found/own an issue with zero population behind it —
  contradicting the standing "a single round never clears the floors"
  rule everywhere else in v3. `sequencePacketFromRollupGatedEvent` (test
  helper, mirrors what a real adapter should do) instead requires the
  EVENT KIND's own rollup row to be `status: 'supported'` (i.e. cleared
  `SEQUENCE_MIN_EVENTS`/`SEQUENCE_MIN_ROUNDS`) before the packet is
  eligible. The packet's own `sourceShotIds`/`strokesImpact` still
  describe only the one occurrence being grouped, never the rollup's full
  population — using the rollup as the source of a packet's shots or
  impact would let transitive union-find over-merge every occurrence of a
  kind across a player's whole history into one mega-issue.
- **`Issue.evidenceKey: string | null`** — a new field, separate from
  `id`. `id` is shot-set-addressed and shifts the moment new evidence
  joins or leaves the group; `evidenceKey` is stable across that churn
  (derived from the impact owner's own `IssueSourcePacket.evidenceKey`,
  falling back to `` `${origin}:${label}` `` when the packet omits one) so
  a consumer can recognize "this is still fundamentally the same
  underlying pattern" even after the shot set changes. A group with no
  owner has `evidenceKey: null`, matching the existing `ownerClaimId:
  null` convention.
- **`applyMaterialChangeSuppression(issues, activeInterventions):
  SuppressibleIssue[]`** — pure function, runs strictly after
  ownership/scoring and before any future top-N truncation, per the
  standing ordering rule. Looks up each issue by `evidenceKey` (never
  `id`) against the caller-supplied `ActiveIntervention[]`. No match, or
  `evidenceKey: null` → never suppressed, regardless of magnitude — a
  genuinely different pattern (or an issue with no owner to key off of)
  always surfaces. A match compares `|policyInput.strokesImpact|` against
  the intervention's own baseline magnitude: unchanged or worsened by
  less than `MATERIAL_CHANGE_THRESHOLD` (50%) → suppressed with reason
  `'active_intervention_unchanged'`; at or past the threshold → resurfaces
  (`suppressed: null`). A zero baseline treats any nonzero current
  magnitude as material (avoids a divide-by-zero silently suppressing
  forever). **The function never removes an issue from its returned
  list** — every input issue is present, `suppressed` is either `null` or
  the one named reason, so a caller can never lose an issue's other data
  by filtering it out. The `>=` boundary at exactly 50% was mutation-
  verified: flipping it to `>` fails exactly the boundary test
  (`situational-ranking.test.ts`) and only that test.
- **`issueToRankableInsight(issue): RankableInsight`** — a new pure
  adapter in `situational-ranking.ts` (imports `RankableInsight` as a type
  from `./score`), NOT a change to `scoreInsight`/`rankInsights` or any
  live caller. Maps `policyInput.strokesImpact`/`confidence`/`sampleSize`
  straight through and derives `insight_type` from the impact owner's
  `origin:label` (falling back to the first claim when there is no
  owner). "One underlying issue yields one leading priority" is proved at
  the ranked-output level in `situational-ranking.test.ts`: grouping a
  par/distance/sequence trio describing the same shots into one `Issue`
  and ranking it alongside two standalone issues yields exactly one
  ranked entry for the trio, not three.
- **Units caveat, documented not solved**: `IssueSourcePacket.strokesImpact`
  is documented as per-round, but neither a sequence event's
  `measuredContribution` nor the #2020 rollup's per-event mean is actually
  per-round today. `policyInput`/`issueToRankableInsight` pass this number
  through unchanged; reconciling the unit is out of this slice's scope.
- **Still not wired into `ranking/score.ts`'s live callers or any delivery
  surface** — `issueToRankableInsight` exists so a later slice can call it,
  and `applyMaterialChangeSuppression` exists so a later slice can call it
  with real `ActiveIntervention` data sourced from actual interventions;
  neither is invoked by any production code path yet.

Two ranking reads outside `golf_coach_insights` were checked and are
DELIBERATELY not routed through `scoreInsight` — different domains, not an
oversight: the goal-suggestion writer (`v3/goals/suggestion-writer.ts`) ranks
by metric severity against a target, and `getPlayerWeakestAreas`/weekly-digest
pattern rollups aggregate/sample for a different purpose than "pick the single
best insight". `insights.ts`'s `getTopInsightsByStrokeImpact` (legacy V2
`WeightedInsight` shape, ad-hoc `strokeImpactScore` sort) has zero real
callers left in `src/`/`e2e`/`scripts` — a dead-code finding, left in place
(deletion is out of this ticket's scope).

## Metric identity table (A0 deliverable — approach, scrambling, tee, course-hole)

| Measure | `evidence.metric` / key | Unit | Numerator | Denominator | Eligibility | Direction | Comparator | Producer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Distance left per band | `approach_proximity_{50_125ft,125_175ft,175_plus_ft}` (`polarity: lower_better`, `unit: feet`, label "Distance left from …") | feet | sum of finish distance over the counted approaches, misses included | approaches from the band in the 90-day window, par-5 lay-ups left out (`detail.layups_left_out`) | ≥ 8 attempts in band; greens hit stays in `detail.green_hit_*` as a plain count with no Tour figure, since none is published by distance | lower_better | the Tour's measured distance for the band (`pga_baseline`: 19, 30, 45 ft); a women's team gets no read (Q-88) | `v3/generators/approach-miss.ts` |
| On-green proximity per band (generator's own headline, `agg.playerValue` / `evidence.detail.proximity_when_hit_feet`) | same registry id; NOT `standing.metric_id` | feet | sum of finish distance for green-finding approaches | green-finding approaches (≥ 3) | as above, on-green finishes only | lower_better | none — `counterfactualComparable = false` (unchanged by Package 7B; this is a different quantity than `pga_value` and stays on-green-only for the insight card headline) | approach-miss aggregate; `v3/generators/approach-miss.ts` |
| Approach-proximity STANDING per band (`golf_player_standing` row) | same registry id; `standing.metric_id`, `standing.player_value` | feet | Package 7B (2026-09-22, migration `20260922120000_*`): ALL-SHOT — sum of finish distance for every eligible approach in the band, misses included | eligible approaches in the band | ≥ 10 attempts AND ≥ 3 distinct rounds (addendum A2 §5.2 floor, replacing the old MIN_GREENS=3); 175+ yd par-5 approaches missing the green excluded as likely lay-ups (`layup_excluded_n`), not counted as misses | lower_better | team tick (same basis either way). Tour marker draws when `basis = 'all_shot'` (`standing/tour-basis.ts` `isStandingTourComparable`); withheld (`pga_omitted: true, pga_omitted_reason: 'basis_mismatch'`) for `basis` null/`'on_green'` — a row not yet refreshed onto the new basis fails closed, same as every row before this migration. `pga_value` is all-shot proximity (unchanged). The pre-migration on-green-only figure is preserved in `on_green_proximity_feet` for `short-approach-proximity-gap.ts` | `refresh_player_standing_shot_metrics`; `standing/refresh.ts` |
| Short-approach on-green leave (composite) | `approach_proximity_50_125ft` on the `short_approach_proximity_gap` composite; `polarity: lower_better`, `unit: feet` | feet | `detail.proximity_when_hit_feet` of the source approach_miss GENERATOR aggregate (not the `golf_player_standing` row — that one moved to all-shot under Package 7B) | green-finding approaches only | fires above `DIAL_IN_TARGET_FT` (22 ft) AND weak scrambling | lower_better | the rule's own threshold as `estimated_target` ("Dial-in target ~22 ft (est., on-green only)") — never a Tour all-shot proximity; unaffected by Package 7B, which is why `on_green_proximity_feet` was added to the standing row instead of changing this generator aggregate | `v3/composite/rules/short-approach-proximity-gap.ts` |
| GIR % | `gir_pct` | percent | holes with `golf_holes.gir = true` | holes played | per hole (regulation status as logged; addendum A1 re-derives it from total strokes incl. penalties) | higher_better | `cohortAnchor('gir_pct', gender)` / DB `pga_value` | stats cache; **a different id from green-hit rate by contract** |
| Miss-axis share | diagnosis driver `approach_miss_{short,long,left,right}_share` | percent | misses on the dominant pole of one axis | misses with a read on that axis (`n` in the observation) | ≥ 5 directional misses and share ≥ 0.55 (`dominantAxis`) | descriptive | none — an observation; the reading's `check` names what is not recorded (intent, club, wind, target) | `v3/engine/diagnosis.ts` `approachAxisReading` |
| Rough/sand recovery leave | `recovery_proximity_rough_sand` (composite; was `short_side_proximity`) | feet | sum of leave (yards ×3 normalised) | short-game shots from rough/sand (≥ 10) | shot record only — short-sidedness is **not** measured (needs pin position + miss side) | lower_better | Tour ~10 ft (approx), `strokes_impact_method: rough_estimate` | `composite/rules/short-side-scrambling-chain.ts` |
| Sand save % | `scrambling_pct_sand` | percent | up-and-downs from sand | sand attempts | 90-day shot window | higher_better | `cohortAnchor`; women's labelled `target (est.)` with `estimated_target` | `v3/generators/scrambling.ts` |
| Driver vs non-driver | `openingTeeShots` (first tee shot of each par 4 and 5, with the penalties right after it) | strokes gained per tee shot | — | — | holes matched on par and length (40-yard groups), 20 or more of each | higher_better | the player's own non-driver tee shots; written only when the 95% range excludes zero and the gap is 0.05 or more | `engine/opening-tee-shots.ts` → `generators/tee-strategy.ts` |
| Specific-hole scoring | `worst_holes[]` keyed by (`course_id`, `hole_number`) | strokes over par per play | sum of score − par | plays of that course-hole (≥ 3) | rounds with a `course_id`; rounds without one are excluded and the round count is stated in `worst_holes_excluded_rounds` (223 of 566 completed rounds on 2026-09-12 — a hole count would read as thousands). A course name is display metadata, never an identity | lower_better | none | `v3/generators/course-mgmt.ts` via `hole-diagnosis.ts` `DiagnosisHole.course_id` |
| Ordinal-hole scoring | `opening_hole_delta` | strokes | hole-1 score − par | rounds | grouped by hole **number** on purpose (an ordinal position, distinct signature and wording) | lower_better | DB `pga_value` | `v3/generators/warmup-hole.ts` |

## Situational fact types (A1 deliverable — pure core, no DB)

`src/lib/coachhelm/v3/context/` (addendum A1) holds the pure, DB-free shot
and hole types the future evidence-packet / distance-profile / par-analysis
work (A2–A4) builds on. Nothing in this package reads a table; a DB-backed
adapter (`load-player-context.ts`, and wiring into `engine/shot-source.ts` /
`engine/generator-base.ts`) is a later slice.

- **`ShotFact`** (`context/types.ts`) — one normalized shot. Distances are
  canonicalized to feet. `null` means no measurement exists (or a value
  was recorded with no usable unit); `0` means a real, recorded
  zero-distance state (e.g. the ball is already at the hole). The two are
  never conflated — see `normalizeShotValue`'s discriminated result below.
  `intent` (`ShotIntent`) is carried through ONLY when the ingest layer
  explicitly tagged it; A1 never infers intent from distance or outcome —
  that inference, done carefully with denominators and eligibility rules,
  is A2's job (`distance-profile.ts`, not yet built). `golf_shots` has no
  column backing `intent` today, so every real fact normalizes to
  `'unknown'` until an annotations table exists to source it from.
  `putt_made` mirrors `golf_shots.putt_made`; a hole terminates on EITHER
  `result === 'hole'` OR `putt_made === true`, matching how
  `round-review-system.ts`/`round-review-content.ts` already read it.
- **`HoleContext`** (`context/types.ts`) — a hole's AUTHORITATIVE totals
  (par, `total_strokes`, `penalty_strokes`, `putts`, `gir`, `yardage`),
  sourced from `golf_holes`, never derived from the shots being validated
  against it. `yardage` is nullable, like `golf_holes.yardage` itself —
  added for #1990 (A3 par-opportunities), which fills it in from this
  loader. `HoleContext.par` (already present) is what
  `metrics/distance-profile.ts` (A2) uses for its 175+ yd par-5 lay-up
  exclusion.
  Mirrors `engine/hole-diagnosis.ts`'s `DiagnosisHole` shape. `total_strokes`
  is non-nullable BY CONTRACT: a `HoleContext` must only ever be constructed
  for a hole with a non-null `golf_holes.score`, mirroring
  `hole-diagnosis.ts`'s `if (score === null) continue` — enforcing that
  exclusion is the adapter's (`load-player-context.ts`, not yet built) job.
  `penalty_strokes` stays nullable: `null` means "not recorded", not zero —
  a deliberate departure from `hole-diagnosis.ts`'s engine-level
  `penalty_strokes ?? 0` default. `buildHoleSequence` skips the
  penalty-count reconciliation entirely when it is `null`, rather than
  comparing against an assumed 0.
  `holeIdentityKey(hole)` returns `` `${course_id}:${hole_number}` `` or
  `null` when `course_id` is missing — a missing `course_id` is never
  treated as equal to another missing `course_id` just because both hole
  numbers match. Two different courses' "hole 7" collide under a bare
  `hole_number` (see the "Specific-hole scoring" row above); this is the
  same identity rule stated as a reusable pure function.
- **`AnalysisScope`** (`context/types.ts`) — `player_id`, an optional
  `[window_start, window_end]`, and a fixed `analysis_cutoff` instant. A1's
  fixtures and types only carry the cutoff value; enforcing it against a
  live source is `load-player-context.ts`'s job (not yet built).
- **`normalizeShotValue`** (`context/normalize-shot.ts`) — converts one raw
  `(value, unit)` pair for `feet | yards | percent | count | strokes`.
  Returns a discriminated union (`{kind:'value', value, unit}` or
  `{kind:'missing', reason}`) rather than a bare `number | null`, so a
  caller must branch on `kind` before touching `value` — the type itself
  makes the classic `if (!value)` bug (folding `0` and `null` together)
  impossible to write by accident. `normalizeShot` applies this
  independently to `distance_to_hole_before` and `distance_to_hole_after`:
  they carry INDEPENDENT unit columns in `golf_shots`
  (`distance_unit_before`/`distance_unit_after`), and assuming they match
  is the exact bug `engine/shot-source.ts`'s `bucketApproachDistance`
  comment documents (a 43-yd/128-ft shot read as a 128-YARD approach).
- **`buildHoleSequence(facts, hole)`** (`context/build-hole-sequence.ts`) —
  validates a hole's shots against its `HoleContext` totals. A matching row
  count is necessary but not sufficient: order (sequential `shot_number`
  from 1, no gaps or duplicates), termination (`result === 'hole'` OR
  `putt_made === true` on, and only on, the last shot), and penalty
  representation (the `is_penalty` row count reconciles with
  `penalty_strokes` when it is recorded, and no `is_penalty` shot may carry
  a green-finding `result`) are each checked independently. Returns
  `{ shots, complete, reasons }` with every violated check listed, not just
  the first — a caller can show exactly what's wrong with an incomplete
  sequence instead of one symptom at a time.

Seven named fixtures in
`src/test/coachhelm/v3/fixtures/situational-intelligence.ts` (A0) exercise
this package: a two-course same-hole-number pair, a par-5 lay-up, a par-3
tee shot that is itself the green attempt, an explicit two-penalty pair, an
incomplete sequence (missing the final holing putt), a mixed-unit approach
(before in yards, after in feet, same row), and a chip-in hole-out from
around the green (`result === 'hole'` with `putt_made` staying `null`
throughout, since it was never a putt). Each carries its own `observed_at`
per shot and one fixed `analysis_cutoff` in its `scope`, so the fixture's
expected result never depends on when a test happens to run.

`AnalysisScope` is carried by every fixture but not yet consumed by any A1
function — the source-scoping and historical-cutoff tests the addendum
lists for A1 are deferred to the loader slice (`load-player-context.ts`),
which is the first place a live source exists to scope or cut off against.

## Player-context loader and shot-source adapter (A1 slice 2)

`context/load-player-context.ts`'s `loadPlayerContext(scope, deps)` is the
first DB-backed A1 function — it is the ONLY place in `context/` that reads
`golf_rounds`/`golf_holes`/`golf_shots`, and it fulfills the two boxes the
section above left deferred:

- **Scoping.** `scope.player_id` is the ONLY scope column filtered on, and
  it is the ONLY authorization check inside this module — `deps.supabase`
  is caller-supplied and may carry no RLS at all (an admin client), so
  whoever calls `loadPlayerContext` is responsible for only ever passing a
  `player_id` that caller is authorized to read. `golf_rounds.team_id` is
  read but never filtered — two players sharing a team must never see each
  other's rounds through this loader (see the "does not use team_id to
  scope" test). `window_start`/`window_end` bound `golf_rounds.round_date`.
  Rounds are further scoped to `status = 'completed'`, matching every
  sibling reader (`shot-source.ts`, `causality/attribute.ts`,
  `chat/read-tools.ts`, `goals/window-metric.ts`) — an in-progress round's
  holes/shots are not settled evidence yet.
- **Cutoff.** `analysis_cutoff` bounds each hole's and shot's own
  `created_at` — the closest available proxy for "observed", since
  `golf_holes`/`golf_shots` carry no separate observation timestamp. A
  `null` created_at (a legacy row predating the column) is treated as
  available, not excluded. A shot excluded by cutoff can turn an
  otherwise-complete hole into a partial sequence; `coverage
  .partialSequenceCount` (via `buildHoleSequence`) is how a caller sees
  that without the shot silently vanishing. A shot's `updated_at` is
  checked separately: one edited strictly AFTER the cutoff is excluded
  with reason `edited_after_cutoff` — its current value isn't what was
  known as of the cutoff, even if the row itself existed earlier.
  `golf_holes` has no `updated_at` column, so this applies to shots only.
  Cutoff and recorded timestamps are compared as instants (`Date.parse`),
  never as raw ISO strings, since two timestamps for the same instant can
  differ in string form (offset, precision).
- **`HoleContext` invariant enforced here.** A hole with a null
  `golf_holes.score` is excluded (`coverage.holesExcludedByReason
  .null_score`), mirroring `hole-diagnosis.ts`'s own exclusion — this is
  where that invariant, stated as a doc comment on `HoleContext
  .total_strokes`, is actually enforced against a live source. A shot
  whose owning hole was excluded for ANY reason (null score, missing par
  or hole number, after cutoff) is excluded too, with reason
  `hole_excluded` in `coverage.shotsExcludedByReason` — a direct shot
  consumer (e.g. `metrics/distance-profile.ts`, which reads `ShotFact[]`
  without ever looking at `HoleContext`) must not keep evidence from a
  hole this loader has already disowned.
- **DB dependency is injected** (`deps.supabase`) rather than constructed
  inside — a test passes a fake client instead of a live database. Every
  Supabase error is thrown (via `fetchAllRows`), never swallowed into an
  empty result. Round-id lists are chunked at 200
  (`src/lib/supabase/chunk-ids.ts`) before each `.in()` filter, and each
  chunk is paginated past the 1,000-row cap (`fetchAllRows`).

`context/adapters/shot-source-adapter.ts`'s `approachShotToShotFact` maps
`engine/shot-source.ts`'s already-shipped `ApproachShot` (what
`approach-miss.ts` already loads and aggregates) onto `ShotFact`, additively
— it changes no generator output. `shot-source-adapter.test.ts` compares
the existing broad approach totals before/after normalization on fixed
fixtures: bucketing on a canonical, unit-normalized distance instead of the
existing raw-value bucketing (`bucketApproachDistance`'s own "unrecognized
unit ⇒ assume yards" fallback) is the only source of disagreement found,
and it only ever REMOVES an unmeasurable-distance shot from `attempts` —
never adds one, and never changes which shots count as green hits (`result`
and `lie_after`, which `reachedGreen` reads, pass through normalization
unchanged). `approach-miss.ts` itself is unmodified except exporting the
already-existing `reachedGreen` so the comparison can reuse it instead of
forking a copy that could drift.
`HoleContext` also carries `yardage: number | null` (`golf_holes.yardage`,
sparsely populated) — added for A3's par/length grouping below. `null`
means not recorded, never estimated from a shot's recorded distance.

## Distance profile (A2 deliverable — pure metrics, not yet wired)

`metrics/distance-profile.ts`'s `computeDistanceProfile(facts, scope,
holes)` computes five per-band `MetricResult`s over `ShotFact[]` — pure,
no DB, and NOT wired into `approach-miss.ts` yet (that wiring is the next
slice, behind a flag). It reuses the all-shot proximity semantics Package
7B / addendum A2 already shipped in the migration
`20260922120000_v3_standing_shot_metrics_all_shot_proximity.sql`: the same
three yard bands (`[50,125)`, `[125,175)`, `[175,∞)`, lo inclusive/hi
exclusive), the same on-green predicate (`result` in
`green`/`hole`/`gir`, or `lie_after = 'green'`), the same 175+ yd par-5
lay-up exclusion, and the same MIN_ATTEMPTS=10 / MIN_ROUNDS=3 / MIN_GREENS=3
support floors. `MetricResult`/`MetricStatus` live in `metrics/types.ts` —
shared with A3 (see the "Par/length + par-5 opportunity metrics" section
below) rather than this package exporting its own row shape; this module
originally predated that file with its own `id`/`band`/`playerId`-shaped
row, reconciled onto the shared shape once #1990 landed a shared
`MetricResult`.

- **Metric ids** (a local `DistanceProfileMetricId` union, deliberately NOT
  added to the canonical `MetricId`/`METRIC_IDS` registry in this slice —
  that registry requires a matching SQL seed migration, which is out of
  scope for a pure-metrics-only change):
  `approach_green_hit_rate`, `approach_on_green_proximity_feet`,
  `approach_direction_coverage`, `approach_severe_outcome_rate`,
  `approach_measured_contribution`. Each row's band lives in
  `dimensions.band`.
- **Status policy follows `types.ts`'s "state it, don't hide it" contract.**
  `value` is `null` ONLY when its own `denominator` is 0 (`status:
  'invalid'`) — a real but under-floor denominator (attempts or distinct
  rounds under MIN_ATTEMPTS=10/MIN_ROUNDS=3, or green-finding shots under
  MIN_GREENS=3 for proximity) still computes and reports `value`, with
  `status: 'insufficient'` flagging the low confidence instead of hiding
  the number. This is a real behavior change from this module's
  pre-adoption policy, which nulled `value` outright whenever the floor
  wasn't cleared. `approach_measured_contribution` is the one row whose
  `value` is never null even at `denominator === 0` (`status: 'invalid'`
  there simply means "no evidence," not "value withheld") — it is the
  evidence count the other four rows' `status` is judged against.
- **`MetricResult.failedFloors?: readonly SupportFloorGap[]`** (`{ floor:
  string; current: number; required: number }`, `metrics/types.ts`) names
  the SPECIFIC floor(s) this row's own `status: 'insufficient'` failed —
  `'rounds'` | `'attempts'` | `'greens'` — built from the row's own real
  gating population, never a narrower per-row proxy (#2008 review, MUST
  1: a row once reported a floor its own narrower `eligibleCount` had
  already cleared, hiding the wider floor that actually produced
  `'insufficient'`). Absent entirely unless `status === 'insufficient'`;
  most rows fail exactly one floor, but a row can fail more than one at
  once (e.g. both rounds and attempts, or — for the proximity row —
  rounds, attempts, AND greens together), in which case `failedFloors`
  carries every one that failed, not just the first found.
  `describeSupportGap(row)` (`metrics/support-gap.ts` — split out of this
  module so a client component can import it as a value without pulling
  in `distance-profile.ts`'s own server-only `bucketApproachDistance`
  import chain) renders straight from `failedFloors`, joining multiple
  gaps with `" and "`.
- **Lay-up exclusion needs `par`, which `ShotFact` doesn't carry.**
  `holes: readonly HoleContext[]` is a REQUIRED third argument (not an
  optional side map) — `load-player-context.ts` already returns
  `HoleContext[]` alongside `ShotFact[]`, so a real caller always has one
  to pass. The function builds a `` `${round_id}:${hole_number}` `` → par
  lookup internally. A 175+ yd shot whose hole is NOT resolvable from
  `holes` is excluded from the band with reason `missing_par` — it is
  NEVER silently kept as "probably not a lay-up." Only a CONFIRMED par-5
  miss is excluded as a lay-up, mirroring the migration's own `IS NOT
  DISTINCT FROM 5` rule — now enforced on the exclusion side
  (`missing_par`) rather than the inclusion side. Both counts (always 0
  outside the 175+ band) live in `exclusions` — `{ layup: n }` and/or
  `{ missing_par: n }`, present only when nonzero, mirroring
  `par-opportunities.ts`'s own non-zero-only `exclusions` convention.
- **Direction coverage needed `miss_direction`, which `ShotFact` didn't
  carry until this slice.** Added as a required, raw-passthrough field
  (`types.ts`), threaded through `normalize-shot.ts`,
  `load-player-context.ts`, and `shot-source-adapter.ts` — the same kind of
  additive extension `putt_made` went through in the #1981 review round.
  `approach_direction_coverage` reports what fraction of a band's MISSED
  attempts carry a non-null direction reading; it is a data-quality/support
  metric, not a directional-bias read (that's `diagnosis.ts`'s
  `approachAxisReading`).
- **Recorded travel distance vs. derived progress.** A tee shot's distance
  can be recorded, or worked out as `hole.yardage - distance_to_hole_after`,
  an ESTIMATE of progress toward the hole that is never described as carry
  or travel distance. `ShotFact`'s distance fields have
  no such fallback — `normalizeShot` only converts a recorded value's unit,
  never substitutes hole yardage — so every `MetricResult.distanceMethod`
  here is `'recorded'`, never `'derived_progress'`; that second mode cannot
  arise from today's approach-shot data model. `approach_on_green_proximity
  _feet` is the shot's own recorded remaining distance to the hole, a
  straight-line proximity number — prose describing it must say
  "proximity" or "remaining distance," never "carry."

## Par/length + par-5 opportunity metrics (A3 deliverable — pure, not wired)

`src/lib/coachhelm/v3/metrics/par-opportunities.ts` (addendum A3) exports
`computeParOpportunities(facts, holes, scope): MetricResult[]`, a pure
function over the A1 types above. **Not wired into any generator, composite,
or the feed** — this slice only ships the pure core plus its tests; wiring
is a later slice, same as A1 before it.

Before building this, the collision A3 was scoped to reproduce
(`generators/par-type.ts`/`course-mgmt.ts` grouping a specific hole by bare
`hole_number`) was re-checked against current code: `course-mgmt.ts`'s
`worst_holes` ranking already keys on `(course_id, hole_number)` — fixed in
PR #1936, pinned by `src/test/coachhelm/v3/course-mgmt-hole-identity.test.ts` —
and `par-type.ts` never groups by a specific hole at all (it only
decomposes by `par`, across all holes of that par). Neither file needed a
collision fix in this slice; the "Specific-hole scoring" row above already
reflects the fixed state. A3's OWN collision-safe grouping job is in the new
code below.

Two independent metric families, deliberately kept apart:

- **`par_length_scoring`** — identity-agnostic. Average strokes-relative-to-
  par per `par` (3/4/5), always emitting the broad `length_group: 'all'` row
  first. Length bands are CONSTANT, versioned yardage cutoffs
  (`PAR_LENGTH_BANDS`, `dimensions.band_version` = `PAR_LENGTH_BAND_VERSION`,
  currently `'par-length-bands-v1'`) — never derived from a player's own
  data, so the same boundary reads identically under a lifetime, a recent,
  or an as-of-narrowed scope, and can be printed to a coach as a fixed label
  ("380-429 yd"). Cutoffs: par 3 <150 / 150-189 / 190+; par 4 <380 / 380-429
  / 430+; par 5 <500 / 500-539 / 540+ — consistent with the existing
  single-threshold "long hole" labels already in
  `v2/mining/course-management.ts` (par 3 ≥190yd, par 4 ≥400/425yd, par 5
  ≥540yd) rather than an unrelated cut. A `'short'`/`'mid'`/`'long'` row is
  only added once that band alone clears `PAR_LENGTH_MIN_SAMPLE_N` (5); an
  under-supported band is simply absent, folded back into `'all'`. Holes
  without a `course_id` still count here: "unknown identity prevents
  cross-round specific-hole aggregation; it does not prevent par/length
  aggregation" (addendum §4.4).
- **`par5_regulation_opportunity_rate`** / **`par5_green_in_two_rate`** /
  **`par5_putting_conversion_rate`** — specific-hole, one row per
  `holeIdentityKey(hole)`; a hole with no `course_id` is excluded from this
  family entirely (never merged by bare `hole_number` — the same rule as
  `course-mgmt.ts`'s `worst_holes`, proven by a two-course-same-hole-number
  fixture in `src/test/coachhelm/v3/par-opportunities.test.ts`).
  "Opportunity" (reaching the green in `par - 2` recorded strokes or fewer —
  regulation or better), "green in two" (`par - 3` or fewer — a strictly
  narrower eagle look), and "conversion" (finishing birdie-or-better, read
  from `HoleContext.total_strokes`) are three separate rows on purpose, so a
  coach can tell which half of a par-5 weakness is the leak, and
  green-in-two is never folded into either the opportunity or the
  conversion rate. Only computed for a `buildHoleSequence(...).complete ===
  true` play. A play excluded from eligibility carries one of two distinct
  reasons, never conflated: `exclusions.incomplete_sequence` (the recorded
  sequence itself is broken — missing/misordered/unterminated) vs
  `exclusions.out_of_scope` (every fact this play ever had was cut by
  `scope.window_start`/`window_end`/`analysis_cutoff` — a scope decision,
  not a data-quality gap). "Reached the green" mirrors
  `engine/shot-source.ts`'s sand-save `reached` predicate exactly: `result`
  in `'green' | 'hole' | 'gir'` (case-insensitive) OR `lie_after === 'green'`
  — `'hole'` is included on purpose, since a par-5 hole-out from off the
  green (an albatross via a holed 2nd shot, an eagle via a holed 3rd-shot
  chip-in) is the best possible outcome and must count as reaching the green
  at that shot's number, not silently score as a miss. Regulation/green-in-
  two are then read from that shot's raw `shot_number`, which already counts
  every recorded row including penalties in order — a penalty earlier in the
  hole correctly pushes a later green-finding shot's number up with no
  special case needed (fixture: a stroke-and-distance penalty makes a hole's
  green-finding shot its 4th recorded stroke, not its 3rd, so no opportunity
  is created). Neither family reads `ShotFact.intent`: an ambiguous second
  shot on a par 5 stays ambiguous — intent inference is explicitly A2's job,
  not this one's (see `ShotIntent`'s doc comment).

**Scope contract, and why it differs by family**: `computeParOpportunities`
self-scopes `facts` (via an internal `factsInScope`, filtering
`ShotFact.observed_at`) but CANNOT self-scope `holes` — `HoleContext` carries
no date field at all. `par5_regulation_opportunity_rate` and its siblings are
correctly scoped as a result (they only ever look at in-scope facts).
`par_length_scoring` is NOT: the caller MUST pass an already
window/cutoff/completed-status-filtered `holes` array
(`load-player-context.ts`, PR #1986, is the intended enforcer); passing an
unscoped array silently produces
a lifetime aggregate regardless of `scope`. Band BOUNDARIES themselves are
unaffected either way — they are compile-time constants, never derived from
`holes` or `scope`.

`HoleContext.yardage` now has a live producer: `load-player-context.ts`
(#1986, landed) selects `golf_holes.yardage` and passes it through
unchanged. `computeParOpportunities` itself is still not wired into any
generator, composite, or the feed (see above) — that remains a later
slice — but the type and the band logic no longer depend on a future PR
for real data; a real caller of the loader sees the actual recorded
yardage (or `null` when the column itself is unpopulated), not an
always-`null` placeholder.

`MetricResult`/`MetricStatus` live in `src/lib/coachhelm/v3/metrics/types.ts`
— shared across metrics packages (A3 re-exports both from
`par-opportunities.ts` for existing callers/tests). **Every consumer must
gate on `status`, never on `value !== null`.** `value` is populated
whenever a row's own `denominator` is nonzero, regardless of `status` —
including `status: 'insufficient'`, which still carries a computed `value`
so the number isn't hidden, only flagged as low-confidence. `value` is
`null` ONLY when `status: 'invalid'` (`denominator === 0`, no evidence at
all). A consumer that renders or trusts a number by checking `value !==
null` instead of `status` will silently treat an under-floor,
low-confidence row the same as a fully supported one. A narrower version of
the addendum's §4.3 design-contract shape, adapted to the merged A1 types:
no `interval` (no confidence-interval estimation shipped yet) and no
`sourceShotIds` (no consumer reads per-shot provenance yet) — both are
additive if a package needs them. Carries an optional
`distanceMethod?: 'recorded' | 'derived_progress'` for a package whose input
can be either a recorded travel distance or a derived progress-toward-hole
estimate (A2's `distance-profile.ts`, which predates this file with its own
`id`/`band`/`playerId`-shaped `MetricResult` and reconciles onto this shape
separately); A3 never sets it, since none of its inputs are ever derived.
Neither of A3's metric families computes a `strokes_impact`/counterfactual
number, so wiring this in later cannot double-count the impact
`par-type.ts`'s existing per-par cards already own.

## Sequence attribution (A4 deliverable, slice 1 — pure core, no DB)

`attributeSequence(facts, hole, scope)`
(`src/lib/coachhelm/v3/metrics/sequence-attribution.ts`) partitions ONE
hole's A1-validated shots into non-overlapping events and computes a
strokes-gained-style contribution per event, reusing the CANONICAL,
DB-synced baseline — `getExpectedStrokes` in
`src/lib/utils/golf-stats-calculator-shots.ts` (kept in sync with
`public.sg_expected_strokes()`) — rather than inventing a second one.
`src/lib/golf/strokes-gained.ts` has numerically similar tables but is
quarantined dead code (see the warning in
src/components/golf/coachhelm/round-review/shot-strokes-gained.ts) and
must never be imported for real computation. On the green,
`distanceFeet` is passed straight through (no feet→yards round trip); an
unmapped lie (`'water'`, `'recovery'`, `'other'`, anything not in the
tee/fairway/rough/sand/green table) resolves via the fairway table,
matching `public.sg_expected_strokes()`'s ELSE branch — it is not a gap.
Not wired into `v2/orchestrator.ts` or any composite yet; that
integration, plus `reasoning/hypothesis-policy.ts` consumption and the
short-side composite-title replacement A4's own checklist names, remain a
later slice — slice 2 is the scope-wide rollup below.

- **Suppression**: when `buildHoleSequence(facts, hole).complete` is
  `false`, the whole hole is suppressed — no events, no total — never a
  complete-hole attribution computed from a sequence A1 itself flagged as
  invalid. `lostStrokesVsPar` (`hole.total_strokes - hole.par`) is still
  returned: it reads only the hole's authoritative totals, independent of
  shot-sequence validity, matching the addendum's own fixture-matrix line
  ("Missing shot with completed scorecard → par total may remain valid;
  full sequence attribution unavailable", §14.1).
- **Event partition**: every shot on a complete hole belongs to EXACTLY one
  `SequenceEvent` — a penalty shot always gets its own singleton (see
  below), the three named §7.3 views each cover 1–2 shots, and everything
  else (a green-in-regulation approach, a lay-up, a later putt, …) falls to
  a residual `'other'` singleton. This total partition is what makes the
  conservation identity below hold structurally, not by coincidence.
- **Conservation**: an event's `measuredContribution` is expected strokes
  at the group's own recorded starting state minus expected strokes at its
  own recorded ending state minus strokes taken (`before - after -
  group.length`) — no lookahead into a neighboring event's shots is needed,
  since every `ShotFact` already carries its own before/after state. Summed
  over a full partition this telescopes to `expectedStrokesAtStart -
  hole.total_strokes` whenever every event resolves one (§7.2's
  requirement; proven by `sequence-attribution.test.ts`'s conservation
  fixture).
- **Penalty events stay explicit**: a penalty shot is checked FIRST, before
  any view match, and always becomes its own singleton event — never
  merged into an adjacent tee/approach/putt group, so its stroke is never
  charged twice by a later consumer that also expects to see it named.
  When a penalty leaves no usable after-distance (a real production
  pattern — `explicitPenaltyPair`'s fixture comment: "the ball is lost in
  the hazard, no usable after-distance"), that event's
  `measuredContribution` is `null` with `baselineGap: 'missing_distance'`,
  and the hole-level `totalMeasuredContribution` becomes `null` rather than
  silently summing only the resolved events — the shortfall is reported as
  `exclusions` (a count by reason) plus the always-available
  `lostStrokesVsPar`, per this slice's instruction for when the baseline
  can't be applied.
- **Three §7.3 views, two of them chained**: `tee_to_next` (a par-4/5 tee
  shot only — a par-3 tee shot is the green attempt itself, see below);
  `approach_to_recovery` (a green-attempt shot that missed, CHAINED with
  every consecutive non-penalty follow-up shot — "repeated failed
  recovery" — until one reaches the green (inclusive) or a penalty
  intervenes (exclusive, stays its own event)); and putting, split into
  `first_putt_to_next_putt` (always the first putt alone, a singleton) and
  `putting_sequence` (every putt after the first, chained as one group —
  covers a clean 2-putt's second putt, or a 3-putt's second AND third
  putt together, instead of dropping the third putt into `'other'`). The
  recovery chain only triggers off an approach or a par-3 tee shot; a
  drive that finishes greenside followed by chip attempts is not covered
  by this view.
- **A green attempt excludes an explicitly tagged lay-up.** A1 never
  INFERS a lay-up from distance/outcome (that inference is A2's job), but
  an EXPLICIT `intent: 'layup'` tag is not an inference — treating a
  deliberate lay-up's fairway finish as a "missed green needing recovery"
  would conflate two different named §7.3 families. `par5Layup`'s tagged
  lay-up resolves to `'other'`, never `'approach_to_recovery'`.
- **A par-3 tee shot is the green attempt**, never `tee_to_next` — decided
  by `hole.par`, never `shot_type` alone (`par3TeeGreenAttempt` proves
  this).
- **`heuristicScore`** is populated ONLY when `measuredContribution` is
  `null`: the group's own ending leave distance in feet, restated as a
  plain fact. This module does not compute the "large leave × coefficient"
  diagnostic score the addendum names as an example (§7.2) — inventing
  that coefficient is left to a later slice (`hypothesis-policy.ts`, A5);
  this module reports only the raw distance so nothing here fabricates an
  unaudited stroke-equivalent number.
- **Continuity is assumed, not validated**: the conservation identity
  above assumes a shot's `lie_after` matches the NEXT shot's own
  `lie_before` (the physical state carries across the gap between two
  recorded rows unchanged). This module does not cross-check that; a
  disagreement between the two rows would pass through silently.
- `attributeSequence` runs per hole. `computeSequenceAttribution` (below)
  rolls its events up into the scope-wide `MetricResult[]`.

### Sequence attribution rollup (A4 deliverable, slice 2 — scope-wide `MetricResult[]`)

`computeSequenceAttribution(facts, holes, scope)` (same file) rolls
`attributeSequence`'s per-hole events up into the shared `MetricResult` in
`src/lib/coachhelm/v3/metrics/types.ts`, mirroring `computeParOpportunities`'s
argument order and its `factsInScope` scoping (`facts` is self-scoped
internally; `holes` is not — `HoleContext` carries no date field, so the
caller must already have window/cutoff/completed-status filtered it, same
as A2/A3). Not wired into `v2/orchestrator.ts`, `hypothesis-policy.ts`
(A5), or any composite/generator yet — this slice is only the rollup
itself, for a caller (e.g. a Round Review mount) to consume directly.

Two kinds of row:

- **`sequence_event_strokes_gained`**, one row per `SequenceEventKind`
  (`dimensions.event_kind`: `tee_to_next`, `approach_to_recovery`,
  `first_putt_to_next_putt`, `putting_sequence`, `penalty`, `other`) — the
  mean `measuredContribution` across every event of that kind whose
  baseline resolved, over every ATTRIBUTED (non-suppressed) hole in
  `holes`. A suppressed hole contributes no events to any row but is still
  counted by the coverage row below. Gated `supported`/`insufficient` on
  `denominator >= SEQUENCE_MIN_EVENTS (10)` AND `distinctRounds >=
  SEQUENCE_MIN_ROUNDS (3)`; `denominator === 0` is `invalid` with a null
  value. An unresolved event (`measuredContribution === null`) never
  enters the denominator — its `baselineGap` reason is counted in
  `exclusions` instead, never silently dropped.

  **Sign convention** — POSITIVE means strokes GAINED versus the canonical
  baseline (performed better than expected). This is the OPPOSITE of
  `ScoringSection.tsx`'s `formatStrokesVsPar`, where positive means MORE
  strokes than par (worse); that formatter must never be reused for this
  metric without flipping its sign first.

- **`sequence_hole_coverage`** — a single row (empty `dimensions`) stating
  how many of `holes` were attributed vs. suppressed, mirroring A2's
  `approach_measured_contribution` convention: a COUNT, never a rate, and
  `value` is always the real attributed-hole count — never null, even when
  `status` is `'invalid'`. Gated on `attributedCount >=
  SEQUENCE_MIN_HOLES (10)` AND `distinctRounds >= SEQUENCE_MIN_ROUNDS
  (3)`. `exclusions` names each `buildHoleSequence` suppression reason by
  how many suppressed holes carried it (one hole can carry more than one
  reason, so a count here can exceed the suppressed-hole count).

Every row's `eligibleCount`/`denominator`/`distinctRounds` are computed
from that row's own real gating population — never a narrower proxy
(#2008 review, MUST 1's lesson: a distance-profile row once reported a
floor its own narrower population had already cleared, hiding the wider
floor that actually produced `'insufficient'`).

## Comparable-opportunities outcome measurement (A9 deliverable)

`src/lib/coachhelm/v3/evaluation/comparable-opportunities.ts` (addendum A9,
repair plan §14.12) exports `computeComparableOpportunities(input):
ComparableOpportunitiesResult`, a pure function over `ShotFact[]`/
`HoleContext[]`. **Still not wired into `causality/attribute.ts` itself or
any UI surface** — same not-wired discipline as A1/A3 above for THAT
module. It IS wired into the `causality-attribute` cron via a separate
DB-adapter (`src/lib/coachhelm/v3/causality/comparable-attribute.ts`, A9
slices 1–2, behind `coachhelm_comparable_opportunity_attribution`, default
off) — see below and `memory/features/coachhelm-ai.md`'s A9 sections for
that wiring. Learning/personalization weights are untouched either way:
every row this adapter writes carries `lift: null` unconditionally.

Where this differs from `causality/attribute.ts`: `attribute.ts` measures a
ROUND-LEVEL average (e.g. `sg_total`) before vs after an insight's
`surfaced_at`, for metrics with no natural per-shot opportunity. This module
is the SHOT-LEVEL counterpart — it compares a rate or mean over MATCHED
opportunities (same distance band, same lie, same shot role) on either side
of an actual recorded intervention instant, so a measured change isn't
confounded by the player simply facing easier or harder shots after the
intervention than before. The two modules are independent; this one does not
read or write `golf_insight_outcome_attribution` or its `method_version`
column (migration 20260922230000).

**Input**: `facts` (`ShotFact[]`), `holes` (`HoleContext[]`, used only to
resolve `round_id` → `course_id` for course-mix disclosure), an
`interventionAt` instant, a frozen `baselineWindow` and a `followUpWindow`
(`{start, end}`), a single `spec` (`MatchingSpec`: an optional distance band and
version id, an optional lie filter, an optional shot-role filter, and a
benchmark version id) applied identically to BOTH sides, an `outcome`
classifier (`'rate'` with an `isSuccess` predicate, or `'mean'` with a
numeric `valueOf`), a `multipleInterventions` flag, and a `metricId` label.

**Single spec, not a baseline/follow-up pair** (PR #1992 review, MUST 1): an
earlier revision took two independent `MatchingSpec`s and rejected the
comparison when their version ids disagreed — that only guarded the version
STRINGS, not the actual band/lie/role definitions, which could still differ
silently. Taking one `spec` for both sides makes "matched on the same
definition" true by construction: there is no `spec_mismatch` rejection to
write, and the addendum's "without silently changing band boundaries or
benchmark versions" acceptance criterion holds structurally rather than by
validation. `distanceBandVersion`/`benchmarkVersion` are still carried onto
each side's `MetricResult.dimensions` as opaque provenance strings.

**Boundary rule**: a shot recorded at EXACTLY `interventionAt` is assigned
to follow-up, never baseline, regardless of what the window bounds say —
the intervention is treated as already in effect at the instant it is
recorded, and a baseline can never include the moment that ends it
(`splitSide`'s doc comment; proven by a dedicated fixture in
`src/test/coachhelm/v3/comparable-opportunities.test.ts`). Unlike
`attribute.ts`, this needs no calendar-day buffer around the boundary:
`splitSide` compares real instants with a strict `<`/`>=` split, which has
no value satisfying both sides at once, whereas `attribute.ts`'s day-
granularity windows could otherwise let the triggering day land in both.

**Support floor**: `MIN_OPPORTUNITY_N` (5) matched opportunities AND
`MIN_DISTINCT_ROUNDS` (2) on a side, mirroring `attribute.ts`'s
`MIN_WINDOW_ROUNDS`. An unsupported side still reports its `value` (never
hidden — the same `MetricResult` "state it, don't hide it" contract as
A2/A3), but its `MetricResult.status` is `'insufficient'`, and the
top-level `status` is `'insufficient_evidence'` whenever EITHER side fails
the floor; `observedChange` is `null` in that case. For a `'mean'` outcome, a
matched shot whose `valueOf` returns `null` is dropped before any of
`eligibleCount`/`observedCount`/`denominator`/`distinctRounds` are computed
(PR #1992 review, MUST 2) — a round whose only matched shot has no usable
value must not itself satisfy `MIN_DISTINCT_ROUNDS`. Each dropped shot is
counted under `exclusions.missing_value` (SHOULD 3), never silently
absorbed.

**Output** (`ComparableOpportunitiesResult`): `baseline` and `followUp`,
each a `MetricResult` (see A3's section above for the shared type);
`observedChange` — `followUp.value - baseline.value`, direction-agnostic,
`null` unless both sides are supported; `methodVersion:
'comparable_opportunities_v1'`; the `multipleInterventions` flag as given;
and `disclosedDifferences` (course mix — course ids matched on
baseline-only/follow-up-only/shared, derived from the exact same
`contributing` shot population each side's `MetricResult` was built from,
never re-derived separately — and `opportunityCountImbalance`, the signed
`followUp.denominator - baseline.denominator`). `status` is one of
`'observed_change'`, `'observed_change_limited'` (both sides supported but
`multipleInterventions` was set — the change is real but cannot be
isolated to this one intervention), or `'insufficient_evidence'`. **No
field is ever named `lift`, `improvement`, or `proven`** — this module
never feeds `nextWeight` or any learning loop, so there is no
direction-corrected signal to compute, only the plain observed change
(module header's NAMING note).

## Package 10 gap audit — open items (2026-09-23)

Repair-plan §14.12 Package 10's gate: *"Improvement is not attributed to a
mere page view, repeated cron scan, or unrelated later round. Missing
post-action evidence remains unknown."* Most of the checklist ((a) real
measurement method, (b) versioned outcomes, (e) limited language, (f)
neutral personalization weights) was already covered on main or by issue
2023, issue 2007 and issue 2016 by the time of this audit — see PR #2034's
description for the full item-by-item map. Two items are named here as
genuine, currently-open gaps rather than built, because both need
product/owner decisions or a migration this slice does not make:

- **Uncertainty (variance/SE/CI on the observed lift)**: CLOSED for the
  round-level path on 2026-09-28 (deep audit row 35): `causality/
  attribute.ts` now writes `method_version: 'v3_did_prewindow'`, a
  difference-in-differences lift against a matched pre-window control
  with a t-based 95% interval (`lift_ci_low`/`lift_ci_high`), the
  standardized `lift_z` the coach-weight EMA consumes, and a
  `MIN_RATIO_OPPORTUNITIES` floor for ratio metrics (migration
  20260928230000). Legacy NULL `method_version` rows are excluded from
  `attribution-read.ts`. Still open for the comparable-opportunities
  module: it does not compute or store an interval alongside
  `observedChange`. The original gap as written: neither
  `causality/attribute.ts`'s round-level path nor this doc's
  comparable-opportunities module above computes or stores a confidence
  interval or standard error alongside `observedChange`/`improvement_lift`
  — both report a point estimate only. Adding this needs a new column on
  `golf_insight_outcome`/`golf_insight_outcome_attribution` (there is
  nowhere to persist it today) and therefore a migration, plus a decision
  on what estimator to use for the shot-level matched-opportunity case
  (which is not a simple before/after paired difference). Not built by
  #2034 — named here so it isn't rediscovered as a surprise gap.
- **Round-level intervention-start anchor is still a proxy**: the
  comparable-opportunities module above anchors `interventionAt` to a real
  recorded instant (a matched shot-level exposure). `causality/attribute.ts`'s
  round-level path has no equivalent — it still uses
  `golf_coach_insights.created_at` as an admitted stand-in for when the
  player was actually exposed to the insight, and has no "comparable future
  opportunities" concept at all (it compares round-level metric averages
  before/after, not matched per-shot opportunities). Fixing this would mean
  either backfilling round-level attribution to read real exposure rows
  (`golf_insight_exposure`) the way the shot-level path does, or accepting
  the proxy permanently and documenting why. Not decided or built by #2034.

Two related decisions were escalated to the owner rather than resolved in PR #2034
(see that PR's description) — both are now RESOLVED (2026-09-23):

- The `coachhelm_trust_status_exclude_unmeasured_outcomes` flag (removed
  2026-12-10, behaviour kept; the
  missingness fix — a null-`improvement` `golf_insight_outcome` row from a
  thin-sample attribution no longer counts as `measured`) ships **enabled**
  by default in every environment. The owner reviewed the prod trust-tier
  diff first: 26 of 68 insights change tier with the flag on, all 26 from
  `needs_validation` → `new_hypothesis` and all 26 driven by a single
  thin-sample outcome row; no `supported`/`promising`/`underperforming`
  insight is affected. See #2034's description for the flag's exact
  `purpose` text and the diff SQL used.
- `interventionAt` for the shot-level comparable-opportunities path (this
  doc's module above) now anchors to the first real recorded ACTION
  (`golf_insight_action`, `INTERVENTION_ACTION_TYPES` —
  `create_focus`/`acknowledged`/`resolved`) when one exists, falling back to
  first EXPOSURE otherwise — see #2044 (`comparable-attribute.ts`'s
  `resolveInterventionAnchor`, `attribution-read.ts`'s read-time
  `anchor_kind` derivation, `attribution-view-model.ts`'s "(since first
  shown)"/"(since you acted on it)" labels). Not persisted — no migration.
  The round-level path's proxy anchor (`golf_coach_insights.created_at`,
  named as an open item just above) is unaffected by this decision.

## Controlled hypotheses (A5 deliverable, slices 1-2)

`buildHypotheses(metrics, facts)`
(`src/lib/coachhelm/v3/reasoning/hypothesis-policy.ts`) — PURE CORE, no
DB — proposes a small, NAMED set of candidate explanations for a round's
shot data — never a fabricated cause, never a psychology/fatigue/mechanics
inference (a test
scans every hypothesis this module can produce for banned terms —
`pressure`, `confidence`, `swing`, `mechanics`, and similar).

`metrics` is the real, merged `MetricResult`
(`src/lib/coachhelm/v3/metrics/types.ts`, #1990 — slice 1 read a
structural subset, `MetricResultInput`, before #1990 landed to `main`;
slice 2 swapped to the real type).

### Slice 2: dimensioned metrics, rough_gap's id, shotClaimId marker

`MetricResult.dimensions` means a real call can hand back SEVERAL rows
sharing one `metricId` (a distance band, or a specific par-5 hole) —
`metricClaimId(id, dimensions?)` and `findMetric(metrics, id,
dimensions?)` both take an optional dimensions filter, canonically
serialized (sorted keys, so key order never changes the id).
`prerequisites`/`missingInputs` stay undimensioned (they name a metric
FAMILY, not a specific row); `supportingClaimIds`/`contradictingClaimIds`
are dimensioned when they resolved against an actual row.

- **`rough_gap` reads its own shot's distance band**, not an arbitrary
  first match: `bandOf` (exported from `metrics/distance-profile.ts`)
  buckets the triggering shot the same way the real producer buckets its
  rows, and `findMetric` is called with that band as a filter.
- **`approach_measured_contribution` turned out to be the wrong shape**:
  slice 1 assumed a signed strokes-gained value (negative supports,
  positive contradicts). The real producer (`distance-profile.ts`) is a
  plain eligible-attempt COUNT, `unit: 'count'`, never negative — evidence
  volume, not direction, so it can never corroborate an over/underperformance
  claim. Follow-up: rather than name this real, present count metric as
  `rough_gap`'s corroborator — "missing" when unit-mismatched, "supporting"
  when hypothetically reshaped — `findMetric`/`missingInputs`/
  `prerequisites`/every claim id now key on a DISTINCT id,
  `approach_rough_gap_strokes_contribution` (`ROUGH_GAP_STROKES_METRIC_ID`),
  naming the honestly not-yet-existing strokes-shaped signal this family
  actually needs. No producer emits a row under this id today, so the
  lookup always reports the gap — a `'count'`-unit row under the OLD id is
  simply never found under the new one (pinned by a test using the real
  `approach_measured_contribution` shape, `unit: 'count'`, asserting it
  stays `'candidate'` with the gap reported, never a false contradiction).
  A single metricId cannot honestly mean two different things (a count
  today, a signed value if some future producer reused it) without
  corrupting every OTHER reader of `approach_measured_contribution` — the
  likely future producer (A4's `sequence-attribution.ts`
  `SequenceEvent.measuredContribution`, adapted to a `MetricResult` row) is
  expected to emit under this distinct id, not the old one; that adapter is
  deliberately not built in this slice.
- **`par5_opportunity_loss` now emits one `Hypothesis` PER dimensioned
  opportunity row**, not one aggregate reading an arbitrary first match.
  `par-opportunities.ts` dimensions its two metric ids per SPECIFIC par-5
  hole (`course_hole_key`/`hole_number`), so a round with several par-5s
  yields several rows per metric id; each opportunity row is paired with
  the green-in-two row sharing its SAME dimensions. Zero opportunity rows
  still produce the single aggregate `'no_data'` hypothesis slice 1
  shipped (nothing to enumerate, but the gap is still worth stating).
  Pinned by a test with two dimensioned opportunity rows asserting two
  independent hypotheses come back, each reading only its own hole's
  green-in-two row.
- **`shotClaimId` no longer renders a missing `hole_number`/`shot_number`
  as the literal string `'null'`.** `ranking/situational-ranking.ts`
  (A6, #2003) hit the identical problem first and its own doc comment
  named this exact fix as owed here: any missing field now renders to ONE
  fixed, shared marker (`shot:<round_id>:unknown:unknown`, matching that
  module's `UNKNOWN_SHOT_MARKER`) instead of a per-shot-varying id, so ids
  from both modules interoperate without translation. This is deliberate,
  not merely tolerated — two DIFFERENT unknown-numbered shots in the same
  round are indistinguishable by this id alone; a caller that needs to
  tell them apart (like `situational-ranking.ts`'s union-find) must
  special-case the marker itself, exactly as that module already does.
  Real `golf_shots` rows always have both fields — this only arises for a
  non-DB input (a fixture, a future adapter).

- **Four named families, plus one non-family entry**: `short_bias`,
  `rough_gap`, `recovery`, `par5_opportunity_loss`, and `'insufficient'`
  — an entry that names two competing families instead of picking one when
  the fact that would discriminate them isn't recorded. All five live in
  the exported `HypothesisFamily` union (`Hypothesis['family']`), which
  `NextCheck.distinguishes: HypothesisFamily[]` also uses — a
  `nextCheck` can only ever name a real family, not an arbitrary string.
- **What can and can't come from `facts`**: `ShotFact` (A1) carries neither
  `par` nor a miss-direction field, so `short_bias` (needs a short/long
  miss split) and `par5_opportunity_loss` (needs to know which holes were
  par 5s) can ONLY come from a `metrics` row — never guessed from
  distance or outcome. `rough_gap` and `recovery` DO come from facts: a
  `shot_type: 'approach'` shot with `lie_before === 'rough'`, split on the
  ingest-tagged `intent` (`'go_for_green'` → `rough_gap`, `'recovery'` →
  `recovery`, an explicit `'layup'` → neither, anything else — including
  `'unknown'`, the value nearly every real shot normalizes to today) →
  `'insufficient'` with a `nextCheck` naming both competing families and
  the input (`fact:intent`) that would resolve it. Never inferred from
  distance or outcome, only the explicit tag.
- **States**: `'no_data'` (this hypothesis's entire content is a stated
  gap — no supporting claim, no contradicting claim, only
  `missingInputs`), `'candidate'` (at least one real supporting claim
  exists — a genuine pattern match — but it isn't corroborated by a
  trusted metric, or it was but a contradiction downgraded it back),
  `'supported_association'` (a `status: 'supported'` metric points the
  same direction and nothing contradicts it — an association, never a
  causal claim), `'coach_annotated'` (reachable only once a coach has
  reviewed a hypothesis — `personal-context.ts`; not wired by slice 2
  either, still a later slice; nothing in this module can produce it).
  There is no `'proven'` state anywhere in the
  type. `'no_data'` vs `'candidate'` is a review-driven fix (2026-09-23):
  a consumer must not read "recovery, no producer" and "rough_gap, a real
  pattern match, just uncorroborated" as the same confidence — `recovery`
  (no metric ever cites its own triggering shot as its own support — see
  below) and `short_bias`/`par5_opportunity_loss` with an absent metric all
  resolve to `'no_data'`; `rough_gap` and `'insufficient'` keep a real
  fact-based supporting claim and so floor at `'candidate'`.
- **`description` is a function of `state`, never a fixed per-family
  template** (review-driven fix, 2026-09-23): the same family reads
  differently depending on how much is actually corroborated — hedged,
  uncertain wording for `'no_data'`/`'candidate'` ("may be…", "not yet
  corroborated", "no data available…"), association wording for
  `'supported_association'` ("associated with…"), and no description ever
  uses "proven" or a causal verb (`describeShortBias`,
  `describeRoughGap`, `describeRecovery`, `describePar5OpportunityLoss`
  in `hypothesis-policy.ts`; each state's wording is tested separately).
- **Contradiction always downgrades, never elevates past it**: a
  `contradictingClaimIds` entry caps `state` at `'candidate'` (never
  `'no_data'` — a contradiction is real data) even when the hypothesis's
  own primary metric would otherwise have elevated it. `short_bias` gains
  a documented refute floor alongside its support floor: a supported
  `approach_short_miss_rate` at or above `SHORT_BIAS_SUPPORT_MIN_PERCENT`
  (60) supports it, at or below `SHORT_BIAS_REFUTE_MAX_PERCENT` (40)
  contradicts it, and a value strictly between the two floors does
  neither (stays `'no_data'`).
- **Claim ids always resolve to an input element**: `metricClaimId(id)` →
  `` `metric:${id}` `` (undimensioned — prerequisites/missingInputs),
  `metricClaimId(id, dimensions)` → `` `metric:${id}:<sorted
  key=value,...>` `` (dimensioned — a resolved claim), `shotClaimId(shot)`
  → `` `shot:${round_id}:${hole_number}:${shot_number}` ``, or
  `` `shot:${round_id}:unknown:unknown` `` when either field is null —
  tested by resolving every `supportingClaimIds`/`contradictingClaimIds`
  entry back to an element of the `metrics`/`facts` a call was given.
- **"No hypothesis" is a `Hypothesis` with empty claims and a populated
  `missingInputs`**, not an omitted entry — `buildHypotheses` returns a
  flat `Hypothesis[]` (no separate "withheld" bucket), so a family with an
  absent prerequisite still appears, stating the gap, rather than
  vanishing silently. `short_bias` and `recovery` have no metric producer
  today (no A2/A3 slice emits `approach_short_miss_rate`/
  `approach_recovery_outcome_rate`) — every real call reports them
  `'no_data'`, never fabricates a value. Corrected 2026-09-23 (A10 slice
  1's shadow harness): `par5_opportunity_loss` DOES have a real metric
  producer — A3 emits both `par5_regulation_opportunity_rate` and
  `par5_green_in_two_rate` (`par-opportunities.ts`'s Family 2) — this
  paragraph previously grouped it with the two genuinely unreachable
  families in error. `par5_opportunity_loss` reaches
  `'supported_association'` on real input whenever a specific par-5 hole
  is played 3+ times (`HOLE_OPPORTUNITY_MIN_SAMPLE_N`) without reaching
  regulation most of the time — proven, not asserted, by
  `shadow-harness.test.ts`'s established-roster snapshot below.

### Slice 3: coach annotation (addendum §8.3)

`mergeCoachAnnotation(hypothesis, { author, date, note })` and
`reopenIfContradicted(annotated, fresh)` let a coach layer a judgment onto
a hypothesis WITHOUT rewriting the evidence — the addendum's own text:
"A coach can annotate a working explanation; retain author, date, and
evidence. On future contradictory evidence, reopen the explanation instead
of silently preserving certainty."

- **Purely additive**: `mergeCoachAnnotation` returns
  `{ ...hypothesis, coachAnnotation: {...} }` — `state`, `description`,
  `prerequisites`, `supportingClaimIds`, `contradictingClaimIds`, and
  `missingInputs` are byte-identical before and after (tested). It snapshots
  `supportingClaimIds`/`contradictingClaimIds` AT THE MOMENT of annotation
  into `coachAnnotation.supportingClaimIdsAtAnnotation`/
  `contradictingClaimIdsAtAnnotation`, kept SEPARATE rather than merged
  into one "known claims" set.
- **Why separate snapshots**: a claim id names a row, not a direction —
  `short_bias` pushes the SAME undimensioned `metricClaimId` onto either
  `supportingClaimIds` or `contradictingClaimIds` depending on which side
  of its threshold the metric lands on. A claim that was supporting at
  annotation time and is contradicting on a later call is the SAME string
  either way, so a union-based "known claims" set would treat it as
  already-known and never reopen. `reopenIfContradicted` checks only
  against the CONTRADICTING snapshot: any claim in a fresh evaluation's
  `contradictingClaimIds` that isn't in that snapshot reopens the
  annotation. Pinned by a regression test that flips `short_bias`'s single
  metric from supporting to contradicting between two `buildHypotheses`
  calls and asserts it reopens.
- **`reopened: true` retains, never discards**: author/date/note and both
  claim-id snapshots stay on the SAME `coachAnnotation` object; only
  `reopened` flips. `state`/`description` always come from the fresh
  evaluation passed in — `reopenIfContradicted` never re-derives or
  downgrades them itself, it only decides whether the annotation still
  applies.
- **`'coach_annotated'` was dropped from `HypothesisState`** (review
  decision): neither `mergeCoachAnnotation` nor `reopenIfContradicted` ever
  sets `Hypothesis.state` to it — the addendum is explicit that annotation
  layers onto the evidence, never replaces it, and there is no `'causal'`
  state for an annotation to upgrade a hypothesis to. A state with no
  producer isn't a state, so it was removed rather than kept as an
  unreachable union member; a "reviewed" read belongs at the call site,
  derived from `coachAnnotation != null`, not as a fourth `state` value.
  Grepped for consumers first (`case 'coach_annotated'` in this module's
  own four `describe*` switches, no external references anywhere in
  `src/`) before removing.
- **`diagnosis.ts` still not wired — a future DB-layer slice, not this
  one**: `engine/diagnosis.ts` is a narrow pure `AxisTally` →
  observation/check/action text helper (`dominantAxis`/
  `approachAxisReading`) with exactly one caller, the DB-backed
  `generators/approach-miss.ts`. It has no awareness of
  `ShotFact`/`MetricResult`/`Hypothesis` at all. Wiring hypothesis ids into
  a reading means wiring them into that DB-backed GENERATOR layer, not
  `diagnosis.ts` itself — a materially larger change, and out of scope for
  this module's pure-core, no-I/O slices.
- **`personal-context.ts` — built, on a code-level mapping table (owner
  decision, 2026-09-23)**: `resolvePersonalContextHints(goals,
  focusAreas)` is pure — already-loaded `Goal[]`/`PlayerFocusArea[]` in,
  `PersonalContextHints` (per-family, presence-only "prioritize this
  family" signal) out. It never receives a `MetricResult` and never
  touches a `Hypothesis`'s `state`/evidence arrays/`description` — a
  test asserts `buildHypotheses`' output and its `metrics` input are
  byte-identical `JSON.stringify` before and after resolving hints.
  "Check-selection" is not a separate field: presence means "prioritize
  resolving this family's `missingInputs`/`nextCheck`," and a caller
  joins its own `buildHypotheses` output against the family key for that
  detail — this module has no visibility into `missingInputs`/`nextCheck`
  itself. `Goal.metric_id` (`MetricId`, `metrics/registry.ts`) and
  `FocusAreaCategory` (`insight-types.ts`) remain a genuinely different
  vocabulary from this module's own metric ids, so the table is a
  same-underlying-thing judgment call per entry, not an identity match —
  checked against every registered `MetricId` and every
  `FocusAreaCategory`, exactly ONE honest entry exists: `scoring_par_5` →
  `par5_opportunity_loss` (same holes; `scoring_par_5` is the coarse
  average, `par5_regulation_opportunity_rate`/`par5_green_in_two_rate` are
  the conversion-rate breakdown of that same outcome).
  `FOCUS_AREA_TO_FAMILY` is empty — `short_game`
  (chipping/pitching/sand, `shot_type: 'around_green'`) is a different
  shot type from `recovery` (an approach-shot decision, `shot_type:
  'approach'`, `intent: 'recovery'`), so the shared word "recovery" is not
  a shared measurement domain; the other five categories and every other
  `MetricId` (`sg_approach` — can't choose between `short_bias`/
  `rough_gap`; `gir_pct` — all par types, not par-5-specific; driving/
  putting/round-level-risk ids — no family touches those domains) have no
  honest correspondence either, each with its reason in the module doc.
  A near-empty table is the honest finding here, not a shortfall — the
  four hypothesis families are narrow, and most of a player's own
  goal-setting vocabulary genuinely falls outside them. No "intervention"
  type/loader exists anywhere in the codebase (`development.ts`, 1968
  lines, zero hits for "intervention") — interventions stay out of scope.
- **Checklist item "paired fixtures with identical endpoints but different
  recorded intent"** was already satisfied by slice 1/2:
  `hypothesis-policy.test.ts`'s `'buildHypotheses — rough-lie approach:
  identical shot, different intent, different hypothesis'` block reuses
  the SAME `roughApproachShot` fixture (identical round/hole/shot/distance/
  lie) across `go_for_green`/`recovery`/`unknown`/`layup` intents and
  asserts each produces a different family — no new fixtures added this
  slice.

## A10 capability gates (addendum A10, 2026-09-23)

Addendum A10 ("Enable sequence/hypothesis capabilities only after their own
gates pass"; "Keep geometry and intervention learning behind separate
gates") requires each new-family coach-visible surface to sit behind its
own dedicated, default-off flag rather than share one. This is the
reference the owner uses for enablement decisions — built by auditing
`config/feature-flags.yml`, the flag registry, and each gating PR's own
diff and flag-off test directly, not by trusting a PR description. As of
this audit every open gating PR listed below is unmerged; none of these
flags are on `main` yet.

Each entry: flag id, default, gated surface, gating PR, flag-off test,
prerequisite migration.

2026-12-10: every flag named in this section was on in production and has
been removed with its on behaviour kept (no flag decides these surfaces or
reads now). The entries below are the record of how each was gated.

- **Distance (A2)** — `coachhelm_a7_distance_profile_surface`, default
  off (all envs). Gates the Game Fingerprint page's Approach section
  (`buildRollingDistanceProfileScope` + `loadDistanceProfile` +
  `DistanceProfileSection`). Gating PR: #2008 (open). Flag-off test:
  `page.distanceProfileAddendum.test.ts` — "never calls the loader when
  the flag is off — not just discards its result." Prerequisite
  migration: none.

- **Par/par-5 opportunities (A3)** — `coachhelm_a7_scoring_surface`,
  default off (all envs). Gates the Game Fingerprint page's Scoring
  section (`loadParOpportunities` + `buildScoringViewModel` +
  `ScoringSection`). Gating PR: #2010 (open). Flag-off test:
  `page.scoringAddendum.test.ts` — "never calls the loader when the flag
  is off — not just discards its result." Prerequisite migration: none.

- **Sequence attribution + rollup (A4)** — no surface yet on `main`.
  Slice 3b (PR #2036, `agent/coachhelm-a4-round-review-mount`, in
  progress) already carries its own dedicated flag,
  `coachhelm_a4_sequence_attribution_surface`, default off (all envs),
  gating the Round Review page's per-hole rollup section
  (`loadSequenceAttribution` + `computeSequenceAttribution` +
  `SequenceAttributionSection`). Flag-off test:
  `round-review-sequence-attribution.test.ts` — "flag off: returns null
  and makes ZERO DB calls — createClient is never invoked." Prerequisite
  migration: none.

- **Controlled hypotheses (A5)** — no surface exists to gate.
  `hypothesis-policy.ts` is pure core, not wired to `diagnosis.ts`,
  `personal-context.ts`, or any route/component in any open PR (#2024
  slice 2, #2030 slice 3 are both pure-core-only per their own titles).
  Nothing to flag.

- **Issue grouping / ranking (A6)** — no surface exists to gate.
  `situational-ranking.ts` slice 2 (#2026) is pure core, "still not
  wired to a live ranking read, no flag needed" per its own doc entry.
  Nothing to flag.

- **Attribution readout (A9)** — write and read share one flag,
  `coachhelm_comparable_opportunity_attribution`, default off (all
  envs) — one feature at both ends, not the shared-flag anti-pattern
  (see below). Write gates the causality-attribute cron's shot-level
  matched-opportunity path (`comparable-attribute.ts`); gating PRs
  #2007 (slice 1) and #2016 (slice 2, extends metric coverage).
  Flag-off test: `causality-attribute.test.ts` — "flag OFF: a
  shot-level metric is still dropped in the pre-filter exactly as
  before this slice." Read gates the coach-facing attribution readout
  server action + `AttributionReadout` component; gating PR: #2025
  (slice 3). Flag-off test: `insight-attribution.test.ts` — "flag off:
  returns null and makes NO DB call at all — createClient is never
  invoked." Prerequisite migration:
  `20260922230000_v3_attribution_method_version.sql` — the migration
  file is merged to `main` via #1980, but it is NOT yet applied to
  production (owner's apply queue); the A9 flag must stay off in
  production until it is, since the write path's `method_version:
  'comparable_opportunities_v1'` rows depend on that column existing.

- **Practice log (A8)** — always on: the flag
  `coachhelm_focus_area_practice_log` was removed on 2026-12-10, with
  its migration `20260923110000_golf_focus_area_practice_log.sql`
  applied. Write: `createFocusArea*`/practice-log actions
  (`golf_focus_area_practice_sessions`, `golf_focus_area_criteria`);
  PR #2012. Read: `FocusAreaCard` practice-log summary + criteria
  checklist; PRs #2017 and #2031.

- **Geometry** (course-shape/dogleg/carry-distance inferences) — no
  flag exists because no CoachHelm family reads course-geometry data
  today (§14.1's own fixture: "Dogleg progress estimate → no
  carry-distance claim"). Nothing to gate yet; see the rule below.

- **Intervention learning / personalization weights** — split
  2026-09-23 into two independently-flippable flags that used to share
  one switch: `coachhelm_learned_personalization` (v3 insight ranking's
  coach-weight multiplier) and `coachhelm_v2_alert_personalization` (v2
  alert-threshold learning), both default off (all envs) and both live
  on `main` today (the split predates a numbered gating PR). v3 read
  gate: `src/lib/coachhelm/v3/ranking/score.ts:389`. v2 read gate:
  `orchestrator.ts:949`'s `personalizationEnabled` check. Flag-parity
  test: `src/lib/flags/__tests__/is-enabled.test.ts`, plus each
  consumer's own flag-off coverage. Prerequisite migration: none.

**Geometry rule.** No CoachHelm family consumes course-geometry data yet —
confirmed by an exhaustive search across CoachHelm code/docs; the only
"geometry" hits are the unrelated Course Factory v2 product area
(`agent/course-factory-*`, `agent/golf-course-geometry`) and one unrelated
prose mention. This becomes a standing rule for future work, not a
retrospective gap to fix: any future CoachHelm use of course-geometry data
(hole shape, dogleg progress, carry distance) gets its own dedicated
default-off flag, separate from A2/A3 and from every other family above —
never folded into an existing distance/scoring flag just because the data
also happens to be geometric.

**Personalization is a write/read split, not two gaps.** The
causality-attribute cron's `updateCoachWeight`
(`src/app/api/cron/v3/causality-attribute/route.ts:354`) persists learned
coach weights in shadow **unconditionally** whenever `improvement_lift` is
non-null — that data condition, not a flag, is the only skip. Only the
**read** side (`loadCoachWeightsForPlayer` in `score.ts`, and
`orchestrator.ts`'s `personalizationEnabled` for the v2 alert path) is
flag-gated. This is by design: shadow data accumulates regardless of
rollout state so there is real evidence to evaluate before either read
flag is ever flipped on.

**A9's write/read pair sharing one flag is correct, not an anti-pattern.**
`coachhelm_comparable_opportunity_attribution` gates both the
causality-attribute cron's shot-level write path and (via #2025) the
coach-facing read — this is one feature at both ends (the read has nothing
to show until the write has run), proven by #2025's own "flag off: returns
null and makes NO DB call at all" test. Contrast with the pre-split
`coachhelm_learned_personalization`/`coachhelm_v2_alert_personalization`
case above, where two genuinely unrelated behaviors shared one switch —
that was the real anti-pattern, and it has already been split.

**Enablement needs a per-event-kind read, not a collapsed summary.** A10
slice 2's real-data shadow run reported aggregate status counts across all
sequence-event kinds combined; that collapsed view is not sufficient for
an enablement decision; because the #2020 rollup computes eligibility
per-kind (`sequence_event_strokes_gained`'s own `status` per `event_kind`),
a kind with too few real events can sit at `'invalid'` while a
high-volume kind is genuinely `'supported'`, and a collapsed summary
hides that split. The next real-data run of `runShadowEvaluation` must add
a per-event-kind status table to its report output (tracked as a harness
follow-up on `agent/a10-shadow-eval-harness`/#2032, once #2024 lands and
is merged in) before any A4/A9 sequence-attribution surface is considered
for enablement on real data.

**Two `method_version` values, two different layers (A9 slice 2)**: this
pure core's own `methodVersion` field is ALWAYS the string
`'comparable_opportunities_v1'`, regardless of `multipleInterventions` —
that field is this module's own versioning axis (what the matching/
aggregation math means), independent of the DB column below, and never
changes based on confounding (module header's NAMING note). The DB-write
adapter (`comparable-attribute.ts`) is a separate layer: it maps a
`status: 'observed_change_limited'` result to a DISTINCT
`golf_insight_outcome_attribution.method_version` value,
`'comparable_opportunities_v1_limited'`
(`COMPARABLE_OPPORTUNITIES_LIMITED_METHOD_VERSION`), instead of the clean
`'comparable_opportunities_v1'` — a confounded measurement is still
written, never dropped, but a DB reader can always tell a clean
comparison from a confounded one from that column alone, without
re-deriving `multipleInterventions`. No migration and no CHECK constraint
guards this column (migration 20260922230000 only adds the column
itself) — either string round-trips today. Confounding-intervention
detection itself (`detectConfoundingInterventions`,
`src/lib/coachhelm/v3/causality/confounding-check.ts`) is a query over
`golf_insight_exposure`, not part of this pure core: it sets
`multipleInterventions` to `true` when any OTHER insight's first-ever
exposure to the same player lands inside
`[baselineWindow.start, followUpWindow.end]`, on ANY metric (insight→metric
mapping isn't reliable enough to trust as a filter) — see
`memory/features/coachhelm-ai.md`'s A9 slice 2 entry for the full
what-counts/what-doesn't rule and the deferred focus-area/drill-change
follow-up.

## Shadow-mode evaluation harness (A10 deliverable, slice 1 — pure, not wired)

`runShadowEvaluation(snapshot)`
(`src/lib/coachhelm/v3/eval/shadow-harness.ts`) is the addendum's own
directive: "run all new families in shadow mode on de-identified fixed
snapshots before coach-visible writes." Pure and offline — no DB read, no
flag flip, no delivery-surface write. It feeds one `ShadowSnapshot`
(`scope`/`facts`/`holes` only, never a live player id) through A2
(`computeDistanceProfile`), A3 (`computeParOpportunities`), A4 both layers
(`attributeSequence` per-hole and the #2020 `computeSequenceAttribution`
rollup), A5 (`buildHypotheses`), and A6 (`groupIssues`), and returns one
structured `ShadowEvalReport`.

- **Provenance boundary, stated not solved**: `groupIssues` only ever
  groups packets carrying honest `sourceShotIds` (per its own contract —
  see "Issue grouping and ranking-input unification" above). A2/A3
  `MetricResult` rows carry no per-shot provenance, and A5's
  `par5_opportunity_loss` hypothesis is round-level, not shot-addressed —
  none of those are turned into a packet; the report counts them under
  `grouping.nonGroupablePacketSources` instead of fabricating an id to
  close the gap. Only A4 sequence events (which carry `round_id`/
  `hole_number`/`shotNumbers`) and A5's per-shot `rough_gap` hypothesis
  (whose `id`/`supportingClaimIds` resolve back to one triggering
  `ShotFact`) become packets. `recovery` never cites its own triggering
  shot as support (by the A5 module's own design), so it never resolves to
  a packet either — reported the same way, not miscounted as groupable.
- **Sequence-packet eligibility mirrors A6 slice 2's rule (#2026, not yet
  on `main`), reimplemented locally**: a packet built from one
  `SequenceEvent` is eligible only when that event KIND's own #2020 rollup
  row has `status: 'supported'`, never the single event's own resolution.
  Duplicating six lines here rather than importing an unmerged branch is
  intentional — replace with the real import once #2026 lands.
- **Two grouping invariants, both independently unit-tested against a
  hand-built VIOLATING input** (`.claude/rules/quality-gates.md`'s "a gate
  that cannot fail is not a gate"): `countUnsupportedCauseClaims` (a
  `'supported_association'` hypothesis with no real supporting
  `status: 'supported'` metric row, or any claim id that doesn't resolve
  to an input element this call was given) and
  `countDuplicateLeadingPriority` (a source shot or an owning claim
  appearing in more than one `Issue`) — both proven against every
  snapshot in `shadow-eval-snapshots.ts`'s 2×2 matrix and mutation-verified
  at their own boundary.
- **2×2 snapshot fixture matrix** (`src/test/coachhelm/v3/fixtures/
  shadow-eval-snapshots.ts`): new vs. established roster, crossed with
  complete vs. incomplete data. Built from the A0 fixtures in
  `situational-intelligence.ts` (`incomplete_shot_sequence` is the exact
  "missing shot, completed scorecard" §14.1 row cited above, under
  "Sequence attribution") passed through the real `normalizeShot`, plus
  one re-keying helper that replicates a hand-authored hole shape across
  many round ids — composition on an existing fixture, not a second
  fixture system. The established-roster snapshot is a precondition, not
  an assumption: its own test asserts A2/A3/A4-rollup rows actually reach
  `status: 'supported'` before checking any invariant on top of them — an
  established-roster contrast that never clears a real floor proves
  nothing.
- **Acceptance, proven not asserted**: `sequencePerHole.suppressed`/an
  `'insufficient'` `sequenceRollup`/`par`/`distance` status on the
  new-roster snapshots (support genuinely fails, floor genuinely not
  cleared); `grouping.unsupportedCauseClaims === 0` and
  `grouping.duplicateLeadingPriority === 0` on every real snapshot in the
  matrix, including the established-roster ones where a violation would
  actually have something to happen to.

## Measured `strokes_impact` and ranking (2026-09-28, deep audit defect 1)

`evidence.strokes_impact` is what the feed ranks on (`scoreInsightFactors`,
`ranking/score.ts`). It is a **measured per-round figure from the player's own
data**, not a display projection:

```text
strokes/round = attempts per round × rate gap to target × strokes per event
```

`measuredStrokesImpact` / `rateGapStrokes` (`counterfactual/measured-impact.ts`)
implement it. It is written even when the counterfactual line is suppressed
under the 0.3-stroke display floor: the "Closing this gap" copy stays hidden,
the row simply ranks on strokes instead of on the priority floor. A metric
that declares an `attempt_metric` never falls back to the per-unit lookup
constant here (those constants are tuning choices, not measurements).

Per generator (attempts per round; gap; strokes per event; notes):

- `putt_distance`
  - Attempts: band attempts / cache `rounds_played`.
  - Gap: counterfactual target (plausible cohort → gender anchor → Tour)
    minus make %.
  - Strokes per event: 1.
  - `attempts_per_round` also feeds the base counterfactual (defect 7).
- `approach_miss`
  - Attempts: band attempts / every round in the 90-day window with an
    approach.
  - Cost (since 2026-12-23): the average, over the counted approaches, of the
    strokes each lost against the Tour from where it started to where it
    finished (`approachStrokesLost`). The feet beside it are the average over
    the same shots.
  - Par-5 lay-ups are in neither number. Inputs are in
    `detail.strokes_impact_inputs`.
- `par_scoring`
  - Attempts: the player's own holes of that par per round.
  - Gap: per-par average minus plausible cohort `level_avg` (else Tour).
  - Strokes per event: 1. Capped at the per-par ceiling; 0 without a
    standing row.
- `putt_bias`
  - Attempts: weak-side putts in the winning cut / rounds.
  - Gap: strong-side minus weak-side make % (player vs self).
  - Strokes per event: 1. Directional rows only.
- `putt_slope_bias`
  - Attempts: downhill putts in the winning band / rounds.
  - Gap: level minus downhill make % (player vs self).
  - Strokes per event: 1.
- `warmup_hole`
  - Attempts: 1 opener per round.
  - Gap: opener delta minus Tour 0.1.
  - The row exists only when the 95% interval on the delta excludes 0.

`par_scoring` and `warmup_hole` stay floor-exempt: the base keeps their
composed value, so the generator's measured figure is what ranks them.

Other contract changes in the same pass:

- **`par_scoring.sample_n` is ROUNDS** (was the hole count, read as rounds by
  every "n rounds" reader). Holes are in `detail.holes_scored`;
  `detail.sample_unit = 'rounds'`, `detail.window_kind = 'lifetime'`,
  `window_start` = first contributing round. A row's
  `evidenceRevisionKey` (`sample_n|window_end`) changes once on the next run.
- **Intervals.** `putt_distance` publishes `detail.make_ci_low/high` and
  `approach_miss` `detail.green_hit_ci_low/high` (95% Wilson), both also in the
  prose. `approach_miss` no longer emits below 8 attempts (was 5). Since
  2026-10-30 (F-0070) the `putt_distance` prose names the rate, its range and
  the Tour figure once each: "You make 35% of putts from 5-10 ft over your last
  8 rounds (30 days, 40 attempts, likely 22–50%). PGA Tour players make 62%."
  The evidence fields are unchanged.
- **`putt_bias`.** No row when no distance-and-slope cut has 15 putts per
  side (the test never ran; a stale row retracts). Cut p-values are
  Holm-adjusted over the cuts tested. When no cut survives, there is no row
  and the old one retracts (CH-C32); before that, a "balanced" row was kept.
- **A weakness has to cost something (CH-C32).** `isWorthSaving`
  (`engine/weakness-gate.ts`) runs before every generator and composite save.
  A strength is saved. A weakness is saved when it costs strokes, or when its
  value is worse than the Tour's or the teammates' at the precision the page
  prints. A neutral verdict, a level comparison, or a comparison with the
  player's own numbers or a fixed target at no cost writes nothing, and the
  old row in scope closes. `feed_exempt` rows (scoring by par, opening hole)
  are descriptive and skip the check.
- **Confidence calibration is a documented no-op.** The calibration table holds
  prediction types only, so the ranker uses the generator's raw support score
  and never reads `golf_confidence_calibration`.
- **Exposure.** Every ranked surface (coach feed, player feed, hub signal,
  roster card, round takeaway) writes `rank_score`; one exposure per insight
  per render. `rank_factors` (migration `20260928130000`, HOLD) is not written
  until that column exists.
- **`bubble_player` retired.** The v2 adapter (`toInsightInput`) no longer
  persists it: the label came from headline keywords, not from the worst SG
  category. Per-category SG lives in the `sg_*` standings.

## Honest root cause (supercharge Slice 2, 2026-10-20)

Always on (the `coachhelm_root_cause_diagnosis` flag was removed on
2026-12-10; the P0-05 template diagnosis is no longer written). A leak read's
`evidence.diagnosis` comes from `v3/engine/root-cause.ts`, and the row carries
`evidence.cause` in one of three states:

- `observed_sequence`, "counted": ≥ 10 failing events over ≥ 3 rounds, and
  one recorded path on ≥ 4 of them, ≥ 30%, in ≥ 2 rounds
  (`MIN_PATTERN_ROUNDS`; one bad day is not a pattern). Reader level
  `observed`.
- `inferred_hypothesis`, "likely from totals": no counted path, but the
  narrowing's chosen par × length slice has ≥ 10 per arm, a slice rate ≥ 1.25
  × the rest, and a Newcombe lower bound above zero, Bonferroni-widened over
  the slices the narrowing tried (family-wise 95%). Reader level
  `hypothesis`.
- `not_traced`: neither; `not_traced_reason` says why. Not a cause, so no
  reader level.

`diagnosis.causality_level` is `observed_sequence` only for a counted cause
and `inferred_hypothesis` otherwise; readers must look at `cause.state` to
tell a likely cause from a not-traced one.

- **Likely prints both arms.** `cause.alternatives[0]` holds `arm_a` (the
  slice) and `arm_b` (the rest) with n, failures and rate, the lift (null when
  the rest never failed) and the interval. The sentence quotes all of them.
- **Not traced says why.** `count_down` carries need and have for events and
  rounds; `data_gap` names the one `golf_shots` field recorded on under 60%
  of the failures (`miss_direction`, `distance_to_hole_after`) and, as
  `target_count`, how many of the next failures must carry it: the smallest
  x with (have + x) / (of + x) ≥ 0.6, since new failures join the population
  too. It is mirrored in `evidence.data_gap`. `no_leading_path`,
  `no_shot_path`, `no_window`, `pattern_only` and `load_failed` are the
  others. None of them is written as a cause, and the "is off its benchmark.
  Likely cause inferred from the aggregate" placeholder is never written.
- **Only recorded, unusual paths count.** A path with an unrecorded step
  (leave distance missing) and a costly-shot path where nothing was costly
  have no pattern at all, so they count toward neither a path nor the
  floors. The ordinary putt miss (inside 3 ft, holed next) is not a path.
- **Tee and opening hole stop at Likely.** `sg_ott` and `opening_hole_delta`
  carry `maxState: 'inferred_hypothesis'`: a repeated tee or first-hole path
  is reported as `pattern_only`, never as a counted cause.
- **Putt actions stay sourced.** Lag pace advice is given only for first
  putts from 25 ft or more; shorter ranges get a neutral "Practice first
  putts from …". No start-line advice (unsourced in
  `docs/v3-research-golf-domain.md`).
- **No window, no trace.** A read without a stamped window (`window_start`,
  or `window_days` > 0 with an end) is `no_window`; a zero-day span is not a
  window. Rolling generators (`tee-strategy`, `approach-miss`, `scrambling`,
  `warmup-hole`) set `rollingWindowDays`, so the shot load uses that many
  days ending today rather than their lifetime or last-round stamp. The
  one-year fallback from #2073 is gone.
- **`diagnosis.basis`** records what the cause rests on (`shot_sequence`,
  `hypothesis_policy`, `aggregate_only`), what was checked, and the context
  narrowing. `basis.sequence.examples` lists up to five holes.
- **Readers.** `src/lib/coachhelm/reads/cause-state.ts` is the one mapping.
  Clubhouse's dive returns no diagnosis for a not-traced cause, so its Why
  section reads "Not traced yet". Fairway's player hub draws a not-traced
  cause step without a "Likely" marker, and the coach `DiagnosisPanel` (via
  `EvidencePanel`) shows no causality chip and the sentence alone, with the
  action under "Next step", never "Likely because" or "Practice focus". A
  likely cause keeps its Hypothesis chip and its own "Likely from the
  totals" lead, without a second "Likely because".
- **Framing.** Only a leak gets a cause. Generators whose verdict is not the
  sign of `your_value − comparison_value` declare `ComposedContent.framing`
  (`tee-strategy`, `putt-bias`, `pressure-gap`, `warmup-hole`); the others
  fall back to comparing the two values by polarity.

## The one-tap data-gap prompt (supercharge Slice 8a, 2026-10-20)

On wherever CoachHelm is (its flag, `coachhelm_data_gap_prompt_v1`, was
removed 2026-12-10; the HELM_COACHHELM_TEAMS canary still narrows it when
set). It reads `evidence.data_gap`; it writes nothing new to a read.

- **What is asked.** Only `field: 'miss_direction'` with the putt filter
  Slice 2 writes, `{ shot_type: 'putting', first_putt: true, distance_feet:
  (min, max], holed: false }` (`max` null is open). Other gaps (the putt
  leave, approach and tee misses) are not asked; the tee `other` lie and the
  club chip wait for data that does not exist yet.
- **Matching.** `matchesGap` in `src/lib/coachhelm/data-gap/asks.ts`: the
  hole's first non-penalty putt, its distance before in feet from its own
  unit, inside the band, not holed. An unknown filter key never matches.
- **Counter.** `target_count` counts the NEXT failures that must be tagged,
  so progress is the matching failures already tagged in rounds dated after
  the read's `window_end` (`loadDataGapAsks`, newest 20 rounds) plus the
  taps in this entry session: "4 of 10 for your 5–10 ft putt read". The row
  disappears at the target; the read is rechecked at the next engine run.
- **Write.** One tap sets that putt's `puttMissTags` and `miss_direction`
  (the same values the optional miss chips write) through the round's own
  autosave, so it is offline-safe and retried like any shot. No new column,
  table or migration.
- **`evidence.coach_copy`** (title and content in a coach's third-person
  voice) is stamped from `ComposedContent.coach` (and `CompositeContent.coach`
  for composites).

## Team pool benchmark (supercharge Slice 7a, 2026-10-20)

Always on (the `coachhelm_team_pool_v1` flag was removed on 2026-12-10).
`BaseGenerator.run()` adds
`evidence.comparison = { primary, lines }` to a read whose value a team pool
measures, keyed by insight type and metric (`familyForRead` in
`v3/team-pool/pool.ts`):

| Read (insight type, metric) | Pool value | `n` counts |
| --- | --- | --- |
| `putt_distance`, `putts_made_<band>_pct` | made / putts | putts |
| `approach_miss`, `approach_proximity_<band>` | greens / shots | approaches |
| `scrambling`, `scrambling_pct_sand` | saves / bunker holes | bunker holes |
| `par_scoring`, `scoring_par_<N>` | strokes / par-N holes | holes |
| `course_management`, `penalty_rate_per_round` | penalties / 18 holes | rounds |

The module also pools three-putts per putted hole, GIR and scrambling on
missed greens, which no single-metric read carries today.

- **Pooled attempts, not a median.** The pool sums the attempts of the
  teammates in the read's own window (`poolWindowFor`: the stamped bounds, a
  rolling generator's `rollingWindowDays` window, or the `window_days` days
  ending on `window_end` with both ends included, as `lifetimeSpanDays`
  counts them), on the same definitions the player's value
  uses (putt bands and the made rule of `update_player_putt_make_pct`,
  approach bands of `bucketApproachDistance`, `approachFoundGreen`).
- **The player's own round rule, non-test rounds only**, and never the
  player's own attempts. Approach green-hit and sand save pool every
  completed round, as `loadApproachShots` and `loadSandShots` do for the
  player's value; the other families pool countable rounds
  (`isCountableRound`). `roundRuleFor` in `pool.ts` holds the rule. The
  roster and teammate floors below always count countable rounds.
- **Floors.** At least 5 rostered players with a countable round in the
  window (privacy, `03` §5.2), at least 4 teammates with 3 or more countable
  rounds (only they contribute), at least 4 of them with attempts in the
  family, and at least 100 pooled attempts (not for the per-round penalty
  rate). Below any floor there is no team line; there is no program pool
  (open owner question, default no).
- **Shape.** `ComparisonLine = { source, label, value, n, unit, n_unit?,
  n_noun?, players?, exposure_rounds?, window_start?, window_end?,
  citation? }`. `primary` is
  the `team_pool` line ("Team pool"); `lines` is the team line, then the
  Tour (`source: 'tour'`, the flat comparison) when the flat comparison is a
  `pga_baseline`. `players` is how many teammates were pooled, never who.
  `exposure_rounds` (the per-round penalty line only) is scored holes ÷ 18,
  the denominator the value is scaled by; `n` stays the rounds the line
  names, so nine-hole rounds make the two differ.
- **A composed comparison stays.** A read that already wrote its own
  `comparison` (the Slice 5a insight angles, whose `primary` matches their
  own gap test) keeps its `primary` and every line; the team line is added
  as a further line, once. Readers take a `team_pool` primary as a pool only
  in this shape (`n_unit` and `players` present), so an angle's own
  `team_pool` median keeps its own words and is never read as pooled counts.
- **The Tour keeps the arithmetic.** The flat `comparison_*` fields, the
  standing block, the counterfactual and `strokes_impact` are unchanged
  (`02` §3: strokes use the Tour baseline; words use the team).
- **Readers.** `src/lib/coachhelm/reads/team-pool-line.ts` prints
  "Team pool 72% (240 putts)"; the Clubhouse Deep dive Read says it in place
  of "Compared with …", and the Fairway `EvidencePanel` says it beside the
  sample (compact) and in the Comparison row (expanded). A row without the
  line reads as before.
- **Loader.** `v3/team-pool/loader.ts`: one batched read per team (roster,
  test players, completed non-test rounds over 730 days, then the holes and
  the putting and approach shots of all of them), with the service
  client the generators already use, `.in()` chunked and paged past the
  1,000-row cap, memoised for 5 minutes per team. Any read error is logged
  (`coachhelm.v3.teamPool.load`) and the read keeps its Tour comparison.
- **Benchmark and shrink prior.** The support pass
  (`v3/support/run-pass.ts`, through `buildCandidate`) takes
  a read's team pool line as μ (`shrink.prior_source: 'team_pool'`,
  `prior_value` = the pool value, in the row's own scale). For a one-sample
  test (a rate against a benchmark, or a count per round) the pool is also
  the benchmark, with its pooled count as the benchmark's own sample (for
  the per-round penalty rate, `exposure_rounds`; a line without it is the
  prior only)
  (`support.benchmark_basis: 'team_pool'`, `benchmark_variance: true`): the
  variance is exact, in place of Slice 1b's leave-one-out team mean, which
  has to assume each teammate's sample is the player's size. A read without
  the line is exactly Slice 1b (leave-one-out team
  mean, cohort or the row's comparison), and a within-player contrast still
  shrinks toward no difference.

## Team pattern and same-day field (supercharge Slice 7b, 2026-10-21)

Always on (the `coachhelm_team_pattern_v1` flag was removed on 2026-12-10).

- **Team pattern** (`v3/team-pattern/pattern.ts`, pure, computed at
  delivery, no table). The family key is `support.family` (else
  `familyFor`), the read's metric (its band) and `detail.worse_side` when
  the read names one. A member is a player with 3 or more countable rounds
  whose read is a weakness at `ladder` Likely, Observed or Seen
  repeatedly. A pattern needs at least 3 members AND at least 30% of those
  players (`04` Example 8: "5 ≥ 3 and 5/6 ≥ 30%"). Row (`04` §1.6):
  `team_id`, `family`, `window_end`, `members`, `roster_with_reads`,
  `roster_total`, `strokes_sum` (sum of the members' `strokes_shrunk`),
  `common_next` (the `diagnosis.recommended_action` most members share),
  `computed_at`. At most 4 rows, most strokes first; the rest, and every
  family with 2 or more members under the threshold, are counted
  (`below_threshold`). The Clubhouse coach board draws it
  (`TeamPatterns.tsx`); no player surface reads it.
- **Same-day field** (`v3/field-day/field.ts`, pure, computed on read).
  Rounds grouped by (team, `round_date`, `course_id`) with 3 or more
  distinct players form a field; each round gets its per-18 score to par
  minus the field mean (`relative`; positive = worse than the team that
  day). Rounds without a course or score cannot join.
  - Bad-day floor: `detail.field_day` (`bad_rounds_in_field`,
    `bad_mean_relative`, `middle_rounds_in_field`, `middle_mean_relative`,
    `bad_shared_with_field`, `explained_by_field`). When at least 2 bad
    rounds, and more than half of them, sat in a field at or better than
    the team's mean, the floor is the field's, not the player's, and the
    read does not fire. The field comes from the team rounds the read
    already loads (no new query).
  - Pressure gap: `detail.field_day` (`practice`, `pressure`: field rounds
    and mean relative score; `gap`: pressure minus practice, each relative
    to the team on the day, with 3 or more field rounds a side). Audit
    detail only; the gap, its noise band and the gate are unchanged. One
    extra read of the team's rounds over the read's 90 days
    (`v3/field-day/loader.ts`); a failed read leaves no context.
  - Both carry `label: 'Relative to the team on the day'` for the audit
    view (`03` §5.2).
- **LPGA approach anchors.** Production `golf_pga_standards` (read 2026-10-21)
  has `tour = 'lpga'` rows for `approach_proximity_50_125ft`, `_125_175ft`,
  `_175_plus_ft`, `gir_pct` and `sg_approach`, each with a source;
  `TOUR_STANDARDS.lpga.approachProximityFt` mirrors them. The approach read is
  held back for women's teams until the LPGA distances are approved for it
  (Q-88): a women's team gets no approach read and its standing omits the Tour
  marker (`pga_omitted`). No PGA number is ever used for a women's read, and no
  rows were seeded.

## How to add a new comparison source

1. Append to `InsightComparisonSource` and `COMPARISON_SOURCES` in `types.ts`.
2. Add a registry entry at the right key in `baseline-registry.ts` — unless the
   source's values are owned elsewhere: `estimated_target` has no registry
   entries because its cohort anchors (`cohortAnchor`,
   `DIAL_IN_TARGET_FT`) are derived per band/gender in
   `v3/counterfactual/cohort-baselines.ts` and the composite rules, and the
   label is built beside the value (`cohortAnchorLabel`) so the triple still
   cannot disagree.
3. Add a row to the `SOURCE_LABELS` map at
   src/components/golf/coachhelm/insights/EvidencePanel.tsx for user-facing
   rendering.
4. Update this doc.

## Files

| File | Role |
| --- | --- |
| `src/lib/coachhelm/core/insights/types.ts` | Type definitions, canonical enum, `BaselineKey` |
| `src/lib/coachhelm/core/insights/upsert.ts` | Dedup; persists lifecycle |
| `src/lib/coachhelm/core/insights/lifecycle-policy.ts` | Lifecycle evaluator |
| `src/app/api/cron/coachhelm-insight-lifecycle/route.ts` | Nightly Rules 1–4 (resolve / archive / decay / demote); never promotes. `MIN_SAMPLE_N`, coach/team-scoped dedup and the insert / refresh / movement / resurrection / promotion branches live in the two rows above |
| `src/lib/coachhelm/core/orchestrator.ts` | Tier-1 generator dispatch + `generatorSummary` |
| `src/lib/coachhelm/v3/engine/analysis-outcome.ts` | Post-round outcome |
| `src/test/coachhelm/core/insights/comparison-source-guard.test.ts` | Static guard catching hard-coded `comparison_source` strings |

## Relationship ("moves with") evidence (2026-09-28)

Owner decision "honest correlation" (CoachHelm deep audit rows 33/34 and
defect 3). `golf_causal_relationships` holds correlations, not causes; no
surface may call them causal, root causes or mechanisms.

- Storage gate (`src/lib/coachhelm/v3/causality/correlation-gate.ts`,
  applied by `v2/mining/causal-engine.ts`): >= 15 paired rounds, two-sided
  t-test p-value on Pearson r, Benjamini-Hochberg q < 0.05 across the
  player's hypotheses in the run, |r| >= 0.3, and no score-arithmetic pair
  (a score component -> score_to_par). On seeded pure-noise data the per-
  player false-positive rate is under 7% (test), against roughly 28% for
  the old |r| >= 0.3 gate.
- Evidence contract (`evidence` jsonb): `method: 'correlation_v1'`,
  signed `correlation`, `sampleN`, `pValue`, `qValue`,
  `hypothesesTested`, `lagCorrelation`, plus descriptive
  `temporalPrecedence`, `doseResponseConfirmed`, `naturalExperiments`.
  `strength` = |r|; `confidence` = 1 - q (a significance measure).
- Read contract (`src/app/golf/actions/causal-relationships.ts`): a row is
  shown only if its evidence passes the gate, it was re-confirmed within 60
  days, and its player has a completed non-test round within 60 days.
- Linked patterns (`chains.ts`): every hop gated, no arithmetic hop, signs
  consistent with any direct edge between chain nodes; sign carried.

## Support and the claim ladder (Slice 1, 2026-10-20)

Always on (the `coachhelm_support_v1` flag was removed on 2026-12-10). Spec:
CoachHelm supercharge
`02-accuracy-standard.md` §2-§6 and `04-output-specs-and-examples.md` §1.1,
§1.2, §1.5. Code: `src/lib/coachhelm/v3/support/` (pure statistics,
`evaluate.ts`; the server pass, `run-pass.ts`; the run log, `run-log.ts`).

`analyzePlayer` runs the pass after the Tier-1
generators and the composite synthesis. It reads exactly the v3 rows the run
wrote: the orchestrator opens a run collector (`support/run-collector.ts`)
around the generators and composites, and `upsertInsightV3` records each id
it writes, so two runs of one player seconds apart, and the pass's own
writes, never share a BH population. It merges these keys into each row's
`evidence` with a compare-and-set on
`updated_at`. Nothing else on the row changes: `confidence`, `title`,
`content`, `priority` and the lifecycle are untouched, so the confidence
word reads as before until a renderer reads `ladder`.

- `support`: `version`, `testable` (or `untestable_reason`), `family`,
  `gap` (positive = worse than the benchmark), `gap_unit`, `range_lo` /
  `range_hi` (95%), `p_one_sided`, `q_adj` (BH), `tests_in_run`, `method`
  (`wilson` / `newcombe` / `welch` / `poisson`), `test`, `direction`
  (`weakness` / `strength`), `n`, `n_unit`, `rounds_n`, `floor`,
  `round_floor`, `benchmark` `{ source, value }`, `clear`.
- `ladder`: the read as worded: `seen_repeatedly`, `observed`, `likely`,
  `working_hypothesis`, `not_enough_yet`.
- `what_ladder`: the WHAT alone (what a surface may print when it drops an
  uncorroborated cause).
- `ladder_reasons`: machine-readable reasons (`not_supported`,
  `below_round_floor`, `rounds_unknown`, `untestable:<why>`,
  `tour_benchmark_only`, `no_strokes_estimate`, `uncorroborated_cause`,
  `family_cap:<rung>`, ...).
- `strokes_shrunk`, `shrink`: strokes a round from the shrunk estimate
  `(n·y + κ·μ)/(n + κ)`; κ 30 attempts / 20 shots / 5 rounds / 8 rounds; μ is
  the team line when comparable.
- `stability`: written only when the evidence carries split-half gaps.

Rules the pass applies:

- Tests by shape. One rate against a benchmark: Wilson range, exact binomial
  p. Two rates within the player (downhill vs level, driver vs non-driver):
  Newcombe range, pooled-z p. A mean with a standard error: t range and p. A
  count per round: exact Poisson range and p.
- Benchmark: the row's `standing.team_avg` when the team has >= 4 players and
  the standing measures the same quantity (not for approach rows, whose
  standing is on-green proximity), else `level_avg`, else the row's own
  comparison. A Tour-only benchmark caps the read at Working hypothesis (02
  §3: words compare to the team).
- Benjamini-Hochberg across every candidate of the run at q = 0.10.
  Untestable candidates count in `m` as p = 1.
- Ladder gates as 02 §6. Where 02 is silent: unknown rounds is Not enough
  yet; no strokes estimate stops the WHAT at Working hypothesis; strokes below
  0.3 with a real estimate is Not enough yet; a zero `strokes_impact` is a
  measured zero only for `sg_baseline`.
- Untestable today, by design (no counts or spread on the evidence):
  `par_scoring`, `big_number_rate`, composites, opening-hole and pressure rows
  without a stored interval, and putt-break rows without per-side counts.
  (Insight-angle rows were `unknown` here until Slice 1c, below.)

`golf_coachhelm_run_log` (migration 20261020114500, held until the owner
applies it) gets one row per player per run: candidates, testable,
supported, shown (Working hypothesis or above, before delivery caps),
suppressed by first reason, rungs, per-family rungs and the Watching list.
`trigger` is `round` (round submitted), `safety_net` (the safety-net cron
re-running a round whose analysis did not finish), `sweep` (roster sweep) or
`manual` (a coach refresh or on-demand analysis); `checkpoint` is reserved
for the 02 §5 checkpoint re-test; `newest_round_id` is the
newest round that passes `isCountableRound` (`src/lib/golf/round-countable.ts`).
`golf_insight_exposure.rank_factors` gets `{ version, score, S, R, ladder,
q_adj, position, surface }` (S from `strokes_shrunk`, capped at 3; R the 03
§2.2 rung weight); the surface's existing `rank_score` and ranking are
unchanged.

Back-test, part one (`scripts/coachhelm/support-backtest.ts` over the export
from `scripts/coachhelm/support-backtest.sql`, production 2026-10-20, 710
live v3 reads on 68 players): as stored today, 6 Observed, 8 Working
hypothesis and 696 Not enough yet; with round counts stamped (Slice 0b), 6
Observed, 2 Likely, 47 Working hypothesis and 655 Not enough yet. 107 of 504
testable reads are BH-supported; 5 of 49 players with >= 5 countable rounds
would get an Observed-or-better read, against the 02 §8 bar of 70%. Ladder
words must not reach players until the bars are met. The replay over past
cutoffs (held / cleared / contradicted per rung) is not built yet.

### Slice 1b fixes (post-merge review, 2026-10-20)

These supersede the rules above where they differ.

- Direction. The tested side is the side the row claims (its framing), never
  flipped to the side the data favour. Where the generator picks leak or
  strength from the same comparison (the one-rate families, penalties,
  pressure and opening hole), BH gets the two-sided
  `min(1, 2·min(p_worse, p_better))` as `support.p_bh`;
  `support.direction_basis` is `data`. Within-player contrasts only claim the
  weak side, so their direction is `declared` and BH gets the one-sided p.
- No claim. A row whose verdict claims nothing (putt-bias "balanced", tee
  strategy "sharp" or "inconclusive", pressure or opening-hole gaps inside the
  normal band) is untestable with `no_claim`, held at Not enough yet.
- One m. BH's m is the rows the run wrote, plus rows the philosophy gate held
  back (evaluated from their in-memory evidence, never written), plus rows
  `upsertInsight` refused (p = 1). A gated and an ungated caller get the same
  q for the same data. `support.m_basis` and the run log (`m_recorded`,
  `m_gated`, `m_refused`) record the split.
- Floors come from `FAMILY_FLOORS` (`engine/read-floor-table.ts`), the
  same table the generators publish under. Two-arm contrasts hold every arm to its
  floor (at least 6; pressure 6 practice + 6 tournament, tee 20 driver + 12
  non-driver) and fail with `below_arm_floor`. `ladder_reasons` puts the
  binding floor first (the one furthest from passing).
- Benchmark. `standing.team_avg` includes the player (checked against
  production: 1,040 of 1,040 team rows). With `standing.player_value` the
  benchmark is the leave-one-out team mean (`benchmark_basis: team_loo`), and
  its own variance enters the range and p, taking each teammate's sample as
  the size of this player's (Newcombe and pooled z for rates, MOVER and the
  conditional binomial for counts per round, summed variances for means).
  Without it the stored mean is used as exact (`team_incl_player`).
- Shrink. The prior is the benchmark, labelled with its own source (a Tour
  benchmark is a `tour` prior). A two-rate contrast shrinks by the harmonic
  n, `2·nA·nB/(nA + nB)`.
- Ranking. `rank_factors.S` leaves out a strength whose strokes are the row's
  own Tour-cost figure (`S_excluded: strength_tour_cost`); strokes derived
  from the gap (`support.strokes_basis: gap`) still rank.
- Freshness. `support.run_at` and `support.run_id` (the run-log row id) say
  which pass stamped the row.
- Player paths. `getInsightsForPlayer`, `getTopInsightForPlayer` (urgent
  and normal picks) and `getRoundTakeawayInsight` strip `support`, `ladder`,
  `what_ladder`, `ladder_reasons`, `strokes_shrunk` and `shrink` from the
  evidence they return (`src/lib/coachhelm/delivery/player-projection.ts`);
  exposure rows still read them.
- Watching also lists a read held only by an arm floor, with the short arms
  (`watching[].arms`).

Back-test on the 2026-10-20 export (715 live v3 reads, 70 players), main
before these fixes vs after: testable 510 vs 468 (42 no-claim rows); BH
supported 109 vs 96; as stored 6 / 0 / 8 / 701 vs 4 / 2 / 10 / 699
(Observed / Likely / Working hypothesis / Not enough yet); with round counts
stamped 6 / 2 / 47 / 660 vs 4 / 4 / 44 / 663; reach 5 vs 3 of 49 players.

### Slice 1c: insight angles in the support pass (2026-10-21)

- The six Slice 5a angle families (`ANGLE_FAMILIES` in
  `generators/insight-angles/angle-data.ts`) each have a support family of
  the same id in `support/families.ts`, matched by `evidence.metric` before
  any insight-type match (two angles share insight type `tee`, and every
  angle's insight type is shared with an older generator, whose rows keep
  their old family).
- Test input: the row's own `detail.gap_input`, checked field by field (a
  missing, wrong-kind or non-finite input is `untestable:no_gap_input`). The
  benchmark is the value that input names, labelled by the row's
  `comparison_source`: team median (`team`), Tour (`tour`), or the player's
  own other side (`self`). Angle team medians carry no pool counts, so they
  are tested as exact.
- Floors, round floor, κ and cap come from `ANGLE_FAMILIES`, never from
  `FAMILY_FLOORS` (angle rows read under `angle:<family>`, which that table
  does not list). `n` and the floor count both sides of a contrast together,
  as the angle registry does; each side is an arm held to `per_side_floor`
  (at least 6): fairway and rough approaches for rough execution, the costed
  misses on `detail.worse_side` and `detail.better_side` for the tee-miss
  and approach-miss compasses. Rough execution writes only its rough
  approaches as `sample_n`, so its `n` is rough + fairway approaches.
- Direction. Every angle writes a row only when the player is on the worse
  side, so each claims the weak side alone (`allowStrength` false; a
  strength-framed row is `no_claim`). The tee-miss and approach-miss
  compasses pick which of the player's sides is worse from the same data,
  so their `direction_basis` is `data` and BH gets the two-sided p. The
  approach compass also picks the costlier of two axes; that second choice
  is not corrected for.
- Caps. A Tour-only benchmark keeps the existing Working hypothesis cap
  (three-putt chain when the Tour figure is its benchmark; rough execution,
  which is measured against the Tour lie-adjusted SG baseline). A
  `rough_estimate` impact never reads above Likely, and a row's own
  `detail.ladder_cap` is never exceeded (`row_ladder_cap`).
- Shrink. A two-arm mean contrast (the two compasses and rough execution)
  shrinks by the arms' harmonic n, as two-rate contrasts do.

Slice 4's verdicts now import `KAPPA`, `shrinkToward` and `keptShare` from
`support/shrink.ts`; the temporary `verdicts/shrink-baseline.ts` is gone.
The formula is the same one-sample shrink (`(n·y + κ·μ)/(n + κ)`), so every
verdict number is unchanged (04 Example 11: 18 of 31 shrinks to 0.635 at
κ 30).

## Counted families (Slice 5b, 2026-10-21)

Always on (the `coachhelm_insight_angles_v1` flag was removed on 2026-12-10).

Each family's contract (`ANGLE_FAMILIES`):

- `par3_tee` writes `par3_tee_sg_per_shot`: tee shots, floor 20 over 4+
  rounds, mean gap, `sg_baseline` impact, team pool, capped at observed.
- `approach_sg_50_125`, `approach_sg_125_175` and `approach_sg_175_plus`
  write `approach_sg_per_shot_<band>`: approaches, floor 20 over 4+ rounds,
  mean gap, `sg_baseline` impact, team pool, capped at seen repeatedly.
- `lag_leave` writes `lag_leave_inside_5ft_pct`: putts, floor 20 over 3+
  rounds, proportion gap, `rough_estimate` impact, team pool, capped at
  likely.
- `under_reading` writes `putt_break_low_side_miss_pct`: putts, floor 20
  over 3+ rounds, proportion gap, `unsized` impact, team pool, capped at
  observed. The misses must also be clearly more low than high.

- **Per-attempt SG.** A shot's SG (the `shotSgForRound` port) plus the
  penalty rows that follow it, and for a par-3 tee shot any re-tee. A
  par-3 tee shot is the hole's first shot, from the tee, on a par 3. The
  approach bands drop every `lie_before = 'tee'` row, so the two families
  never share a shot.
- **Team pool** (`counted-shots.ts`, `poolTeammates`). Teammates on the
  player's primary team with 3+ countable rounds, newest 40 rounds each,
  read once per call (`AngleLoaders.teamShots`). The pool needs 5+
  teammates and 100+ pooled attempts, never includes the player, and is
  priced at the player's SG scale. Below the floors there is no comparison
  and no row; there is no Tour fallback (a Tour line is printed beside the
  team line where one exists, as context).
- **Test.** `detail.gap_input` is a `mean` with the Welch SE of the
  player-minus-pool difference (SG families) or a `proportion` against the
  pooled rate (lag leave) or 0.5 (under-reading). Rows need one-sided
  z ≥ 1.645 and, where sized, 0.3+ strokes a round.
- **Stability.** SG rows write `evidence.stability.split_half` (older and
  newer half of the rounds, positive = worse) for the support pass.
- **Lag leave** strokes = gap × lag putts per 18 × the three-putt rate
  difference between leaves outside and inside 5 ft (the player's own when
  each side has 10+ putts, else the team's), so it is `estimated: true`.
  The three-putt chain prints the lag line and stores `detail.lag_leave`.
- **Under-reading** writes nothing unless side-tagged misses are 60%+ of
  breaking-putt misses and 20+. `strokes_impact` is 0 with
  `peer_delta`, which the support pass reads as no estimate.
- **Composites** (`ctx.counted_families`, always set by synthesis): C6
  lag-to-3-putt needs
  a `three_putts_per_18` row above its benchmark and a `lag_leave` row
  below the team (metric `three_putt_lag_chain`, not estimated); C8 needs
  the 50-125 yd SG row below the team plus weak scrambling (metric
  `short_approach_sg_scramble_chain`, `team_avg`, no 22 ft target). No
  composite is `urgent` (`compositeRulePriority` maps it to `high`). C4
  flyer lie is deleted in every mode (it never fired); 8 rules remain.

## Coach voice: `evidence.coach_copy` (2026-10-21)

Every v3 generator (the ten single-metric generators and the insight-angle
families) and every composite rule writes the coach's copy of its read. The
generator writes its title and content once, as a function of a `Voice`
(`v3/engine/coach-voice.ts`), and `inBothVoices` renders it twice:

- **Player** (`title`, `content`): second person ("you", "your").
- **Coach** (`evidence.coach_copy`): third person. The first mention is "the
  player" (or "the player's"), later ones "they" / "their" / "them"; the
  Clubhouse reader (`speak`) puts the first name in place of "the player", so
  no name is stored. Actions are the coach's ("Have the player rehearse ...",
  "Drill to assign: ..."). Titles carry no name (the name is in the eyebrow).

Neither voice names a club (owner rule): a read speaks of the shot type, and
driver vs not-driver off the tee, and nothing else ("non-driver tee shots",
"too little carry for the number", "short-approach"). The same holds for the
diagnosis on the evidence, the Contradicted pair lines and the tee path's
practice focus. `v3/engine/__tests__/no-club-words.test.ts` checks every
generator, angle and composite fixture in both voices against `CLUB_WORDS`.

Rule-based templates only; no LLM. The numbers are the same interpolations in
both voices. Before storing, `BaseGenerator.run()` and
`synthesizeForPlayer` check the copy with `coachCopyIssues`: both parts
non-empty, the same numbers as the player's copy (read the way the Clubhouse
reader reads them), no second person and no club word. A generator that
quotes a proper noun lists it in `ComposedContent.names` (CourseMgmt: the
worst holes' course names), and the club-word and second-person checks read
the copy without those names, so "Oak Hollow Country Club" or "Pine Woods" is
not a club (incident 4fb650c5, 2026-11-15). A copy that fails is
not stored, and the miss is logged (`v3.generator.<name>.coach_copy`,
`v3.composite.<rule>.coach_copy`), so coaches fall back to the player's text
as before. Test: `v3/engine/__tests__/coach-copy.test.ts` runs every
generator and composite rule over fixtures and asserts the same.

No migration, backfill or flag: the field is additive and read only by the
coach surfaces. Existing rows get the coach copy on their next re-analyze.
