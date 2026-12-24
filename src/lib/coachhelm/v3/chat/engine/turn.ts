/**
 * CoachHelm chat: one request, start to finish.
 *
 * A request is either a new message or the coach's decision on a waiting card. Both run the same loop over the server's
 * own record of the conversation and end the same way: the turn is stored, THEN `done` is sent, so a reload or a Confirm
 * straight after the last word finds what it needs.
 *
 *   new message   append it (after declining any card still waiting: a new question is a Cancel), run the loop.
 *   decision      a decision request continues the SAME assistant turn: its tool call gets its tool_result (ran, held
 *                 for Undo, declined, failed) and the loop goes on to the closing words. It is not a new question and
 *                 no second assistant row is written.
 *
 * A turn that ends waiting for the coach is a complete, successful turn. A task that committed is never stored as a
 * failed turn because the closing words did not arrive: the receipt is the record.
 */
import { logServerError } from '@/lib/server-error-logger';
import { hideProspects, prospectNames, restoreProspects } from '../prospect-names';
import type { ToolEnvelope } from '../provenance';
import { stripReadMarkers } from '../read-markers';
import { aboutLine } from './about';
import { isWhyQuestion, turnEffortFor, withoutTurnEffort, withTurnEffort, type TurnEffort } from './effort';
import { codeOutputsOf, defaultGroundingCheck, type GroundingCheck } from './grounding';
import { runModelLoop, toolResultsMessage, type LoopState, type LoopStop, type PendingDecision } from './loop';
import { holdTurn, type Stoppable } from './running';
import { emptyUsage, fallbackModelOf, profileFor, turnCostUsd, TURN_DEADLINE_MS, type ChatFeatures, type FeatureGroup, type ModelClient, type ModelMessage, type ModelProfile, type SystemPrompt, type ToolResultBlock, type UsageTotals } from './model';
import { applyChatEvent, CARD_REVISION_PART, CHAT_STREAM_CONTENT_TYPE, encodeChatEvent, eventsForStoredParts, receiptPart, textOfParts, TURN_INCOMPLETE_PART, TURN_LEFT_OUT_PART, TURN_MEASURE_PART, TURN_WORDS_FROM_PART, TURN_META_PART, TURN_STOPPED_NOTE, turnLeftOutOf, turnWordsFrom, turnMeasureOf, turnMetaOf, type ChatCardRevision, type ChatErrorAction, type ChatErrorKind, type ChatEvent, type ChatScreenEcho, type ChatTurnMeasure, type ChatTurnMeta, type ChatTurnStatus, type ChatUIMessage, type ChatUIPart, type WireDataPart } from './protocol';
import { suggestFor } from './suggestions';
import { buildHistory, collectReads, findOpenDecision, leftOutNow, replayable, saveCardState, saveResumeToLedger, saveTurn, type LoadedConversation, type OpenDecision } from './store';
import { lastRowNumberOf, lastSeqOf, workOf } from './steps';
import { declineTask, reviseTask, settleAbandonedTask, startConfirm, startConfirmAll, type DecisionOutcome, type TaskDeps } from './tasks';
import { TITLE_ROW_ID } from './titles';
import type { ChatTool, TaskTool, ToolContext } from './tool';

/**
 * `revision` (a decision or an edit): the revision of the card the coach was looking at, as its `proposal` part carries it.
 * `revise`: the coach changed fields on a waiting card; no model is called.
 */
export type TurnInput =
  /** `about`: the thing in an earlier answer the coach tapped, as the browser sent it. Resolved here against this conversation's reads. */
  /** `chip`: the question is a follow-up chip the coach tapped under the last answer (its position), for measurement only. */
  | { kind: 'message'; text: string; about?: unknown; chip?: number }
  | { kind: 'decision'; key: string; approved: boolean; revision?: number }
  | { kind: 'revise'; key: string; edits: Record<string, unknown>; revision?: number }
  /** "Approve all": confirm these waiting cards of one turn, in the order they were proposed (not the order listed here). */
  | { kind: 'approve_all'; cards: Array<{ key: string; revision?: number }> };

export interface TurnSummary {
  status: ChatTurnStatus;
  /** How the loop stopped; `none` when no model call was made (a decision that left another card waiting, or a refused request). */
  stop: LoopStop['kind'] | 'none';
  /** The stored assistant row, when one was written. */
  messageId: string | null;
  usage: UsageTotals;
  text: string;
  grounded: boolean;
  unmatched: string[];
  /** Milliseconds to the first word the coach could read. Null when the turn had no words. */
  firstTextMs: number | null;
  totalMs: number;
  /** Keys of the cards this request proposed. */
  proposalKeys: string[];
  error: unknown;
  /** The API's category when the model declined (`cyber`, `bio`, `frontier_llm`, `general_harms`), for the log. */
  refusalCategory: string | null;
  /** True when the API rejected a request and the turn went on without one or more feature groups. */
  degraded: boolean;
  /** Those groups, in the order they were given up (`engine/model.ts`, `FEATURE_GROUPS`). Empty on a turn that ran as configured. */
  featuresDropped: FeatureGroup[];
  /** The substitute model that answered when a refusal fallback did; null otherwise. */
  fallbackModel: string | null;
  /** How the turn went, as it was stored with it (`data-turn-measure`): null only where the turn crashed before it was stamped. */
  measure: ChatTurnMeasure | null;
  /**
   * The per-message effort this turn's question carried and the API took (`engine/effort.ts`): the raised level on a why
   * question, the profile's own on the turn after one, null on every other turn (and on one that had to give the group up).
   */
  turnEffort: TurnEffort | null;
}

