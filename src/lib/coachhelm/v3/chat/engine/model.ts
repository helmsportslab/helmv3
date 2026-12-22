/**
 * CoachHelm chat: the one place that talks to Anthropic's SDK.
 *
 * Everything else in the engine sees a `ModelClient` (one method, `stream`), so the tests run the whole turn against a
 * scripted model and no code outside this file builds a request.
 *
 * Which model answers is a PROFILE chosen by the surface (`profileFor`): a coach's surfaces (Ask, quick chat, the
 * practice helper: about 45 tools, a 20k prompt, multi-read analysis, code for whole-team work, writes into the app)
 * run on Claude Sonnet 5.6 (owner, 21 Dec 2026: "Yeah use 5.6"); the player's read-only Ask runs on Claude Haiku 5.5. A
 * profile carries everything that differs between the models; `CHAT_MODEL_OVERRIDE` puts every surface on one model for
 * the eval, and Sonnet 5.5's profile stays here for the before-and-after.
 *
 * What binds both models, from Anthropic's migration guide and checked against the installed SDK's types:
 *   - thinking is adaptive (never `disabled`, which is a 400 on both Sonnets); there is no budget and no sampling
 *     parameter to send. Depth is `output_config.effort`, sent on every request.
 *   - a thinking block is valid only while `system`, `tools` and every earlier message are unchanged. So nothing that
 *     changes during a conversation's life is in `system` or `tools` (the date, the screen and the coach's notes go in
 *     the user's message, ahead of their words: `turn.ts`), the stored messages are replayed as returned, and
 *     `drop_block` makes the API drop a block it can no longer verify (after a deploy that changed the prompt or a tool)
 *     instead of failing the coach's question. On Sonnet 5.6 a mismatch without it is a 400 on every account.
 *   - a forced `tool_choice` is never sent (a 400 on both Sonnets; skips thinking on Haiku 5.5).
 *   - a refusal is an HTTP 200 with `stop_reason: 'refusal'`.
 *   - `stop_reason: 'schema_enforcement_failed'` (new with Sonnet 5.6, only where a schema is enforced) is a response to
 *     throw away: none of its tool calls run, and the call is made again (`loop.ts`).
 * What differs:
 *   - Sonnet 5.6: effort `medium` (its default, and where the guide says to start); server-side refusal fallback
 *     (`fallbacks: 'default'`, beta `server-side-fallback-2026-07-01`), which retries a decline whose category has a
 *     default (`bio` and `cryptanalysis` among them, on Sonnet 5.5) inside the same call; $2 / $10 per million tokens at
 *     every prompt length. Sonnet 5.5 is the same request; its default effort is `high`, so `medium` is sent on both.
 *   - Haiku 5.5: effort `high` (its default is `medium`); NO server-side fallback (`fallbacks` is never sent: a list
 *     is a 400 and 'default' does nothing); no progress notes (not listed for it; it does take thinking titles); two
 *     rate cards, a prompt over 100K tokens costing five times as much per token.
 * Thinking blocks across them: Sonnet 5.6 reads the blocks of Sonnet 5.5 and Haiku 5.5, so a conversation that was
 * running when the model changed keeps its reasoning. Neither of those reads Sonnet 5.6's, so going back has them
 * dropped by the API (unbilled, counted in `input_transformations`). Blocks are always passed back unchanged, never
 * stripped here.
 *
 * Every optional feature is one field of a profile's `features`. Turn it off there and the request no longer carries
 * it. The fields form GROUPS (`FEATURE_GROUPS`): if the API rejects a request (a 400), the loop gives up ONE group,
 * the one the API's message names or else the next in the list's order, and sends the call again; the rest of the turn
 * runs without that group, and which groups a turn gave up is logged with the API's own reason, sent on the `usage`
 * event and written to the ledger row. A request that is accepted only after a group was dropped is a fault to fix,
 * never a pass (the eval's `--require-features` fails the run on one).
 *
 * NO tool is sent `strict` (`STRICT_TOOLS` is empty, so `strictTools` is off in both profiles). The API compiles
 * every strict schema of a request into one grammar and refused these tools twice on live requests: first for the
 * documented per-request counts (20 strict tools, 24 optional parameters, 16 parameters with a union type), then,
 * within those counts, with "The compiled grammar is too large" (11 Nov 2026). The engine checks every input against
 * the tool's own zod schema before it runs and answers a bad one with a tool error, strict or not. A tool comes back
 * to `strict` by name in `STRICT_TOOLS`, after a live request has shown the API takes the set; the budget in
 * `strictToolNames` and the `strict_tools` group stay for that.
 *
 * Every request of a turn carries the same tool definitions, byte for byte (the tools are the head of the cached
 * prefix): they depend only on the surface's tool list and the features, never on the step, the container or
 * `answerOnly`. Only a group the API rejected changes them, and that is logged.
 */
import Anthropic from '@anthropic-ai/sdk';
import { transformJSONSchema } from '@anthropic-ai/sdk/lib/transform-json-schema';
import { z } from 'zod';
import { MODEL_FOR_TASK, PLAYER_CHAT_MODEL } from '@/lib/coachhelm/v3/llm/types';
import { carriesTurnEffort, TURN_EFFORT_BETA, withoutTurnEffort } from './effort';
import { inStoredOrder } from './key-order';
import type { ChatSurface, ChatTool } from './tool';

export type ModelMessage = Anthropic.Beta.BetaMessageParam;
export type ModelResponse = Anthropic.Beta.BetaMessage;
export type ModelStreamEvent = Anthropic.Beta.BetaRawMessageStreamEvent;
export type ModelRequest = Parameters<Anthropic['beta']['messages']['stream']>[0];
export type ModelTool = Anthropic.Beta.BetaTool;
export type ToolResultBlock = Anthropic.Beta.BetaToolResultBlockParam;
export type ToolUseBlock = Anthropic.Beta.BetaToolUseBlock;
export type SearchResultBlock = Anthropic.Beta.BetaSearchResultBlockParam;

