/**
 * CoachHelm chat: the server's own record of a conversation.
 *
 * The browser sends one new message or one decision. Everything the model is shown comes from here.
 *
 * Two shapes of database are served, because the release must not wait for a migration:
 *
 *   columns  `golf_coachhelm_chat_messages` has `model_messages` and `pending_decision` (the held migration
 *            20261110120000). An assistant row holds the exact messages its turn added to the conversation, and the
 *            state of a card that waits for the coach.
 *   legacy   those columns do not exist. Earlier turns are replayed as text (what they have always been after a
 *            reload), and a waiting card's turn is kept in its action-ledger row (`proposed_input.resume`), a jsonb
 *            column production already has, so Confirm still continues the same turn.
 *
 * `ui_parts` is written the same way in both, so every conversation restores for the coach either way.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import { mayTell } from '../ai-left-out';
import { isStoredProposal, readRun, updateProposedInput } from '../action-runs';
import type { ActionProposal, ActionReceipt } from '../action-types';
import type { CoachChatContext } from '../context';
import { ToolEnvelope } from '../provenance';
import type { PendingDecision } from './loop';
import type { ModelMessage } from './model';
import { isPlayerContext, type PlayerChatContext, type ToolContext } from './tool';
import { inTurnOrder } from '../turn-order';
import { pendingDecisionKeys, stopAskedAt, TURN_RETRY_PART, TURN_STOP_PART, turnLeftOutOf, turnWordsFrom, wasStopped, type ChatUIPart } from './protocol';

type Sb = SupabaseClient<Database>;

const TABLE = 'golf_coachhelm_chat_messages';
const BASE_COLUMNS = 'id, conversation_id, role, content, created_at, client_turn_id, status, ui_parts';
const MODEL_COLUMNS = `${BASE_COLUMNS}, model_messages, pending_decision`;
/** Postgres "column does not exist", and PostgREST's own answer for a column missing from its schema cache. */
const MISSING_COLUMN = new Set(['42703', 'PGRST204']);
/** The newest rows of a chat: what the model may be sent again (`buildHistory`). Also the size of one read, far under PostgREST's 1,000-row cap. */
const REPLAY_ROWS = 300;

export type StoreMode = 'columns' | 'legacy';

export interface TurnRow {
  id: string;
  role: string;
  content: string | null;
  created_at: string;
  client_turn_id: string | null;
  status: string | null;
  ui_parts: ChatUIPart[] | null;
  model_messages: ModelMessage[] | null;
  pending_decision: PendingDecision | null;
  /** Older than the newest `REPLAY_ROWS`: read for whose data and words it holds, and never sent to the model again. */
  past_replay?: true;
}

export interface LoadedConversation {
  mode: StoreMode;
  /** Every saved row, however long the chat: what it read long ago still has people who can say no. */
  rows: TurnRow[];
  /** What the people whose messages this chat has read say about CoachHelm's AI now (`withWithdrawnWords`). Absent until they are asked about. */
  words?: { withdrawn: readonly string[]; allowed: readonly string[] };
}

const asParts = (value: unknown): ChatUIPart[] | null =>
  Array.isArray(value) ? value.filter((p): p is ChatUIPart => Boolean(p) && typeof p === 'object' && typeof (p as { type?: unknown }).type === 'string') : null;

function toRow(raw: Record<string, unknown>): TurnRow {
  const pending = raw.pending_decision as PendingDecision | null | undefined;
  return {
    id: String(raw.id),
    role: String(raw.role),
    content: typeof raw.content === 'string' ? raw.content : null,
    created_at: String(raw.created_at ?? ''),
    client_turn_id: typeof raw.client_turn_id === 'string' ? raw.client_turn_id : null,
    status: typeof raw.status === 'string' ? raw.status : null,
    ui_parts: asParts(raw.ui_parts),
    model_messages: Array.isArray(raw.model_messages) && raw.model_messages.length > 0 ? (raw.model_messages as ModelMessage[]) : null,
    pending_decision: pending && Array.isArray(pending.tasks) && pending.tasks.length > 0 ? pending : null,
  };
}

