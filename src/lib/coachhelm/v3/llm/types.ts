/**
 * v3 LLM-layer shared types (W30).
 *
 * Three task classes per master plan Part XI.1. Each task has a fixed
 * model assignment (Part XI.5 amended 2026-05-25): Haiku for
 * round_review + hero_narrative, Sonnet for coach_chat (see 2026-11-10 below).
 *
 * 2026-07-25 — coach_chat moved to Sonnet 5. The chat agent is the one task
 * that runs a multi-step tool loop and has to reason about which reads to make
 * before answering, so it is the task that benefits most from the newer model.
 *
 * 2026-10-29 — coach_chat moved to Sonnet 5.5 (owner request). Hyphenated id,
 * like the Haiku entry: the direct-key path strips `anthropic/` and hands the
 * rest to the Anthropic API, whose id is `claude-sonnet-5-5`.
 *
 * 2026-11-10 — the chat engine picks its model by surface from a profile
 * (`chat/engine/model.ts`): coach_chat (Ask, quick chat, the practice helper)
 * was Claude Sonnet 5.5; the player's Ask is Claude Haiku 5.5
 * (`PLAYER_CHAT_MODEL`). For a few hours that day coach_chat was Haiku 5.5.
 * Each call is priced in the engine at the rate of the model that ran it.
 * Other tasks are unchanged.
 *
 * 2026-12-21 — coach_chat moved to Claude Sonnet 5.6 (owner request), at the
 * same price. The Sonnet 5.5 profile stays in `chat/engine/model.ts` for a
 * before-and-after run of the eval.
 *
 * 2026-09-23 — round_review_narrative added (Package 8, owner decision).
 * Its own task key, deliberately NOT a reuse of round_review (round-recap.ts's
 * existing key, also used by the ephemeral, never-persisted
 * generateLlmRoundReview()): a 3-5 sentence paragraph for
 * golf_round_reviews.ai_narrative costs meaningfully more per call than
 * round-recap.ts's 2-sentence blurb, and the owner wants the two surfaces
 * separable in spend telemetry (golf_coachhelm_llm_calls.task, widened by
 * migration 20260923100000_round_recap_single_flight_lock.sql — folded into
 * the same migration as the shared single-flight lock so neither piece can
 * land half-applied). Model and fallback priority are this feature's own
 * implementation defaults (not separately specified by the owner): Haiku,
 * matching the other two prose tasks, and lowest fallback priority (4) —
 * new and not yet load-bearing, so it sheds first under budget pressure
 * rather than displacing round_review or coach_chat.
 */

import type { EvidencePacket } from './claim-validator';

export type ComposeTask = 'round_review' | 'hero_narrative' | 'coach_chat' | 'round_review_narrative';

/** Vercel AI Gateway model strings — see Part XI.5. */
export const MODEL_FOR_TASK: Record<ComposeTask, string> = {
  round_review: 'anthropic/claude-haiku-4-5',
  hero_narrative: 'anthropic/claude-haiku-4-5',
  coach_chat: 'anthropic/claude-sonnet-5-6',
  round_review_narrative: 'anthropic/claude-haiku-4-5',
};

/**
 * Reading a sample practice plan's layout (`src/app/golf/actions/coachhelm-plan-format.ts`): one structured call on an
 * image or a PDF through the AI SDK, not a chat turn and not a budgeted compose task. It used `coach_chat`'s model
 * until 10 Nov 2026; it keeps the model it ran on then, so the chat's move to Claude Haiku 5.5 does not move it unseen.
 */
export const PLAN_FORMAT_MODEL = 'anthropic/claude-sonnet-5-5';

/**
 * The player's read-only Ask (`chat/engine/model.ts`, the `player` surface). Its own model, beside `coach_chat`'s.
 * Not a `ComposeTask` (it has no compose path and no fallback priority).
 */
export const PLAYER_CHAT_MODEL = 'anthropic/claude-haiku-5-5';

/**
 * The chat's own ledger tasks, beside `coach_chat`: a player's Ask turn, and the small call after a coach's answer that
 * asks what to ask next. The ledger's `task` column has a CHECK that lists the tasks, and these two are added by the
 * held migration 20261111090000. Until it is applied the database refuses them: a player's turn is then written as
 * `coach_chat` (as it always was) and a suggestions call writes no row (its cost is still in the day's budget, under
 * its own key). `chat/ledger.ts` does both.
 */