/** One streamed model call: iterate it for the events, then read the complete message. */
export interface ModelStream extends AsyncIterable<ModelStreamEvent> {
  finalMessage(): Promise<ModelResponse>;
}

export interface ModelClient {
  /** `timeoutMs`: how long this one call may run (the whole call, a stall mid-stream included) before it is given up as a timeout. */
  stream(request: ModelRequest, options: { signal: AbortSignal; timeoutMs?: number }): ModelStream;
}

/**
 * How long ONE model call may run. The route's own cap is 120 seconds (`maxDuration` on the stream route); without a deadline of our
 * own a stalled upstream ends as a function killed mid-answer, which the coach sees as a cut stream. The SDK's `timeout` covers only the
 * wait for the first byte, so this bounds the whole call, retries and a stall mid-stream included.
 */
export const MODEL_CALL_TIMEOUT_MS = 90_000;
/** The turn's deadline from its first call, under the route cap with room for the store and the closing bookkeeping. */
export const TURN_DEADLINE_MS = 108_000;
/** The least a call is ever given, so a turn that has spent most of its time still fails with a clear message and not instantly. */
export const MODEL_CALL_MIN_MS = 5_000;

/** Per response, thinking included. */
export const CHAT_MAX_TOKENS = 16_000;
/** Model calls in one turn before it must answer with what it has (one more call, with no tools, follows the last). */
export const CHAT_MAX_STEPS = 12;
export const PLAYER_MAX_STEPS = 8;

export interface ChatFeatures {
  /**
   * `thinking.block_binding.prefix_mismatch_behavior: 'drop_block'` (beta `thinking-binding-controls-2026-08-01`): a
   * stored thinking block the API can no longer verify is dropped, not a 400. Confirmed in the SDK types and the guide.
   */
  dropStaleThinking: boolean;
  /**
   * `strict: true` on the tools named in `STRICT_TOOLS`, so the model's input matches the schema exactly. Stable; no
   * beta. OFF: the list is empty (the API answered "The compiled grammar is too large" for twenty of these tools).
   */
  strictTools: boolean;
  /**
   * A read goes back to the model as a `search_result` block with citations on (stable, no beta). The API then says which
   * read each sentence drew on, and the engine turns that into the read markers the thread draws. OFF since 21 Dec 2026,
   * on every surface, for two reasons. (1) Citations are a request-wide switch and turning them on throws away the cached
   * system prompt and messages (prompt caching, "What invalidates the cache"): a turn's first call has no read in it and
   * its second does, so the first answer of every conversation paid for the whole prompt twice ($0.34, nothing read from
   * cache). (2) In the ledger every answer that used a read arrived in one piece at the end, and every answer without one
   * streamed. Off, a read goes back as text and the engine places the markers itself, by figure (`marks.ts`).
   */
  citations: boolean;
  /** Server-side compaction at the default trigger (beta `compact-2026-01-12`): a very long conversation never fails for its length. */
  compaction: boolean;
  /**
   * `output_config.task_budget` (beta `task-budgets-2026-03-13`, minimum 20,000). Null: not sent. It is null because
   * the guide says not to set a value that has not been measured on the workload, and whether its countdown runs over
   * one turn or the whole stored conversation is not stated in the reference: the eval sets it.
   */
  taskBudgetTokens: number | null;
  /**
   * `thinking.display: 'titles'` (beta `thinking-display-titles-2026-12-01`): while the model thinks, the API streams short
   * titles of what it is working on, each ending in a newline. The newest is the one line the coach reads while waiting.
   * They are titles the API writes for people, never the reasoning. One `display` can be sent, so this one wins over
   * `progressNotes`, and giving it up brings those back. Off for a player: a title is written from the question, and on
   * their Ask a teammate's name must not be written at all, even one they typed.
   */
  thinkingTitles: boolean;
  /**
   * `thinking.display: 'updates'` (beta `thinking-display-updates-2026-08-18`): the model's own short notes between
   * tool calls, shown the same way. Sent only while `thinkingTitles` is off. Off for Haiku: the reference's
   * availability table does not list Claude Haiku 5.5 for it.
   */
  progressNotes: boolean;
  /**
   * `diagnostics` (stable, no beta): each call names the turn's previous response (null on its first, which only opts in),
   * and when the cached prefix could not be reused the API says why. The reason is a word from a fixed list and goes on the
   * call's usage; nothing else changes.
   */
  cacheDiagnosis: boolean;
  /**
   * Programmatic tool calling: the model writes code that calls the READ tools in Anthropic's sandbox and only the
   * result of the code reaches it, so a question across many players or rounds costs one model call instead of one
   * per read. Stable on this model, no beta. ON for the coach surfaces by the owner's decision of 10 Nov 2026, made
   * knowing that with it on the results of those reads pass through Anthropic's code execution container, which
   * Anthropic retains for up to 30 days and which is not eligible for zero data retention. OFF for a player (a small
   * read-only tool set). A read the code may call is never `strict`, whatever `STRICT_TOOLS` names (the two cannot be
   * combined; the engine's own zod check still runs before every read, however it was called) and a task is never
   * callable from code.
   */
  programmaticReads: boolean;
  /**
   * Server-side refusal fallback: `fallbacks: 'default'` (beta `server-side-fallback-2026-07-01`). When the model
   * declines for a category that has a default, the API runs the same request on its default substitute inside the same
   * call. Only on a model that supports it (the Sonnets); never sent to Haiku 5.5.
   */
  refusalFallback: boolean;
  /**
   * What to ask next: after a turn has completed and `done` has gone out, one small call on the player profile's model
   * asks for two to four follow-ups (`engine/suggestions.ts`). It is a call of its own, not part of the turn's
   * requests, so it is in no feature group: nothing of the answer waits on it or fails with it. Off for a player.
   */
  suggestions: boolean;
  /**
   * Tool search (stable, no beta): the BM25 search tool is sent, and the tools the registry marks `deferred` go with
   * `defer_loading: true`, so their definitions stay out of the cached prefix until the model searches for them (the
   * API appends what it finds; the prefix is untouched). Off: every tool is loaded, as before.
   */
  toolSearch: boolean;
  /**
   * Deeper thinking for a "why" question (`engine/effort.ts`): the turn carries the profile's `whyEffort` as a per-message
   * effort (beta `mid-conversation-output-config-2026-07-01`) on its system message, and the turn after it a message back to
   * the profile's own level. A look-up carries nothing. ON for a coach (`medium` raised to `high`). OFF for a
   * player: Claude Haiku 5.5 takes per-message effort (the claude-api skill's availability table lists it, thinking on), but
   * the player's level is already `high` and a profile never goes above `high`, so there is nothing to raise it to.
   */
  turnEffort: boolean;
}