export interface TurnDeps {
  /** Called once, inside the stream, so a missing key is a sentence on the coach's screen and not a 500. */
  model: () => ModelClient;
  tools: readonly ChatTool[];
  system: SystemPrompt;
  /** Everything a tool is given except the conversation's reads and the abort signal, which the turn supplies. */
  toolContext: Omit<ToolContext, 'reads' | 'signal'>;
  /** Null where tasks are not offered (the player's Ask). */
  tasks: TaskDeps | null;
  maxSteps: number;
  /** The model the surface runs on and its settings. Left out, a coach surface's. */
  profile?: ModelProfile;
  /** What requests are sent with. Left out, the profile's own. */
  features?: ChatFeatures;
  /**
   * What the app tells the model about THIS turn: today's date, the screen the chat was opened from, and on a
   * conversation's first turn the coach's standing notes. It opens the user's message as a block of its own, inside
   * `<app_note>`, and is stored with the turn, because nothing that changes during a conversation's life may sit in the
   * system prompt (a thinking block is only valid while everything before it is unchanged). Until 21 Dec 2026 it was a
   * `role: 'system'` message after the question; Anthropic's guide for Sonnet 5.6 says a system message there can make the
   * answer to a plain question wrong, and to put such text before the question in the user's message.
   */
  turnNote?: string | null;
  /** The screen the request's `screen` resolved to, echoed on `message_start` for the context chip. Words for people, never an id. */
  screen?: ChatScreenEcho | null;
  /**
   * The request's own signal, for a turn nobody could come back to (a player's: it is not stored), which ends with its browser. Left
   * undefined for a stored turn: that one is finished whoever is listening, and only Stop ends it (`stoppable`).
   */
  requestSignal: AbortSignal | undefined;
  /** Whose turn it is and when their request came in, so their Stop can find it (`engine/running.ts`). Left out, nothing can. */
  stoppable?: Stoppable;
  /** Null: nothing is stored and nothing is replayed (a player's turn until player conversations exist). */
  store: { loaded: LoadedConversation; coachId: string } | null;
  clientTurnId: string;
  describeError: (error: unknown) => { message: string; action: ChatErrorAction; kind?: ChatErrorKind };
  checkGrounding?: GroundingCheck;
  /**
   * What was said before in a chat that is not stored (`earlier-words.ts`): the browser's own copy, so it stands in the person's
   * message as text they sent, apart from the app's note, and backs no figure. Left out where the server has the thread.
   */
  earlier?: string | null;
  /** Parts to send before anything else (the player's allowance). Not stored. */
  preface?: WireDataPart[];
  /** Bookkeeping after the turn is stored: cost, logs. Its failure never costs the coach the answer. */
  onFinished: (summary: TurnSummary) => void | Promise<void>;
  /**
   * The call that asked for what to ask next was made (`engine/suggestions.ts`): what it cost, how many suggestions passed
   * the checks, and whether the call itself failed. Called only when a call was made. Its failure costs nothing.
   */
  onSuggested?: (result: { usage: UsageTotals; kept: number; failed: boolean }) => void | Promise<void>;
}

/** How long the call for what to ask next may take before it is given up: it holds the response open, never the answer. */
export const SUGGESTIONS_TIMEOUT_MS = 8_000;

const REFUSAL_NOTE = 'I can’t help with that one. Try asking it another way, or ask me about your team, your players or your schedule.';
const TRUNCATED_NOTE = 'That answer ran too long to finish. Ask for a smaller piece of it.';
/** What the model is told after the words of an answer the coach stopped. */
const STOPPED_APP_NOTE = 'The person pressed Stop here, so your answer above was cut off and they saw no more of it.';
/** What the model is told when earlier turns were not sent again (`replayable`). It says that something is missing, never who it was about. */
const LEFT_OUT_TURNS_NOTE = 'Earlier messages in this chat are left out here, because a choice about what CoachHelm’s AI may use has changed since. The coach still sees them. If this message leans on one of them, say you can’t see it any more and read what you need again or ask; never guess what was said.';
const CARD_GONE_NOTE = 'This card can no longer be confirmed. Ask CoachHelm to prepare it again.';
const CARD_RETRY_NOTE = 'That could not be confirmed just now. Try again, or ask CoachHelm to prepare it again.';
const NOT_SAVED_NOTE = 'That answer could not be saved, so it may be gone after a reload. Please ask again.';

/** The app's note as it opens the user's message. The instructions name the tag (`instructions.ts`). */
export const appNote = (note: string): string => `<app_note>\n${note}\n</app_note>`;

/** The words of a turn as stored and checked: the read markers are the thread's, not prose (the "3" in `[e3]` is not a figure). */
const wordsOf = (parts: readonly ChatUIPart[]): string => stripReadMarkers(textOfParts(parts)).trim();


const proposalKeysOf = (parts: readonly ChatUIPart[]): string[] =>
  parts.flatMap((p) => (p.type === 'data-action-proposal' && typeof (p.data as { idempotency_key?: unknown } | undefined)?.idempotency_key === 'string' ? [(p.data as { idempotency_key: string }).idempotency_key] : []));