/**
 * Every row of the conversation, oldest first, and which shape of database answered. A long chat is read in pages, the newest first, and
 * the older ones without what the model was sent. Throws when any of it cannot be read: a chat missing its oldest rows would leave out
 * people who have to be asked about.
 */
export async function loadConversation(sb: Sb, conversationId: string): Promise<LoadedConversation> {
  type Raw = Record<string, unknown>;
  // The id settles rows stored in the same instant, so no page repeats or skips one of them.
  const read = async (columns: string, from: number, to: number) => {
    const { data, error } = await fromUntyped(sb, TABLE)
      .select(columns)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);
    return { data: (data ?? []) as unknown as Raw[], error };
  };
  let mode: StoreMode = 'columns';
  let newest = await read(MODEL_COLUMNS, 0, REPLAY_ROWS - 1);
  if (newest.error && MISSING_COLUMN.has(String(newest.error.code))) {
    mode = 'legacy';
    newest = await read(BASE_COLUMNS, 0, REPLAY_ROWS - 1);
  }
  if (newest.error) throw new Error(`chat history: ${newest.error.message}`);
  const rows = newest.data.map(toRow);
  if (rows.length === REPLAY_ROWS) {
    const older = await fetchAllRowsResult<Raw>((from, to) => read(BASE_COLUMNS, REPLAY_ROWS + from, REPLAY_ROWS + to), REPLAY_ROWS, { table: TABLE, action: 'loadConversation' });
    if (older.error) throw new Error(`chat history: ${older.error.message}`);
    // A row stored between two reads moves the pages along by one, so a row can come twice.
    const seen = new Set(rows.map((r) => r.id));
    for (const raw of older.data ?? []) {
      const row = toRow(raw);
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push({ ...row, past_replay: true });
    }
  }
  return { mode, rows: inTurnOrder(rows.reverse()) };
}

/** One turn's rows (its question, and its answer once there is one), without what the model was sent. Throws when they cannot be read. */
export async function loadTurn(sb: Sb, conversationId: string, clientTurnId: string): Promise<TurnRow[]> {
  const { data, error } = await fromUntyped(sb, TABLE).select(BASE_COLUMNS).eq('conversation_id', conversationId).eq('client_turn_id', clientTurnId);
  if (error) throw new Error(`chat turn: ${error.message}`);
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(toRow);
}

/** Say on a failed answer's row that its question is being asked again (`TURN_RETRY_PART`). Best effort: the answer matters more. */
export async function markRetried(sb: Sb, row: TurnRow): Promise<void> {
  const parts = [...(row.ui_parts ?? []).filter((p) => p.type !== TURN_RETRY_PART), { type: TURN_RETRY_PART, id: 'turn-retry', data: { started_at: new Date().toISOString() } }];
  await fromUntyped(sb, TABLE).update({ ui_parts: parts as never }).eq('id', row.id);
}

/** Leave word on a question's row that its answer is to stop, for the process that is writing it (`TURN_STOP_PART`). False when it could not be left. */
export async function markStopped(sb: Sb, question: TurnRow): Promise<boolean> {
  const parts = [...(question.ui_parts ?? []).filter((p) => p.type !== TURN_STOP_PART), { type: TURN_STOP_PART, id: 'turn-stop', data: { at: Date.now() } }];
  const { error } = await fromUntyped(sb, TABLE).update({ ui_parts: parts as never }).eq('id', question.id);
  return !error;
}

/** Whether such word has been left on a turn's question since `since` (an earlier one belongs to an earlier try). A read that fails says no. */
export async function stopWasAsked(sb: Sb, turn: { conversationId: string; clientTurnId: string; since: number }): Promise<boolean> {
  const { data, error } = await fromUntyped(sb, TABLE).select('ui_parts').eq('conversation_id', turn.conversationId).eq('role', 'user').eq('client_turn_id', turn.clientTurnId).maybeSingle();
  if (error) return false;
  const at = stopAskedAt((data as { ui_parts?: ChatUIPart[] | null } | null)?.ui_parts);
  return at !== null && at >= turn.since;
}