export const PLAYER_CHAT_TASK = 'player_chat' as const;
export const CHAT_SUGGESTIONS_TASK = 'chat_suggestions' as const;
export type ChatLedgerTask = 'coach_chat' | typeof PLAYER_CHAT_TASK | typeof CHAT_SUGGESTIONS_TASK;

/**
 * Per-task fallback priority on budget exhaustion (Part XI.4).
 * Lower number = higher priority (stays on LLM longer).
 *   round_review (1) > coach_chat (2) > hero_narrative (3) >
 *   round_review_narrative (4)
 */
export const FALLBACK_PRIORITY: Record<ComposeTask, number> = {
  round_review: 1,
  coach_chat: 2,
  hero_narrative: 3,
  round_review_narrative: 4,
};

export interface ComposeRequest {
  task: ComposeTask;
  coach_id: string | null;
  player_id: string | null;
  /** Prompt template + variables resolved by the task-specific composer. */
  prompt: string;
  /** Evidence the model is asked to cite. The verifier checks the model
   *  only mentions field/value pairs that appear in this list. */
  evidence: EvidenceClaim[];
  /** Soft cap on completion tokens. Hard cap = 2× this in the model call. */
  max_completion_tokens: number;
  /**
   * Package 8 slice 1 (repair plan 14.10) — opt-in typed claim gate.
   * When present, compose() asks the model to emit a structured claims
   * block alongside its prose and runs `validateClaims` against this
   * packet as an EXTRA gate after the existing numeric-token scan
   * (`verifyCitations`), which stays wired as defense in depth. Absent
   * for every caller that hasn't been migrated yet (round-review.ts is
   * not wired in this slice — no live caller sets this field yet).
   */
  evidence_packet?: EvidencePacket;
}

export interface EvidenceClaim {
  field: string;
  value: string | number;
}

export interface ComposeResult {
  text: string;
  /** True when the model went through the LLM path; false when it
   *  fell back to the caller-supplied template due to budget or error. */
  used_llm: boolean;
  /** True when every claim cite()'d by the model was present in
   *  request.evidence. False = at least one fabricated cite — caller
   *  decides whether to surface anyway. */
  citations_verified: boolean;
  /** The id of the row inserted into golf_coachhelm_llm_calls. Null
   *  for fallback (no LLM call was made). */
  call_log_id: string | null;
  cost_usd: number;
  /**
   * Set when compose() never called the model because the person the request is about has not allowed CoachHelm to
   * send their data to Anthropic (App Store 5.1.2(i), `composeSubjectConsented`). The text is the caller's template;
   * nothing was sent and no call row was written.
   */
  fallback_reason?: 'no_ai_consent';
}

/**
 * Approximate per-token cost for the models we use. Used by the
 * compose wrapper to compute cost_usd before logging.
 * Source: Anthropic pricing 2026-Q1 via Vercel AI Gateway.
 */
const MODEL_COST_USD_PER_MTOK: Record<string, { input: number; output: number }> = {
  'anthropic/claude-haiku-4-5':   { input: 1.0,  output: 5.0  },
  'anthropic/claude-sonnet-4-6':  { input: 3.0,  output: 15.0 },
  // Sonnet 5 — carried at the standing Sonnet tier. VERIFY against current
  // published pricing before relying on the spend figures for billing; the
  // budget gate is only as accurate as this table.
  'anthropic/claude-sonnet-5':    { input: 3.0,  output: 15.0 },
  // Sonnet 5.5 — the AI Gateway's published rate on 2026-10-29
  // (ai-gateway.vercel.sh/v1/models: $2/M in, $10/M out).
  'anthropic/claude-sonnet-5-5':  { input: 2.0,  output: 10.0 },
  // Sonnet 5.6: the same price on Anthropic's pricing page, read 21 Dec 2026. Chat calls Anthropic directly.
  'anthropic/claude-sonnet-5-6':  { input: 2.0,  output: 10.0 },
  // The rate card for a prompt of 100K tokens or fewer. Above that the model bills $0.50 / $2.50; the chat engine prices each call
  // itself with both cards and the cache multipliers (src/lib/coachhelm/v3/chat/engine/model.ts), this row is the pre-flight estimate's.
  'anthropic/claude-haiku-5-5':   { input: 0.1,  output: 0.5  },
  'anthropic/claude-opus-4-7':    { input: 15.0, output: 75.0 },
};

