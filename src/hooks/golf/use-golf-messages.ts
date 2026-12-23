'use client';

import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { createClient } from '@/lib/supabase/client';
import { sendGolfMessage, markGolfMessagesAsRead, updateGolfMessage, deleteGolfMessage, getGolfActiveTeamConversationIds, getGolfConversationParticipantIdentities } from '@/app/golf/actions/messages';
import { isSignedInAs } from '@/lib/golf/signed-in-as';
import { isTransientNetworkErrorMessage, withOneTransportRetry } from '@/lib/transient-network-error';
import type { GolfMessageRow } from '@/lib/types';
import { logError } from '@/lib/error-logging';
import { isClientDeadlineAbort } from '@/lib/client-deadline-abort';
import { describeError, postgrestErrorContext, toPostgrestError } from '@/lib/utils/describe-error';
import { observeRealtimeChannel } from '@/lib/observability/supabase/realtime';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { heldTable } from '@/lib/supabase/held-table';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { isGroupConversation } from '@/lib/golf/conversation-kind';
import {
  readCachedResource,
  writeCachedResourceIfCurrent,
  getCacheEpoch,
} from '@/lib/golf/client-resource-cache';
import { HIDDEN_FROM_ME, leaveOutHidden } from '@/lib/golf/hidden-messages';
import { beforeFilter, readBackTo, useOlderMessages, type MessageCursor, type MessagePage } from '@/hooks/golf/use-older-messages';
import { addToOutbox, markOutboxEntry, readOutbox, removeFromOutbox, waitingEntries, type OutboxEntry } from '@/lib/golf/message-outbox';

/** Pause before the single transport-failure retry of a message send. */
const SEND_TRANSPORT_RETRY_DELAY_MS = 750;

/**
 * What `sendMessage` throws when the device is offline and the outbox could not keep the message (no signed-in id, or
 * storage refused the write): the row is already in the thread, marked Not delivered.
 */
export const OFFLINE_SEND_ERROR = 'Not sent: this device is offline';

/** What `sendMessage` resolves to when the device is offline and the message waits in the outbox (MSG-1). */
export const QUEUED = 'queued' as const;

/**
 * How long to coalesce read-marking after messages arrive in an open thread.
 * Long enough that a burst of four lines is one write instead of four; short
 * enough that the sender's receipt turns over while they are still looking at
 * it.
 */
const MARK_READ_ON_ARRIVAL_DEBOUNCE_MS = 900;
const MAX_IDENTITY_CONVERSATIONS_PER_REQUEST = 100;

/** The newest messages a thread opens with; older ones come a page at a time as the reader scrolls up. */
const THREAD_PAGE = 200;

export interface GolfConversationParticipant {
  id: string;
  name: string;
  subtitle: string;
  avatar: string | null;
  type: 'coach' | 'player' | 'member';
}

interface CoachLookup {
  id: string;
  user_id: string | null;
  full_name: string | null;
  title: string | null;
  avatar_url: string | null;
}

interface PlayerLookup {
  id: string;
  user_id: string | null;
  first_name: string | null;
  last_name: string | null;
  graduation_year: number | null;
  avatar_url: string | null;
}

/** Resolve the other member without inventing a name or role when the profile is absent. */
export function resolveConversationParticipant(
  otherUserId: string | undefined,
  coachByUserId: ReadonlyMap<string, CoachLookup>,
  playerByUserId: ReadonlyMap<string, PlayerLookup>,
): GolfConversationParticipant | undefined {
  if (!otherUserId) return undefined;

  const coach = coachByUserId.get(otherUserId);
  if (coach) {
    return {
      id: otherUserId,
      name: coach.full_name?.trim() || 'Coach',
      subtitle: coach.title?.trim() || 'Golf Coach',
      avatar: coach.avatar_url,
      type: 'coach',
    };
  }

  const player = playerByUserId.get(otherUserId);
  if (player) {
    return {
      id: otherUserId,
      name: [player.first_name, player.last_name].filter(Boolean).join(' ').trim() || 'Player',
      subtitle: player.graduation_year ? `Class of ${player.graduation_year}` : 'Golf Player',
      avatar: player.avatar_url,
      type: 'player',
    };
  }

  return {
    id: otherUserId,
    name: 'Conversation member',
    subtitle: '',
    avatar: null,
    type: 'member',
  };
}

/**
 * The last-message PREVIEW carried on a conversation row — not a message.
 *
 * `get_golf_conversations_with_details` returns exactly three scalars about the
 * newest message (`last_message_content`, `last_message_at`,
 * `last_message_sender_id`); it does not return that message's id, and it does
 * not return its read state. This type therefore has three fields and no more.
 *
 * It used to be typed `GolfMessageRow`, which forced the transform to invent
 * the missing columns: every conversation's preview was built with a literal
 * `id: ''` and `read: false` (G-15, §16.1). A consumer keyed on
 * `last_message.id` would have found every conversation in the inbox sharing
 * one empty id, and `read` was a constant lie about a real column.
 *
 * Narrowing the type rather than grepping for the literal is what actually
 * proves nothing consumed the fabrication: the compiler now rejects any read
 * of `.id` or `.read` here. This mirrors what baseball already does honestly
 * in `src/hooks/use-messages.ts` (content / sent_at / sender_id, no id).
 */
export interface GolfConversationLastMessage {
  content: string;
  /** `last_message_at` is nullable in the function's own signature. */
  created_at: string | null;
  sender_id: string | null;
}

export interface GolfConversationWithMeta {
  id: string;
  created_at: string;
  updated_at: string;
  last_message?: GolfConversationLastMessage | null;
  unread_count: number;
  other_participant?: GolfConversationParticipant;
  // Group conversation fields
  is_group?: boolean;
  title?: string | null;
  participant_count?: number;
  /**
   * G-33 / D-03a — who is in this group, and who made it.
   *
   * Both facts existed one step upstream and were dropped by the transform, so
   * every group conversation reached the UI having lost them:
   *
   * - `participant_ids` is returned by `get_golf_conversations_with_details`
   *   itself (`participant_ids uuid[]`, baseline migration :2810) and was set
   *   to a literal `[]` on the supplemental team-chat path. The RPC-origin
   *   rows always carried real ids; nothing downstream could see either.
   * - `creator_id` is `c.created_by AS creator_id` in the same function
   *   (:2820) AND is set on the supplemental push, so it is present on BOTH
   *   paths — this corrects G-34's reading, which inferred the RPC branch
   *   never populates it. D-03a's Admin pill reads exactly this column;
   *   `golf_conversation_participants` has no role column of any kind, and
   *   `users.role = 'admin'` means *platform* super-admin, which would badge
   *   the wrong account in both directions (§24.5).
   *
   * Optional rather than required because a row that predates a refetch, or
   * one built by a test fixture, must be able to say "I don't know" — the
   * member list and the pill render from real data or not at all, never from
   * a placeholder.
   */
  participant_ids?: string[];
  creator_id?: string | null;
  /**
   * The team's channel (`golf_conversations.is_team_channel`). A team of one player has a two-person channel, which by
   * count alone looks like a direct thread; Clubhouse keeps a message meant for one person out of it (F-0003).
   */
  is_team_channel?: boolean;
  /**
   * The read of this group's latest message failed, so `last_message` is unknown, not absent: the rail must not say
   * "No messages yet" (CH-7219). Set only on a failed read.
   */
  last_message_failed?: boolean;
}

// Extended message type with read receipt info
export interface GolfMessage extends Omit<GolfMessageRow, 'notify_anyway' | 'notify_anyway_pushed_at'> {
  isRead?: boolean; // Whether the other participant has read this message
  /**
   * P-10 Notify anyway. Present on a load (once the migration is applied), a realtime payload or an optimistic row: `notify_anyway`
   * is the coach's flag as the database kept it, `notify_anyway_pushed_at` is set by the fan-out once a push really went out (the caption keys on it).
   */
  notify_anyway?: boolean | null;
  notify_anyway_pushed_at?: string | null;
  /**
   * CLIENT-ONLY, and only ever set on an optimistic row whose send failed
   * (G-19). It is never selected, never written, and no realtime payload
   * carries it — a row that came back from the database always leaves this
   * undefined.
   *
   * It exists because the previous behaviour on a failed send was to remove
   * the optimistic bubble from the thread, which deletes what the user wrote
   * and leaves a toast as the only trace. §9.2 requires the message to be
   * RETAINED, shown muted, and offered a retry.
   */
  sendFailed?: boolean;
  /**
   * WHY the send failed, in the only two classes we can actually distinguish
   * (G-20b, §9.5).
   *
   * `refused` — the server answered and said no. `fetch` resolved, so the
   * request demonstrably arrived; whatever it says is the truth.
   *
   * `unknown` — the transport died and there is no answer to read. The POST
   * may have committed with only the response lost, which is exactly the case
   * §9.5 says must NOT be reported as a definitive failure: "An unknown commit
   * outcome uses Checking status or Confirmation unavailable, not a red
   * definitive failure that invites duplication."
   *
   * Only these two, deliberately. §9.5 names eight outcomes, but M03C's F3
   * documents this one collapse as the gap; the other six have no evidence
   * asking for them and are not invented here.
   */
  sendOutcome?: 'refused' | 'unknown';
  /**
   * CLIENT-ONLY: an optimistic row the server hasn't echoed yet (P-1 Seen by: a message still sending carries no
   * receipt). The realtime echo and every fetch replace the row without it.
   */
  pending?: boolean;
  /**
   * CLIENT-ONLY (MSG-1): written with no signal, the row waits in the outbox (`@/lib/golf/message-outbox`) and sends
   * itself when the signal returns. Never sent yet, so it is neither failed nor pending; it carries no receipt and takes
   * no actions but Send now and Delete. Rebuilt from the outbox on every load, so a reload keeps it.
   */
  waiting?: boolean;
}

/**
 * Every current member's `last_read_at` in a conversation (P-1 Seen by). `error` keeps the last map it held, so a
 * failed refetch never draws a false zero; a viewer missing from the members (removed) is an error with no map.
 */
export interface GolfReadMarks {
  status: 'loading' | 'ready' | 'error';
  byUser: ReadonlyMap<string, string | null>;
  /** When a member added later starts reading (`sees_from`); a member who reads everything has no entry. */
  startByUser?: ReadonlyMap<string, string>;
}

type SeatRow = { user_id: string; last_read_at: string | null; sees_from?: string | null };

/** A cached read map's entries; one saved before starts were kept has no third value. */
type CachedReadMark = [userId: string, lastReadAt: string | null, seesFrom?: string | null];

/** The marks a cached read map or a fresh read holds. */
function readMarksOf(entries: ReadonlyArray<CachedReadMark>): GolfReadMarks {
  return {
    status: 'ready',
    byUser: new Map(entries.map(([id, read]) => [id, read])),
    startByUser: new Map(entries.flatMap(([id, , from]) => (from ? [[id, from] as const] : []))),
  };
}

/** One member's start as a realtime row gives it: no word on it leaves the map alone. */
function withSeatStart(prev: ReadonlyMap<string, string> | undefined, userId: string, seesFrom: string | null | undefined): ReadonlyMap<string, string> | undefined {
  if (seesFrom === undefined || (prev?.get(userId) ?? null) === seesFrom) return prev;
  const next = new Map(prev);
  if (seesFrom) next.set(userId, seesFrom);
  else next.delete(userId);
  return next;
}

/**
 * `sees_from` is HELD (20261223050000, supabase/migrations/HELD.md): until it is applied the column is missing and
 * `database.ts` does not name it. The first read finds that out (42703) and reads again without it, and this browser
 * remembers it for a few minutes, so a thread doesn't fail a read each time it opens. After the apply and
 * `npm run db:types`, the cast and the second read go.
 */
const NO_START_COLUMN_TTL_MS = 5 * 60_000;
let noStartColumnUntil = 0;

/** Every current member's read mark and start in a conversation. */
async function readSeats(supabase: ReturnType<typeof createClient>, conversationId: string) {
  const read = (columns: string) =>
    supabase
      .from('golf_conversation_participants')
      .select(columns as 'user_id, last_read_at')
      .eq('conversation_id', conversationId);
  if (Date.now() >= noStartColumnUntil) {
    const full = await read('user_id, last_read_at, sees_from');
    if (full.error?.code !== '42703') return full;
    noStartColumnUntil = Date.now() + NO_START_COLUMN_TTL_MS;
  }
  return read('user_id, last_read_at');
}

/** The viewer-scoped cache key of a conversation's read map. */
export function readMarksCacheKey(conversationId: string, viewerUserId: string): string {
  return `golf.readmarks:${conversationId}:${viewerUserId}`;
}

/** A read only ever moves forward: an older or equal `last_read_at` for someone is ignored (out-of-order realtime). */
export function monotonicReadMark(prev: ReadonlyMap<string, string | null>, userId: string, lastReadAt: string | null): ReadonlyMap<string, string | null> {
  if (!lastReadAt) return prev;
  const held = prev.get(userId);
  if (held && Date.parse(held) >= Date.parse(lastReadAt)) return prev;
  const next = new Map(prev);
  next.set(userId, lastReadAt);
  return next;
}

/** One member's seen time for a message; `exact` is false when it is the read mark that covered it, not a recorded open. */
export type GolfSeenTime = { userId: string; seenAt: string; exact: boolean };

/**
 * P-1 slice 9: per-message seen times from `golf_message_seen_times`. The migration is HELD, so until it is applied
 * the function is missing and this returns 'unavailable' (PGRST202 / 42883) and the list keeps its count-only rows.
 * Any other failure returns null: the caller shows what it already had, never a false zero.
 */
export async function fetchSeenTimes(
  supabase: Pick<ReturnType<typeof createClient>, 'rpc'>,
  messageId: string,
): Promise<GolfSeenTime[] | 'unavailable' | null> {
  // Not in the generated types until the held migration is applied.
  const rpc = supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
  try {
    const { data, error } = await rpc('golf_message_seen_times', { p_message_id: messageId });
    if (error) return error.code === 'PGRST202' || error.code === '42883' ? 'unavailable' : null;
    if (!Array.isArray(data)) return null;
    return data
      .filter((r): r is { user_id: string; seen_at: string; exact: boolean | null } => typeof r?.user_id === 'string' && typeof r?.seen_at === 'string')
      .map((r) => ({ userId: r.user_id, seenAt: r.seen_at, exact: r.exact === true }));
  } catch {
    return null;
  }
}