/** The streamed response for one request. The caller has already authenticated, gated and (for a new message) stored the user's row. */
export function chatTurnResponse(rawDeps: TurnDeps, input: TurnInput, headers: Record<string, string> = {}): Response {
  // `onFinished` settles the turn's claim on the budget, so it runs exactly once, whichever path ends the turn (an answer, a stop, a
  // refusal, or a crash that never reached the normal ending), and a crash still reports the usage counted so far (audit review 2026-12-02).
  let finishedAt: number | null = null;
  const tally: { usage: UsageTotals | null } = { usage: null };
  const startedAt = Date.now();
  const deps: TurnDeps = {
    ...rawDeps,
    onFinished: async (summary) => {
      if (finishedAt !== null) return;
      finishedAt = Date.now();
      await rawDeps.onFinished(summary);
    },
  };
  const abort = new AbortController();
  const stop = () => abort.abort();
  if (deps.requestSignal?.aborted) stop();
  else deps.requestSignal?.addEventListener('abort', stop, { once: true });
  const letGo = deps.stoppable ? holdTurn({ ...deps.stoppable, clientTurnId: deps.clientTurnId }, { conversationId: deps.toolContext.conversationId, stop }) : () => undefined;

  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const send = (event: ChatEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(encodeChatEvent(event)));
        } catch {
          open = false;
        }
      };
      const turn = runTurn(deps, input, abort.signal, send, tally);
      // The turn is seen through even if the browser goes away, an answer half written and a confirmed action inside its Undo window
      // alike: the platform keeps the function alive until the turn has finished.
      deps.tasks?.defer(() => turn.catch(() => undefined));
      void turn
        .catch((err) => {
          // Nothing below should throw; if it does the coach still gets a sentence and a closed stream.
          void logServerError(`chat/stream: turn crashed: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'v3.chat.stream.turn' });
          // The coach's sentence is best effort: the accounting below runs even if wording the error is what failed.
          try {
            send({ type: 'error', kind: 'model', ...deps.describeError(err) });
            send({ type: 'done', status: 'failed' });
          } catch {
            send({ type: 'done', status: 'failed' });
          }
          // The normal ending never ran: the turn is closed here with what it had spent, so its claim is settled and the spend is counted.
          const usage = tally.usage ?? emptyUsage();
          return Promise.resolve(
            deps.onFinished({
              status: 'failed',
              stop: 'error',
              messageId: null,
              usage,
              text: '',
              grounded: false,
              unmatched: [],
              firstTextMs: null,
              totalMs: Date.now() - startedAt,
              proposalKeys: [],
              error: err,
              refusalCategory: null,
              degraded: false,
              featuresDropped: [],
              fallbackModel: fallbackModelOf(usage),
              measure: null,
              turnEffort: null,
            }),
          ).catch(() => undefined);
        })
        .finally(() => {
          deps.requestSignal?.removeEventListener('abort', stop);
          letGo();
          open = false;
          try {
            controller.close();
          } catch {
            // Already closed by the browser going away.
          }
        });
    },
    cancel() {
      // The browser has gone. A stored turn goes on without it and is there when the coach comes back; one that is not stored would be
      // paid for and lost, so it ends here.
      if (!deps.store) stop();
    },
  });

  return new Response(body, {
    headers: { 'content-type': CHAT_STREAM_CONTENT_TYPE, 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', ...headers },
  });
}

async function runTurn(deps: TurnDeps, input: TurnInput, signal: AbortSignal, send: (event: ChatEvent) => void, tally: { usage: UsageTotals | null }): Promise<void> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const sb = deps.toolContext.sb;
  const conversationId = deps.toolContext.conversationId;
  const loaded: LoadedConversation = deps.store?.loaded ?? { mode: 'legacy', rows: [] };
  const coachId = deps.store?.coachId ?? '';
  const toolContext: Omit<ToolContext, 'reads'> = { ...deps.toolContext, signal };
  const usage = emptyUsage();
  tally.usage = usage;
  let firstTextMs: number | null = null;
  let ui: ChatUIMessage = { id: crypto.randomUUID(), role: 'assistant', parts: [] };
  const emit = (event: ChatEvent) => {
    if (event.type === 'text_delta' && firstTextMs === null) firstTextMs = Date.now() - started;
    // A thinking title is the state of the wait: it goes to the screen and is no part of the turn that is stored.
    if (event.type !== 'note' || event.id !== TITLE_ROW_ID) ui = applyChatEvent(ui, event);
    send(event);
  };

  let messageId: string | null = null;
  let refusalCategory: string | null = null;
  const finish = async (status: ChatTurnStatus, stop: TurnSummary['stop'], error: unknown, grounding: { grounded: boolean; unmatched: string[] }, before: readonly ChatUIPart[]) => {
    // `features_dropped`: the request features this turn had to give up to be accepted. Names only, never the API's words.
    const gaveUp = state.dropped.map((d) => d.group);
    send({ type: 'usage', input_tokens: usage.input + usage.cacheRead + usage.cacheWrite, output_tokens: usage.output, cache_read_input_tokens: usage.cacheRead, cache_creation_input_tokens: usage.cacheWrite, ...(gaveUp.length > 0 ? { features_dropped: gaveUp } : {}) });
    // The turn's work, beside its whole duration: how many steps, and for how long at least one of them was running.
    const work = workOf(ui.parts);
    send({ type: 'done', status, duration_ms: Date.now() - started, ...(work.steps > 0 ? { work } : {}) });
    const earlier = new Set(proposalKeysOf(before));
    try {
      await deps.onFinished({
        status,
        stop,
        messageId,
        usage,
        text: restoreProspects(wordsOf(ui.parts), prospectNames(reads.values())),
        ...grounding,
        firstTextMs,
        totalMs: Date.now() - started,
        proposalKeys: proposalKeysOf(ui.parts).filter((k) => !earlier.has(k)),
        error,
        refusalCategory,
        degraded: state.dropped.length > 0,
        featuresDropped: state.dropped.map((d) => d.group),
        fallbackModel: fallbackModelOf(usage),
        measure: measured ?? measureNow(stop),
        turnEffort: effortStored && !effortDropped() ? sentEffort : null,
      });
    } catch {
      // Accounting never fails a turn.
    }
  };
  const fail = (message: string, action: ChatErrorAction, kind: ChatErrorKind) => send({ type: 'error', message, action, kind });

  /**
   * What to ask next. Runs AFTER `done` has gone out, on a turn that completed with an answer: the coach is never kept waiting
   * for it and can already ask something else (which ends this). One small call; what comes back is checked against the caller's
   * own tools and the things the assistant never does (`engine/suggestions.ts`); what passes is sent as the one event that may
   * follow `done` and stored with the turn. Whatever goes wrong here, the turn has already ended well.
   */
  const suggest = async (question: string): Promise<void> => {
    if (!state.features.suggestions || signal.aborted) return;
    const answer = wordsOf(ui.parts);
    if (!question.trim() || !answer) return;
    let model: ModelClient;
    try {
      model = deps.model();
    } catch {
      return;
    }
    const within = AbortSignal.any([signal, AbortSignal.timeout(SUGGESTIONS_TIMEOUT_MS)]);
    const asked = await suggestFor(model, within, { question: hideProspects(question, prospectNames(reads.values())), answer, tools: deps.tools, surface: deps.toolContext.surface });
    if (asked.usage.calls.length > 0) {
      try {
        await deps.onSuggested?.({ usage: asked.usage, kept: asked.suggestions.length, failed: asked.failed });
      } catch {
        // Accounting never fails a turn.
      }
    }
    // The coach has moved on (asked something else, or left): these belong to an answer that is no longer the last.
    if (asked.suggestions.length === 0 || signal.aborted) return;
    const event: ChatEvent = { type: 'suggestions', items: asked.suggestions };
    ui = applyChatEvent(ui, event);
    send(event);
    const row = rowId ?? messageId;
    if (!deps.store || !row) return;
    // Only the drawn parts change: the model's own record of the turn never holds a suggestion.
    await saveCardState(sb, loaded.mode, row, ui.parts, { stillWaiting: true }).catch((err) => {
      void logServerError(`chat/stream: suggestions not stored: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'v3.chat.stream.persist', handled: true }, 'warning');
    });
  };

  // Facts about the turn that are not the answer, kept as one part so they are stored with it and restored with it. Written again
  // (in place) each time the turn is stored: `earlier` is what requests before this one already spent on the same turn.
  const readNames = new Set(deps.tools.filter((t) => t.kind === 'read').map((t) => t.name));
  let earlier: ChatTurnMeta | null = null;
  let refused = false;
  // How the turn went, for the usage report: what earlier requests of the same turn measured (a Confirm continues a turn), which try
  // of the question this is, and the chip it came from. Kept with the row and never sent to the browser (`TURN_MEASURE_PART`).
  let earlierMeasure: ChatTurnMeasure | null = null;
  let attempt = 1;
  let priorAttemptsCost = 0;
  const chip = input.kind === 'message' ? input.chip : undefined;
  let measured: ChatTurnMeasure | null = null;
  const sixPlaces = (usd: number) => Math.round(usd * 1e6) / 1e6;
  const measureNow = (stop: string): ChatTurnMeasure => {
    const e = earlierMeasure;
    const from = chip ?? e?.chip;
    return {
      v: 1,
      surface: String(deps.toolContext.surface),
      attempt: e?.attempt ?? attempt,
      requests: (e?.requests ?? 0) + 1,
      ...(from === undefined ? {} : { chip: from }),
      stop,
      api_stop: state.apiStop ?? e?.api_stop ?? null,
      cost_usd: sixPlaces((e?.cost_usd ?? 0) + turnCostUsd(usage)),
      ...(e?.prior_attempts_cost_usd || priorAttemptsCost ? { prior_attempts_cost_usd: sixPlaces(e?.prior_attempts_cost_usd ?? priorAttemptsCost) } : {}),
      input_tokens: (e?.input_tokens ?? 0) + usage.input,
      output_tokens: (e?.output_tokens ?? 0) + usage.output,
      cache_read_tokens: (e?.cache_read_tokens ?? 0) + usage.cacheRead,
      cache_write_tokens: (e?.cache_write_tokens ?? 0) + usage.cacheWrite,
      calls: (e?.calls ?? 0) + usage.calls.length,
      first_text_ms: e?.first_text_ms ?? firstTextMs,
      total_ms: (e?.total_ms ?? 0) + (Date.now() - started),
      steps: Math.max(state.steps, e?.steps ?? 0),
      features_dropped: [...new Set([...(e?.features_dropped ?? []), ...state.dropped.map((d) => d.group)])],
      fallback_model: fallbackModelOf(usage) ?? e?.fallback_model ?? null,
      refusal_category: refusalCategory ?? e?.refusal_category ?? null,
      tools: [...(e?.tools ?? []), ...(state.toolOutcomes ?? [])],
    };
  };
  /** The row's `cost_usd`: every attempt of the question so far, this one included. Nothing before the turn is stamped. */
  const costOf = (): { cost_usd?: number } => (measured ? { cost_usd: sixPlaces(measured.cost_usd + (measured.prior_attempts_cost_usd ?? 0)) } : {});
  const stamp = (stop: string) => {
    // Folded into the stored parts and not sent: the browser never holds it.
    measured = measureNow(stop);
    ui = applyChatEvent(ui, { type: 'part', part: { type: TURN_MEASURE_PART, id: 'turn-measure', data: measured } });
    // Who this turn sent nothing about. A turn carried on by a Confirm keeps only those left out of every request that worked on it.
    const ids = leftOutBefore ? leftOutBefore.filter((id) => leftOut?.includes(id)) : (leftOut ?? []);
    if (ids.length > 0 || leftOutBefore?.length) ui = applyChatEvent(ui, { type: 'part', part: { type: TURN_LEFT_OUT_PART, id: 'turn-left-out', data: { ids } } });
    // Whose messages it read, every request's together. One that read a thread before this was kept still can't say, so it isn't made to.
    const words = [...new Set([...(wordsBefore ?? []), ...(state.wordsFrom ?? [])])];
    if (wordsBefore !== null && (state.wordsFrom || words.length > 0)) ui = applyChatEvent(ui, { type: 'part', part: { type: TURN_WORDS_FROM_PART, id: 'turn-words-from', data: { ids: words } } });
    const finished = (p: ChatUIPart) => ['done', 'failed'].includes(String((p.data as { state?: unknown } | undefined)?.state));
    const reads = ui.parts.filter((p) => p.type === 'data-progress' && readNames.has(String((p.data as { tool?: unknown } | undefined)?.tool)) && finished(p)).length;
    // The steps are the turn's own rows, earlier requests' included, so these two need no adding up.
    const work = workOf(ui.parts);
    const meta: ChatTurnMeta = { started_at: earlier?.started_at ?? startedAt, duration_ms: (earlier?.duration_ms ?? 0) + (Date.now() - started), reads, ...(work.steps > 0 ? work : {}), ...(refused || earlier?.declined ? { declined: true as const } : {}), ...(effortDropped() || earlier?.turn_effort_dropped ? { turn_effort_dropped: true as const } : {}) };
    emit({ type: 'part', part: { type: TURN_META_PART, id: 'turn-meta', data: meta } });
  };

  const open = deps.store ? await findOpenDecision(sb, loaded, coachId).catch(() => null) : null;
  // What a player who has said no may not be sent about: a turn that holds it is not sent again, and its reads can't be cited or tapped.
  // The numbering still counts them, so a new read never takes the name of one on the coach's screen.
  const leftOut = leftOutNow(deps.toolContext.who, loaded);
  const shown = replayable(loaded, leftOut);
  const { reads: storedReads, nextRef } = collectReads(loaded);
  const reads = shown === loaded ? storedReads : collectReads(shown).reads;
  /** A continued turn's own list, from the requests before this one. Null for a new turn. */
  let leftOutBefore: string[] | null = null;
  /** Whose messages the requests before this one read. Null when one of them read a thread and did not say. */
  let wordsBefore: string[] | null = [];
  const profile = deps.profile ?? profileFor('ask');
  // Once the API has refused a per-message effort in this conversation, no later turn sends one (nor replays the stored ones):
  // the refused request is paid once. What is stored is not changed.
  const effortRefused = loaded.rows.some((r) => turnMetaOf(r.ui_parts ?? [])?.turn_effort_dropped);
  const configured = deps.features ?? profile.features;
  const state: LoopState = { messages: [], appended: [], steps: 0, usage, reads, nextRef, nextProgress: 0, profile, features: effortRefused && configured.turnEffort ? { ...configured, turnEffort: false } : configured, dropped: [], container: null };
  /** The assistant row this request writes: the waiting turn (a decision), or a failed attempt a retry replaces. */
  let rowId: string | undefined;
  /** The per-message effort a new question carried (`engine/effort.ts`), and whether the API made the turn give it up. */
  let sentEffort: TurnEffort | null = null;
  /** Whether the turn was stored with its messages, the effort among them: the ledger names an effort only for such a turn. */
  let effortStored = false;
  const effortDropped = () => state.dropped.some((d) => d.group === 'turn_effort');

  const proposalPart = (key: string, proposal: unknown): WireDataPart => ({ type: 'data-action-proposal', id: `proposal-${key}`, data: proposal });
  const revisionPart = (data: ChatCardRevision): WireDataPart => ({ type: CARD_REVISION_PART, id: `revision-${data.key}`, data });

  // ── An edit to a waiting card ───────────────────────────────────────────────────────────────────────────────────
  // No model is called and nothing is written to the domain: the task plans again and the stored plan is replaced. The response is
  // the card as it now stands and whether the edit was made.
  if (input.kind === 'revise') {
    const key = input.key;
    const task = open?.pending?.tasks.find((t) => t.key === key);
    const holder = task && open ? open.row : [...loaded.rows].reverse().find((r) => r.role === 'assistant' && (r.ui_parts ?? []).some((p) => p.type === 'data-action-proposal' && p.id === `proposal-${key}`));
    send({ type: 'message_start', conversation_id: conversationId, message_id: holder?.id ?? crypto.randomUUID(), resumed: true });
    const shown = holder?.ui_parts?.find((p) => p.type === 'data-action-proposal' && p.id === `proposal-${key}`);
    if (!deps.tasks || !open || !task) {
      // The card is not waiting (answered, withdrawn, or never there): it is shown as stored and nothing is touched.
      if (shown) send({ type: 'proposal', part: proposalPart(key, shown.data) });
      const card = holder?.ui_parts?.find((p) => p.type.startsWith('tool-') && (p as { approval?: { id?: unknown } }).approval?.id === key) as { approval?: { approved?: unknown } } | undefined;
      // Drawn as waiting, but its turn could not be found this time (a read that failed for a moment): say so, and leave it waiting.
      const unread = Boolean(shown && card && typeof card.approval?.approved !== 'boolean');
      const verdict: ChatCardRevision = unread
        ? { key, accepted: false, kind: 'invalid', reason: 'That change could not be made just now. The card is as it was.' }
        : shown
          ? { key, accepted: false, kind: 'decided', reason: 'This card has already been answered, so it can no longer be changed.' }
          : { key, accepted: false, kind: 'gone', reason: 'This card can no longer be changed. Ask for it again.' };
      send({ type: 'part', part: revisionPart(verdict) });
      send({ type: 'done', status: unread ? 'awaiting_decision' : 'complete' });
      return;
    }
    const tool = deps.tools.find((t): t is TaskTool<unknown> => t.kind === 'task' && t.name === task.tool);
    const result = await reviseTask(deps.tasks, tool, { ...toolContext, reads: storedReads }, key, input.edits, input.revision);
    const current = result.proposal ?? shown?.data;
    if (result.ok) {
      // The stored card is replaced in place, and the turn goes on waiting. If this save fails the ledger still holds the new plan:
      // a reload then shows the old card, and its Confirm is answered with the new one (its revision no longer matches).
      const parts = applyChatEvent({ id: open.row.id, role: 'assistant', parts: open.row.ui_parts ?? [] }, { type: 'proposal', part: proposalPart(key, result.proposal) }).parts;
      await saveCardState(sb, loaded.mode, open.row.id, parts, { stillWaiting: true }).catch((err) => {
        void logServerError(`chat/stream: revised card not stored: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'v3.chat.stream.persist' }, 'warning');
      });
    }
    if (current) send({ type: 'proposal', part: proposalPart(key, current) });
    send({ type: 'part', part: revisionPart(result.ok ? { key, accepted: true } : { key, accepted: false, kind: result.kind, reason: result.reason }) });
    // A card that turned out to be answered already is not waiting; every other outcome leaves it waiting.
    send({ type: 'done', status: !result.ok && (result.kind === 'decided' || result.kind === 'gone') ? 'complete' : 'awaiting_decision' });
    return;
  }

  // ── A decision on a waiting card, or on several at once ─────────────────────────────────────────────────────────
  if (input.kind === 'decision' || input.kind === 'approve_all') {
    const wantedKeys = input.kind === 'decision' ? [input.key] : input.cards.map((c) => c.key);
    // In the order proposed, whatever order the request lists them in.
    const wanted = open?.pending?.tasks.filter((t) => wantedKeys.includes(t.key)) ?? [];
    const task = wanted[0];
    if (!deps.tasks || !open || !open.pending || !task) {
      // Nothing listed is waiting any more: each card is answered with what is stored for it, and nothing is changed.
      if (input.kind === 'decision') await answerStaleDecision(deps, loaded, open, input.key, send);
      else await answerStaleBatch(deps, loaded, wantedKeys, send);
      return;
    }
    const pending: PendingDecision = open.pending;
    rowId = open.row.id;
    messageId = open.row.id;
    const before = open.row.ui_parts ?? [];
    ui = { id: open.row.id, role: 'assistant', parts: before };
    earlier = turnMetaOf(before);
    earlierMeasure = turnMeasureOf(before);
    leftOutBefore = turnLeftOutOf(before);
    wordsBefore = turnWordsFrom(before);
    // This request's steps are numbered on from the turn's stored ones, and never take a stored step's id (which would replace it).
    state.seq = lastSeqOf(before);
    state.nextProgress = lastRowNumberOf(before);
    send({ type: 'message_start', conversation_id: conversationId, message_id: ui.id, resumed: true, started_at: startedAt });

    const toolFor = (name: string) => deps.tools.find((t): t is TaskTool<unknown> => t.kind === 'task' && t.name === name);
    const tool = toolFor(task.tool);
    // The card is written from its stored plan and no model sees this, so it has every read it was planned from.
    const ctx: ToolContext = { ...toolContext, reads: storedReads };
    // Whatever happens to the closing words, a turn whose card the coach has answered is stored as complete.
    const store = async (appended: ModelMessage[], stillPending: PendingDecision | null, stop: string) => {
      stamp(stop);
      if (!deps.store) return;
      try {
        const saved = await saveTurn(sb, loaded.mode, { id: rowId, conversation_id: conversationId, client_turn_id: open.row.client_turn_id, content: wordsOf(ui.parts), status: 'complete', ui_parts: ui.parts, model_messages: appended, pending: stillPending, ...costOf() });
        if (saved.mode === 'legacy' && stillPending) await saveResumeToLedger(sb, coachId, { appended, pending: stillPending });
      } catch (err) {
        void logServerError(`chat/stream: decision not stored: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'v3.chat.stream.persist' });
      }
    };

    // What this request settled: each card's tool call gets its result. A card left waiting (or reopened) is not among them.
    const settled: Array<{ key: string; tool_use_id: string; outcome: DecisionOutcome }> = [];
    if (input.kind === 'approve_all') {
      const seen = new Map(input.cards.map((c) => [c.key, c.revision]));
      const batch = await startConfirmAll(deps.tasks, ctx, wanted.map((t) => ({ key: t.key, tool: toolFor(t.tool), seen: seen.get(t.key) })));
      if (batch.kind === 'changed') {
        // A card in the batch is not the one on the coach's screen. Nothing at all is confirmed.
        for (const card of batch.cards) {
          send({ type: 'proposal', part: proposalPart(card.key, card.proposal) });
          send({ type: 'part', part: revisionPart({ key: card.key, accepted: false, kind: 'changed', reason: 'This card was changed somewhere else. This is how it stands now. Nothing was confirmed.' }) });
        }
        send({ type: 'done', status: 'awaiting_decision' });
        return;
      }
      // At once, in the order proposed: each card that is going ahead says so, and a held one shows the shared Undo time.
      for (const card of batch.cards) {
        if (card.state === 'skipped') continue;
        emit({ type: 'decision', key: card.key, approved: true });
        if (card.state === 'held') emit({ type: 'receipt', part: receiptPart(card.key, card.receipt) });
      }
      if (batch.cards.some((c) => c.state === 'held' || c.state === 'queued')) await store(open.appended, pending, 'awaiting_decision');
      // The open request waits the window out and writes them in order. It does not stop if the browser goes away.
      for (const end of await batch.finish()) {
        if ('reopened' in end) {
          emit({ type: 'decision_reopened', key: end.key, reason: 'batch_stopped' });
          continue;
        }
        if (end.outcome.receipt) emit({ type: 'receipt', part: receiptPart(end.key, end.outcome.receipt) });
        const done = wanted.find((t) => t.key === end.key);
        if (done) settled.push({ key: end.key, tool_use_id: done.tool_use_id, outcome: end.outcome });
      }
    } else {
      let outcome: DecisionOutcome;
      if (!input.approved) {
        outcome = await declineTask(deps.tasks, ctx, task.key, 'declined');
        emit({ type: 'decision', key: task.key, approved: false });
      } else {
        const started = await startConfirm(deps.tasks, tool, ctx, task.key, input.revision);
        if (started.kind === 'changed') {
          // The card on the coach's screen is not the stored one (it was edited in another tab). Nothing is confirmed: they are shown
          // the card as it stands and can confirm that.
          send({ type: 'proposal', part: proposalPart(task.key, started.proposal) });
          send({ type: 'part', part: revisionPart({ key: task.key, accepted: false, kind: 'changed', reason: 'This card was changed somewhere else. This is how it stands now. Nothing was confirmed.' }) });
          send({ type: 'done', status: 'awaiting_decision' });
          return;
        }
        if (started.kind === 'in_flight') {
          // The request that confirmed first is still inside the Undo window (or writing). It owns the card, the model's closing words
          // and the stored row: this one shows what is stored and changes nothing, so the two can never write over each other.
          send({ type: 'decision', key: task.key, approved: true });
          const shown = before.find((p) => p.type === 'data-action-receipt' && p.id === `receipt-${task.key}`);
          if (shown) send({ type: 'receipt', part: receiptPart(task.key, shown.data) });
          send({ type: 'done', status: 'complete' });
          return;
        }
        emit({ type: 'decision', key: task.key, approved: true });
        if (started.kind === 'held') {
          // The coach sees "held, Undo until ..." at once, and it is stored at once: a reload during the window shows the same card.
          emit({ type: 'receipt', part: receiptPart(task.key, started.receipt) });
          await store(open.appended, pending, 'awaiting_decision');
          // The open request waits the window out and writes. It does not stop waiting if the browser goes away.
          outcome = await started.finish();
        } else {
          outcome = started.outcome;
        }
      }
      if (outcome.receipt) emit({ type: 'receipt', part: receiptPart(task.key, outcome.receipt) });
      settled.push({ key: task.key, tool_use_id: task.tool_use_id, outcome });
    }

    const next: PendingDecision = {
      ...pending,
      results: { ...pending.results, ...Object.fromEntries(settled.map((s) => [s.tool_use_id, { content: s.outcome.result, ...(s.outcome.isError ? { is_error: true } : {}) }])) },
      tasks: pending.tasks.filter((t) => !settled.some((s) => s.key === t.key)),
    };

    if (next.tasks.length > 0) {
      await store(open.appended, next, 'awaiting_decision');
      await finish('awaiting_decision', 'none', null, { grounded: true, unmatched: [] }, before);
      return;
    }

    const answer = toolResultsMessage(next);
    if (!shown.rows.includes(open.row)) {
      // The turn that asked holds what a player has since said no to. The card is settled and says so itself; the model is not asked
      // for closing words, because it would be sent that turn.
      await store([...open.appended, answer], null, 'none');
      await finish('complete', 'none', null, { grounded: true, unmatched: [] }, before);
      return;
    }
    state.messages = [...buildHistory(shown, { before: open.row, who: deps.toolContext.who }), ...open.appended, answer];
    state.appended = [...open.appended, answer];
    state.steps = pending.steps;
    state.container = pending.container ?? null;
    const stop = await runLoop(deps, toolContext, state, emit, signal);
    if (stop.kind === 'awaiting_decision') {
      await store(state.appended, stop.pending, stop.kind);
      await finish('awaiting_decision', stop.kind, null, { grounded: true, unmatched: [] }, before);
      return;
    }
    if (stop.kind === 'refusal') refusalCategory = stop.category;
    await store(state.appended, null, stop.kind);
    const error = stop.kind === 'error' ? stop.error : null;
    // The coach's own Stop is not a fault: the card is settled, and they did not want the words.
    if (stop.kind !== 'complete' && stop.kind !== 'aborted') {
      void logServerError(`chat/stream: closing words after a decision did not arrive (${stop.kind})`, { action: 'v3.chat.stream.decision_tail', handled: true }, 'warning');
    }
    await finish('complete', stop.kind, error, ground(deps, ui, reads, '', state.messages), before);
    // After the closing words of a turn whose cards are all answered: what to do next, from the question that began the turn.
    if (stop.kind === 'complete') await suggest(loaded.rows.find((r) => r.role === 'user' && r.client_turn_id !== null && r.client_turn_id === open.row.client_turn_id)?.content ?? '');
    return;
  }

  // ── A new message ───────────────────────────────────────────────────────────────────────────────────────────────
  const question = input.text;
  // A retry of a turn that failed replaces that attempt: its rows are not replayed and its assistant row is overwritten. The answer keeps
  // that row's id, and a first answer is stored under the id the browser is given now, so the message it holds names the stored row.
  const failedTry = loaded.rows.find((r) => r.role === 'assistant' && r.client_turn_id === deps.clientTurnId);
  rowId = failedTry?.id;
  if (failedTry) {
    const before = turnMeasureOf(failedTry.ui_parts);
    attempt = (before?.attempt ?? 1) + 1;
    priorAttemptsCost = (before?.prior_attempts_cost_usd ?? 0) + (before?.cost_usd ?? 0);
  }
  if (rowId) ui = { ...ui, id: rowId };
  // What the coach tapped, if anything: resolved against the reads this conversation has stored, and nothing else.
  const tapped = input.about === undefined ? undefined : aboutLine(reads, input.about);
  send({ type: 'message_start', conversation_id: conversationId, message_id: ui.id, resumed: false, started_at: startedAt, context: deps.screen ?? null, ...(tapped === undefined ? {} : { about: tapped?.about ?? null }) });
  for (const part of deps.preface ?? []) send({ type: 'part', part });

  // A card still waiting when the coach asks something else is a Cancel: the model is told so before the new question.
  const declined: ToolResultBlock[] = [];
  // The message before this one, if it holds cards: how each of them ended is sent again below.
  const lastRow = loaded.rows.filter((r) => r.role === 'assistant' && r.client_turn_id !== deps.clientTurnId).at(-1);
  let priorCards: { id: string; parts: readonly ChatUIPart[] } | null = lastRow ? { id: lastRow.id, parts: (lastRow.ui_parts ?? []) as ChatUIPart[] } : null;
  if (open && deps.tasks) {
    const ctx: ToolContext = { ...toolContext, reads };
    let cards: ChatUIMessage = { id: open.row.id, role: 'assistant', parts: open.row.ui_parts ?? [] };
    const results = { ...(open.pending?.results ?? {}) };
    const keys = [...new Set([...open.keys, ...(open.pending?.tasks.map((t) => t.key) ?? [])])];
    for (const key of keys) {
      const outcome = await settleAbandonedTask(deps.tasks, ctx, key);
      if (outcome.declined) {
        // Nobody pressed Cancel: the card was withdrawn because the coach asked something else. The browser is told which message
        // holds it, and the stored card says so too, so a reload draws "withdrawn" as a fact and not from its position.
        cards = applyChatEvent(cards, { type: 'decision', key, approved: false, reason: 'superseded' });
      } else if (outcome.receipt) cards = applyChatEvent(cards, { type: 'receipt', part: receiptPart(key, outcome.receipt) });
      const task = open.pending?.tasks.find((t) => t.key === key);
      if (task) results[task.tool_use_id] = { content: outcome.result, ...(outcome.isError ? { is_error: true } : {}) };
    }
    await saveCardState(sb, loaded.mode, open.row.id, cards.parts).catch((err) => {
      void logServerError(`chat/stream: declined card not stored: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'v3.chat.stream.persist' }, 'warning');
    });
    // Only where the asking tool call is itself in the replayed history does it need its results; a text replay has no call to answer.
    if (loaded.mode === 'columns' && open.pending && open.row.model_messages && shown.rows.includes(open.row)) {
      const answer = toolResultsMessage({ order: open.pending.order, results });
      declined.push(...(answer.content as ToolResultBlock[]));
    }
    priorCards = { id: open.row.id, parts: cards.parts };
  }
  // How the cards of the message before this one ended, addressed to that message. The browser usually knows. It does not when the
  // Confirm that settled a card lost its connection (the write went on without it), or when the card was withdrawn just now: these
  // few events bring that card up to date without a reload. They change nothing in a browser that already has them.
  if (priorCards) {
    for (const event of eventsForStoredParts(priorCards.parts)) {
      if (event.type === 'decision' || event.type === 'receipt') send({ ...event, message_id: priorCards.id });
    }
  }

  // The coach's words are their own text block, after the result of any card they left: never inside a tool_result.
  const words = { type: 'text' as const, text: input.text };
  // What a turn that fails leaves behind: the question, without a note that was only true of that moment.
  const bareQuestion: ModelMessage = { role: 'user', content: declined.length > 0 ? [...declined, words] : input.text };
  /**
   * What a turn that ended early leaves for the next question. One that failed leaves the question alone, as its half answer comes off
   * the coach's screen too. One the coach stopped leaves the words they were reading as well, so "and his lag putting?" still has a
   * "his". Only the words: the thinking and the tool calls of a turn cut short have no place in a later request.
   */
  const leftBehind = (stopped: boolean): ModelMessage[] => {
    const said = stopped ? wordsOf(ui.parts) : '';
    if (!said) return [bareQuestion];
    return [bareQuestion, { role: 'assistant', content: [{ type: 'text', text: said }] }, { role: 'user', content: [{ type: 'text', text: appNote(STOPPED_APP_NOTE) }] }];
  };
  // The turn being tried again is never replayed, so it is not something missing.
  const missing = loaded.rows.some((r) => r.client_turn_id !== deps.clientTurnId && !shown.rows.includes(r));
  const note = [deps.turnNote?.trim(), tapped?.line, missing ? LEFT_OUT_TURNS_NOTE : null].filter(Boolean).join('\n');
  const opening = [note ? appNote(note) : null, deps.earlier].flatMap((said) => (said ? [{ type: 'text' as const, text: said }] : []));
  const userMessage: ModelMessage = opening.length > 0 ? { role: 'user', content: [...declined, ...opening, words] } : bareQuestion;
  const history = buildHistory(shown, { withoutTurn: deps.clientTurnId, who: deps.toolContext.who });
  // A why question runs deeper for this turn only: the effort is an empty system message after the question, and the turn after one carries
  // the profile's own level back. Decided from the coach's words alone; stored with the turn and replayed as sent.
  sentEffort = turnEffortFor({ why: isWhyQuestion(input.text), profile, features: state.features, history });
  const asked: ModelMessage[] = withTurnEffort([userMessage], sentEffort);
  state.messages = [...history, ...asked];
  state.appended = [...asked];

  const stop = await runLoop(deps, toolContext, state, emit, signal);
  const appended = (): ModelMessage[] => (effortDropped() ? withoutTurnEffort(state.appended) : state.appended);

  const store = async (status: 'complete' | 'failed', note: string | null, pending: PendingDecision | null, kind?: ChatErrorKind): Promise<boolean> => {
    stamp(stop.kind);
    if (!deps.store) return true;
    const failed = status === 'failed';
    try {
      const saved = await saveTurn(sb, loaded.mode, {
        id: rowId,
        insertId: ui.id,
        conversation_id: conversationId,
        client_turn_id: deps.clientTurnId,
        content: failed ? '' : wordsOf(ui.parts),
        status,
        // `kind` lets a restored failed turn pick the same notice the live one showed. A turn the coach stopped has none.
        ui_parts: failed ? [...ui.parts, { type: TURN_INCOMPLETE_PART, id: 'turn-verdict', data: { note: note ?? TURN_STOPPED_NOTE, ...(kind ? { kind } : {}) } }] : ui.parts,
        // Nothing half-finished is ever replayed to the model. An effort message is left out too: one may only stand last or before an
        // assistant message, and the next thing stored will be another question.
        model_messages: failed ? leftBehind(stop.kind === 'aborted') : appended(),
        pending,
        ...costOf(),
      });
      messageId = saved.id;
      effortStored = !failed && saved.mode === 'columns';
      if (saved.mode === 'legacy' && pending) return await saveResumeToLedger(sb, coachId, { appended: appended(), pending });
      return true;
    } catch (err) {
      void logServerError(`chat/stream: turn not stored: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'v3.chat.stream.persist' });
      return false;
    }
  };

  if (stop.kind === 'complete') {
    const saved = await store('complete', null, null);
    if (!saved) fail(NOT_SAVED_NOTE, 'retry', 'lost');
    await finish('complete', stop.kind, null, ground(deps, ui, reads, question, state.messages), []);
    if (saved) await suggest(question);
    return;
  }
  if (stop.kind === 'awaiting_decision') {
    const saved = await store('complete', null, stop.pending);
    if (!saved) {
      // A card whose turn is not stored could only fail on Confirm: say so now and withdraw it.
      for (const task of stop.pending.tasks) {
        await declineTask(deps.tasks as TaskDeps, { ...toolContext, reads }, task.key, 'declined');
        emit({ type: 'decision', key: task.key, approved: false });
      }
      fail(CARD_GONE_NOTE, 'none', 'card_gone');
      await finish('failed', stop.kind, null, { grounded: true, unmatched: [] }, []);
      return;
    }
    await finish('awaiting_decision', stop.kind, null, { grounded: true, unmatched: [] }, []);
    return;
  }

  if (stop.kind === 'refusal') {
    // The model declined. That is an answer, not a fault: the coach is told so in a sentence they can act on, the turn is stored
    // complete, and the sentence stands in the stored conversation as the reply (there is no content of the model's to keep).
    refusalCategory = stop.category;
    refused = true;
    emit({ type: 'text_delta', delta: REFUSAL_NOTE });
    const reply: ModelMessage = { role: 'assistant', content: [{ type: 'text', text: REFUSAL_NOTE }] };
    state.messages.push(reply);
    state.appended.push(reply);
    const saved = await store('complete', null, null);
    if (!saved) fail(NOT_SAVED_NOTE, 'retry', 'lost');
    await finish('complete', stop.kind, null, { grounded: true, unmatched: [] }, []);
    return;
  }

  const described: { message: string; action: ChatErrorAction; kind?: ChatErrorKind } =
    stop.kind === 'truncated'
      ? { message: TRUNCATED_NOTE, action: 'none', kind: 'truncated' }
      : stop.kind === 'aborted'
        ? { message: TURN_STOPPED_NOTE, action: 'retry' }
        : deps.describeError(stop.error);
  await store('failed', described.message, null, stop.kind === 'aborted' ? undefined : (described.kind ?? 'model'));
  if (stop.kind !== 'aborted') fail(described.message, described.action, described.kind ?? 'model');
  await finish(stop.kind === 'aborted' ? 'stopped' : 'failed', stop.kind, stop.kind === 'error' ? stop.error : null, { grounded: false, unmatched: [] }, []);
}