/**
 * An earlier turn as text, for a row that has no stored model messages. The cards are named in a line each, from parts
 * this server wrote, so the model knows what was proposed and what was done without being shown a tool call it cannot
 * answer. A card's sentence that names a player left out now is not said: only what became of the card.
 */
function replayText(row: TurnRow, who: ToolContext['who']): string {
  const said = (sentence: string) => (mayTell(who, sentence) ? sentence : 'it names a player whose data CoachHelm’s AI doesn’t use, so it isn’t included.');
  const lines: string[] = [];
  if (row.content?.trim()) lines.push(row.content.trim());
  const receipts = new Set<string>();
  for (const part of row.ui_parts ?? []) {
    if (part.type !== 'data-action-receipt') continue;
    const receipt = part.data as ActionReceipt | undefined;
    if (!receipt) continue;
    receipts.add(String(part.id ?? '').replace(/^receipt-/, ''));
    lines.push(`[Action ${receipt.status}: ${said(receipt.summary)}]`);
  }
  for (const part of row.ui_parts ?? []) {
    if (part.type !== 'data-action-proposal') continue;
    const proposal = part.data as ActionProposal | undefined;
    if (proposal && !receipts.has(proposal.idempotency_key)) lines.push(`[Proposed, not confirmed: ${said(proposal.summary)}]`);
  }
  return lines.join('\n');
}

const blocksOf = (message: ModelMessage | undefined): { type?: unknown; id?: unknown; tool_use_id?: unknown }[] =>
  message && Array.isArray(message.content) ? (message.content as { type?: unknown }[]) : [];

/**
 * A stored turn's messages with every tool call that has no result in the very next message taken out. The API rejects
 * the whole request (400, "`tool_use` ids were found without `tool_result` blocks immediately after") when one stands in
 * the history, so a single turn stored that way broke every later message of its conversation (2026-11-16, 7286de9e).
 * An assistant message left with nothing but thinking is dropped. Every other message is returned untouched.
 */
export function answeredCallsOnly(messages: readonly ModelMessage[]): ModelMessage[] {
  const out: ModelMessage[] = [];
  messages.forEach((message, index) => {
    const blocks = blocksOf(message);
    if (message.role !== 'assistant' || !blocks.some((b) => b.type === 'tool_use')) {
      out.push(message);
      return;
    }
    const next = messages[index + 1];
    const answered = new Set(
      next?.role === 'user' ? blocksOf(next).flatMap((b) => (b.type === 'tool_result' && typeof b.tool_use_id === 'string' ? [b.tool_use_id] : [])) : [],
    );
    const kept = blocks.filter((b) => b.type !== 'tool_use' || (typeof b.id === 'string' && answered.has(b.id)));
    if (kept.length === blocks.length) {
      out.push(message);
      return;
    }
    if (kept.every((b) => b.type === 'thinking' || b.type === 'redacted_thinking')) return;
    out.push({ ...message, content: kept } as unknown as ModelMessage);
  });
  return out;
}

/**
 * The messages the model is shown for the turns before this one. A turn the engine stored is replayed exactly; any
 * other turn is replayed as text. `withoutTurn` leaves out one turn's rows (the turn being retried or continued, whose
 * messages the caller supplies itself); `before` stops at a row. Rows past the newest `REPLAY_ROWS` are not sent.
 * `who` is whose chat it is, so a card that names a left-out player is replayed without its words.
 */