// Keep old name for backward compatibility
export type MessageWithReadStatus = GolfMessage;

/**
 * Apply one realtime `golf_messages` UPDATE to the local list.
 *
 * Exported and pure so the property that matters can actually be asserted:
 * when nothing this component RENDERS has changed, it returns the SAME array
 * reference, and React skips the re-render.
 *
 * That bail-out is load-bearing. Opening a thread causes these events —
 * `fetchMessages` ends by calling `markGolfMessagesAsRead`, which flips
 * `read = true` on every message someone else sent, so a group thread with N
 * such messages emits N UPDATEs immediately. Rebuilding the array each time
 * produced N identical lists and re-rendered the thread N times, which is the
 * "it loads and then instantly loads again" a coach reported, and why the
 * thread would not stay where scroll-to-bottom had just put it.
 */
export function applyRealtimeMessageUpdate<
  T extends { id: string; content: string; edited_at: string | null; is_deleted?: boolean | null; payload?: unknown; notify_anyway_pushed_at?: string | null; has_attachments?: boolean | null },
>(prev: T[], updated: T): T[] {
  if (updated.is_deleted) {
    if (!prev.some((msg) => msg.id === updated.id)) return prev;
    return prev.filter((msg) => msg.id !== updated.id);
  }

  const idx = prev.findIndex((msg) => msg.id === updated.id);
  if (idx === -1) return prev;

  const current = prev[idx]!;
  // A poll's sender closing it changes only `payload` (closeGolfPoll), so it is compared too; without it the card
  // would keep taking votes on every screen but the sender's until a refetch.
  const payloadChanged = 'payload' in updated && JSON.stringify(current.payload ?? null) !== JSON.stringify(updated.payload ?? null);
  // P-10: the "Notified anyway" caption renders from `notify_anyway_pushed_at`, which the fan-out stamps after the insert, so a change in it is a
  // change in what is rendered. A payload that carries no such column (the migration is held) leaves it as it was.
  const stamped = updated.notify_anyway_pushed_at !== undefined && (updated.notify_anyway_pushed_at ?? null) !== (current.notify_anyway_pushed_at ?? null);
  // The sender flags a message after inserting it and unflags it when the upload fails (message-attachments.ts), so a
  // recipient who already holds the row must follow the flag or the files never appear (or a ghost chip never leaves).
  const attachmentsChanged = typeof updated.has_attachments === 'boolean' && updated.has_attachments !== !!current.has_attachments;
  if (current.content === updated.content && current.edited_at === updated.edited_at && !payloadChanged && !stamped && !attachmentsChanged) {
    return prev;
  }

  const next = prev.slice();
  next[idx] = {
    ...current,
    content: updated.content,
    edited_at: updated.edited_at,
    ...(payloadChanged ? { payload: updated.payload } : {}),
    ...(stamped ? { notify_anyway_pushed_at: updated.notify_anyway_pushed_at } : {}),
    ...(attachmentsChanged ? { has_attachments: updated.has_attachments } : {}),
  };
  return next;
}

/**
 * Order two messages by `created_at`, tie-broken by `id`.
 *
 * `created_at` is nullable in the schema, and a comparator doing date
 * arithmetic on `null`/an unparsable string yields `NaN`, which sorts
 * nowhere consistently. Treat an unparsable timestamp as "sorts after
 * everything with a real one" rather than let it corrupt the ordering.
 */
function compareByCreatedAtThenId(
  a: { readonly id: string; readonly created_at: string | null },
  b: { readonly id: string; readonly created_at: string | null },
): number {
  const at = a.created_at ? Date.parse(a.created_at) : NaN;
  const bt = b.created_at ? Date.parse(b.created_at) : NaN;
  const aValid = !Number.isNaN(at);
  const bValid = !Number.isNaN(bt);
  if (aValid && bValid && at !== bt) return at - bt;
  if (aValid !== bValid) return aValid ? -1 : 1;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * Apply one realtime `golf_messages` INSERT to the local list.
 *
 * Exported and pure for the same reason as `applyRealtimeMessageUpdate`
 * above: this is a merge/ordering algorithm, and it deserves a test that
 * does not have to stand up a realtime channel + auth harness to exercise
 * it.
 *
 * Reconciliation with an optimistic row matches on the id ALONE.
 * `sendMessage` inserts the client-generated id that `useGolfMessages`
 * already rendered the optimistic row under AS the row's real
 * `golf_messages.id` (a normal `DEFAULT uuid_generate_v4()` column, not
 * GENERATED ALWAYS — a client-supplied override is a legitimate insert, not
 * a workaround), so the optimistic row and its echo carry the SAME id from
 * the start. That replaces the old "first `optimistic-*` row from me"
 * heuristic — which reconciled the WRONG message when two sends were in
 * flight and their echoes arrived out of order — with an exact match: there
 * is no longer any ambiguity to resolve, and a mismatched send can no longer
 * mismatch a receive.
 *
 * On a match: replace IN PLACE, never reorder. The optimistic row already
 * rendered at the position its sender is looking at; re-sorting it by the
 * server's `created_at` (never earlier than the optimistic client
 * timestamp, and essentially never equal to it) would move a bubble the
 * user just watched appear out from under them — this hook's own history
 * (P258, F124, the 2026-08-31 churn fix above) is about exactly that kind
 * of self-inflicted reflow. This also folds in the old plain "avoid
 * duplicates" guard: any exact id match, from any sender, replaces in
 * place instead of appending a second copy.
 *
 * On no match (a message from someone else, or our own echo arriving with
 * no local optimistic row to meet — e.g. a second tab, or a channel that
 * reconnected mid-send): insert in `created_at` order instead of always
 * appending, so two people sending near-simultaneously still render in the
 * order their messages were created rather than the order their INSERTs
 * happened to arrive over the wire. The common case — the feed already
 * arriving in order — stays an O(1) append; only an out-of-order arrival
 * pays for the scan.
 */
export function applyRealtimeMessageInsert<
  T extends { id: string; created_at: string | null },
>(prev: T[], inserted: T): T[] {
  const idx = prev.findIndex((m) => m.id === inserted.id);
  if (idx !== -1) {
    const current = prev[idx]!;
    if (current === inserted) return prev;
    const next = prev.slice();
    next[idx] = inserted;
    return next;
  }

  const last = prev[prev.length - 1];
  if (!last || compareByCreatedAtThenId(last, inserted) <= 0) {
    return [...prev, inserted];
  }

  let pos = prev.length;
  while (pos > 0 && compareByCreatedAtThenId(prev[pos - 1]!, inserted) > 0) {
    pos--;
  }
  const next = prev.slice();
  next.splice(pos, 0, inserted);
  return next;
}

/**
 * A collision-proof id for the optimistic row, threaded through to the
 * server as `golf_messages.id` (see `sendMessage` / `applyRealtimeMessageInsert`
 * above). Was an `optimistic-` prefix glued to a millisecond timestamp — two
 * sends in the same millisecond produced the SAME id, which corrupted both
 * the dedupe guard and, before this rewrite, the reconciliation search.
 *
 * Prefers `crypto.randomUUID`; falls back to a Math.random-seeded v4-shaped
 * string on engines/contexts where it's unavailable (older WKWebView,
 * non-secure contexts — this repo ships iOS Capacitor and Android, see
 * `newKey()` in useCoachHelmChat.ts for the same guard on the same
 * platforms). The fallback MUST stay UUID-shaped: it is optionally sent to
 * the server as `client_message_id`, which `MessageSchemas.send` validates
 * with `z.string().uuid()` — a malformed id would fail that validation and
 * turn every send on an affected device into a hard failure instead of a
 * merely lower-entropy one.
 */
function generateClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Cache key for one thread's last fetched page, scoped by VIEWER as well as
 * conversation. `MessageWithReadStatus.isRead` is viewer-relative (computed
 * against `otherParticipantLastReadAt`, itself resolved as "the participant
 * who is not me" — see `fetchOtherParticipantReadStatus`), so an unscoped key
 * would let one participant's read-receipt view leak into another
 * participant's paint of the same shared conversationId on a shared device.
 */
export function messagesCacheKey(conversationId: string, viewerUserId: string): string {
  return `golf.messages:${conversationId}:${viewerUserId}`;
}

/**
 * Cache key for one viewer's conversation rail, scoped by their ACTIVE team.
 * `loadGolfConversationRail` narrows a multi-team head coach's rail to
 * `getGolfActiveTeamConversationIds()` (the `golf_active_team` cookie); an
 * unscoped key would keep painting the team they just switched AWAY from —
 * `TeamSwitcher`'s `router.refresh()` re-renders Server Components but does
 * not reset this client-side cache or remount the hook. `teamId` omitted
 * (players, single-team coaches) falls back to the unscoped key so their
 * rail — never team-filtered in the first place — is unaffected.
 */
export function conversationsCacheKey(userId: string, teamId?: string | null): string {
  return teamId ? `golf.conversations:${userId}:${teamId}` : `golf.conversations:${userId}`;
}

/**
 * Optimistic rows that never reached the server are client-only state; they
 * must not be revived from cache as if they had been sent.
 */
function cacheableMessages(rows: MessageWithReadStatus[]): MessageWithReadStatus[] {
  // The newest page only: a conversation read far back would otherwise fill this device's storage.
  return rows.filter((m) => !m.sendFailed && !m.waiting).slice(-THREAD_PAGE);
}

/**
 * A text kept in the outbox, as the thread draws it: waiting, or (once a drain tried it) refused or unconfirmed. Its id,
 * text, quote and time are the ones it was written with.
 */
export function outboxRow(e: OutboxEntry, senderId: string): MessageWithReadStatus {
  return {
    id: e.id,
    conversation_id: e.conversationId,
    sender_id: senderId,
    content: e.content,
    read: false,
    has_attachments: false,
    created_at: e.createdAt,
    edited_at: null,
    is_deleted: false,
    is_test: false,
    kind: 'text',
    payload: null,
    pinned_at: null,
    pinned_by: null,
    reply_to_id: e.replyToId,
    ...(e.notifyAnyway ? { notify_anyway: true } : {}),
    ...(e.state ? { sendFailed: true, sendOutcome: e.state } : { waiting: true }),
  } as MessageWithReadStatus;
}

/**
 * `rows` with the open conversation's outbox drawn in: each entry not already in the list joins it in time order, a
 * waiting row the outbox no longer holds is dropped (it was sent or tried meanwhile), and an entry the server's list
 * already holds is forgotten (it arrived). Pure but for that last, so every load path can run it.
 */
export function withOutbox(rows: MessageWithReadStatus[], userId: string | null | undefined, conversationId: string): MessageWithReadStatus[] {
  if (!userId || !conversationId) return rows;
  const entries = readOutbox(userId, conversationId);
  const held = new Set(entries.map((e) => e.id));
  const kept = rows.filter((m) => !(m.waiting && m.conversation_id === conversationId && !held.has(m.id)));
  const ids = new Set(kept.map((m) => m.id));
  const add: MessageWithReadStatus[] = [];
  for (const e of entries) {
    const there = kept.find((m) => m.id === e.id);
    if (there && !there.waiting && !there.sendFailed && !there.pending) removeFromOutbox(userId, conversationId, e.id);
    else if (!ids.has(e.id)) add.push(outboxRow(e, userId));
  }
  if (!add.length && kept.length === rows.length) return rows;
  return [...kept, ...add].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

/** What a drain did with one outbox entry, for the open thread to draw. `waiting`: the wire failed, so it waits again. */
export type OutboxPhase = 'sending' | 'sent' | 'refused' | 'waiting';

/**
 * How a drain ended: `done` (nothing left waiting it could send), `offline` (the device says so; the next `online` event
 * drains), or `stalled` (a send failed on the wire with the device saying it is online, as WKWebView's "Load failed"
 * does while the radio comes back; the caller drains again after DRAIN_BACKOFF_MS), or `not-theirs` (someone else is signed
 * in on this browser now, or nobody: what waits stays its writer's, and goes the next time the app opens as them).
 */
export type DrainOutcome = 'done' | 'offline' | 'stalled' | 'not-theirs';

/** MSG-1: the waits before draining again after a stalled drain; the last repeats. An `online` event starts over. */
export const DRAIN_BACKOFF_MS = [2_000, 5_000, 15_000, 30_000] as const;

type OutboxListener = (entry: OutboxEntry, phase: OutboxPhase) => void;
/** Who redraws as a waiting message goes: the open thread, whichever part of the page started the drain. */
const outboxListeners = new Set<OutboxListener>();
const outboxPhase: OutboxListener = (entry, phase) => outboxListeners.forEach((l) => l(entry, phase));

/** One drain at a time on this page: a second call (signal back, Send now, a new send) waits behind the one running. */
let drainChain: Promise<unknown> = Promise.resolve();

/**
 * The one way a message leaves this page, whoever starts it (the composer, Try again, the outbox): with the person who
 * wrote it, so the server refuses it when anyone else is signed in by the time it arrives.
 */
function sendAs(writerId: string | null | undefined, m: Pick<OutboxEntry, 'id' | 'conversationId' | 'content' | 'replyToId' | 'notifyAnyway'>) {
  return sendGolfMessage(m.conversationId, m.content, m.id, m.replyToId ?? null, {
    ...(writerId ? { writerId } : {}),
    ...(m.notifyAnyway ? { notifyAnyway: true } : {}),
  });
}
const heldForWriter = (result: unknown): boolean => (result as { notWriter?: boolean } | null | undefined)?.notWriter === true;

/**
 * MSG-1: send the signed-in user's waiting messages, oldest first, each under the id it was written with. Running one
 * again is safe: a second insert of the same id collides on the primary key, and the action confirms it is this sender's
 * own row and answers success before any fan-out (sendMessage's 23505 path), so nothing is posted or pushed twice. That
 * is why a send that fails on the wire stays WAITING here (unlike a composer send, which reads "Couldn't confirm" and
 * leaves the retry to the person, 71501): the drain stops there, so nothing overtakes it, and the caller tries again
 * after a backoff. Only a refusal (the server answered no) is kept as Not delivered for its thread to show. The open
 * thread hears of each one (`outboxListeners`), because the shell drains too, from any page. Only `userId`'s own outbox
 * is read: a list another person left on this device never sends. The page can outlive its session, so who is signed in
 * is checked again before each one, here and by the server.
 */
export function drainMessageOutbox(userId: string | null | undefined): Promise<DrainOutcome> {
  if (!userId) return Promise.resolve('done');
  const run = drainChain.then(async (): Promise<DrainOutcome> => {
    const tried = new Set<string>();
    for (;;) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
      const next = waitingEntries(userId).find((e) => !tried.has(e.id));
      if (!next) return 'done';
      tried.add(next.id);
      if (!(await isSignedInAs(userId))) return 'not-theirs';
      outboxPhase(next, 'sending');
      let phase: OutboxPhase;
      try {
        const result = await withOneTransportRetry(() => sendAs(userId, next), SEND_TRANSPORT_RETRY_DELAY_MS);
        if (heldForWriter(result)) {
          outboxPhase(next, 'waiting');
          return 'not-theirs';
        }
        phase = result && result.success && !('error' in result && result.error) ? 'sent' : 'refused';
      } catch (error) {
        const onWire = isTransientNetworkErrorMessage(error instanceof Error ? error.message : String(error));
        phase = onWire ? 'waiting' : 'refused';
        if (!onWire) {
          logError(
            error instanceof Error ? error : new Error(String(error)),
            { component: 'useGolfMessages', action: 'send-outbox-message', sport: 'golf', conversationId: next.conversationId },
            'high',
          );
        }
      }
      if (phase === 'sent') removeFromOutbox(userId, next.conversationId, next.id);
      else if (phase === 'refused') markOutboxEntry(userId, next.conversationId, next.id, 'refused');
      outboxPhase(next, phase);
      if (phase === 'waiting') return navigator.onLine === false ? 'offline' : 'stalled';
    }
  });
  drainChain = run.catch(() => undefined);
  return run;
}

const noopSubscribe = () => () => {};

/**
 * True when this render may read the client resource cache synchronously.
 *
 * The cache lives in sessionStorage (and a module-level Map filled from it),
 * which the server render cannot see. Reading it inside a `useState`
 * initializer during HYDRATION painted cached rows over a server skeleton and
 * React threw #418 (audit HYD-01). `useSyncExternalStore` returns the server
 * snapshot (`false`) on the server and during hydration, and the client
 * snapshot (`true`) on every client-only render, so a client navigation back
 * to Messages still warm-starts on its first render while the hydration pass
 * matches the server markup. Hooks that seed empty because of this repaint
 * from the cache in a mount effect.
 */
/**
 * A read or write cut off because the reader left: the thread was closed or the page navigated away while it was in
 * flight, and the browser cancelled the request (WebKit "Load failed" / "Fetch is aborted", an AbortError). Nothing is
 * wrong and nobody is looking, so it is not logged as a failure (audit 2026-11-18, P2). The same failure while the
 * reader is still here is a real one and stays visible.
 */
export function cutOffByLeaving(err: unknown, left: boolean): boolean {
  if (!left) return false;
  const name = typeof err === 'object' && err !== null ? (err as { name?: unknown }).name : undefined;
  const text = describeError(err);
  return name === 'AbortError' || /\baborterror\b|\baborted\b/i.test(text) || isClientDeadlineAbort(err) || isTransientNetworkErrorMessage(text);
}

/** The reader has left `id`: the hook unmounted, or the open thread is another one. */
function threadLeft(left: { current: boolean }, live: { current: string | null | undefined }, id: string | null | undefined): boolean {
  return left.current || live.current !== id;
}

function useCanReadClientCache(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/**
 * @param viewerUserId The signed-in user's id when the caller already has it
 *   (FairwayMessages does, via `useGolfUser()`). Passing it skips the
 *   `auth.getUser()` network round trip that otherwise gates the first query.
 */
export interface UseGolfMessagesOptions {
  /**
   * How long a typer stays shown after their last event (Clubhouse Messages redesign passes 5000 with its flag on). Default 3000,
   * today's. Each typer in `typingUserIds` expires on their own.
   */
  typingExpiryMs?: number;
  /**
   * Hold back mark-as-read until the viewer engages with the thread (audit
   * DATA-01). Desktop auto-opens the first conversation beside the rail; that
   * is the product showing a thread, not the person reading it, so it must not
   * clear their unread badge or flip the sender's receipt. While true, neither
   * the load-time mark nor the on-arrival mark fires. The caller clears it on
   * engagement and calls `markRead()`.
   */
  deferMarkRead?: boolean;
}

export function useGolfMessages(
  conversationId: string,
  viewerUserId?: string | null,
  options: UseGolfMessagesOptions = {},
) {
  // Read through a ref so toggling it never re-creates fetchMessages or
  // re-runs the fetch+subscribe effect (see use-golf-messages.single-load).
  const deferMarkReadRef = useRef(options.deferMarkRead === true);
  deferMarkReadRef.current = options.deferMarkRead === true;
  // Warm start: the last fetched page for this thread, if we have seen it
  // this session. Painted immediately; the fetch below refreshes it silently.
  // Requires the viewer id UP FRONT (only available when the caller hands it
  // in) — the cache key is viewer-scoped, so without it there is nothing safe
  // to read yet.
  // Not during hydration: see useCanReadClientCache. The conversationId effect
  // below repaints from the cache right after a hydrating mount.
  const canReadCache = useCanReadClientCache();
  const warm =
    canReadCache && conversationId && viewerUserId
      ? readCachedResource<MessageWithReadStatus[]>(messagesCacheKey(conversationId, viewerUserId))
      : null;
  const [messages, setMessages] = useState<MessageWithReadStatus[]>(warm?.data ?? []);
  const [loading, setLoading] = useState(!warm);
  // Distinguishes "this thread failed to load" from "this thread is truly empty".
  // A swallowed query error used to surface as the honest-empty state (P258); the
  // consumer (MessageThreadPane) reads this to render a recoverable error instead.
  const [error, setError] = useState<boolean>(false);
  const [otherParticipantLastReadAt, setOtherParticipantLastReadAt] = useState<string | null>(null);
  const warmMarks =
    canReadCache && conversationId && viewerUserId
      ? readCachedResource<CachedReadMark[]>(readMarksCacheKey(conversationId, viewerUserId))
      : null;
  const [readMarks, setReadMarks] = useState<GolfReadMarks>(() =>
    warmMarks?.data ? readMarksOf(warmMarks.data) : { status: 'loading', byUser: new Map() },
  );
  // A thread switch must never paint the previous group's receipts, even while the new read is pending or fails.
  const marksScope = `${conversationId}\u0000${viewerUserId ?? ''}`;
  const [readMarksScope, setReadMarksScope] = useState(marksScope);
  if (readMarksScope !== marksScope) {
    setReadMarksScope(marksScope);
    setReadMarks(warmMarks?.data ? readMarksOf(warmMarks.data) : { status: 'loading', byUser: new Map() });
    setOtherParticipantLastReadAt(null);
  }
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const typerTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const typingExpiryMs = options.typingExpiryMs ?? 3000;
  const typingExpiryRef = useRef(typingExpiryMs);
  typingExpiryRef.current = typingExpiryMs;
  const [currentUserId, setCurrentUserId] = useState<string | null>(viewerUserId ?? null);
  /**
   * The same value, readable without becoming a dependency.
   *
   * `currentUserId` resolves ASYNCHRONOUSLY from `auth.getUser()`, so it is
   * null on the first render and a string a moment later. It was a dependency
   * of `fetchOtherParticipantReadStatus`, which was a dependency of
   * `fetchMessages`, which was a dependency of the effect that fetches the
   * thread AND opens the realtime channel. One late-arriving id therefore
   * rebuilt that entire chain and re-ran the effect:
   *
   *   mount            -> fetch #1 -> loading false -> thread scrolls to latest
   *   id resolves      -> fetch #2 -> loading TRUE again -> container remounts
   *                                   at scrollTop 0, and the one-shot
   *                                   scroll-to-latest sentinel was already
   *                                   consumed by fetch #1, so nothing put it
   *                                   back.
   *
   * That is both halves of what was reported on 2026-08-31: "whenever messages
   * loads, it instantly loads again", and threads opening at the oldest
   * message instead of the newest. Reading the id through a ref keeps every
   * callback identity stable, so the thread is fetched and subscribed exactly
   * once per conversation.
   */
  const currentUserIdRef = useRef<string | null>(viewerUserId ?? null);
  /**
   * The cache epoch as of THIS hook instance's mount — captured once, never
   * re-read at write time.
   *
   * `clearAllCachedResources()` (client-resource-cache.ts) bumps a module-level
   * epoch on every golf sign-out. The fetch-path writes above capture
   * `getCacheEpoch()` BEFORE their `await`, so a clear landing during the fetch
   * makes the captured epoch stale by the time the write runs. The realtime
   * "keep warm copy current" effect below has no such gap: `setMessages` from a
   * realtime handler runs synchronously, so a `getCacheEpoch()` read on the line
   * immediately before its own write could never observe a clear — there is no
   * `await` between the two for one to land in. That made the guard a no-op: a
   * realtime insert or update landing AFTER a sign-out's
   * `clearAllCachedResources()` (the hook can still be mounted for a beat while
   * unmount is in flight) would read the POST-clear epoch on both sides of the
   * comparison and write the signed-out viewer's messages straight back into
   * the cache it was just cleared from.
   *
   * Comparing against the epoch captured HERE, at mount, instead fixes that:
   * once a clear happens, `getCacheEpoch()` no longer equals
   * `cacheEpochAtMountRef.current` and stays that way for the rest of this hook
   * instance's life, so every write below — not just the one in flight when the
   * clear happened — is blocked from that point on.
   */
  const cacheEpochAtMountRef = useRef<number>(getCacheEpoch());
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastTypingBroadcastRef = useRef<number>(0);
  const supabaseRef = useRef(createClient());
  const channelRef = useRef<ReturnType<typeof supabaseRef.current.channel> | null>(null);
  const supabase = supabaseRef.current;

  // Get current user ID on mount — only when the caller could not hand it in.
  useEffect(() => {
    if (viewerUserId) {
      currentUserIdRef.current = viewerUserId;
      setCurrentUserId(viewerUserId);
      return;
    }
    let mounted = true;
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user && mounted) {
        currentUserIdRef.current = user.id;
        setCurrentUserId(user.id);
      }
    };
    getUser();
    return () => {
      mounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerUserId]);

  /**
   * G-13 — the conversation currently on screen, readable from inside an
   * async closure that captured an OLDER one.
   *
   * `useGolfMessages(id)` takes the id as an ARGUMENT, not a React key, so
   * switching conversations does not remount: there is one persistent hook
   * instance owning one `messages` state. An in-flight fetch for conversation A
   * therefore resolves into whatever thread is open by then, and wrote A's
   * messages, loading and error into B's view. Recreating the `useCallback` on
   * an id change does not help — a new callback identity cannot cancel a
   * promise the old one already started, and both call the same setter.
   *
   * Assigned on every render so it is never stale, and compared after every
   * await below: if the answer changed while we were waiting, the response
   * belongs to a thread nobody is looking at and is dropped.
   */
  const liveConversationIdRef = useRef(conversationId);
  // Failed sends per conversation, kept across refetches and thread switches until sent again or discarded.
  const clientOnlyRowsRef = useRef(new Map<string, MessageWithReadStatus[]>());
  const forgetClientOnly = (messageId: string) => {
    for (const [conv, list] of clientOnlyRowsRef.current) clientOnlyRowsRef.current.set(conv, list.filter((m) => m.id !== messageId));
  };
  liveConversationIdRef.current = conversationId;
  // The thread was left (the hook unmounted, the page navigated away): a request it cut off is not a failure.
  const leftRef = useRef(false);
  useEffect(() => {
    leftRef.current = false;
    return () => {
      leftRef.current = true;
    };
  }, []);

  // Fetch other participant's last_read_at for read receipts
  const fetchOtherParticipantReadStatus = useCallback(async () => {
    const uid = currentUserIdRef.current;
    if (!conversationId || !uid) return;

    const { data: participants, error: participantsError } = await readSeats(supabase, conversationId);

    if (participantsError && !cutOffByLeaving(participantsError, threadLeft(leftRef, liveConversationIdRef, conversationId))) {
      logError(
        toPostgrestError(participantsError),
        {
          component: 'useGolfMessages',
          action: 'fetch-other-participant-read-status',
          sport: 'golf',
          conversationId,
          ...postgrestErrorContext(participantsError),
        },
        'medium'
      );
    }

    // G-13: dropped if the reader moved on while this was in flight.
    if (liveConversationIdRef.current !== conversationId) return;

    if (participantsError || !participants) {
      // Keep the map held so far: a failed refetch never draws a false zero.
      setReadMarks((prev) => ({ ...prev, status: 'error' }));
      return;
    }
    if (!participants.some((p) => p.user_id === uid)) {
      // The viewer is no longer a member (removed): no receipts.
      setReadMarks({ status: 'error', byUser: new Map() });
      return;
    }
    const entries = (participants as SeatRow[]).map((p): CachedReadMark => [p.user_id, p.last_read_at, p.sees_from ?? null]);
    setReadMarks(readMarksOf(entries));
    if (getCacheEpoch() === cacheEpochAtMountRef.current) {
      writeCachedResourceIfCurrent(readMarksCacheKey(conversationId, uid), entries, cacheEpochAtMountRef.current);
    }
    // Direct threads only (exactly two members): "the other participant" is meaningless in a group, which used to
    // keep an arbitrary member's time here (P-1 8.1). A group never sets isRead.
    if (participants.length === 2) {
      const otherParticipant = participants.find(p => p.user_id !== uid);
      if (otherParticipant) setOtherParticipantLastReadAt(otherParticipant.last_read_at);
    } else {
      setOtherParticipantLastReadAt(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  const fetchOtherParticipantReadStatusRef = useRef(fetchOtherParticipantReadStatus);
  fetchOtherParticipantReadStatusRef.current = fetchOtherParticipantReadStatus;
  const readMarksSizeRef = useRef(0);
  readMarksSizeRef.current = readMarks.byUser.size;
  // P-1: back from the background (iOS pauses the socket), read the map again.
  useEffect(() => {
    if (!conversationId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') void fetchOtherParticipantReadStatusRef.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [conversationId]);

  /** One page of the thread, newest first: the newest messages, or the ones before a message already loaded. */
  const readPage = useCallback(
    async (id: string, limit: number, before: MessageCursor | null): Promise<MessagePage<MessageWithReadStatus>> => {
      const readPlain = () => {
        const page = supabase
          .from('golf_messages')
          // `has_attachments` is REQUIRED here, not decorative. MessageThreadPane
          // only calls getGolfMessageAttachments for messages whose
          // `has_attachments` is truthy, so omitting the column from this select
          // made it `undefined` on every message loaded from the database — the
          // signing fetch never fired and the bubble rendered empty.
          //
          // It looked intermittent rather than broken because the realtime INSERT
          // handler below takes `payload.new`, which is the FULL row and does
          // carry the flag. So an image was visible to whoever had the thread open
          // when it arrived, and disappeared for everyone the next time the
          // conversation was opened. That is the "Can't see pics" report from the
          // team chat: the sender saw it send, the recipients opened the thread
          // later and saw nothing.
          //
          // `kind` and `payload` are required for the same reason: a poll (P-2) is
          // `kind = 'poll'` with its question in `payload`. Without them a poll drew
          // as a card only for whoever had the thread open when it arrived, and as
          // its plain-text copy for everyone who opened the thread later.
          .select('id, conversation_id, sender_id, content, read, has_attachments, created_at, is_deleted, edited_at, reply_to_id, kind, payload')
          .eq('conversation_id', id)
          .eq('is_deleted', false)
          .eq('is_test', false);
        return (before ? page.or(beforeFilter(before)) : page).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
      };
      // P-10: the caption's two columns ride along (untyped: the migration is held, so the generated types lack them). A load that fails only
      // because they are not there yet (42703) repeats as the ordinary read; any other failure is the answer.
      const withCaption = heldTable(supabase, 'golf_messages')
        .select('id, conversation_id, sender_id, content, read, has_attachments, created_at, is_deleted, edited_at, reply_to_id, kind, payload, notify_anyway, notify_anyway_pushed_at')
        .eq('conversation_id', id)
        .eq('is_deleted', false)
        .eq('is_test', false);
      const captioned = await (before ? withCaption.or(beforeFilter(before)) : withCaption).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
      const missingColumn = !!captioned.error && (captioned.error as { code?: string }).code === '42703';
      const { data, error: pageError } = missingColumn ? await readPlain() : captioned;
      return { rows: (data ?? []) as MessageWithReadStatus[], error: pageError };
    },
    [supabase],
  );

  /** Where a message sits in the thread; null when it is gone, or was never in this conversation. */
  const locateMessage = useCallback(
    async (id: string, messageId: string): Promise<MessageCursor | null> => {
      const { data, error: locateError } = await supabase.from('golf_messages').select('id, created_at').eq('conversation_id', id).eq('id', messageId).eq('is_deleted', false).eq('is_test', false).maybeSingle();
      if (locateError) throw locateError;
      return data?.created_at ? { id: data.id, createdAt: data.created_at } : null;
    },
    [supabase],
  );

  const { older, reachOf, landed } = useOlderMessages<MessageWithReadStatus>(conversationId, {
    read: readPage,
    locate: locateMessage,
    setMessages,
    onError: (err, id) => {
      if (cutOffByLeaving(err, threadLeft(leftRef, liveConversationIdRef, id))) return;
      logError(err instanceof Error ? err : new Error(describeError(err)), { component: 'useGolfMessages', action: 'load-older', sport: 'golf', conversationId: id, ...postgrestErrorContext(err) }, 'low');
    },
  });

  const fetchMessages = useCallback(async () => {
    if (!conversationId) {
      setLoading(false);
      setError(false);
      return;
    }

    // Captured BEFORE the fetch below: if a sign-out clears the cache while
    // this request is in flight, the write at the bottom must not resurrect
    // the signed-out viewer's data (see client-resource-cache.ts).
    const fetchEpoch = getCacheEpoch();
    const uidAtStart = currentUserIdRef.current;

    // `loading` means "nothing to show yet". A thread we have already painted
    // from cache revalidates silently — flashing the skeleton over readable
    // rows is exactly the "loads again every time" the cache exists to end.
    if (!uidAtStart || !readCachedResource<MessageWithReadStatus[]>(messagesCacheKey(conversationId, uidAtStart))) {
      setLoading(true);
    }
    setError(false);
    // The newest page, then on back to the oldest message already loaded (use-older-messages.ts), newest first.
    const reachAtStart = reachOf(conversationId);
    const { rows: data, error: fetchError, more } = await readBackTo(readPage, conversationId, THREAD_PAGE, reachAtStart?.oldest ?? null);

    // P258: a failed fetch must NOT masquerade as an empty thread. Capture the
    // error so the thread can render a recoverable error state with Retry; leave
    // the existing message list untouched so a transient blip doesn't blank a
    // thread the user was already reading.
    // Cut off because the reader left the thread: nothing to report, and nobody to show it to.
    if (fetchError && cutOffByLeaving(fetchError, threadLeft(leftRef, liveConversationIdRef, conversationId))) return;
    if (fetchError) {
      console.error('[useGolfMessages] Failed to load messages:', describeError(fetchError));
      logError(
        toPostgrestError(fetchError),
        {
          component: 'useGolfMessages',
          action: 'fetch-messages',
          sport: 'golf',
          conversationId,
          ...postgrestErrorContext(fetchError),
        },
        'medium'
      );
      // G-13: an abandoned thread's failure must not surface as an error on
      // the thread the user is actually reading.
      if (liveConversationIdRef.current !== conversationId) return;
      setError(true);
      setLoading(false);
      return;
    }

    // G-13: the whole reason this guard exists — this setter is shared, and
    // an unguarded write here replaced the open thread's messages with a
    // slower response belonging to a conversation the user already left.
    if (liveConversationIdRef.current !== conversationId) return;

    const fresh = ((data || []) as MessageWithReadStatus[]).reverse();
    // An older page that landed while this read was on its way sits above what this read covers: it stays.
    const pagedMeanwhile = reachOf(conversationId)?.oldest?.id !== reachAtStart?.oldest?.id;
    if (!pagedMeanwhile) landed(conversationId, fresh[0], more);
    // currentUserIdRef.current may have resolved DURING the fetch (uidAtStart
    // was captured before it); prefer the fresh value, and skip caching
    // entirely rather than guess at an unscoped key.
    const uidNow = currentUserIdRef.current ?? uidAtStart;
    if (uidNow) writeCachedResourceIfCurrent(messagesCacheKey(conversationId, uidNow), cacheableMessages(fresh), fetchEpoch);
    // A send that failed (or is still on its way) is only on this device: a refetch, or a trip to another thread and
    // back, replaced the list with the server's and the bubble and its words were gone (audit 2026-10-31; contracts
    // 71201, 71301). They are kept beside the server's rows until sent or discarded.
    setMessages((prev) => {
      const store = clientOnlyRowsRef.current;
      for (const m of prev) {
        if (!m.sendFailed || m.conversation_id === conversationId) continue;
        const list = store.get(m.conversation_id) ?? [];
        if (!list.some((x) => x.id === m.id)) store.set(m.conversation_id, [...list, m]);
      }
      const here = new Map<string, MessageWithReadStatus>();
      for (const m of store.get(conversationId) ?? []) here.set(m.id, m);
      for (const m of prev) if ((m.sendFailed || m.pending || m.waiting) && m.conversation_id === conversationId) here.set(m.id, m);
      const keep = [...here.values()].filter((m) => !fresh.some((f) => f.id === m.id));
      store.set(conversationId, keep.filter((m) => m.sendFailed));
      if (pagedMeanwhile && fresh[0]) keep.push(...prev.filter((m) => m.conversation_id === conversationId && !here.has(m.id) && compareByCreatedAtThenId(m, fresh[0]!) < 0));
      // MSG-1: the outbox is drawn in last; it is the one source of a waiting row, so a reload keeps it.
      if (!keep.length) return withOutbox(fresh, uidNow, conversationId);
      return withOutbox([...fresh, ...keep].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), uidNow, conversationId);
    });
    setLoading(false);

    // Mark messages as read. Awaited + caught so a DB error in the server action
    // can't surface as an unhandled promise rejection and tear down the hook.
    // Clearing the unread badge for the viewer relies on this write completing:
    // it bumps the participant's last_read_at + flips read=true on others' messages,
    // which fires the realtime refetch in useGolfConversations (F124).
    try {
      if (!deferMarkReadRef.current) await markGolfMessagesAsRead(conversationId);
    } catch (err) {
      // Leaving the thread cancels the write in flight (WebKit "Load failed"); the next open marks the thread read.
      if (cutOffByLeaving(err, threadLeft(leftRef, liveConversationIdRef, conversationId))) return;
      console.error('[useGolfMessages] Failed to mark messages as read:', describeError(err));
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'useGolfMessages', action: 'mark-messages-as-read', sport: 'golf', conversationId },
        'medium'
      );
    }

    // Fetch read receipt status
    fetchOtherParticipantReadStatus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, fetchOtherParticipantReadStatus]);
  // The realtime effect below is keyed on the conversation only, so it reads the current fetch through a ref.
  const fetchMessagesRef = useRef(fetchMessages);
  fetchMessagesRef.current = fetchMessages;

  // Keep the warm copy current as realtime inserts/updates/edits land, so a
  // return visit paints the thread as it was last seen, not as last fetched.
  useEffect(() => {
    if (!conversationId || loading || !currentUserId) return;
    if (messages.some((m) => m.conversation_id && m.conversation_id !== conversationId)) return;
    // Guards against a sign-out's clearAllCachedResources() that happened
    // AFTER this hook instance mounted — see cacheEpochAtMountRef's docstring
    // above for why the epoch must be captured at mount, not re-read here:
    // this setMessages-triggered effect has no await between a fresh read and
    // its own write for a clear to land in, so re-reading here can never
    // observe one.
    if (getCacheEpoch() !== cacheEpochAtMountRef.current) return;
    writeCachedResourceIfCurrent(
      messagesCacheKey(conversationId, currentUserId),
      cacheableMessages(messages),
      cacheEpochAtMountRef.current,
    );
  }, [conversationId, messages, loading, currentUserId]);

  // Compute read status for messages when otherParticipantLastReadAt changes
  useEffect(() => {
    if (!otherParticipantLastReadAt || !currentUserId) return;

    setMessages(prev => prev.map(msg => {
      // Only show read status for messages sent by current user
      if (msg.sender_id !== currentUserId) return msg;

      // Message is read if it was created before the other participant's last_read_at
      const isRead = msg.created_at
        ? new Date(msg.created_at) <= new Date(otherParticipantLastReadAt)
        : false;
      return { ...msg, isRead };
    }));
  }, [otherParticipantLastReadAt, currentUserId]);

  useEffect(() => {
    if (!conversationId) return;

    // Switching threads inside one mounted hook: show the target thread's
    // cached rows at once instead of the previous thread (or a skeleton)
    // while its fetch is in flight.
    const cached = currentUserIdRef.current
      ? readCachedResource<MessageWithReadStatus[]>(messagesCacheKey(conversationId, currentUserIdRef.current))
      : null;
    if (cached) {
      setMessages(withOutbox(cached.data, currentUserIdRef.current, conversationId));
      setLoading(false);
      setError(false);
    } else if (currentUserIdRef.current) {
      // MSG-1: no copy of this thread yet (a reload, or a thread first opened offline): what waits in its outbox is drawn
      // at once, so it is there even when the read below fails for want of a signal.
      const uid = currentUserIdRef.current;
      setMessages((prev) => withOutbox(prev, uid, conversationId));
    }

    fetchMessages();

    /**
     * Mark the thread read shortly after someone else's message lands here.
     *
     * Debounced because a burst — a coach firing off four lines — would
     * otherwise be four writes and four realtime round trips for one act of
     * reading. Coalescing to a single call a beat later is the same outcome at
     * a fraction of the cost.
     *
     * Gated on `visibilityState` so a backgrounded tab does not claim the
     * player read something they never saw: this hook stays mounted while the
     * phone is locked or the app is in the background, and "delivered" is not
     * "read". It is marked when they come back to the page (messages-32),
     * not at the next arrival.
     *
     * Declared inside the effect so it closes over THIS conversation's id;
     * the effect is keyed on `conversationId`, so a switch tears the timer
     * down with everything else and no write can land against a thread the
     * player has already left.
     */
    let markReadTimer: ReturnType<typeof setTimeout> | null = null;
    let arrivedHidden = false;
    const markReadSoon = () => {
      if (deferMarkReadRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        arrivedHidden = true;
        return;
      }
      arrivedHidden = false;
      if (markReadTimer) clearTimeout(markReadTimer);
      markReadTimer = setTimeout(() => {
        void markGolfMessagesAsRead(conversationId).catch((err) => {
          // Non-fatal: the badge stays stale until the next read attempt. Never
          // allowed to reject unhandled and tear the hook down mid-conversation.
          logError(
            err instanceof Error ? err : new Error(String(err)),
            { component: 'useGolfMessages', action: 'mark-read-on-arrival', sport: 'golf', conversationId },
            'low'
          );
        });
      }, MARK_READ_ON_ARRIVAL_DEBOUNCE_MS);
    };
    const readOnReturn = () => {
      if (arrivedHidden && document.visibilityState === 'visible') markReadSoon();
    };
    document.addEventListener('visibilitychange', readOnReturn);

    // Set up real-time subscription for messages and typing
    const channel = supabase.channel(`golf-conversation:${conversationId}`);
    channelRef.current = channel;
    channel
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'golf_messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const newMessage = payload.new as MessageWithReadStatus;
          // EAR-C64: a row marked as a test is not part of the conversation, here or in the reads above.
          if (newMessage.is_test) return;
          // See applyRealtimeMessageInsert above: id-exact reconciliation
          // with our own optimistic row, in-order insertion otherwise.
          setMessages(prev => applyRealtimeMessageInsert(prev, newMessage));
          // Clear typing indicator when message is received
          if (newMessage.sender_id !== currentUserIdRef.current) {
            setIsOtherTyping(false);
            // ...and mark it read, because the reader is looking at it RIGHT NOW.
            //
            // `markGolfMessagesAsRead` used to run only inside `fetchMessages`,
            // which re-runs on conversation change alone. So a message that
            // arrived while the thread was already open was appended to the
            // list, read by a human, and never marked read in the database:
            // the sender's receipt sat on "Sent" indefinitely while the
            // recipient was demonstrably reading it, and the recipient's own
            // rail badge stayed stale until they navigated away and back.
            markReadSoon();
          }
        }
      )
      // Listen for message updates (edits and soft-deletes)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'golf_messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const updatedMessage = payload.new as MessageWithReadStatus;
          setMessages(prev => applyRealtimeMessageUpdate<MessageWithReadStatus>(prev, updatedMessage.is_test ? { ...updatedMessage, is_deleted: true } : updatedMessage));
        }
      )
      // Listen for read receipt updates (when other participant reads messages)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'golf_conversation_participants',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (liveConversationIdRef.current !== conversationId) return;
          const updated = payload.new as SeatRow;
          // Every member's read, kept monotonic (a late event never takes a "seen" back). Somebody just added is first
          // heard of here, so their start comes with it.
          setReadMarks((prev) => (prev.byUser.has(updated.user_id) || prev.status === 'ready'
            ? {
                status: prev.status,
                byUser: monotonicReadMark(prev.byUser, updated.user_id, updated.last_read_at),
                startByUser: withSeatStart(prev.startByUser, updated.user_id, updated.sees_from),
              }
            : prev));
          // Only update if it's the other participant's read status (a direct thread: two members).
          if (updated.user_id !== currentUserIdRef.current && updated.last_read_at && readMarksSizeRef.current <= 2) {
            setOtherParticipantLastReadAt((held) => (held && Date.parse(held) >= Date.parse(updated.last_read_at!) ? held : updated.last_read_at));
          }
        }
      )
      // Listen for typing broadcasts
      .on(
        'broadcast',
        { event: 'typing' },
        (payload) => {
          const { userId, isTyping } = payload.payload as { userId: string; isTyping: boolean };
          if (userId !== currentUserIdRef.current) {
            setIsOtherTyping(isTyping);
            // Who is typing, each on their own clock (additive; isOtherTyping stays as it was but for the expiry length).
            const timers = typerTimersRef.current;
            const held = timers.get(userId);
            if (held) clearTimeout(held);
            timers.delete(userId);
            if (isTyping) {
              timers.set(userId, setTimeout(() => {
                timers.delete(userId);
                setTypingUserIds((ids) => ids.filter((id) => id !== userId));
              }, typingExpiryRef.current));
              setTypingUserIds((ids) => (ids.includes(userId) ? ids : [...ids, userId]));
            } else {
              setTypingUserIds((ids) => ids.filter((id) => id !== userId));
            }
            // Auto-clear typing indicator after 3 seconds if no update
            if (isTyping) {
              if (typingTimeoutRef.current) {
                clearTimeout(typingTimeoutRef.current);
              }
              typingTimeoutRef.current = setTimeout(() => {
                setIsOtherTyping(false);
              }, typingExpiryRef.current);
            }
          }
        }
      );
    // P-1: a channel that dropped and came back refetches the read map once (the first SUBSCRIBED does not).
    // It reads the thread again too: a message sent while the socket was down never arrives as an INSERT, so it stayed
    // missing until the thread was opened again (prod watch 2026-12-11, CHANNEL_ERROR on Messages in iOS Safari). The
    // read marks the thread read, so a tab that re-joins in the background waits until it is shown.
    let sawDrop = false;
    let catchUpWhenShown: (() => void) | null = null;
    // Leaving the thread removes this channel (cleanup below), and fetchMessages guards its own writes.
    const catchUp = () => void fetchMessagesRef.current();
    observeRealtimeChannel(channel, {
      feature: 'golf.messages',
      channelClass: 'golf_conversation',
      subscriptionType: 'mixed',
      onStatus: (status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') sawDrop = true;
        else if (status === 'SUBSCRIBED' && sawDrop) {
          sawDrop = false;
          // The thread's read ends by reading the map again, so a shown page asks once.
          if (document.visibilityState === 'visible') catchUp();
          else void fetchOtherParticipantReadStatusRef.current();
          if (document.visibilityState !== 'visible' && !catchUpWhenShown) {
            const onShown = () => {
              if (document.visibilityState !== 'visible') return;
              document.removeEventListener('visibilitychange', onShown);
              catchUpWhenShown = null;
              catchUp();
            };
            catchUpWhenShown = onShown;
            document.addEventListener('visibilitychange', onShown);
          }
        }
      },
    });

    return () => {
      document.removeEventListener('visibilitychange', readOnReturn);
      if (catchUpWhenShown) document.removeEventListener('visibilitychange', catchUpWhenShown);
      supabase.removeChannel(channel);
      channelRef.current = null;
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      // A pending read-mark belongs to the conversation being left, so it dies
      // with it rather than landing against a thread the player has moved on
      // from.
      if (markReadTimer) clearTimeout(markReadTimer);
    };
    // Deliberately keyed on the CONVERSATION only. `fetchMessages` is now
    // identity-stable and every handler above reads `currentUserIdRef`, so a
    // late-arriving user id no longer tears this down and re-runs it — which
    // is what fetched the thread twice and stranded it at the top.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Function to broadcast typing status (throttled to avoid spam)
  const sendTypingStatus = useCallback((isTyping: boolean) => {
    if (!conversationId || !currentUserId || !channelRef.current) return;

    const now = Date.now();
    // Throttle typing broadcasts to once every 500ms
    if (isTyping && now - lastTypingBroadcastRef.current < 500) return;
    lastTypingBroadcastRef.current = now;

    channelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: currentUserId, isTyping },
    });
  }, [conversationId, currentUserId]);

  /**
   * G-19: retain the optimistic row and mark it failed, instead of deleting it.
   *
   * Every failure branch below used to call
   * `setMessages(prev => prev.filter(m => m.id !== optimisticId))`, which threw
   * away the text the user wrote and left a toast as its only trace. Marking
   * keeps the message on screen, muted, with a retry — and because the row is
   * still present under the SAME optimistic id, `retryMessage` can re-send it
   * with that id and inherit the existing primary-key collision handling that
   * makes a duplicate attempt safe.
   */
  const markSendFailed = (optimisticId: string, sendOutcome: 'refused' | 'unknown') => {
    setMessages(prev =>
      prev.map(m => (m.id === optimisticId ? { ...m, sendFailed: true, sendOutcome } : m)),
    );
  };

  /**
   * Classify a send failure into the two outcomes §9.5 needs kept apart.
   *
   * The discriminator is already sitting there and needs no new plumbing: a
   * transport-layer error means `fetch` itself threw, so no response was ever
   * read and the commit state is genuinely unknown. Anything else — including
   * an `{ error }` the action returned — means the request arrived and the
   * server refused it.
   */
  const classifySendFailure = (error: unknown): 'refused' | 'unknown' =>
    isTransientNetworkErrorMessage(error instanceof Error ? error.message : String(error))
      ? 'unknown'
      : 'refused';

  // golf_messages.is_test is live in production (20261115211200, default false)
  // but only reaches the generated types with the next db:types regen. A spread
  // fills it on the optimistic row under either version of the types; the
  // composer's own message is never a QA write, and the server row replaces it.
  const OPTIMISTIC_ROW_FLAGS = { is_test: false } as const;

  /**
   * MSG-1: a drain's progress, drawn on the open thread's rows (a message in another thread is drawn from the outbox when
   * that thread opens). Waiting > Sending (pending) > sent, or refused / unconfirmed with Try again.
   */
  const onOutboxPhase = (e: OutboxEntry, phase: OutboxPhase) => {
    if (e.conversationId !== liveConversationIdRef.current) return;
    if (phase === 'sent') forgetClientOnly(e.id);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== e.id) return m;
        if (phase === 'sending') return { ...m, waiting: false, sendFailed: false, sendOutcome: undefined, pending: true };
        if (phase === 'sent') return { ...m, waiting: false, pending: false };
        if (phase === 'waiting') return { ...m, waiting: true, pending: false };
        return { ...m, waiting: false, pending: false, sendFailed: true, sendOutcome: phase };
      }),
    );
  };
  const onOutboxPhaseRef = useRef(onOutboxPhase);
  onOutboxPhaseRef.current = onOutboxPhase;
  // MSG-1: a drain that stalled on the wire (online, but the request failed) is tried again after a backoff.
  const drainRetryRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; step: number }>({ timer: null, step: 0 });
  const sendWaitingNowRef = useRef<() => Promise<DrainOutcome>>(async () => 'done');
  /** Send whatever waits in the signed-in user's outbox, in order (MSG-1). Resolves once the drain has run. */
  const sendWaitingNow = useCallback(async (): Promise<DrainOutcome> => {
    const retry = drainRetryRef.current;
    if (retry.timer) clearTimeout(retry.timer);
    retry.timer = null;
    const outcome = await drainMessageOutbox(currentUserIdRef.current);
    if (outcome === 'stalled' && retry.timer === null) {
      const wait = DRAIN_BACKOFF_MS[Math.min(retry.step, DRAIN_BACKOFF_MS.length - 1)];
      retry.step += 1;
      retry.timer = setTimeout(() => {
        retry.timer = null;
        void sendWaitingNowRef.current();
      }, wait);
    } else if (outcome === 'done') {
      retry.step = 0;
    }
    return outcome;
  }, []);
  sendWaitingNowRef.current = sendWaitingNow;
  // MSG-1: the outbox drains when the hook mounts with a signal (a reload after the signal came back), each time the
  // signal returns or the app comes back to the front while Messages is open, every thread of the viewer's, not only
  // the open one. Leaving Messages stops the backoff; the next visit drains.
  useEffect(() => {
    if (!currentUserId) return;
    const retry = drainRetryRef.current;
    const redraw: OutboxListener = (e, phase) => onOutboxPhaseRef.current(e, phase);
    outboxListeners.add(redraw);
    void sendWaitingNow();
    const back = () => {
      retry.step = 0;
      void sendWaitingNow();
    };
    const shown = () => {
      if (document.visibilityState === 'visible') void sendWaitingNow();
    };
    window.addEventListener('online', back);
    document.addEventListener('visibilitychange', shown);
    return () => {
      outboxListeners.delete(redraw);
      window.removeEventListener('online', back);
      document.removeEventListener('visibilitychange', shown);
      if (retry.timer) clearTimeout(retry.timer);
      retry.timer = null;
    };
  }, [currentUserId, sendWaitingNow]);

  const sendMessage = async (content: string, replyToId?: string | null, sendOptions?: { notifyAnyway?: boolean }): Promise<true | typeof QUEUED> => {
    const notifyAnyway = sendOptions?.notifyAnyway === true;
    // Clear typing indicator when sending
    sendTypingStatus(false);

    // Optimistic update: add message to UI immediately. The id is generated
    // ONCE, above the retry, and reused for both the optimistic row and every
    // send attempt below — see generateClientMessageId's docstring for why it
    // must be collision-proof, and the comment on the retry call for why
    // reusing it across a retry is safe rather than merely convenient.
    const optimisticId = generateClientMessageId();
    const optimisticMessage: MessageWithReadStatus = {
      pending: true,
      id: optimisticId,
      conversation_id: conversationId,
      sender_id: currentUserId || '',
      content,
      read: false,
      has_attachments: false,
      created_at: new Date().toISOString(),
      edited_at: null,
      is_deleted: false,
      ...OPTIMISTIC_ROW_FLAGS,
      // A plain text message from the composer — never one of the
      // structured kinds (poll/rsvp/event/etc), never pinned. Replies use the existing link.
      // These columns (and golf_message_reactions/_mentions/_responses)
      // shipped to production 2026-09-04 with no committed migration; see
      // supabase/migrations/20260904160000_golf_messaging_structured.sql.
      kind: 'text',
      payload: null,
      pinned_at: null,
      pinned_by: null,
      reply_to_id: replyToId ?? null,
      // Client-only until the stored row comes back: it lets a failed send be retried with the flag it was sent with.
      ...(notifyAnyway ? { notify_anyway: true } : {}),
    };
    // Offline, nothing can leave the device, so nothing is sent now (left to fail on the wire it read "Couldn't confirm
    // it sent", which offline is never true). MSG-1 (owner pick, 3 Dec 2026, changing 10703 for message text): the text
    // waits in the outbox under the id it was given and sends itself when the signal returns (drainMessageOutbox). If
    // the outbox can't keep it (no signed-in id, storage refused), it stays in the thread as Not delivered ('refused',
    // Try again) as before, and nothing is said to be waiting that isn't.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const kept = addToOutbox(currentUserIdRef.current, {
        id: optimisticId,
        conversationId,
        content,
        replyToId: replyToId ?? null,
        ...(notifyAnyway ? { notifyAnyway: true } : {}),
        createdAt: optimisticMessage.created_at ?? new Date().toISOString(),
      });
      if (kept) {
        setMessages(prev => [...prev, { ...optimisticMessage, pending: false, waiting: true }]);
        return QUEUED;
      }
      setMessages(prev => [...prev, { ...optimisticMessage, pending: false, sendFailed: true, sendOutcome: 'refused' }]);
      throw new Error(OFFLINE_SEND_ERROR);
    }
    setMessages(prev => [...prev, optimisticMessage]);
    // MSG-1: whatever waits from before goes first, so the thread arrives in the order it was written. The new bubble is
    // drawn at once all the same; it stays Sending… until its turn. If the earlier ones still can't go (the drain
    // stalled on the wire), this one joins them in the outbox rather than overtake them.
    if (waitingEntries(currentUserIdRef.current).length) {
      await sendWaitingNow();
      if (waitingEntries(currentUserIdRef.current).length && addToOutbox(currentUserIdRef.current, {
        id: optimisticId,
        conversationId,
        content,
        replyToId: replyToId ?? null,
        ...(notifyAnyway ? { notifyAnyway: true } : {}),
        createdAt: optimisticMessage.created_at ?? new Date().toISOString(),
      })) {
        setMessages(prev => prev.map(m => (m.id === optimisticId ? { ...m, pending: false, waiting: true } : m)));
        return QUEUED;
      }
    }

    try {
      // The action POST can die on the wire in WKWebView ("Load failed") with
      // the phone reporting itself online: two Shenandoah players hit it
      // mid-send on 2026-09-01/02, and Vercel logged no message_sent for
      // either, so the request never arrived. One retry after a beat is what
      // they did by hand — see withOneTransportRetry for why that is safe here.
      // Passing the SAME optimisticId on both attempts also makes a retry
      // that fires after the first attempt actually committed safe: the
      // second insert collides on golf_messages' primary key and the server
      // reports it back as the success it is (see sendMessage/action's 23505
      // handling) instead of creating a second, duplicate row.
      const result = await withOneTransportRetry(
        () => sendAs(currentUserIdRef.current, { id: optimisticId, conversationId, content, replyToId: replyToId ?? null, notifyAnyway }),
        SEND_TRANSPORT_RETRY_DELAY_MS,
      );

      // Check if the result indicates an error
      // The action answered. Whatever it says, the request demonstrably
      // arrived, so this is a refusal and not an unknown commit (G-20b).
      if (result && 'error' in result && result.error) {
        markSendFailed(optimisticId, 'refused');
        throw new Error(result.error);
      }

      if (!result || !result.success) {
        markSendFailed(optimisticId, 'refused');
        throw new Error('Failed to send message');
      }

      // The server confirmed it: no longer pending, even if the realtime echo is late (P-1: "Sent" can show).
      setMessages(prev => prev.map(m => (m.id === optimisticId && m.pending ? { ...m, pending: false } : m)));
      return true;
    } catch (error) {
      // Retain the message, marked failed — see markSendFailed (G-19) — and
      // record WHICH kind of failure it was (G-20b). Re-marking a row the
      // branches above already marked is harmless: those errors carry app
      // wording, so they classify as `refused` a second time.
      markSendFailed(optimisticId, classifySendFailure(error));
      logError(
        error instanceof Error ? error : new Error(String(error)),
        { component: 'useGolfMessages', action: 'send-message', sport: 'golf', conversationId },
        'high'
      );
      throw error;
    }
  };

  /**
   * Re-send a message that is sitting in the thread marked failed (G-19).
   *
   * Reuses the row's EXISTING id rather than minting a new one, which is what
   * makes this safe to press twice: `sendGolfMessage` writes the client id as
   * the real `golf_messages.id`, so a retry that races an attempt which
   * actually committed collides on the primary key and the action reports that
   * 23505 back as the success it is, instead of creating a duplicate. Same
   * property `withOneTransportRetry` already relies on above.
   *
   * Returns true on success. The failed flag is cleared optimistically before
   * the attempt so the bubble stops looking failed while it is in flight, and
   * restored if the attempt fails again.
   */
  const retryMessage = async (messageId: string): Promise<boolean> => {
    const target = messages.find(m => m.id === messageId && m.sendFailed);
    if (!target) return false;

    setMessages(prev =>
      prev.map(m =>
        // The outcome goes with the flag. Left behind, a row that retried out
        // of `unknown` into `refused` would still be carrying the old label.
        // Pending while it goes again, so a refetch keeps it (and the success below clears it).
        m.id === messageId ? { ...m, sendFailed: false, sendOutcome: undefined, pending: true } : m,
      ),
    );

    try {
      const result = await withOneTransportRetry(
        () => sendAs(currentUserIdRef.current, { id: messageId, conversationId, content: target.content, replyToId: target.reply_to_id ?? null, notifyAnyway: target.notify_anyway === true }),
        SEND_TRANSPORT_RETRY_DELAY_MS,
      );
      if (!result || !result.success || ('error' in result && result.error)) {
        markSendFailed(messageId, 'refused');
        return false;
      }
      forgetClientOnly(messageId);
      // A message that drained refused or unconfirmed while its thread was closed is kept in the outbox to be shown; sent, it goes.
      removeFromOutbox(currentUserIdRef.current, conversationId, messageId);
      setMessages(prev => prev.map(m => (m.id === messageId && m.pending ? { ...m, pending: false } : m)));
      return true;
    } catch (error) {
      markSendFailed(messageId, classifySendFailure(error));
      logError(
        error instanceof Error ? error : new Error(String(error)),
        { component: 'useGolfMessages', action: 'retry-message', sport: 'golf', conversationId },
        'high',
      );
      return false;
    }
  };

  /**
   * Drop a failed message the user has decided not to send (G-19).
   *
   * Guarded on `sendFailed` so this can only ever remove a client-side row that
   * never reached the database — it must not become a second delete path for a
   * real message, which is `removeMessage`'s job.
   */
  const discardFailedMessage = (messageId: string) => {
    forgetClientOnly(messageId);
    // MSG-1: Delete on a waiting message takes it out of the outbox before the signal can send it.
    removeFromOutbox(currentUserIdRef.current, conversationId, messageId);
    setMessages(prev => prev.filter(m => !(m.id === messageId && (m.sendFailed || m.waiting))));
  };

  // Edit a message
  const editMessage = async (messageId: string, newContent: string) => {
    const result = await updateGolfMessage(messageId, newContent);

    if (result && 'error' in result && result.error) {
      logError(
        new Error(result.error),
        { component: 'useGolfMessages', action: 'edit-message', sport: 'golf', conversationId, messageId },
        'high'
      );
      throw new Error(result.error);
    }

    if (!result || !result.success) {
      logError(
        new Error('Failed to edit message'),
        { component: 'useGolfMessages', action: 'edit-message', sport: 'golf', conversationId, messageId },
        'high'
      );
      throw new Error('Failed to edit message');
    }

    return true;
  };

  // Delete a message (optimistic removal)
  const removeMessage = async (messageId: string) => {
    // Optimistically remove from local state
    setMessages(prev => prev.filter(msg => msg.id !== messageId));

    const result = await deleteGolfMessage(messageId);

    if (result && 'error' in result && result.error) {
      // Rollback: re-fetch messages on failure
      fetchMessages();
      logError(
        new Error(result.error),
        { component: 'useGolfMessages', action: 'delete-message', sport: 'golf', conversationId, messageId },
        'high'
      );
      throw new Error(result.error);
    }

    if (!result || !result.success) {
      fetchMessages();
      logError(
        new Error('Failed to delete message'),
        { component: 'useGolfMessages', action: 'delete-message', sport: 'golf', conversationId, messageId },
        'high'
      );
      throw new Error('Failed to delete message');
    }

    return true;
  };

  /**
   * Mark the open thread read now: the explicit counterpart of
   * `deferMarkRead`, called when the viewer engages with an auto-opened thread.
   */
  const markRead = useCallback(async () => {
    if (!conversationId) return;
    try {
      await markGolfMessagesAsRead(conversationId);
    } catch (err) {
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'useGolfMessages', action: 'mark-read-on-engage', sport: 'golf', conversationId },
        'low'
      );
    }
  }, [conversationId]);

  return {
    messages,
    loading,
    error,
    markRead,
    sendMessage,
    retryMessage,
    discardFailedMessage,
    /** MSG-1: Send now on a waiting message; offline the caller refuses first (CH-1903). */
    sendWaitingNow,
    editMessage,
    removeMessage,
    refetch: fetchMessages,
    /** messages-01: what is above the messages loaded, a page at a time. */
    older,
    /**
     * A row the server just confirmed (a sent poll, D27): drawn at once, deduped by id against the realtime insert that
     * follows, kept in order by its time.
     */
    insertConfirmed: (row: MessageWithReadStatus) => setMessages((prev) => applyRealtimeMessageInsert(prev, row)),
    /** P-1 Seen by: every member's last_read_at, kept monotonic; `refetchReadMarks` reads it again. */
    readMarks,
    refetchReadMarks: fetchOtherParticipantReadStatus,
    isOtherTyping,
    typingUserIds,
    sendTypingStatus,
    currentUserId,
  };
}