export type ChatModelId = 'claude-sonnet-5-6' | 'claude-sonnet-5-5' | 'claude-haiku-5-5';

/** Everything that differs between the models the chat can run on. */
export interface ModelProfile {
  /** The id the API takes. */
  modelId: ChatModelId;
  /** The ledger and budget key (gateway-style id, as every cost table in the repo is keyed). */
  ledgerId: string;
  /** `output_config.effort`, sent on every request. Never `xhigh` or `max`. */
  effort: 'low' | 'medium' | 'high';
  /** The level a "why" question's turn runs at, by per-message effort, when `features.turnEffort` is on. Never `xhigh` or `max`. */
  whyEffort: 'low' | 'medium' | 'high';
  /** What a coach surface's requests are sent with on this model. A player's are the same without the model's code. */
  features: ChatFeatures;
}

/**
 * The tools that may be sent `strict`, by name. EMPTY: no tool is, on any surface. The first live requests were
 * rejected for the per-request counts, and the next, within those counts, with "The compiled grammar is too large,
 * which would cause performance issues. Simplify your tool schemas or reduce the number of strict tools." (11 Nov
 * 2026). Add a name only after a live request with exactly that set has been accepted (the eval's
 * `--require-features` fails on a turn that had to give the group up). The engine's zod check runs on every input
 * either way.
 */
export const STRICT_TOOLS: ReadonlySet<string> = new Set<string>();

const SONNET_FEATURES: ChatFeatures = { dropStaleThinking: true, strictTools: STRICT_TOOLS.size > 0, citations: false, compaction: true, taskBudgetTokens: null, thinkingTitles: true, progressNotes: true, cacheDiagnosis: true, programmaticReads: true, refusalFallback: true, suggestions: true, toolSearch: true, turnEffort: true };

export const MODEL_PROFILES: Record<ChatModelId, ModelProfile> = {
  'claude-sonnet-5-6': { modelId: 'claude-sonnet-5-6', ledgerId: MODEL_FOR_TASK.coach_chat, effort: 'medium', whyEffort: 'high', features: SONNET_FEATURES },
  // On no surface: the model Ask ran on until 21 Dec 2026, kept for the eval's before-and-after and as a one-line way back.
  'claude-sonnet-5-5': { modelId: 'claude-sonnet-5-5', ledgerId: 'anthropic/claude-sonnet-5-5', effort: 'medium', whyEffort: 'high', features: SONNET_FEATURES },
  'claude-haiku-5-5': {
    modelId: 'claude-haiku-5-5',
    ledgerId: PLAYER_CHAT_MODEL,
    effort: 'high',
    whyEffort: 'high',
    features: { dropStaleThinking: true, strictTools: STRICT_TOOLS.size > 0, citations: false, compaction: true, taskBudgetTokens: null, thinkingTitles: true, progressNotes: false, cacheDiagnosis: true, programmaticReads: true, refusalFallback: false, suggestions: true, toolSearch: true, turnEffort: false },
  },
};

/** Which model each surface runs on. One line per surface. A conversation never changes surface family mid-way (a coach's three surfaces share a model). */
export const SURFACE_MODEL: Record<ChatSurface, ChatModelId> = {
  ask: 'claude-sonnet-5-6',
  quick_chat: 'claude-sonnet-5-6',
  practice_helper: 'claude-sonnet-5-6',
  player: 'claude-haiku-5-5',
};

/** Set to a model id to run EVERY surface on it (the eval: everything on Haiku, then everything on Sonnet). Null in production. */
export const CHAT_MODEL_OVERRIDE: ChatModelId | null = null;

const profiles = new Map<string, ModelProfile>();
/** The profile a surface's requests use. The same object every time for a surface and a model, so it can be compared by identity. */
export function profileFor(surface: ChatSurface = 'ask', override: ChatModelId | null = CHAT_MODEL_OVERRIDE): ModelProfile {
  const model = override ?? SURFACE_MODEL[surface];
  const key = `${surface === 'player' ? 'player' : 'coach'}:${model}`;
  let profile = profiles.get(key);
  if (!profile) {
    const base = MODEL_PROFILES[model];
    // A player's read-only Ask, on whichever model: the same request without the model's code, no suggestions after it, nothing deferred to search for, and no thinking titles.
    profile = surface === 'player' ? { ...base, features: { ...base.features, programmaticReads: false, suggestions: false, toolSearch: false, turnEffort: false, thinkingTitles: false } } : base;
    profiles.set(key, profile);
  }
  return profile;
}

/** A coach surface's features on the model coaches run on. */
export const CHAT_FEATURES: ChatFeatures = profileFor('ask', null).features;

/** The features a surface's requests are sent with. A function so the route has one thing to call and a test one thing to replace. */
export const chatFeatures = (surface: ChatSurface = 'ask'): ChatFeatures => profileFor(surface).features;