async function runLoop(deps: TurnDeps, toolContext: Omit<ToolContext, 'reads'>, state: LoopState, emit: (event: ChatEvent) => void, signal: AbortSignal): Promise<LoopStop> {
  let model: ModelClient;
  try {
    model = deps.model();
  } catch (err) {
    return { kind: 'error', error: err };
  }
  // The turn has to end before the route's own cap does, so a stalled upstream is a clear, retryable message and not a cut stream.
  return runModelLoop({ model, system: deps.system, tools: deps.tools, toolContext, tasks: deps.tasks, maxSteps: deps.maxSteps, signal, deadlineAt: Date.now() + TURN_DEADLINE_MS, emit }, state);
}

/**
 * The figures-against-reads check, which only logs. It is given the conversation's reads, what the model's own code printed
 * (a figure worked out there from reads is one the conversation holds) and the question, whose numbers are the coach's own.
 */
function ground(deps: TurnDeps, ui: ChatUIMessage, reads: ReadonlyMap<string, ToolEnvelope>, question: string, messages: ReadonlyArray<{ role: string; content?: unknown }> = []): { grounded: boolean; unmatched: string[] } {
  try {
    return (deps.checkGrounding ?? defaultGroundingCheck)({ text: wordsOf(ui.parts), reads: [...reads.values(), ...codeOutputsOf(messages)], question });
  } catch {
    return { grounded: false, unmatched: [] };
  }
}