/**
 * One row of `get_golf_conversations_with_details`, and the shape the
 * supplemental team-chat path builds to match it.
 *
 * Declared at module scope rather than inside the fetch so the two pure
 * decisions below can be exercised directly — the fetch itself needs a full
 * supabase + auth harness to reach.
 */
export interface GolfConversationRpcRow {
  id: string;
  created_at: string;
  updated_at: string;
  creator_id: string | null;
  last_message_content: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  unread_count: number;
  participant_ids: string[];
  participant_names: string[];
  is_group?: boolean;
  title?: string | null;
  participant_count?: number;
  /**
   * The RPC's 14th and final column. It was omitted from this interface, so it
   * described 13 of the 14 columns the function actually returns and the value
   * never reached the client (G-15).
   *
   * `is_team_channel` and `is_team_chat` are two DIFFERENT flags, not two
   * spellings of one — both exist on `golf_conversations`. The function's
   * `is_group` output is literally `COALESCE(c.is_team_chat, FALSE)`, so
   * is_team_chat is the GROUPING flag; is_team_channel is separate and is used
   * inside the function only by its own `ORDER BY`. See
   * `docs/archive/messages-v2-audit-2026-09/M01-TEAM-FLAGS.md`.
   *
   * Nothing branches on it yet — the inbox's ordering and sectioning are the
   * client's own (G-01), and this only stops the type from lying.
   */
  is_team_channel?: boolean;
  /** Not an RPC column: the supplemental team-chat path's latest-message read failed (CH-7219). */
  last_message_failed?: boolean;
}