export function buildHistory(loaded: LoadedConversation, opts: { withoutTurn?: string | null; before?: TurnRow; who: ToolContext['who'] }): ModelMessage[] {
  const rows = (opts.before ? loaded.rows.slice(0, loaded.rows.indexOf(opts.before)) : loaded.rows).filter((r) => !r.past_replay);
  const skip = opts.withoutTurn ?? opts.before?.client_turn_id ?? null;
  // A stored turn's first model message IS the coach's question, so its user row is not replayed a second time.
  const storedTurns = new Set(rows.filter((r) => r.role === 'assistant' && r.model_messages && r.client_turn_id).map((r) => r.client_turn_id as string));
  const history: ModelMessage[] = [];
  for (const row of rows) {
    if (skip && row.client_turn_id === skip) continue;
    if (row.role === 'user') {
      if (row.client_turn_id && storedTurns.has(row.client_turn_id)) continue;
      if (row.content?.trim()) history.push({ role: 'user', content: row.content });
    } else if (row.role === 'assistant') {
      // A turn still waiting on a card keeps its unanswered call: the coach's next message answers it.
      if (row.model_messages) history.push(...(row.pending_decision ? row.model_messages : answeredCallsOnly(row.model_messages)));
      else if (row.status !== 'failed') {
        const text = replayText(row, opts.who);
        if (text) history.push({ role: 'assistant', content: text });
      }
    }
  }
  // The API requires the first message to be the user's. A window that opens mid-conversation drops what precedes one.
  while (history.length > 0 && history[0]?.role !== 'user') history.shift();
  return history;
}

/** Stands for the people in a thread read that was stored without saying whose words it held: nobody can be asked about them. */
const unnamedWords = (row: TurnRow): string => `words:${row.client_turn_id ?? row.id}`;

/**
 * The conversation with everyone whose messages it has read asked about again. A read of a thread took only the words of people who allowed
 * it then, and any of them can have said no since: a player, another coach, someone who has left. `allowedNow` fails closed. A chat that has
 * read no thread asks nobody and comes back as it is.
 */
export async function withWithdrawnWords(loaded: LoadedConversation, allowedNow: (userIds: readonly string[]) => Promise<ReadonlyMap<string, boolean>>): Promise<LoadedConversation> {
  const held = loaded.rows.map((row) => ({ row, from: turnWordsFrom(row.ui_parts) }));
  const unnamed = held.filter((h) => h.from === null).map((h) => unnamedWords(h.row));
  const people = [...new Set(held.flatMap((h) => h.from ?? []))];
  if (people.length === 0 && unnamed.length === 0) return loaded;
  const now = people.length > 0 ? await allowedNow(people) : new Map<string, boolean>();
  const allowed = people.filter((id) => now.get(id) === true);
  return { ...loaded, words: { allowed, withdrawn: [...people.filter((id) => now.get(id) !== true), ...unnamed] } };
}

/**
 * Everyone nothing may be sent about now: the players left out of this turn's reads, the people whose messages an earlier turn read who
 * have since said no (by account), and anyone an earlier turn left out who is no longer on the team, since the choice of a player who has
 * left is no longer read. Null when the roster could not be read, because then nobody's choice was, and when the chat has read a thread
 * and its people have not been asked about (`withWithdrawnWords`). A player's own chat leaves nobody out.
 */
export function leftOutNow(who: CoachChatContext | PlayerChatContext, loaded: LoadedConversation): string[] | null {
  if (isPlayerContext(who)) return [];
  if (who.roster_failed) return null;
  if (!loaded.words && loaded.rows.some((r) => turnWordsFrom(r.ui_parts)?.length !== 0)) return null;
  const here = new Set([...who.roster.map((p) => p.id), ...(loaded.words?.allowed ?? [])]);
  const gone = loaded.rows.flatMap((r) => turnLeftOutOf(r.ui_parts)).filter((id) => !here.has(id));
  return [...new Set([...(who.ai_left_out ?? []).map((p) => p.id), ...(loaded.words?.withdrawn ?? []), ...gone])];
}

/**
 * The conversation as the model may be shown it again. A stored answer holds what was read when it ran, figures, messages and the words
 * written from them, so it goes again only when everyone left out now was already left out then (`TURN_LEFT_OUT_PART`), and a question
 * goes only with an answer that does. A row that says nothing about it does not go, nor one that read the words of someone left out now,
 * whatever it says: they may have allowed it part-way. The coach's own chat is not touched.
 */