/**
 * A decision for a card that is not waiting. Either it was already answered (a double press, a retry after a lost
 * response): the stored answer is sent again and nothing runs twice. Or its turn cannot be continued: the coach is told
 * plainly and the card is withdrawn.
 */
/** "Approve all" over cards none of which is waiting any more: each is answered with what is stored for it. Nothing is changed. */
async function answerStaleBatch(deps: TurnDeps, loaded: LoadedConversation, keys: string[], send: (event: ChatEvent) => void): Promise<void> {
  const holds = (key: string) => (p: ChatUIPart) => p.type.startsWith('tool-') && (p as { approval?: { id?: unknown } }).approval?.id === key;
  const row = [...loaded.rows].reverse().find((r) => r.role === 'assistant' && keys.some((key) => (r.ui_parts ?? []).some(holds(key))));
  send({ type: 'message_start', conversation_id: deps.toolContext.conversationId, message_id: row?.id ?? crypto.randomUUID(), resumed: true });
  for (const event of eventsForStoredParts(row?.ui_parts ?? [])) {
    if ((event.type === 'decision' && keys.includes(event.key)) || (event.type === 'receipt' && keys.some((key) => event.part.id === `receipt-${key}`))) send(event);
  }
  send({ type: 'done', status: 'complete' });
}