/**
 * G-40 — which conversations must have their unread badge recomputed for THIS
 * viewer.
 *
 * The RPC's `unread_count` is `COUNT(*) WHERE read = FALSE AND sender_id <>
 * me`, i.e. it runs on `golf_messages.read`, ONE boolean shared by every
 * participant. `mark_golf_messages_read` flips that boolean on every message
 * the opener did not send — so in a 3+ person team chat, one member opening
 * the thread clears the badge for everyone, including members who never saw
 * those messages (§17.2).
 *
 * A DM is unaffected and deliberately left alone: with two people, "not sent
 * by me" and "not read by me" are the same set, so the shared boolean is
 * already per-viewer there, and it is what DM read receipts are built on.
 *
 * `alreadyPerViewer` is the set the supplemental team-chat path computed
 * itself — those rows arrive with an honest count and must not be re-queried.
 * That path was the "correct per-viewer fallback" the audit found: right, but
 * reached only for team chats the RPC MISSED, so the normal path was the
 * broken one.
 */
export function perViewerUnreadTargets(
  rows: readonly GolfConversationRpcRow[] | null,
  alreadyPerViewer: ReadonlySet<string>,
): string[] {
  return (rows ?? [])
    .filter((row) => row.is_group === true && !alreadyPerViewer.has(row.id))
    .map((row) => row.id);
}