export function replayable(loaded: LoadedConversation, leftOut: readonly string[] | null): LoadedConversation {
  if (leftOut?.length === 0) return loaded;
  const covered = (row: TurnRow): boolean => {
    const then = new Set(turnLeftOutOf(row.ui_parts));
    return leftOut !== null && leftOut.every((id) => then.has(id)) && !turnWordsFrom(row.ui_parts)?.some((id) => leftOut.includes(id));
  };
  const answers = loaded.rows.filter((r) => r.role === 'assistant' && r.client_turn_id !== null && covered(r));
  const turns = new Set(answers.map((r) => r.client_turn_id));
  return { ...loaded, rows: loaded.rows.filter((r) => (r.role === 'assistant' ? answers.includes(r) : turns.has(r.client_turn_id))) };
}

/** The conversation's reads by `evidence_ref`, from the evidence parts this server stored, and the highest ref number in use. */
export function collectReads(loaded: LoadedConversation): { reads: Map<string, ToolEnvelope>; nextRef: number } {
  const reads = new Map<string, ToolEnvelope>();
  let nextRef = 0;
  for (const row of loaded.rows) {
    // An answer the coach stopped stays on their screen with its figures: they can be asked about, and a later read never takes their names.
    if (row.role !== 'assistant' || (row.status === 'failed' && !wasStopped(row.ui_parts))) continue;
    for (const part of row.ui_parts ?? []) {
      if (part.type !== 'data-evidence') continue;
      const data = part.data as { envelope?: unknown; ref?: unknown } | undefined;
      if (typeof data?.ref !== 'string') continue;
      // It round-tripped through a table the coach can write to: a part that no longer has an envelope's shape is not a read.
      const parsed = ToolEnvelope.safeParse(data.envelope);
      if (!parsed.success) continue;
      reads.set(data.ref, parsed.data);
      const n = Number(/^e(\d+)$/.exec(data.ref)?.[1] ?? 0);
      if (n > nextRef) nextRef = n;
    }
  }
  return { reads, nextRef };
}

export interface OpenDecision {
  row: TurnRow;
  /** Null: the card is on screen but its turn cannot be continued (no stored state). The caller says so plainly. */
  pending: PendingDecision | null;
  /** The model messages the waiting turn has added so far, ending in the assistant message that asked. */
  appended: ModelMessage[];
  /** Every key still waiting on this row's cards, whether or not the turn can be continued. */
  keys: string[];
}

interface ResumeState {
  appended: ModelMessage[];
  pending: PendingDecision;
}

const isResume = (value: unknown): value is ResumeState =>
  Boolean(value) && typeof value === 'object' && Array.isArray((value as ResumeState).appended) && Array.isArray((value as ResumeState).pending?.tasks);

/** The newest turn, if a card of it still waits for the coach. Only the newest can: a newer question declines an older card. */
export async function findOpenDecision(sb: Sb, loaded: LoadedConversation, coachId: string): Promise<OpenDecision | null> {
  const row = [...loaded.rows].reverse().find((r) => r.role === 'assistant');
  if (!row || row.status === 'failed') return null;
  const keys = pendingDecisionKeys({ id: row.id, role: 'assistant', parts: row.ui_parts ?? [] });
  if (loaded.mode === 'columns' && row.pending_decision) {
    return { row, pending: row.pending_decision, appended: row.model_messages ?? [], keys: row.pending_decision.tasks.map((t) => t.key) };
  }
  if (keys.length === 0) return null;
  for (const key of keys) {
    const run = await readRun(sb, { coach_id: coachId, idempotency_key: key });
    if (run && run.status === 'proposed' && isStoredProposal(run.proposed_input) && isResume(run.proposed_input.resume)) {
      return { row, pending: run.proposed_input.resume.pending, appended: run.proposed_input.resume.appended, keys };
    }
  }
  return { row, pending: null, appended: [], keys };
}