async function answerStaleDecision(deps: TurnDeps, loaded: LoadedConversation, open: OpenDecision | null, key: string, send: (event: ChatEvent) => void): Promise<void> {
  const conversationId = deps.toolContext.conversationId;
  const row = [...loaded.rows].reverse().find((r) => r.role === 'assistant' && (r.ui_parts ?? []).some((p) => p.type.startsWith('tool-') && (p as { approval?: { id?: unknown } }).approval?.id === key));
  send({ type: 'message_start', conversation_id: conversationId, message_id: row?.id ?? crypto.randomUUID(), resumed: true });
  const card = row?.ui_parts?.find((p) => p.type.startsWith('tool-') && (p as { approval?: { id?: unknown } }).approval?.id === key) as { approval?: { approved?: boolean; reason?: unknown } } | undefined;
  if (row && typeof card?.approval?.approved === 'boolean') {
    send({ type: 'decision', key, approved: card.approval.approved, ...(card.approval.reason === 'superseded' && !card.approval.approved ? { reason: 'superseded' as const } : {}) });
    const receipt = row.ui_parts?.find((p) => p.type === 'data-action-receipt' && p.id === `receipt-${key}`);
    if (receipt) send({ type: 'receipt', part: receiptPart(key, receipt.data) });
    send({ type: 'done', status: 'complete' });
    return;
  }
  // Still drawn as waiting, but its turn could not be found this time. Nothing is changed: a read that failed for a moment must not
  // cancel the coach's card. They can press again, or ask something else (which declines it).
  if (row && open && open.row.id === row.id) {
    send({ type: 'error', message: CARD_RETRY_NOTE, action: 'retry', kind: 'card_retry' });
    send({ type: 'done', status: 'awaiting_decision' });
    return;
  }
  send({ type: 'decision', key, approved: false });
  send({ type: 'error', message: CARD_GONE_NOTE, action: 'none', kind: 'card_gone' });
  send({ type: 'done', status: 'complete' });
}