/**
 * G-40 — apply recomputed per-viewer counts.
 *
 * A conversation with no entry keeps the number it already had. That is the
 * important half: when the recompute fails for one conversation, the badge
 * degrades to the shared-boolean number rather than silently reading zero,
 * which would look exactly like "you are caught up".
 */
export function applyPerViewerUnread(
  rows: readonly GolfConversationRpcRow[] | null,
  counts: ReadonlyMap<string, number>,
): GolfConversationRpcRow[] {
  return (rows ?? []).map((row) =>
    counts.has(row.id) ? { ...row, unread_count: counts.get(row.id) as number } : row,
  );
}

/**
 * True unless the client positively reports that there is no session.
 *
 * `auth.getSession()` reads the locally stored session, so this costs no
 * network round trip. It is deliberately permissive about everything it cannot
 * read: a missing `auth` object, a rejected call or an unexpected shape all
 * count as "has a session", because the caller only wants to skip a request
 * that is certain to be made as anon, never to turn a working rail into an
 * empty one.
 */
export async function hasActiveSession(supabase: ReturnType<typeof createClient>): Promise<boolean> {
  try {
    const result = await supabase.auth?.getSession?.();
    if (!result || !('data' in result)) return true;
    return result.data?.session != null;
  } catch {
    return true;
  }
}

/**
 * The conversation rail, resolved end to end for one viewer: the RPC, the
 * team-chat rows, unread counts, participant identities, sort. Pure with
 * respect to React so it can run from OUTSIDE the hook — the dashboard shell
 * pre-warms the session cache with it on idle, which is what makes the first
 * tap on Messages paint instantly instead of after this ~6-query waterfall.
 *
 * `ok: false` is a real backend failure with nothing recovered; the hook maps
 * it to its error state and keeps whatever rows it already had.
 */