/**
 * The optional request features, as the API accepts or rejects them together, in the order they are given up when a
 * rejected request does not say which one it objects to: what is newest and costs the coach least to lose comes
 * first; the thinking-binding control comes last, because without it a stored conversation whose prompt has since
 * changed is a 400 instead of a dropped block. Without `turn_effort` a why question runs at the profile's own level, as every
 * turn did before; the API names it when it refuses it, and a request that does not carry one never gives it up (`loop.ts`).
 */
export const FEATURE_GROUPS = ['thinking_titles', 'cache_diagnosis', 'tool_search', 'progress_notes', 'refusal_fallback', 'turn_effort', 'task_budget', 'strict_tools', 'compaction', 'programmatic_reads', 'thinking_binding'] as const;
export type FeatureGroup = (typeof FEATURE_GROUPS)[number];

const GROUPS: Record<FeatureGroup, { on: (f: ChatFeatures) => boolean; off: Partial<ChatFeatures>; named: RegExp }> = {
  // The API's two answers to a per-message effort it will not take: "messages.N.output_config: Extra inputs are not permitted"
  // (no beta, or Bedrock) and "output_config.effort requires a model that supports per-turn effort" (the model).
  turn_effort: { on: (f) => f.turnEffort, off: { turnEffort: false }, named: /messages\.\d+\.output_config|per-turn effort|mid-conversation-output-config/i },
  // Given up first: without it every tool is simply loaded, which costs tokens, never an answer.
  tool_search: { on: (f) => f.toolSearch, off: { toolSearch: false }, named: /tool[-_ ]search|defer_loading|tool[-_ ]reference/i },
  // One `display` is sent at a time, so the notes are a group of the request only once the titles are not in it.
  thinking_titles: { on: (f) => f.thinkingTitles, off: { thinkingTitles: false }, named: /thinking-display-titles|display/i },
  progress_notes: { on: (f) => f.progressNotes && !f.thinkingTitles, off: { progressNotes: false }, named: /thinking-display-updates|display/i },
  cache_diagnosis: { on: (f) => f.cacheDiagnosis, off: { cacheDiagnosis: false }, named: /diagnostics|previous_message_id/i },
  refusal_fallback: { on: (f) => f.refusalFallback, off: { refusalFallback: false }, named: /fallback/i },
  task_budget: { on: (f) => f.taskBudgetTokens !== null, off: { taskBudgetTokens: null }, named: /task[-_]budget/i },
  // `strict` is the only structured-output feature a chat request carries, and structured outputs are what the API documents as
  // incompatible with citations (which a read carries when `citations` is on): a message about either is about this group.
  strict_tools: { on: (f) => f.strictTools, off: { strictTools: false }, named: /strict|structured.outputs?|citations?|schema is too complex|optional parameters|union|grammar|additionalProperties/i },
  compaction: { on: (f) => f.compaction, off: { compaction: false }, named: /context_management|compact/i },
  programmatic_reads: { on: (f) => f.programmaticReads, off: { programmaticReads: false }, named: /allowed_callers|code_execution|programmatic|container/i },
  thinking_binding: { on: (f) => f.dropStaleThinking, off: { dropStaleThinking: false }, named: /block_binding|thinking-binding-controls|prefix_mismatch/i },
};

/** The groups a request with these features carries, in the order they would be given up. */
export const groupsOn = (features: ChatFeatures): FeatureGroup[] => FEATURE_GROUPS.filter((group) => GROUPS[group].on(features));

/** The same features without one group. */
export const withoutGroup = (features: ChatFeatures, group: FeatureGroup): ChatFeatures => ({ ...features, ...GROUPS[group].off });

/**
 * Which group to give up after the API rejected a request: the one its message names, when it names exactly one of
 * the groups the request carried (a 400 names the field or the beta it objects to); otherwise the next in order.
 * Null when the request carried none: there is nothing plainer to send. The message is only a hint, and a wrong one
 * costs one more rejected request, never the answer.
 */
export function groupToDrop(features: ChatFeatures, apiMessage: string): FeatureGroup | null {
  const on = groupsOn(features);
  const named = on.filter((group) => GROUPS[group].named.test(apiMessage));
  return (named.length === 1 ? named[0] : on[0]) ?? null;
}

/**
 * The same request without anything the API could refuse as unknown: every group off. (A conversation that already
 * holds a call made from the model's code cannot be replayed without the code tool; if the request without it is
 * rejected too, the turn fails with a sentence, as any other.)
 */
export const plainFeatures = (features: ChatFeatures): ChatFeatures => FEATURE_GROUPS.reduce(withoutGroup, features);

export const isPlain = (f: ChatFeatures): boolean => groupsOn(f).length === 0;

/**
 * What the API said when it rejected a request, for the log: the status, its error type, its stable code when it has
 * one, and its own message cut to 300 characters with ids removed. The API's validation messages name the field or
 * header they object to; nothing of the request body is read here.
 */
export interface ModelRejection {
  status: number | null;
  type: string | null;
  /** `error.details.error_code`: set for account, billing and key faults, which no plainer request cures. */
  code: string | null;
  message: string;
}
export function rejectionOf(error: unknown): ModelRejection {
  const e = (error ?? {}) as { status?: unknown; type?: unknown; errorCode?: unknown; apiMessage?: unknown; message?: unknown };
  const words = typeof e.apiMessage === 'string' && e.apiMessage ? e.apiMessage : typeof e.message === 'string' ? e.message : '';
  return {
    status: typeof e.status === 'number' ? e.status : null,
    type: typeof e.type === 'string' ? e.type : null,
    code: typeof e.errorCode === 'string' ? e.errorCode : null,
    message: words
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300),
  };
}

