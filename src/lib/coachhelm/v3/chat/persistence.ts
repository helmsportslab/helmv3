/**
 * v3 coach chat — conversation + message persistence (W32-pt2).
 *
 * Thin reads/writes over the W32-pt1 tables. RLS enforces coach
 * ownership at the DB layer; this module trusts the supplied client
 * and just shapes the data.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/lib/types/database';
import { createHash } from 'node:crypto';
import { fromUntyped } from '@/lib/supabase/untyped';
import { ASK_SOURCE_PART } from './engine/protocol';
import type {
  ChatConversation,
  ChatMessage,
  ChatMessageStatus,
  ChatRole,
  ToolCallRecord,
  ToolResultRecord,
} from './types';

type Sb = SupabaseClient<Database>;

/** Columns selected for every message read (single source of truth). */
const MESSAGE_COLUMNS =
  'id, conversation_id, role, content, tool_calls, tool_results, cost_usd, created_at, client_turn_id, status, ui_parts';

function rowToMessage(row: {
  id: string;
  conversation_id: string;
  role: string;
  content: string | null;
  tool_calls: Json | null;
  tool_results: Json | null;
  cost_usd: number | null;
  created_at: string;
  client_turn_id?: string | null;
  status?: string | null;
  ui_parts?: Json | null;
}): ChatMessage {
  return {
    id: row.id,
    conversation_id: row.conversation_id,
    role: row.role as ChatRole,
    content: row.content,
    tool_calls: (row.tool_calls as unknown as ToolCallRecord[] | null) ?? null,
    tool_results: (row.tool_results as unknown as ToolResultRecord[] | null) ?? null,
    cost_usd: row.cost_usd,
    created_at: row.created_at,
    client_turn_id: row.client_turn_id ?? null,
    // Legacy rows (status NULL) read as a completed answer.
    status: (row.status as ChatMessageStatus | null) ?? null,
    // Legacy rows have no parts and render from `content` alone.
    ui_parts: Array.isArray(row.ui_parts) ? (row.ui_parts as unknown[]) : null,
  };
}

const CONVERSATION_COLUMNS = 'id, coach_id, title, pinned, archived_at, created_at, updated_at';
/** `surface` is the held migration 20261110130000. Without it PostgREST answers 42703 (or PGRST204 on a write) and the code carries on without the column. */
const surfaceColumnMissing = (error: { code?: string | null } | null): boolean => error?.code === '42703' || error?.code === 'PGRST204';
// Once the column is seen to be missing, this server stops asking for it for a while: a database without the migration must not pay
// a failed read on every list and every new conversation.
let surfaceMissingUntil = 0;
const SURFACE_RECHECK_MS = 5 * 60_000;
const askForSurface = (): boolean => Date.now() >= surfaceMissingUntil;
const noteSurfaceMissing = (): void => {
  surfaceMissingUntil = Date.now() + SURFACE_RECHECK_MS;
};
/** For tests: forget what was learned about the two held columns. */
export const resetSurfaceColumnCheck = (): void => {
  surfaceMissingUntil = 0;
  teamMissingUntil = 0;
};

/**
 * `team_id`, the team a chat was started for, is the held migration 20261223200000, read and written the same way as `surface`: where
 * the column is not there yet, the chat is kept without its team and nothing fails.
 */
let teamMissingUntil = 0;
export const chatTeamColumnMissing = surfaceColumnMissing;
export const askForChatTeam = (): boolean => Date.now() >= teamMissingUntil;
export const noteChatTeamMissing = (): void => {
  teamMissingUntil = Date.now() + SURFACE_RECHECK_MS;
};

/** The most conversations one list returns. A coach's History is read newest first, so the oldest are the ones left off. */
export const CONVERSATION_LIST_LIMIT = 200;

/**
 * The coach's conversations, each with the surface it was started on (`ask`, `quick_chat`, `practice_helper`), or null where that is not
 * recorded. A chat the coach deleted (`archived_at` set: a soft delete, so Undo can bring it back) is not listed.
 */
