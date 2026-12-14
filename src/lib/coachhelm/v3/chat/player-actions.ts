import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { logServerError } from '@/lib/server-error-logger';
import { readRun } from './action-runs';
import { playerHeldCommitFor } from './held-runner';
import { sweepHeld } from './undo-hold';
import { CARD_REVISION_PART, CHAT_STREAM_CONTENT_TYPE, encodeChatEvent, type ChatCardRevision, type ChatEvent, type WireDataPart } from './engine/protocol';
import { declineTask, reviseTask, startConfirm, startConfirmAll, type DecisionOutcome, type TaskDeps } from './engine/tasks';
import type { ChatTool, PlayerChatContext, ScreenLoaders, TaskTool, ToolContext } from './engine/tool';
import type { TurnInput } from './engine/turn';

/**
 * A player's answer to one of their own cards (owner, 11 Dec 2026: a player's Ask may act, behind their own Confirm).
 *
 * A coach's Confirm continues the stored turn: the model is told what happened and says so. A player's Ask stores no
 * conversation (`player-turn.ts`), so there is no turn to continue and no model is called. The Confirm runs exactly what a
 * coach's does (`engine/tasks.ts`): the ledger row, the player's own, must carry this server's seal for this player; it is
 * claimed so it runs once; it is held for the 8 second Undo window in this same open request; then the STORED plan is
 * committed through the app's own action. The receipt card is the record, streamed as the hold starts and again when it ends.
 * Cancel records the denial and writes nothing. Every key is read under the player's own session (row-level security), so
 * another player's or a coach's key is simply not there.
 */

export type PlayerDecision = Exclude<TurnInput, { kind: 'message' }>;

const receiptPart = (key: string, receipt: unknown): WireDataPart => ({ type: 'data-action-receipt', id: `receipt-${key}`, data: receipt });
const proposalPart = (key: string, proposal: unknown): WireDataPart => ({ type: 'data-action-proposal', id: `proposal-${key}`, data: proposal });
const revisionPart = (data: ChatCardRevision): WireDataPart => ({ type: CARD_REVISION_PART, id: `revision-${data.key}`, data });
const CHANGED = 'This card was changed somewhere else. This is how it stands now. Nothing was confirmed.';

export interface PlayerDecisionDeps {
  sb: SupabaseClient<Database>;
  who: PlayerChatContext;
  /** The player's task tools (`registry.ts`, `toolsFor('player', who)`). */
  tools: readonly ChatTool[];
  loaders: ScreenLoaders;
  /** Keeps the write alive after the response is sent (`after()`): the player's Confirm does not depend on the browser staying. */
  defer: (work: () => Promise<unknown>) => void;
}

/** The ledger deps of a player's own card: the row is theirs, and the seal is a player's. */
/**
 * Commits the player's own held cards whose Undo window has closed. A Confirm normally commits inside the request that held it (after the
 * response, in `after()`), so a player who closes the page inside the window still gets their reply; this finishes a card whose function
 * was cut off before that. It runs at the start of the player's next request because the app's writes read the player from the session.
 * Only the caller's own rows, on their team, are read: `sweepHeld` filters by player_id, and RLS allows nothing else.
 */
export function sweepPlayerHeld(sb: SupabaseClient<Database>, who: PlayerChatContext, toolsOf: () => readonly ChatTool[]): Promise<number | null> {
  // The tool list is built only when a due row is found: most requests find none.
  let tools: readonly ChatTool[] | null = null;
  // Best effort and in the background: a failure is logged (no content) and the card stays held for the next request.
  return sweepHeld(sb, { player_id: who.player_id, team_id: who.team_id, resolve: (row) => playerHeldCommitFor(sb, who, row, (tools ??= toolsOf())) }).catch((err: unknown) => {
    void logServerError(`player ask: the held sweep failed: ${err instanceof Error ? err.name : 'unknown'}`, { action: 'coachhelm.ask.player.sweep', feature: 'coachhelm_chat', handled: true });
    return null;
  });
}

export const playerTaskDeps = (who: PlayerChatContext, defer: TaskDeps['defer']): TaskDeps => ({ playerId: who.player_id, teamId: who.team_id, timezone: who.timezone, defer });