/**
 * `code_execution_20260521` is the same runtime with one more sentence in its description, about a 90-second limit our reads
 * never come near. Stored conversations hold calls whose `caller` names this version, so it stays.
 */
const CODE_EXECUTION = 'code_execution_20260120' as const;
/** BM25: the model searches in plain words, as a coach would name the task. */
const TOOL_SEARCH = 'tool_search_tool_bm25_20251119' as const;

export class MissingModelKeyError extends Error {
  constructor() {
    super('ANTHROPIC_API_KEY is not set');
    this.name = 'MissingModelKeyError';
  }
}

/**
 * The production model client. Chat calls Anthropic directly with the app's key; there is no gateway fallback, so a
 * missing key is a configuration fault the route reports plainly instead of a silent reroute. One key for chat also
 * means every stored thinking block is replayed through the account that produced it, which this model requires.
 */
export function anthropicModelClient(): ModelClient {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new MissingModelKeyError();
  // The loop retries nothing but a rejected feature and an unparseable tool input; the SDK's two retries cover connection resets and 429/5xx.
  const client = new Anthropic({ apiKey, maxRetries: 2 });
  return {
    stream: (request, options) => {
      // The caller's signal (the coach going away) and the call's own deadline. A deadline is not the coach stopping: the loop's own
      // signal is untouched, so the turn ends as an error the coach is told about and not as a quietly stopped one.
      const deadline = AbortSignal.timeout(options.timeoutMs ?? MODEL_CALL_TIMEOUT_MS);
      return client.beta.messages.stream(request, { signal: AbortSignal.any([options.signal, deadline]) });
    },
  };
}

/**
 * The API's limits on `strict` across ONE request (structured outputs, "Schema complexity limits"; read 10 Nov 2026):
 * the number of strict tools, the optional parameters summed over them, and their parameters that use a union type
 * (`anyOf` or a list of types). Over any of them the whole request is a 400.
 */
export const STRICT_LIMITS = { tools: 20, optional: 24, unions: 16 } as const;

// A tool is the same object on every request (the registry builds each once), so its schemas are worked out once.
const plainSchemas = new WeakMap<object, Record<string, unknown>>();
const strictSchemas = new WeakMap<object, { schema: ModelTool['input_schema'] | null }>();

const jsonSchemaOf = (tool: ChatTool): Record<string, unknown> => {
  let schema = plainSchemas.get(tool.input);
  if (!schema) {
    const { $schema: _draft, ...rest } = z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
    schema = rest;
    plainSchemas.set(tool.input, schema);
  }
  return schema;
};

/** What a strict schema spends of the request's budget: its optional parameters and its parameters with a union type, at every depth. */
export function strictCostOf(schema: unknown): { optional: number; unions: number } {
  const cost = { optional: 0, unions: 0 };
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    const object = node as Record<string, unknown>;
    if (object.properties && typeof object.properties === 'object') {
      const required = new Set(Array.isArray(object.required) ? (object.required as unknown[]) : []);
      for (const [name, property] of Object.entries(object.properties as Record<string, unknown>)) {
        if (!required.has(name)) cost.optional += 1;
        const p = (property ?? {}) as { anyOf?: unknown; type?: unknown };
        if (Array.isArray(p.anyOf) || Array.isArray(p.type)) cost.unions += 1;
      }
    }
    Object.values(object).forEach(visit);
  };
  visit(schema);
  return cost;
}

/** The schema `strict` takes for a tool (the SDK's own transform), or null when it cannot be expressed. */
function strictSchemaOf(tool: ChatTool): ModelTool['input_schema'] | null {
  let known = strictSchemas.get(tool.input);
  if (!known) {
    try {
      known = { schema: { ...transformJSONSchema({ ...jsonSchemaOf(tool), type: 'object' }), type: 'object' } as ModelTool['input_schema'] };
    } catch {
      known = { schema: null };
    }
    strictSchemas.set(tool.input, known);
  }
  return known.schema;
}

/** The code may call the reads; a task is only ever asked for directly, so it can be planned, shown and confirmed. */
// A deferred tool is never one the code may call: the model asks for it itself, after finding it.
const isProgrammatic = (tool: ChatTool, features: ChatFeatures): boolean => features.programmaticReads && tool.kind === 'read' && !tool.direct_only && !(features.toolSearch && tool.deferred);

/**
 * A tool as the API takes it. `eager_input_streaming` streams large inputs as written; the engine validates every input
 * itself either way. With `strict`, the schema is passed through the SDK's own transform (objects closed, keywords the
 * API does not take moved into the description); a schema it cannot express is sent without `strict` rather than
 * failing the request. `strict` here is this ONE tool's, and says what its strict form WOULD be: which tools a request
 * actually sends strict is `modelToolsFor`'s (the allowlist, then the budget), and today that is none.
 */
export function modelToolFor(tool: ChatTool, features: ChatFeatures = CHAT_FEATURES, strict: boolean = features.strictTools): ModelTool {
  const base = {
    name: tool.name,
    description: tool.description,
    eager_input_streaming: true,
    ...(features.toolSearch && tool.deferred ? { defer_loading: true } : {}),
    ...(tool.examples && tool.examples.length > 0 ? { input_examples: tool.examples as Array<Record<string, unknown>> } : {}),
  };
  const programmatic = isProgrammatic(tool, features);
  const callers = programmatic ? { allowed_callers: ['direct' as const, CODE_EXECUTION] } : {};
  const strictSchema = strict && !programmatic ? strictSchemaOf(tool) : null;
  if (strictSchema) return { ...base, input_schema: strictSchema, strict: true };
  return { ...base, ...callers, input_schema: { ...jsonSchemaOf(tool), type: 'object' } as ModelTool['input_schema'] };
}