export async function loadGolfConversationRail(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  /**
   * `allowIds`: the active-team allow-list, already read with the page (F-0014: the server action for it queued behind
   * the page's other actions before the first rows could paint). Left out, the rail reads it itself.
   */
  opts: { allowIds?: string[] | null; /** False once the rail's owner is gone: a read it cut off is not logged. */ isLive?: () => boolean } = {},
): Promise<{ ok: true; rows: GolfConversationWithMeta[] } | { ok: false }> {
  const left = () => (opts.isLive ? !opts.isLive() : false);
  // No session means every read below runs as `anon`, which has no EXECUTE on
  // get_golf_conversations_with_details or user_conversation_ids (the
  // conversation policies call it) and, since the anon grants were revoked, no
  // table access either. The answer would be a 42501 error that Sentry records
  // as an incident and the rail shows as a backend failure. A signed-out
  // viewer has no conversations, so say that and make no call.
  if (!(await hasActiveSession(supabase))) return { ok: true, rows: [] };

  // Use optimized DB function - single query replaces N+1 pattern (was 50-60 queries)
  // Note: Function added in migration, types may need regeneration with `npm run db:types`
  // The active-team allow-list is independent of the RPC, so the two run in
  // parallel instead of the server action waiting on the RPC (PERF-03).
  const allowedIdsPromise =
    opts.allowIds !== undefined
      ? Promise.resolve({ ok: true as const, ids: opts.allowIds })
      : getGolfActiveTeamConversationIds().then(
          (ids) => ({ ok: true as const, ids }),
          (err: unknown) => ({ ok: false as const, err }),
        );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: rawData, error } = await (supabase.rpc as any)(
    'get_golf_conversations_with_details',
    { p_user_id: userId }
  );
  // Active-team scoping (multi-team coaches only). A `null` allow-set means
  // "do NOT scope" — players and single-team coaches see the exact same rail
  // as before. Fail-open: a scoping error leaves the rail unscoped, never blank.
  let teamAllow: Set<string> | null = null;
  try {
    const allowed = await allowedIdsPromise;
    if (!allowed.ok) throw allowed.err;
    if (allowed.ids !== null) teamAllow = new Set(allowed.ids);
  } catch (teamAllowErr) {
    teamAllow = null;
    if (!cutOffByLeaving(teamAllowErr, left())) logError(
      teamAllowErr instanceof Error ? teamAllowErr : new Error(String(teamAllowErr)),
      { component: 'useGolfMessages', action: 'fetch-active-team-scope', sport: 'golf', userId },
      'medium'
    );
  }

  let conversationsData = rawData as GolfConversationRpcRow[] | null;
  if (teamAllow) {
    const allow = teamAllow;
    conversationsData = (conversationsData ?? []).filter((c) => allow.has(c.id));
  }

  // Also fetch team chat conversations directly (in case DB function doesn't include them)
  const { data: groupConvs, error: groupConvsError } = await supabase
    .from('golf_conversation_participants')
    .select(`
      hidden_at,
      conversation:golf_conversations!inner(
        id,
        created_at,
        updated_at,
        is_team_chat,
        is_team_channel,
        title,
        created_by
      )
    `)
    .eq('user_id', userId);

  // The browser client's request deadline on a slow connection (Bridge
  // af4c2c9d, reopened 4x): the rail continues with the RPC rows and reloads
  // on the next realtime change, so the deadline abort is not reported. Any
  // other failure of this read is still logged.
  if (groupConvsError && !isClientDeadlineAbort(groupConvsError) && !cutOffByLeaving(groupConvsError, left())) {
    logError(
      toPostgrestError(groupConvsError),
      {
        component: 'useGolfConversations',
        action: 'fetch-team-chat-conversations',
        sport: 'golf',
        userId,
        ...postgrestErrorContext(groupConvsError),
      },
      'medium'
    );
  }

  // Extract team chat conversations and merge them
  const groupConversations: GolfConversationRpcRow[] = [];
  const existingIds = new Set(conversationsData?.map(c => c.id) || []);
  /**
   * Conversations whose unread count this function computed itself, from the
   * viewer's own `last_read_at`. They must NOT be recomputed below (G-40).
   */
  const perViewerUnreadIds = new Set<string>();

  if (groupConvs) {
    // Collect team chat conversations that aren't already in the RPC results
    const teamChats: Array<{
      id: string;
      created_at: string;
      updated_at: string;
      is_team_channel: boolean | null;
      title: string | null;
      created_by: string | null;
    }> = [];

    for (const gc of groupConvs) {
      const conv = gc.conversation as {
        id: string;
        created_at: string;
        updated_at: string;
        is_team_chat: boolean | null;
        is_team_channel: boolean | null;
        title: string | null;
        created_by: string | null;
      } | null;

      // A chat the viewer deleted stays hidden here too. The RPC already shows it again once a newer message
      // arrives, so a hidden row it left out is one the viewer has not been brought back to.
      const hidden = (gc as { hidden_at?: string | null }).hidden_at != null;

      if (
        conv &&
        conv.is_team_chat &&
        !hidden &&
        !existingIds.has(conv.id) &&
        (!teamAllow || teamAllow.has(conv.id))
      ) {
        teamChats.push(conv);
      }
    }

    // Batch fetch all group chat metadata in parallel (instead of N+1 per chat)
    if (teamChats.length > 0) {
      const teamChatIds = teamChats.map(c => c.id);

      const [participantCounts, userParticipantData] = await Promise.all([
        // Every participant row for these group chats.
        //
        // G-33 — this now supplies IDENTITY, not just a count, so it is
        // paginated. As a count the PostgREST 1000-row cap degraded quietly
        // (a big team channel under-counted); as the source of the member
        // list it would silently truncate WHO is in the group, which is the
        // class of defect this audit exists to remove. `.limit(2000)` does
        // not raise the cap — `fetchAllRowsResult` ranges through it and
        // preserves the `{ data, error }` shape the callers below read.
        fetchAllRowsResult<{ conversation_id: string; user_id: string }>(
          (from, to) =>
            supabase
              .from('golf_conversation_participants')
              .select('conversation_id, user_id')
              .in('conversation_id', teamChatIds)
              // Stable order on the primary key — the helper's own contract.
              // Ranging an unordered query lets page boundaries drift, which
              // duplicates some rows and drops others.
              .order('id', { ascending: true })
              .range(from, to),
          undefined,
          {
            table: 'golf_conversation_participants',
            action: 'fetch-team-chat-participants',
            sport: 'golf',
            userId,
          },
        ),
        // User's last_read_at for all group chats
        supabase
          .from('golf_conversation_participants')
          .select('conversation_id, last_read_at')
          .in('conversation_id', teamChatIds)
          .eq('user_id', userId),
      ]);

      // Build lookup maps.
      //
      // G-33 — the ids and the count come off the SAME rows now, so the
      // header's "N members" and the details sheet's member list cannot
      // disagree with each other. They used to be two separate facts: a
      // count from here and a hardcoded empty array below.
      const idsByConv = new Map<string, string[]>();
      (participantCounts.data || []).forEach(p => {
        const ids = idsByConv.get(p.conversation_id);
        if (ids) ids.push(p.user_id);
        else idsByConv.set(p.conversation_id, [p.user_id]);
      });
      const countByConv = new Map<string, number>();
      idsByConv.forEach((ids, cid) => countByConv.set(cid, ids.length));

      const lastReadByConv = new Map<string, string | null>();
      (userParticipantData.data || []).forEach(p => {
        lastReadByConv.set(p.conversation_id, p.last_read_at);
      });

      // P447: compute last-message + unread COUNT in SQL, per conversation.
      // The old approach fetched EVERY message of EVERY team chat (no .limit)
      // and counted client-side — past the PostgREST 1000-row cap a busy team
      // chat would silently cap/under-count its unread badge, and the "last
      // message" could be wrong once total rows across the .in() exceeded the
      // cap. A `head:true, count:'exact'` query transfers ZERO rows and is not
      // subject to the row cap; the last message is a single-row fetch. Team
      // chats per user are few, so per-conversation parallelism is cheap.
      const lastMsgByConv = new Map<string, { content: string | null; created_at: string | null; sender_id: string }>();
      const unreadByConv = new Map<string, number>();
      // Chats whose latest-message read failed: their last message is unknown, never "no messages" (CH-7219).
      const lastMsgFailed = new Set<string>();

      await Promise.all(
        teamChatIds.map(async (cid) => {
          const lastReadAt = lastReadByConv.get(cid) ?? null;

          // Latest message in this chat (single row, server-ordered).
          const lastMsgQuery = leaveOutHidden((hide) => {
            const q = supabase.from('golf_messages').select('content, created_at, sender_id').eq('conversation_id', cid).eq('is_deleted', false).eq('is_test', false);
            return (hide ? q.eq(HIDDEN_FROM_ME as never, false as never) : q).order('created_at', { ascending: false }).limit(1).maybeSingle();
          });

          // Unread = others' messages newer than the user's last_read_at.
          // count-only (head) → no rows transferred, no 1000-row truncation.
          const unreadQuery = leaveOutHidden((hide) => {
            let q = supabase.from('golf_messages').select('id', { count: 'exact', head: true }).eq('conversation_id', cid).eq('is_deleted', false).eq('is_test', false).neq('sender_id', userId);
            if (hide) q = q.eq(HIDDEN_FROM_ME as never, false as never);
            return lastReadAt ? q.gt('created_at', lastReadAt) : q;
          });

          const [{ data: lastMsg, error: lastMsgError }, { count: unreadCount }] = await Promise.all([
            lastMsgQuery,
            unreadQuery,
          ]);

          if (lastMsgError) {
            lastMsgFailed.add(cid);
            if (!isClientDeadlineAbort(lastMsgError) && !cutOffByLeaving(lastMsgError, left())) {
              logError(
                toPostgrestError(lastMsgError),
                {
                  component: 'useGolfConversations',
                  action: 'fetch-team-chat-last-message',
                  sport: 'golf',
                  userId,
                  ...postgrestErrorContext(lastMsgError),
                },
                'medium'
              );
            }
          }
          if (lastMsg) {
            lastMsgByConv.set(cid, {
              content: lastMsg.content,
              created_at: lastMsg.created_at,
              sender_id: lastMsg.sender_id,
            });
          }
          unreadByConv.set(cid, unreadCount ?? 0);
        }),
      );

      for (const conv of teamChats) {
        const lastMsg = lastMsgByConv.get(conv.id);
        const unreadCount = unreadByConv.get(conv.id) ?? 0;
        perViewerUnreadIds.add(conv.id);

        groupConversations.push({
          id: conv.id,
          created_at: conv.created_at,
          updated_at: conv.updated_at,
          creator_id: conv.created_by,
          last_message_content: lastMsg?.content || null,
          last_message_at: lastMsg?.created_at || null,
          last_message_sender_id: lastMsg?.sender_id || null,
          unread_count: unreadCount,
          // G-33 — was a literal `[]` here, for every group, forever. The
          // ids were one query away and that query was already being run;
          // it just asked for `conversation_id` alone.
          participant_ids: idsByConv.get(conv.id) ?? [],
          // Still empty, and deliberately: NOTHING on the golf side reads
          // `participant_names` (the RPC declares it, the DM path resolves
          // its one name through `coachByUserId`/`playerByUserId` at
          // transform time, and the group path resolves every name the same
          // way). Filling it here would be a second, independently-staleable
          // copy of names the transform already has. `participant_ids` is
          // the identity carried forward; names are looked up from it.
          participant_names: [],
          is_group: true,
          title: conv.title,
          participant_count: countByConv.get(conv.id) || 0,
          // Carried so a merged row has the same shape as an RPC row. These
          // rows only reach here when `is_team_chat` is true; whether they
          // are ALSO the team channel is a separate fact (G-15).
          is_team_channel: conv.is_team_channel ?? false,
          ...(lastMsgFailed.has(conv.id) ? { last_message_failed: true } : {}),
        });
      }
    }
  }

  // Merge group conversations with regular ones
  if (groupConversations.length > 0) {
    conversationsData = [...(conversationsData || []), ...groupConversations];
  }

  /**
   * G-40 — recompute group unread for THIS viewer.
   *
   * See `perViewerUnreadTargets` for why the RPC's number is wrong for a 3+
   * person chat and right for a DM. This is the same computation the
   * supplemental team-chat path above already performs; it now covers the
   * normal path too, which is where nearly every group conversation arrives.
   *
   * `head: true, count: 'exact'` transfers zero rows and is not subject to
   * the PostgREST 1000-row cap, so a busy team chat cannot silently
   * under-count. The id list is chunked because PostgREST filters travel in
   * the URL and a long `.in()` is rejected with a bare 400.
   *
   * A viewer with a null `last_read_at` counts every message someone else
   * sent, which is the honest reading of "has never opened this thread".
   * `markMessagesAsRead` has written that column as the primary read marker
   * for some time, so this is the same source the global unread badge and
   * the notification digests already use.
   */
  const perViewerTargets = perViewerUnreadTargets(conversationsData, perViewerUnreadIds);
  if (perViewerTargets.length > 0) {
    const ID_CHUNK = 200;
    const lastReadByConv = new Map<string, string | null>();
    let lastReadFailed = false;

    for (let i = 0; i < perViewerTargets.length; i += ID_CHUNK) {
      const chunk = perViewerTargets.slice(i, i + ID_CHUNK);
      const { data: myRows, error: myRowsError } = await supabase
        .from('golf_conversation_participants')
        .select('conversation_id, last_read_at')
        .in('conversation_id', chunk)
        .eq('user_id', userId);

      if (myRowsError) {
        lastReadFailed = true;
        // The browser client's own request deadline (Bridge 44137d5f, same
        // class as af4c2c9d above): the badge already falls back to the RPC
        // count, so a deadline abort is not reported. Anything else is.
        if (isClientDeadlineAbort(myRowsError)) continue;
        logError(
          toPostgrestError(myRowsError),
          {
            component: 'useGolfConversations',
            action: 'fetch-per-viewer-last-read',
            sport: 'golf',
            userId,
            ...postgrestErrorContext(myRowsError),
          },
          'medium'
        );
        continue;
      }
      (myRows || []).forEach((row) => {
        lastReadByConv.set(row.conversation_id, row.last_read_at);
      });
    }

    // A failed read-marker lookup means we cannot compute an honest count,
    // so leave every badge as the RPC reported it rather than counting every
    // message as unread.
    if (!lastReadFailed) {
      const perViewerCounts = new Map<string, number>();

      await Promise.all(
        perViewerTargets.map(async (cid) => {
          const lastReadAt = lastReadByConv.get(cid) ?? null;
          const unreadQuery = leaveOutHidden((hide) => {
            let q = supabase.from('golf_messages').select('id', { count: 'exact', head: true }).eq('conversation_id', cid).eq('is_deleted', false).eq('is_test', false).neq('sender_id', userId);
            if (hide) q = q.eq(HIDDEN_FROM_ME as never, false as never);
            return lastReadAt ? q.gt('created_at', lastReadAt) : q;
          });

          const { count, error: unreadError } = await unreadQuery;
          if (unreadError) {
            // Leave this one conversation on the RPC's shared-boolean number.
            logError(
              toPostgrestError(unreadError),
              {
                component: 'useGolfConversations',
                action: 'count-per-viewer-unread',
                sport: 'golf',
                userId,
                ...postgrestErrorContext(unreadError),
              },
              'medium'
            );
            return;
          }
          perViewerCounts.set(cid, count ?? 0);
        }),
      );

      conversationsData = applyPerViewerUnread(conversationsData, perViewerCounts);
    }
  }

  // `groupConvsError` joins the RPC error here rather than early-returning at
  // its own call site. The team-chat query is a SUPPLEMENT to the RPC ("in
  // case DB function doesn't include them"), so returning on its failure
  // would blank a rail whose DMs loaded fine. But when BOTH paths yield
  // nothing and either one failed, that is a backend failure — and it was
  // previously logged and then allowed to fall through to the cheerful "No
  // conversations yet" empty, which is the exact masquerade P257 exists to
  // stop. MessageConversationRail keeps rows on screen when
  // `error && conversations.length > 0`, so the partial case stays readable.
  const loadFailure = error ?? groupConvsError;
  // The RPC is the only source of direct messages: when it failed, rows recovered from the team-chat supplement are
  // the groups alone, and an "ok" rail of them silently dropped every DM. That is a failure too (the hook keeps the
  // last readable inbox and shows Retry); only a supplement failure keeps the RPC's rows as they are.
  if (loadFailure && (error || !conversationsData?.length)) {
    // P257: a real backend failure (fetch error AND no rows recovered) must
    // NOT masquerade as an empty inbox. Flag it so the rail shows a
    // recoverable error with Retry instead of the cheerful empty.
    logError(
      toPostgrestError(loadFailure),
      {
        component: 'useGolfConversations',
        action: 'fetch-conversations',
        sport: 'golf',
        userId,
        ...postgrestErrorContext(loadFailure),
      },
      'medium'
    );
    return { ok: false };
  }

  if (!conversationsData || conversationsData.length === 0) {
    return { ok: true, rows: [] };
  }

  // Keep the existing client-side batch reads as the fast path. They are
  // still the source of truth whenever RLS exposes a profile; the server
  // action below is only for DMs whose counterpart remains unresolved.
  const otherUserIds = new Set<string>();
  conversationsData.forEach((conv) => {
    if (!isGroupConversation(conv)) {
      conv.participant_ids?.forEach((id) => {
        if (id !== userId) otherUserIds.add(id);
      });
    }
  });

  const [{ data: coaches }, { data: players }] = await Promise.all([
    otherUserIds.size > 0
      ? supabase
          .from('golf_coaches')
          .select('id, user_id, full_name, title, avatar_url')
          .in('user_id', Array.from(otherUserIds))
      : Promise.resolve({ data: [] }),
    // Players through golf_player_profiles: a player may no longer read a
    // teammate's golf_players row (security review S4). Unresolved names fall
    // back to the participant-identity action below.
    readGolfPlayerProfiles(supabase, { userIds: Array.from(otherUserIds) }),
  ]);

  const coachByUserId = new Map<string, CoachLookup>();
  (coaches || []).forEach((c) => {
    if (c.user_id) coachByUserId.set(c.user_id, c as CoachLookup);
  });

  const playerByUserId = new Map<string, PlayerLookup>();
  (players || []).forEach((p) => {
    if (p.user_id) playerByUserId.set(p.user_id, p as PlayerLookup);
  });

  // The privileged action is bounded to 100 ids per request. Chunking here
  // keeps a long inbox responsive while ensuring each request satisfies the
  // action's runtime contract. Rejected transport calls degrade to the
  // existing maps/generic label and never leave the inbox loading forever.
  const unresolvedConversationIds = conversationsData
    .filter((conv) => {
      if (isGroupConversation(conv)) return false;
      const otherUserId = conv.participant_ids?.find((id) => id !== userId);
      return !otherUserId || (!coachByUserId.has(otherUserId) && !playerByUserId.has(otherUserId));
    })
    .map((conv) => conv.id);
  const identityChunks: string[][] = [];
  for (let index = 0; index < unresolvedConversationIds.length; index += MAX_IDENTITY_CONVERSATIONS_PER_REQUEST) {
    identityChunks.push(unresolvedConversationIds.slice(index, index + MAX_IDENTITY_CONVERSATIONS_PER_REQUEST));
  }

  const identitiesByConversation = new Map<string, GolfConversationParticipant[]>();
  if (identityChunks.length > 0) {
    const identityResults = await Promise.all(identityChunks.map(async (ids) => {
      try {
        return await getGolfConversationParticipantIdentities(ids);
      } catch (identityError) {
        logError(
          identityError instanceof Error ? identityError : new Error(String(identityError)),
          { component: 'useGolfConversations', action: 'resolve-conversation-identities', sport: 'golf', userId },
          'medium',
        );
        return { participants: [] };
      }
    }));
    for (const identityResult of identityResults) {
      for (const identity of identityResult.participants ?? []) {
        const participants = identitiesByConversation.get(identity.conversationId);
        const participant: GolfConversationParticipant = {
          id: identity.userId,
          name: identity.name,
          subtitle: identity.subtitle,
          avatar: identity.avatar,
          type: identity.type,
        };
        if (participants) participants.push(participant);
        else identitiesByConversation.set(identity.conversationId, [participant]);
      }
    }
  }

  // Transform to GolfConversationWithMeta format
  const transformedConversations = conversationsData.map((conv) => {
    // Handle group conversations differently
    if (conv.is_group) {
      // `is_group` is also set for a team broadcast to one player. Preserve
      // the storage flag for RLS, but resolve the other member whenever the
      // participant count says this is actually a two-person conversation.
      const rawOtherUserId = conv.participant_ids?.find((id) => id !== userId);
      const knownOther = !isGroupConversation(conv) && rawOtherUserId &&
        (coachByUserId.has(rawOtherUserId) || playerByUserId.has(rawOtherUserId))
        ? resolveConversationParticipant(rawOtherUserId, coachByUserId, playerByUserId)
        : undefined;
      const privilegedOther = identitiesByConversation.get(conv.id)?.find((participant) => participant.id !== userId);
      const resolvedOther = knownOther ?? privilegedOther;
      const otherUserId = isGroupConversation(conv) ? undefined : resolvedOther?.id ?? rawOtherUserId;
      return {
        id: conv.id,
        created_at: conv.created_at,
        updated_at: conv.updated_at,
        // A message with no words (a photo or a file sent alone) is still the last message: '' was read as none, and the
        // row said "No messages yet" beside its unread count (audit 2026-10-31).
        last_message: conv.last_message_content || conv.last_message_at ? {
          content: conv.last_message_content ?? '',
          created_at: conv.last_message_at,
          sender_id: conv.last_message_sender_id,
        } : null,
        unread_count: conv.unread_count || 0,
        is_group: true,
        title: conv.title,
        participant_count: conv.participant_count || conv.participant_ids?.length || 0,
        // G-33 / D-03a — forward, do not re-derive. Both fields are already
        // on `conv` for RPC-origin rows and are set on the supplemental push
        // below; the transform was simply not copying them out.
        participant_ids: conv.participant_ids ?? [],
        creator_id: conv.creator_id ?? null,
        other_participant: resolvedOther ?? resolveConversationParticipant(otherUserId, coachByUserId, playerByUserId),
        is_team_channel: conv.is_team_channel === true,
        ...(conv.last_message_failed ? { last_message_failed: true } : {}),
      } as GolfConversationWithMeta;
    }

    // Find the other user in this conversation
    const rawOtherUserId = conv.participant_ids?.find((id) => id !== userId);
    const knownOther = rawOtherUserId &&
      (coachByUserId.has(rawOtherUserId) || playerByUserId.has(rawOtherUserId))
      ? resolveConversationParticipant(rawOtherUserId, coachByUserId, playerByUserId)
      : undefined;
    const privilegedOther = identitiesByConversation.get(conv.id)?.find((participant) => participant.id !== userId);
    const resolvedOther = knownOther ?? privilegedOther;
    const otherUserId = resolvedOther?.id ?? rawOtherUserId;
    const otherParticipant = resolvedOther ?? resolveConversationParticipant(otherUserId, coachByUserId, playerByUserId);

    return {
      id: conv.id,
      created_at: conv.created_at,
      updated_at: conv.updated_at,
      last_message: conv.last_message_content || conv.last_message_at ? {
        content: conv.last_message_content ?? '',
        created_at: conv.last_message_at,
        sender_id: conv.last_message_sender_id,
      } : null,
      unread_count: conv.unread_count || 0,
      other_participant: otherParticipant,
      is_group: false,
      is_team_channel: conv.is_team_channel === true,
    } as GolfConversationWithMeta;
  });

  // Sort by last message time (most recent first)
  transformedConversations.sort((a, b) => {
    const aTime = a.last_message?.created_at || a.updated_at;
    const bTime = b.last_message?.created_at || b.updated_at;
    return new Date(bTime).getTime() - new Date(aTime).getTime();
  });

  return { ok: true, rows: transformedConversations };
}