export async function listConversations(sb: Sb): Promise<ChatConversation[]> {
  const read = (columns: string) =>
    fromUntyped(sb, 'golf_coachhelm_chat_conversations')
      .select(columns)
      .is('archived_at', null)
      .order('pinned', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(CONVERSATION_LIST_LIMIT);
  if (askForSurface()) {
    const withSurface = await read(`${CONVERSATION_COLUMNS}, surface`);
    if (!withSurface.error) return ((withSurface.data ?? []) as unknown as ChatConversation[]).map((c) => ({ ...c, surface: c.surface ?? null }));
    if (!surfaceColumnMissing(withSurface.error)) return [];
    noteSurfaceMissing();
  }
  const { data } = await read(CONVERSATION_COLUMNS);
  return ((data ?? []) as unknown as ChatConversation[]).map((c) => ({ ...c, surface: null }));
}

export async function getConversation(
  sb: Sb,
  conversation_id: string,
): Promise<ChatConversation | null> {
  const { data } = await sb
    .from('golf_coachhelm_chat_conversations')
    .select('id, coach_id, title, pinned, archived_at, created_at, updated_at')
    .eq('id', conversation_id)
    .maybeSingle();
  return (data as ChatConversation) ?? null;
}

/** Messages in one page of a conversation (a turn is two: the question and its answer). */
export const MESSAGE_PAGE_DEFAULT = 100;
export const MESSAGE_PAGE_MAX = 200;

export interface MessagePage {
  /** Oldest first, as they are read. */
  messages: ChatMessage[];
  /** There are older messages than the first one returned. */
  has_more: boolean;
  /** Pass this as `before` to read the page of messages older than these. Null when there are none. */
  next_before: string | null;
}

/**
 * One page of a conversation: the newest `limit` messages (or the `limit` before `before`, a message's `created_at`), returned oldest first.
 * It used to read the whole conversation, which PostgREST caps at 1,000 rows without saying so, from the OLDEST end: a long chat opened
 * without its recent turns (audit 2026-12-02, finding 2). Reading newest first and reversing gets the right end however long the chat is.
 */
export async function listMessagesPage(sb: Sb, conversation_id: string, opts: { limit?: number; before?: string | null } = {}): Promise<MessagePage> {
  const limit = Math.max(1, Math.min(opts.limit ?? MESSAGE_PAGE_DEFAULT, MESSAGE_PAGE_MAX));
  let query = fromUntyped(sb, 'golf_coachhelm_chat_messages').select(MESSAGE_COLUMNS).eq('conversation_id', conversation_id);
  if (opts.before) query = query.lt('created_at', opts.before);
  const { data } = await query.order('created_at', { ascending: false }).limit(limit + 1);
  const rows = data ?? [];
  const has_more = rows.length > limit;
  const messages = rows.slice(0, limit).map(rowToMessage).reverse();
  return { messages, has_more, next_before: has_more ? (messages[0]?.created_at ?? null) : null };
}

/** The newest page of a conversation's messages (see `listMessagesPage`). Bounded: no caller can read a whole long conversation by accident. */
export async function listMessages(sb: Sb, conversation_id: string, limit: number = MESSAGE_PAGE_DEFAULT): Promise<ChatMessage[]> {
  return (await listMessagesPage(sb, conversation_id, { limit })).messages;
}

/**
 * The conversation's most recent `limit` messages, in chronological order.
 *
 * `listMessages` is unbounded ascending, which is the right shape for
 * replaying a whole conversation but the wrong one for "give me roughly the
 * last N turns": PostgREST caps every response at 1,000 rows
 * (`.claude/rules/database.md`), so an unbounded ascending query followed by
 * a client-side `slice(-N)` silently returns the OLDEST 1,000 messages of a
 * long conversation and then slices the wrong end — the recent messages this
 * is actually for would be missing entirely. Querying DESCENDING with a
 * LIMIT gets the right end regardless of how long the conversation is, and
 * the reverse() puts them back in reading order for callers that walk the
 * list forward (e.g. `priorTurnEvidence` in the chat stream route).
 */
export async function listRecentMessages(
  sb: Sb,
  conversation_id: string,
  limit: number,
): Promise<ChatMessage[]> {
  const { data } = await fromUntyped(sb, 'golf_coachhelm_chat_messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversation_id)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data ?? []).map(rowToMessage).reverse();
}

/**
 * P1-11 — idempotency probe. Returns the existing assistant turn for a given
 * client_turn_id in this conversation, if one was already completed. The send
 * route uses this so a retried request returns the prior answer instead of
 * re-running the (paid) agent and creating a duplicate turn.
 */
export async function findAssistantTurn(
  sb: Sb,
  conversation_id: string,
  client_turn_id: string,
): Promise<ChatMessage | null> {
  const { data } = await fromUntyped(sb, 'golf_coachhelm_chat_messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversation_id)
    .eq('client_turn_id', client_turn_id)
    .eq('role', 'assistant')
    // A FAILED turn is not an answer, and must not satisfy idempotency.
    //
    // This is the "replayed" branch in the stream route: a matching assistant
    // row short-circuits the request and returns the stored turn instead of
    // running the model. Without this filter a turn that failed — and was
    // stored anyway — poisons its own key: every retry replays the failure and
    // the model is never called again for that question.
    .neq('status', 'failed')
    .maybeSingle();
  return data ? rowToMessage(data) : null;
}

/**
 * The conversation a NEW chat's first turn is made in, from the coach and the turn's own key: the same `client_turn_id` from the same coach always names the same chat (and another coach's cannot collide with it), so the
 * primary key arbitrates two requests of one first turn (a retry that raced the original, a second tab): one creates it, the other finds it.
 * A name-based UUID (sha-256, version 5 layout): opaque, and it names nobody.
 */
export function conversationIdForTurn(coachId: string, clientTurnId: string): string {
  const b = createHash('sha256').update(`helm-coachhelm-chat-turn-v1:${coachId}:${clientTurnId}`).digest().subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x50;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** True for Postgres's unique-violation: the row this write meant to make already exists. */
export const isUniqueViolation = (err: unknown): boolean => typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505';

export async function createConversation(
  sb: Sb,
  args: { id?: string; coach_id: string; team_id?: string | null; title?: string | null; surface?: 'ask' | 'quick_chat' | 'practice_helper' | null },
): Promise<ChatConversation> {
  const base = { ...(args.id ? { id: args.id } : {}), coach_id: args.coach_id, title: args.title ?? null };
  const insert = (values: Record<string, unknown>) => fromUntyped(sb, 'golf_coachhelm_chat_conversations').insert(values as never).select(CONVERSATION_COLUMNS).single();
  const labels: { surface?: string; team_id?: string } = {};
  if (args.surface && askForSurface()) labels.surface = args.surface;
  if (args.team_id && askForChatTeam()) labels.team_id = args.team_id;
  let { data, error } = await insert({ ...base, ...labels });
  // A database without one of the two columns still gets its conversation: each is a label, not a reason to refuse a question. The
  // answer names the column it does not have; the other label is kept.
  while (error && surfaceColumnMissing(error) && Object.keys(labels).length > 0) {
    if (labels.team_id && (!labels.surface || /team_id/.test(error.message))) {
      noteChatTeamMissing();
      delete labels.team_id;
    } else {
      noteSurfaceMissing();
      delete labels.surface;
    }
    ({ data, error } = await insert({ ...base, ...labels }));
  }
  if (error) throw Object.assign(new Error(`createConversation: ${error.message}`), { code: (error as { code?: string }).code });
  return { ...(data as unknown as ChatConversation), surface: labels.surface ? (args.surface ?? null) : null };
}

/** What a coach may change about one of their chats. */
export interface ConversationPatch {
  title?: string;
  /** True deletes the chat (soft: `archived_at` is set); false brings it back. */
  archived?: boolean;
  pinned?: boolean;
}

/**
 * Change one of the coach's chats and return it as it now stands, or null when it is not theirs or does not exist. Row-level security
 * (`chat_conversations_coach_only`: FOR ALL, the owning coach only) is the boundary; the `coach_id` filter is the second lock. A delete
 * is soft: the messages stay, so Undo is `archived: false`. Deleting a chat that is already deleted keeps its original time.
 */
export async function patchConversation(sb: Sb, args: { conversation_id: string; coach_id: string; patch: ConversationPatch }): Promise<ChatConversation | null> {
  const { patch } = args;
  const values: Record<string, unknown> = {};
  if (patch.title !== undefined) values.title = patch.title;
  if (patch.pinned !== undefined) values.pinned = patch.pinned;
  if (patch.archived === false) values.archived_at = null;
  if (patch.archived === true) {
    // Already deleted: nothing to change, and the first delete time stands.
    const current = await getConversation(sb, args.conversation_id);
    if (!current || current.coach_id !== args.coach_id) return null;
    if (current.archived_at) return current;
    values.archived_at = new Date().toISOString();
  }
  if (Object.keys(values).length === 0) {
    const current = await getConversation(sb, args.conversation_id);
    return current && current.coach_id === args.coach_id ? current : null;
  }
  const { data, error } = await fromUntyped(sb, 'golf_coachhelm_chat_conversations')
    .update(values as never)
    .eq('id', args.conversation_id)
    .eq('coach_id', args.coach_id)
    .select(CONVERSATION_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`patchConversation: ${error.message}`);
  return (data as unknown as ChatConversation | null) ?? null;
}

/**
 * Give a chat the title of its first answer. Only where the title is still the one the chat was created with (`from`): a coach who renamed
 * it in the meantime keeps their name. Best effort; the title is a label.
 */
export async function retitleConversation(sb: Sb, args: { conversation_id: string; from: string; to: string }): Promise<void> {
  if (args.to === args.from) return;
  await fromUntyped(sb, 'golf_coachhelm_chat_conversations').update({ title: args.to } as never).eq('id', args.conversation_id).eq('title', args.from);
}

/** Remove a conversation that never got its first question stored, so History never lists an empty chat (audit finding 5). Best effort. */
export async function discardEmptyConversation(sb: Sb, conversation_id: string): Promise<void> {
  // Only a chat with nothing in it: a write that errored may still have landed, and its row is never taken away with the conversation.
  const { data } = await fromUntyped(sb, 'golf_coachhelm_chat_messages').select('id').eq('conversation_id', conversation_id).limit(1);
  if (data && data.length > 0) return;
  await fromUntyped(sb, 'golf_coachhelm_chat_conversations').delete().eq('id', conversation_id);
}

export async function touchConversation(sb: Sb, conversation_id: string): Promise<void> {
  await sb
    .from('golf_coachhelm_chat_conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversation_id);
}

export async function appendMessage(
  sb: Sb,
  args: {
    conversation_id: string;
    role: ChatRole;
    content?: string | null;
    tool_calls?: ToolCallRecord[] | null;
    tool_results?: ToolResultRecord[] | null;
    cost_usd?: number | null;
    client_turn_id?: string | null;
    status?: ChatMessageStatus | null;
    /** Durable UI parts — see {@link ChatMessage.ui_parts}. */
    ui_parts?: unknown;
  },
): Promise<ChatMessage> {
  const { data, error } = await fromUntyped(sb, 'golf_coachhelm_chat_messages')
    .insert({
      conversation_id: args.conversation_id,
      role: args.role,
      content: args.content ?? null,
      tool_calls: (args.tool_calls as unknown as Json) ?? null,
      tool_results: (args.tool_results as unknown as Json) ?? null,
      cost_usd: args.cost_usd ?? null,
      client_turn_id: args.client_turn_id ?? null,
      status: args.status ?? null,
      ui_parts: (args.ui_parts as Json | undefined) ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) throw new Error(`appendMessage: ${error.message}`);
  return rowToMessage(data);
}

/**
 * P1-11 — idempotently record the user turn. When a `client_turn_id` is present
 * the unique index (conversation_id, role, client_turn_id) makes a retried send
 * a no-op upsert (returns the existing row) instead of a duplicate user bubble.
 * Without a client_turn_id it behaves like a plain append.
 *
 * That index is `golf_coachhelm_chat_messages_conv_turn_uniq`, and it is a
 * PLAIN unique index — verified against production 2026-08-17:
 *
 *   CREATE UNIQUE INDEX golf_coachhelm_chat_messages_conv_turn_uniq
 *     ON public.golf_coachhelm_chat_messages
 *     USING btree (conversation_id, role, client_turn_id)
 *
 * This comment used to call it PARTIAL, and the difference is load-bearing
 * rather than pedantic: Postgres will not infer a partial index from a bare
 * `ON CONFLICT (cols)` unless the statement repeats its predicate, so anyone
 * "restoring" a `WHERE client_turn_id IS NOT NULL` here would break this upsert
 * with 42P10 — "there is no unique or exclusion constraint matching the ON
 * CONFLICT specification". `golf_predictions` took exactly that error 6 times
 * (`error_logs`, through 2026-04-28) before its natural-key index was added.
 *
 * No predicate is needed anyway: `client_turn_id` is nullable and Postgres
 * treats NULLs as distinct, so the rows `appendMessage` writes without a turn id
 * never collide with each other.
 *
 * Healthy in production at the time of writing: 125 messages across 55
 * conversations, zero duplicate (conversation_id, role, client_turn_id) groups.
 */
/**
 * Claim a turn by storing its question: one insert on the unique (conversation, role, `client_turn_id`) key, and `true` only for the request
 * that made the row. A second request of the same turn finds the row there and gets `false`, so two sends of one question cannot both run
 * (audit review 2026-12-02). The caller decides what a lost claim means (the first request is still working, or it died).
 */
/**
 * `chip`: the question is a follow-up chip the coach tapped (its position under the answer). It is kept on the row as one
 * `data-ask-source` part, for the usage report; the words are the row's `content` and are not repeated, and the part is never
 * restored or drawn (`restore.ts` does not list it).
 */
export async function claimUserTurn(sb: Sb, args: { conversation_id: string; content: string; client_turn_id: string; chip?: number }): Promise<boolean> {
  const source = args.chip === undefined ? {} : { ui_parts: [{ type: ASK_SOURCE_PART, id: 'ask-source', data: { kind: 'chip', index: args.chip } }] };
  const { data, error } = await fromUntyped(sb, 'golf_coachhelm_chat_messages')
    .upsert({ conversation_id: args.conversation_id, role: 'user', content: args.content, client_turn_id: args.client_turn_id, ...source }, { onConflict: 'conversation_id,role,client_turn_id', ignoreDuplicates: true })
    .select('id');
  if (error) throw new Error(`claimUserTurn: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

export async function upsertUserTurn(
  sb: Sb,
  args: { conversation_id: string; content: string; client_turn_id?: string | null },
): Promise<ChatMessage> {
  if (!args.client_turn_id) {
    return appendMessage(sb, {
      conversation_id: args.conversation_id,
      role: 'user',
      content: args.content,
    });
  }
  const { data, error } = await fromUntyped(sb, 'golf_coachhelm_chat_messages')
    .upsert(
      {
        conversation_id: args.conversation_id,
        role: 'user',
        content: args.content,
        client_turn_id: args.client_turn_id,
      },
      { onConflict: 'conversation_id,role,client_turn_id', ignoreDuplicates: false },
    )
    .select(MESSAGE_COLUMNS)
    .single();
  if (error) throw new Error(`upsertUserTurn: ${error.message}`);
  return rowToMessage(data);
}