/**
 * The names of the tools sent `strict`: only ones on the allowlist (`STRICT_TOOLS`, empty, so none), and of those only
 * what fits the request's budget (`STRICT_LIMITS`). Tasks come first, because a write's arguments matter most; within
 * tasks and within reads the list's own order decides, so the order of the registry is the order of priority. A tool
 * that would take the request over any limit is left out and the next one is tried. The same list, features and
 * allowlist always give the same names: the tools are part of the cached prefix. `allowed: 'any'` is the budget alone,
 * for a test or a measurement; the counts are necessary, not sufficient (the compiled grammar has its own size limit).
 */
export function strictToolNames(tools: readonly ChatTool[], features: ChatFeatures = CHAT_FEATURES, allowed: ReadonlySet<string> | 'any' = STRICT_TOOLS): Set<string> {
  const names = new Set<string>();
  if (!features.strictTools) return names;
  const spent = { optional: 0, unions: 0 };
  for (const tool of [...tools.filter((t) => t.kind === 'task'), ...tools.filter((t) => t.kind !== 'task')]) {
    if (names.size >= STRICT_LIMITS.tools) break;
    if (allowed !== 'any' && !allowed.has(tool.name)) continue;
    if (isProgrammatic(tool, features)) continue;
    const schema = strictSchemaOf(tool);
    if (!schema) continue;
    const cost = strictCostOf(schema);
    if (spent.optional + cost.optional > STRICT_LIMITS.optional || spent.unions + cost.unions > STRICT_LIMITS.unions) continue;
    spent.optional += cost.optional;
    spent.unions += cost.unions;
    names.add(tool.name);
  }
  return names;
}

/** Every tool of a request as the API takes it, in the list's order, `strict` on the ones the allowlist names and the budget allows (today none). */
export function modelToolsFor(tools: readonly ChatTool[], features: ChatFeatures = CHAT_FEATURES, allowed: ReadonlySet<string> | 'any' = STRICT_TOOLS): ModelTool[] {
  const strict = strictToolNames(tools, features, allowed);
  return tools.map((tool) => modelToolFor(tool, features, strict.has(tool.name)));
}

/** The prompt, in cache order: policy first (identical for every team and conversation, one hour), then the team's own block (five minutes). */
export interface SystemPrompt {
  stable: string;
  team: string;
}

export function systemBlocks(prompt: SystemPrompt): Anthropic.Beta.BetaTextBlockParam[] {
  const blocks: Anthropic.Beta.BetaTextBlockParam[] = [{ type: 'text', text: prompt.stable, cache_control: { type: 'ephemeral', ttl: '1h' } }];
  if (prompt.team.trim()) blocks.push({ type: 'text', text: prompt.team, cache_control: { type: 'ephemeral' } });
  return blocks;
}

/**
 * One model call's request. Render order is tools, system, messages, so the one-hour breakpoint on the policy block
 * also covers the tool definitions. The conversation tail is cached by the request-level `cache_control`, which moves
 * forward by itself each step: no marker is ever written into a stored message.
 */
export function buildModelRequest(args: {
  tools: readonly ChatTool[];
  system: SystemPrompt;
  messages: readonly ModelMessage[];
  /** The model and its settings. Left out, a coach surface's. */
  profile?: ModelProfile;
  /** Left out, the profile's own. The loop passes its own copy, which a rejected request makes plainer. */
  features?: ChatFeatures;
  /** The step after the last allowed read: no tool may be called, the model answers from what it has. */
  answerOnly?: boolean;
  /** The code execution container of a programmatic call that is waiting for its results. Required then, by the API. */
  container?: string | null;
  /** The API's id of this turn's previous response, so a missed cache can be explained. None on a turn's first call. */
  previousMessageId?: string | null;
  /** Which tools may be sent `strict`. Left out, `STRICT_TOOLS` (none). Named only by a test or a measured experiment. */
  strictAllowed?: ReadonlySet<string> | 'any';
}): ModelRequest {
  const profile = args.profile ?? profileFor('ask');
  const f = args.features ?? profile.features;
  const betas: string[] = [];
  if (f.dropStaleThinking) betas.push('thinking-binding-controls-2026-08-01');
  // One display: the titles while the model thinks, or (once a request had to give those up) its notes between tool calls.
  const display = f.thinkingTitles ? ('titles' as const) : f.progressNotes ? ('updates' as const) : null;
  if (display === 'titles') betas.push('thinking-display-titles-2026-12-01');
  if (display === 'updates') betas.push('thinking-display-updates-2026-08-18');
  if (f.taskBudgetTokens !== null) betas.push('task-budgets-2026-03-13');
  if (f.compaction) betas.push('compact-2026-01-12');
  if (f.refusalFallback) betas.push('server-side-fallback-2026-07-01');
  // A why question's per-message effort, and every earlier turn's, stays in the messages; without the feature none is sent.
  // In the database's key order, so the next turn's request, built from what was stored, begins with exactly these bytes.
  const messages = inStoredOrder(f.turnEffort ? [...args.messages] : withoutTurnEffort(args.messages));
  if (f.turnEffort && carriesTurnEffort(messages)) betas.push(TURN_EFFORT_BETA);
  // The same bytes on every request of a turn: nothing here reads the step, the messages, the container or `answerOnly`.
  const tools: NonNullable<ModelRequest['tools']> = modelToolsFor(args.tools, f, args.strictAllowed);
  if (f.programmaticReads) tools.push({ type: CODE_EXECUTION, name: 'code_execution' });
  // Only when something is deferred: a request with nothing to find sends no search tool.
  if (f.toolSearch && args.tools.some((t) => t.deferred)) tools.push({ type: TOOL_SEARCH, name: 'tool_search_tool_bm25' });
  return {
    model: profile.modelId,
    max_tokens: CHAT_MAX_TOKENS,
    system: systemBlocks(args.system),
    tools,
    // `auto`, never a forced tool: a forced call is a 400 on the Sonnets and skips thinking on Haiku 5.5. The prompt says when to use a tool.
    tool_choice: { type: args.answerOnly ? 'none' : 'auto' },
    messages,
    cache_control: { type: 'ephemeral' },
    thinking: {
      type: 'adaptive',
      ...(f.dropStaleThinking ? { block_binding: { prefix_mismatch_behavior: 'drop_block' as const } } : {}),
      ...(display ? { display } : {}),
    },
    output_config: { effort: profile.effort, ...(f.taskBudgetTokens !== null ? { task_budget: { type: 'tokens' as const, total: f.taskBudgetTokens } } : {}) },
    ...(f.compaction ? { context_management: { edits: [{ type: 'compact_20260112' as const }] } } : {}),
    ...(args.container ? { container: args.container } : {}),
    ...(f.cacheDiagnosis ? { diagnostics: { previous_message_id: args.previousMessageId ?? null } } : {}),
    // The scalar form with its own header: the array form uses a different header and pairing either with the other is a 400.
    ...(f.refusalFallback ? { fallbacks: 'default' as const } : {}),
    ...(betas.length > 0 ? { betas } : {}),
  };
}