/** GAP-S-11: the conversation list's read gives up after this long, so the rail shows its failed notice, not a skeleton. */
export const CONVERSATIONS_READ_GIVE_UP_MS = 15_000;

/**
 * @param viewerUserId The signed-in user's id when the caller already has it.
 *   Skips the `auth.getUser()` round trip AND lets the rail paint from cache
 *   synchronously on the first render.
 * @param activeTeamId The multi-team head coach's currently active team
 *   (`useGolfUser().teamId`), if any. Scopes the cache key so switching teams
 *   via `TeamSwitcher` never paints the PREVIOUS team's rail from a warm
 *   cache entry — `TeamSwitcher`'s `router.refresh()` re-renders Server
 *   Components but does not reset this hook or its cache. A team switch also
 *   refetches: it's a dependency of `fetchConversations` below.
 */
export function useGolfConversations(
  viewerUserId?: string | null,
  activeTeamId?: string | null,
  /** The active-team allow-list read with the page, for the first load only (F-0014); later loads read it fresh. */
  opts: { allowIds?: string[] | null } = {},
) {
  const seedAllow = useRef(opts.allowIds);
  // Not during hydration (audit HYD-01): see useCanReadClientCache and the
  // repaint effect below.
  const canReadCache = useCanReadClientCache();
  const warm =
    canReadCache && viewerUserId
      ? readCachedResource<GolfConversationWithMeta[]>(conversationsCacheKey(viewerUserId, activeTeamId))
      : null;
  const [conversations, setConversations] = useState<GolfConversationWithMeta[]>(warm?.data ?? []);
  const [loading, setLoading] = useState(!warm);
  // P257: distinguishes "the rail failed to load" from "the inbox is truly
  // empty". A swallowed RPC error used to surface as the cheerful empty state
  // ("No conversations yet…"), making a backend failure indistinguishable from
  // a genuine empty inbox. The rail reads this to render a recoverable error
  // (explain + Retry) instead.
  const [error, setError] = useState<boolean>(false);
  const [userId, setUserId] = useState<string | null>(viewerUserId ?? null);
  const supabaseRef = useRef(createClient());
  const supabase = supabaseRef.current;
  const conversationIdsRef = useRef<Set<string>>(new Set(warm?.data.map((c) => c.id) ?? []));
  const fetchDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const readSeqRef = useRef(0);
  // The rail's owner is mounted: a read cut off by leaving the page is not logged (cutOffByLeaving).
  const railLiveRef = useRef(true);
  useEffect(() => {
    railLiveRef.current = true;
    return () => {
      railLiveRef.current = false;
    };
  }, []);

  // A hydrating mount seeded the rail empty (the server cannot see the cache).
  // Paint the cached rail now, before the silent revalidate below, so a hard
  // reload keeps the warm start without a hydration mismatch. A client-only
  // mount already seeded from the cache and skips this.
  const seededFromCacheRef = useRef(warm !== null);
  useEffect(() => {
    if (seededFromCacheRef.current || !viewerUserId) return;
    seededFromCacheRef.current = true;
    const cached = readCachedResource<GolfConversationWithMeta[]>(conversationsCacheKey(viewerUserId, activeTeamId));
    if (!cached) return;
    setConversations(cached.data);
    conversationIdsRef.current = new Set(cached.data.map((c) => c.id));
    setLoading(false);
  // Mount-only by design: later team switches refetch through fetchConversations.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Get the current user on mount — only when the caller could not hand it in.
  useEffect(() => {
    if (viewerUserId) {
      setUserId(viewerUserId);
      return;
    }
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
      }
    };
    getUser();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerUserId]);

  const fetchConversations = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    // Captured before the fetch: see client-resource-cache.ts on why a write
    // must not land after a sign-out clears the cache mid-flight.
    const fetchEpoch = getCacheEpoch();

    // Silent revalidate when the rail already has rows to show (see the same
    // rule in useGolfMessages.fetchMessages).
    if (!readCachedResource<GolfConversationWithMeta[]>(conversationsCacheKey(userId, activeTeamId))) {
      setLoading(true);
    }
    setError(false);

    const seed = seedAllow.current;
    seedAllow.current = undefined;
    // GAP-S-11: a read that hasn't answered in 15 seconds is told as failed (the rail's notice and its Try again) rather
    // than held on a skeleton for ever. Its answer, if it lands later, still replaces the notice.
    const read = ++readSeqRef.current;
    const giveUp = setTimeout(() => {
      // Only the newest read gives up: an older one's timer never overrules a later answer.
      if (readSeqRef.current !== read) return;
      setError(true);
      setLoading(false);
    }, CONVERSATIONS_READ_GIVE_UP_MS);
    const result = await loadGolfConversationRail(supabase, userId, { ...(seed === undefined ? {} : { allowIds: seed }), isLive: () => railLiveRef.current }).finally(() => clearTimeout(giveUp));
    if (!result.ok) {
      setError(true);
      // A failed background refresh must preserve the last readable inbox.
      setLoading(false);
      return;
    }
    const transformedConversations = result.rows;
    writeCachedResourceIfCurrent(conversationsCacheKey(userId, activeTeamId), transformedConversations, fetchEpoch);
    setConversations(transformedConversations);
    conversationIdsRef.current = new Set(transformedConversations.map(c => c.id));
    setError(false);
    setLoading(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, activeTeamId]);

  // Fetch conversations when userId is set, and again on a team switch (a
  // multi-team head coach's rail is scoped to the active team server-side —
  // `activeTeamId` changing means the rows this hook is holding are for a
  // team the viewer just switched away from).
  useEffect(() => {
    if (userId) {
      fetchConversations();
    }
  }, [userId, activeTeamId, fetchConversations]);

  // Set up real-time subscription for conversation updates
  // OPTIMIZED: Subscribe to conversation_participants table filtered by user_id
  // This triggers only when the user's conversations are updated (new message, etc.)
  // Previously subscribed to ALL messages which caused excessive refetches
  useEffect(() => {
    if (!userId) return;

    // Debounced refetch to batch rapid realtime updates
    const debouncedFetch = () => {
      if (fetchDebounceRef.current) {
        clearTimeout(fetchDebounceRef.current);
      }
      fetchDebounceRef.current = setTimeout(() => {
        fetchConversations();
      }, 300);
    };

    let listSawDrop = false;
    const channel = observeRealtimeChannel(
      supabase
      .channel(`golf-conversations:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'golf_conversation_participants',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          debouncedFetch();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'golf_conversations',
        },
        (payload) => {
          // Realtime applies the table's SELECT policy, so any UPDATE that
          // reaches this client is a conversation the viewer takes part in
          // (including one they deleted/hid: a new message there brings it
          // back, and its id is not in the shown set). The 300 ms trailing
          // debounce collapses a burst into one refetch. An event that names a
          // different team than the active one is a team-scoped coach's other
          // squad and is skipped.
          const row = payload.new as { id?: string; team_id?: string | null };
          if (!row.id) return;
          if (!conversationIdsRef.current.has(row.id) && activeTeamId && row.team_id && row.team_id !== activeTeamId) return;
          debouncedFetch();
        }
      ),
      {
        feature: 'golf.messages',
        channelClass: 'golf_conversations_list',
        subscriptionType: 'postgres_changes',
        // A change made while the socket was down never arrives as an event: a channel that dropped and came back
        // reads the list again once (the first SUBSCRIBED does not; the list has just been read).
        onStatus: (status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') listSawDrop = true;
          else if (status === 'SUBSCRIBED' && listSawDrop) {
            listSawDrop = false;
            debouncedFetch();
          }
        },
      },
    );

    return () => {
      supabase.removeChannel(channel);
      if (fetchDebounceRef.current) {
        clearTimeout(fetchDebounceRef.current);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, fetchConversations]);

  return { conversations, loading, error, refetch: fetchConversations };
}