/** Legacy shape only: keep the waiting turn in the ledger rows of its undecided cards. False when none could be written. */
export async function saveResumeToLedger(sb: Sb, coachId: string, state: ResumeState): Promise<boolean> {
  let saved = false;
  for (const task of state.pending.tasks) {
    const run = await readRun(sb, { coach_id: coachId, idempotency_key: task.key });
    if (!run || !isStoredProposal(run.proposed_input)) continue;
    if (await updateProposedInput(sb, { coach_id: coachId, idempotency_key: task.key, proposed_input: { ...run.proposed_input, resume: state } })) saved = true;
  }
  return saved;
}

export interface TurnWrite {
  /** An existing assistant row to update: the turn being continued, or the failed attempt a retry replaces. */
  id?: string;
  /** The id a NEW row is inserted under: the message id the browser was given on `message_start`, so what it holds names the stored row. */
  insertId?: string;
  /** What the turn has cost so far (US dollars, reported tokens), for the row's `cost_usd`. Left out, the column is not written. */
  cost_usd?: number;
  conversation_id: string;
  client_turn_id: string | null;
  content: string;
  status: 'complete' | 'failed';
  ui_parts: ChatUIPart[];
  /** Everything this turn has added to the conversation so far. Ignored on the legacy shape. */
  model_messages: ModelMessage[];
  pending: PendingDecision | null;
}

/**
 * Insert or update the assistant row of a turn. Returns its id and the shape of database that took it: a conversation
 * with no rows yet is written as `columns` first, and learns here that the columns are not there. Throws when the row
 * could not be written at all.
 */
export async function saveTurn(sb: Sb, mode: StoreMode, turn: TurnWrite): Promise<{ id: string; mode: StoreMode }> {
  const base = { content: turn.content, status: turn.status, ui_parts: turn.ui_parts as never };
  const write = async (withModel: boolean, withCost: boolean) => {
    const measured = withCost && turn.cost_usd !== undefined ? { ...base, cost_usd: turn.cost_usd } : base;
    const values = withModel ? { ...measured, model_messages: turn.model_messages as never, pending_decision: turn.pending as never } : measured;
    return turn.id
      ? fromUntyped(sb, TABLE).update(values).eq('id', turn.id).select('id').maybeSingle()
      : fromUntyped(sb, TABLE).insert({ ...values, ...(turn.insertId ? { id: turn.insertId } : {}), conversation_id: turn.conversation_id, role: 'assistant', client_turn_id: turn.client_turn_id }).select('id').maybeSingle();
  };
  // A database without a column gets the row without it: the model columns (the held shape) go when they are what is missing, and the
  // cost goes when it is, because it is measurement and never a reason to lose the answer.
  let withModel = mode === 'columns';
  let withCost = turn.cost_usd !== undefined;
  let res = await write(withModel, withCost);
  for (let i = 0; i < 2 && res.error && MISSING_COLUMN.has(String(res.error.code)); i++) {
    if (withCost && /cost_usd/.test(String(res.error.message))) withCost = false;
    else if (withModel) withModel = false;
    else if (withCost) withCost = false;
    else break;
    res = await write(withModel, withCost);
  }
  const used: StoreMode = withModel ? 'columns' : 'legacy';
  if (res.error) throw new Error(`chat turn not saved: ${res.error.message}`);
  // An update that matched no row (the row is gone, or not this coach's) returns none: that is not a save.
  const id = (res.data as { id?: string } | null)?.id;
  if (!id) throw new Error('chat turn not saved: no row returned');
  return { id, mode: used };
}

/** Update the cards of an earlier row (a card declined by a newer question) without touching what the model was shown. */
export async function saveCardState(sb: Sb, mode: StoreMode, id: string, ui_parts: ChatUIPart[], options: { stillWaiting?: boolean } = {}): Promise<void> {
  // `stillWaiting`: the card was edited, not answered, so the turn goes on waiting for the coach.
  const values = mode === 'columns' && !options.stillWaiting ? { ui_parts: ui_parts as never, pending_decision: null } : { ui_parts: ui_parts as never };
  const { error } = await fromUntyped(sb, TABLE).update(values).eq('id', id);
  if (error) throw new Error(`chat card not saved: ${error.message}`);
}