/** One model call's tokens, as the API reports them. `input` is the uncached part only. */
export interface CallUsage {
  /** The model that ran it: the profile's, or the substitute a refusal fallback ran on. Decides the rate. */
  model: string;
  /**
   * `fallback_message`: a substitute model produced the answer. `compaction`: the server summarising a long conversation.
   * `advisor_message`: the advisor model's own sub-inference, billed on its model's card (the executor's top-level figures leave it out).
   * `unrecognised`: an iteration type this code has no name for. It is still billed (at its model's card, or the dearest) and said aloud.
   */
  kind: 'message' | 'fallback_message' | 'compaction' | 'advisor_message' | 'unrecognised';
  /** The API's own name for an `unrecognised` iteration, cut short. Names a type, never content. */
  iteration_type?: string;
  input: number;
  output: number;
  cache_read: number;
  cache_write_5m: number;
  cache_write_1h: number;
  /** Stored thinking blocks the API dropped on this call because what came before them had changed, or the model cannot read them. */
  dropped_thinking: number;
  /** Why the cached prefix was missed, in the API's own word (`tools_changed`, `system_changed`, ...). Only when it was asked and it was missed. */
  cache_miss?: string;
}

/** A turn's tokens, summed over its model calls. */
export interface UsageTotals {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  calls: CallUsage[];
}

export const emptyUsage = (): UsageTotals => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: [] });

type UsageEntry = { type?: string; model?: string | null; input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_creation?: { ephemeral_1h_input_tokens?: number | null } | null };

const KNOWN_KINDS: ReadonlySet<string> = new Set(['message', 'fallback_message', 'compaction', 'advisor_message']);
const kindOf = (type: string | undefined): CallUsage['kind'] => (type && KNOWN_KINDS.has(type) ? (type as CallUsage['kind']) : 'unrecognised');
const tokensOf = (e: UsageEntry): number => (e.input_tokens ?? 0) + (e.output_tokens ?? 0) + (e.cache_read_input_tokens ?? 0) + (e.cache_creation_input_tokens ?? 0);
/** An iteration with a name this code knows, or with a name it does not know and tokens on it: the second is money that must not vanish. */
const isBilledIteration = (e: UsageEntry | null | undefined): e is UsageEntry => Boolean(e) && typeof e!.type === 'string' && (KNOWN_KINDS.has(e!.type!) || tokensOf(e!) > 0);

/**
 * Add one response's usage. `usage.iterations` is the per-attempt record when the API sends it: an attempt that
 * declined and the substitute that answered are separate entries on separate models, a compaction is an entry the
 * top-level figures leave out, and each is billed. Without it the top-level figures are the one call.
 * `requested`: the model the request named, for an entry that does not name one.
 */
export function addUsage(
  total: UsageTotals,
  response: { usage?: (UsageEntry & { iterations?: ReadonlyArray<UsageEntry> | null }) | null; model?: string | null; input_transformations?: ReadonlyArray<{ type?: string }> | null; diagnostics?: { cache_miss_reason?: { type?: string } | null } | null },
  requested: string = 'claude-haiku-5-5',
): void {
  const usage = response.usage;
  if (!usage) return;
  const dropped = (response.input_transformations ?? []).filter((t) => t?.type === 'thinking_dropped').length;
  const missed = response.diagnostics?.cache_miss_reason?.type;
  const iterations = Array.isArray(usage.iterations) ? usage.iterations.filter(isBilledIteration) : [];
  const entries: UsageEntry[] = iterations.length > 0 ? iterations : [{ ...usage, type: 'message', model: response.model ?? requested }];
  entries.forEach((entry, index) => {
    const written = entry.cache_creation_input_tokens ?? 0;
    const hour = entry.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    const call: CallUsage = {
      model: entry.model ?? response.model ?? requested,
      kind: kindOf(entry.type),
      ...(kindOf(entry.type) === 'unrecognised' ? { iteration_type: String(entry.type).slice(0, 40) } : {}),
      input: entry.input_tokens ?? 0,
      output: entry.output_tokens ?? 0,
      cache_read: entry.cache_read_input_tokens ?? 0,
      cache_write_1h: Math.min(hour, written),
      // Whatever was written and is not reported as a one-hour entry is billed as a five-minute one.
      cache_write_5m: Math.max(0, written - hour),
      dropped_thinking: index === 0 ? dropped : 0,
      ...(index === 0 && typeof missed === 'string' ? { cache_miss: missed.slice(0, 40) } : {}),
    };
    total.input += call.input;
    total.output += call.output;
    total.cacheRead += call.cache_read;
    total.cacheWrite += written;
    total.calls.push(call);
  });
}