export function playerDecisionResponse(deps: PlayerDecisionDeps, input: PlayerDecision): Response {
  const encoder = new TextEncoder();
  const conversationId = `player-${deps.who.player_id}`;
  const tasks = playerTaskDeps(deps.who, deps.defer);
  const ctx: ToolContext = { sb: deps.sb, who: deps.who, conversationId, surface: 'player', loaders: deps.loaders, signal: new AbortController().signal, reads: new Map() };
  const taskOf = (name: string | undefined) => deps.tools.find((t): t is TaskTool<unknown> => t.kind === 'task' && t.name === name);
  /** The tool a key's ledger row names, read under the player's session. Undefined when there is no such row of theirs. */
  const toolForKey = async (key: string) => taskOf((await readRun(deps.sb, { player_id: deps.who.player_id, idempotency_key: key }))?.tool_name);

  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let open = true;
  const send = (event: ChatEvent) => {
    if (!open || !controller) return;
    try {
      controller.enqueue(encoder.encode(encodeChatEvent(event)));
    } catch {
      // The browser went away. The write goes on: it was the player's decision, already made.
      open = false;
    }
  };
  const close = () => {
    if (!open || !controller) return;
    open = false;
    try {
      controller.close();
    } catch {
      // Already closed.
    }
  };
  const receipt = (key: string, outcome: DecisionOutcome) => {
    if (outcome.receipt) send({ type: 'receipt', part: receiptPart(key, outcome.receipt) });
  };

  const run = async (): Promise<void> => {
    send({ type: 'message_start', conversation_id: conversationId, message_id: crypto.randomUUID(), resumed: true, started_at: new Date().toISOString() });
    if (input.kind === 'revise') {
      // A player's cards offer no edit; reviseTask says so in the player's words and touches nothing.
      const result = await reviseTask(tasks, await toolForKey(input.key), ctx, input.key, input.edits, input.revision);
      if (result.proposal) send({ type: 'proposal', part: proposalPart(input.key, result.proposal) });
      send({ type: 'part', part: revisionPart(result.ok ? { key: input.key, accepted: true } : { key: input.key, accepted: false, kind: result.kind, reason: result.reason }) });
      send({ type: 'done', status: result.ok || (result.kind !== 'decided' && result.kind !== 'gone') ? 'awaiting_decision' : 'complete' });
      return;
    }
    if (input.kind === 'approve_all') {
      const wanted = await Promise.all(input.cards.map(async (c) => ({ key: c.key, tool: await toolForKey(c.key), ...(c.revision === undefined ? {} : { seen: c.revision }) })));
      const batch = await startConfirmAll(tasks, ctx, wanted);
      if (batch.kind === 'changed') {
        for (const card of batch.cards) {
          send({ type: 'proposal', part: proposalPart(card.key, card.proposal) });
          send({ type: 'part', part: revisionPart({ key: card.key, accepted: false, kind: 'changed', reason: CHANGED }) });
        }
        send({ type: 'done', status: 'awaiting_decision' });
        return;
      }
      for (const card of batch.cards) {
        if (card.state === 'skipped') continue;
        send({ type: 'decision', key: card.key, approved: true });
        if (card.state === 'held') send({ type: 'receipt', part: receiptPart(card.key, card.receipt) });
      }
      for (const end of await batch.finish()) {
        if ('reopened' in end) send({ type: 'decision_reopened', key: end.key, reason: 'batch_stopped' });
        else receipt(end.key, end.outcome);
      }
      send({ type: 'done', status: 'complete' });
      return;
    }
    const { key } = input;
    if (!input.approved) {
      await declineTask(tasks, ctx, key, 'declined');
      send({ type: 'decision', key, approved: false });
      send({ type: 'done', status: 'complete' });
      return;
    }
    const started = await startConfirm(tasks, await toolForKey(key), ctx, key, input.revision);
    if (started.kind === 'changed') {
      send({ type: 'proposal', part: proposalPart(key, started.proposal) });
      send({ type: 'part', part: revisionPart({ key, accepted: false, kind: 'changed', reason: CHANGED }) });
      send({ type: 'done', status: 'awaiting_decision' });
      return;
    }
    send({ type: 'decision', key, approved: true });
    // Another request already confirmed this card and owns its write; this one changes nothing. The card's own GET shows the outcome.
    if (started.kind === 'in_flight') {
      send({ type: 'done', status: 'complete' });
      return;
    }
    if (started.kind === 'held') {
      // "Held, Undo until ...", at once; then this request waits the window out and writes, or finds the player pressed Undo.
      send({ type: 'receipt', part: receiptPart(key, started.receipt) });
      receipt(key, await started.finish());
    } else {
      receipt(key, started.outcome);
    }
    send({ type: 'done', status: 'complete' });
  };

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      open = false;
    },
  });
  // After the stream exists: its `start` has run, so the first event has somewhere to go.
  const work = run()
    .catch((err: unknown) => {
      void logServerError(`player ask: a decision failed: ${err instanceof Error ? err.name : 'unknown'}`, { action: 'coachhelm.ask.player.decision', feature: 'coachhelm_chat', handled: true });
      send({ type: 'error', message: 'That could not be confirmed just now. Try again in a moment.', action: 'retry' });
      send({ type: 'done', status: 'failed' });
    })
    .finally(close);
  deps.defer(() => work);

  return new Response(stream, { headers: { 'content-type': CHAT_STREAM_CONTENT_TYPE } });
}