/**
 * Conservative rate for a model that is not in the table.
 *
 * This used to return 0, which is the worst possible default: an unpriced model
 * bills nothing, `checkBudget` never sees spend accumulate, and the daily cap
 * silently stops existing. The failure mode of guessing HIGH is that a coach
 * runs out of budget early and someone notices; the failure mode of guessing
 * zero is an uncapped bill nobody notices. Priced at the Opus tier so an
 * unrecognised model is always over- rather than under-charged.
 */
const UNKNOWN_MODEL_RATE = { input: 15.0, output: 75.0 } as const;

/** True when the model has a real published rate rather than the fallback. */
export function hasKnownPricing(model_id: string): boolean {
  return model_id in MODEL_COST_USD_PER_MTOK;
}

export function estimateCostUsd(model_id: string, prompt_tokens: number, completion_tokens: number): number {
  const rates = MODEL_COST_USD_PER_MTOK[model_id] ?? UNKNOWN_MODEL_RATE;
  return (prompt_tokens / 1_000_000) * rates.input
    + (completion_tokens / 1_000_000) * rates.output;
}

/**
 * Anthropic's cache multipliers, applied to the model's own input rate.
 * Writing a cache entry costs a premium; reading one is nearly free.
 */
const CACHE_WRITE_MULTIPLIER = 1.25;
// The ADMISSION figure, deliberately one number for every model: a ceiling no model's real cache-hit rate exceeds (Sonnet 5.5 and Opus 5.5
// are 0.05x, Fable 5.2 0.025x, the rest 0.1x). What a chat turn really cost is settled per model in chat/engine/model.ts (`CHAT_RATES`).
const CACHE_READ_MULTIPLIER = 0.1;

/** The cache split of one call's input tokens, as the AI SDK reports it. */
export interface InputTokenDetails {
  noCacheTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

/**
 * Cost for a call that used prompt caching.
 *
 * `prompt_tokens` is the TOTAL and already contains the cached portions — the
 * SDK documents `inputTokens` as the total and `inputTokenDetails` as its
 * breakdown into `noCacheTokens + cacheReadTokens + cacheWriteTokens`. Pricing
 * that total at the full input rate is what `estimateCostUsd` does, and once
 * caching is switched on it becomes an overcharge: a cache READ costs a tenth
 * of a fresh token, so the ledger would bill ~10x for the majority of a cached
 * turn's prefix and burn a coach's daily budget on spend that never happened.
 *
 * Falls back to the uncached figure when the provider reports no breakdown, so
 * a model or gateway that does not surface cache details is unaffected.
 */
export function estimateCachedCostUsd(
  model_id: string,
  prompt_tokens: number,
  completion_tokens: number,
  details?: InputTokenDetails,
): number {
  const cacheRead = details?.cacheReadTokens ?? 0;
  const cacheWrite = details?.cacheWriteTokens ?? 0;
  if (cacheRead === 0 && cacheWrite === 0) {
    return estimateCostUsd(model_id, prompt_tokens, completion_tokens);
  }

  const rates = MODEL_COST_USD_PER_MTOK[model_id] ?? UNKNOWN_MODEL_RATE;
  // Prefer the provider's own uncached count; derive it only if absent, and
  // never let a mismatch drive it negative.
  const fresh = details?.noCacheTokens ?? Math.max(0, prompt_tokens - cacheRead - cacheWrite);

  return (
    (fresh / 1_000_000) * rates.input +
    (cacheWrite / 1_000_000) * rates.input * CACHE_WRITE_MULTIPLIER +
    (cacheRead / 1_000_000) * rates.input * CACHE_READ_MULTIPLIER +
    (completion_tokens / 1_000_000) * rates.output
  );
}