/** The substitute model that answered, when a refusal fallback did; null otherwise. */
export const fallbackModelOf = (usage: UsageTotals): string | null => usage.calls.find((c) => c.kind === 'fallback_message')?.model ?? null;

/** Every input token of one call, cached or not: what decides its rate card. */
export const callPromptTokens = (call: CallUsage): number => call.input + call.cache_read + call.cache_write_5m + call.cache_write_1h;

/** Every input token the turn was billed for: the figure the ledger's `prompt_tokens` has always held. */
export const promptTokens = (usage: UsageTotals): number => usage.calls.reduce((n, call) => n + callPromptTokens(call), 0);

/** A Claude Haiku 5.5 prompt above this many tokens is billed on its long-prompt rate card, five times the short one. */
export const LONG_PROMPT_TOKENS = 100_000;

/**
 * US dollars per million tokens. `cacheRead`: what a cache hit costs, as a multiple of this card's `input` (it differs by model: see
 * CHAT_RATES). `long`: a second rate card for a prompt over `over` tokens; its cache hits use the same multiple.
 */
export interface ModelRates {
  input: number;
  output: number;
  cacheRead: number;
  long?: { over: number; input: number; output: number };
}

/** A cache write is the same multiple of input on every model here: five minutes 1.25x, one hour 2x. A cache READ is not: it is per model (`ModelRates.cacheRead`). */
export const CACHE_MULTIPLIERS = { write5m: 1.25, write1h: 2 } as const;

/** Names the rate table below, so a figure in the ledger can be tied to the prices that produced it. A row written before this date used one-tenth for every cache read. */
export const RATE_CARD_VERSION = '2026-12-21';

/**
 * The rates of each model a chat call can be billed on, from Anthropic's published pricing page (read 21 Dec 2026).
 * Cache hits: the 5.6 and 5.5 Sonnets and Opuses are 0.05x of input, Claude Fable 5.2 is 0.025x, every other model here 0.1x.
 * A Sonnet 5.6 refusal falls back to Sonnet 5.5 (or Sonnet 5): the same prices, but Sonnet 5's cache hits are still 0.1x.
 * The Opuses and Fable 5.2 are not on a surface yet: they are here so an advisor consultation or an offline ceiling run is priced when
 * it happens, rather than as Sonnet.
 */
export const CHAT_RATES: Record<string, ModelRates> = {
  'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.05 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.05 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.1, long: { over: LONG_PROMPT_TOKENS, input: 0.5, output: 2.5 } },
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.05 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.05 },
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.025 },
};

/** What a model that is not in the table is charged: the dearest card, with the dearest cache-hit multiple. Never free, never Sonnet. */
const UNKNOWN_MODEL_RATES: ModelRates = (() => {
  const dearest = Object.values(CHAT_RATES).reduce((a, b) => (b.output > a.output ? b : a));
  return { input: dearest.input, output: dearest.output, cacheRead: 0.1 };
})();

/** The card of a model in the table, or null. A model id as the API names it may carry a date suffix (`-20261101`); any other suffix is a different model. */
export function lookupRates(model: string): ModelRates | null {
  const known = Object.keys(CHAT_RATES).find((id) => model === id || (model.startsWith(`${id}-`) && /^\d{8}$/.test(model.slice(id.length + 1))));
  return known ? CHAT_RATES[known]! : null;
}

/** The card a call is billed on. A model the table does not hold is charged at the dearest card (`unpricedOf` names it so it is said aloud). */
export const ratesFor = (model: string): ModelRates => lookupRates(model) ?? UNKNOWN_MODEL_RATES;

/**
 * What a turn was billed without a real price for: a model the table lacks (`model:<id>`) or an iteration type this code has no name
 * for (`iteration:<type>`). Empty on a turn the table fully explains. Names only: never a prompt, an answer or a figure.
 */
export function unpricedOf(usage: UsageTotals): string[] {
  const out = new Set<string>();
  for (const call of usage.calls) {
    if (!lookupRates(call.model)) out.add(`model:${call.model.slice(0, 60)}`);
    if (call.kind === 'unrecognised') out.add(`iteration:${call.iteration_type ?? 'unknown'}`);
  }
  return [...out];
}

/** True when the call was billed on its model's long-prompt card. */
export const onLongCard = (call: CallUsage): boolean => {
  const long = ratesFor(call.model).long;
  return Boolean(long) && callPromptTokens(call) > long!.over;
};

export function callCostUsd(call: CallUsage): number {
  const rates = ratesFor(call.model);
  const rate = onLongCard(call) ? rates.long! : rates;
  const inputEquivalent = call.input + call.cache_read * rates.cacheRead + call.cache_write_5m * CACHE_MULTIPLIERS.write5m + call.cache_write_1h * CACHE_MULTIPLIERS.write1h;
  return (inputEquivalent * rate.input + call.output * rate.output) / 1_000_000;
}

/** What the turn cost: each call at the rate of the model that ran it, on its own rate card. */
export const turnCostUsd = (usage: UsageTotals): number => usage.calls.reduce((usd, call) => usd + callCostUsd(call), 0);

/**
 * True when a call ran out of time: the SDK's own connection timeout, or its abort error where the abort came from this file's deadline.
 * Only called for a turn that ended in an error, and a coach going away ends a turn as `aborted`, so an abort here is the deadline.
 */
export const isModelTimeout = (error: unknown): boolean => error instanceof Anthropic.APIConnectionTimeoutError || error instanceof Anthropic.APIUserAbortError;

/** True for the SDK's own API errors (a status, a provider message): always sanitised before the coach sees one. */
export const isModelApiError = (error: unknown): boolean => error instanceof Anthropic.APIError;

/** The API refused the request as malformed: the one failure a plainer request can cure. */
export const isRejectedRequest = (error: unknown): boolean => error instanceof Anthropic.BadRequestError || (error as { status?: unknown } | null)?.status === 400;
