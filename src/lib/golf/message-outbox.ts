/**
 * The Messages outbox (MSG-1, owner pick 3 Dec 2026): a text written with no signal waits on this device and sends
 * itself when the signal returns. This module is only the store; the send lives in `useGolfMessages`
 * (`drainMessageOutbox`), which reads it.
 *
 * - **Whose and where:** this device's localStorage, one list per signed-in user and conversation
 *   (`golf.outbox:v1:<user>:<conversation>`), so a reload, a locked phone or an iOS web-view kill keeps it. Only the
 *   signed-in user's own lists are ever read or sent, so a message one person left waiting on a shared phone can never
 *   go out under the next person's session. A session that runs out keeps the list for its writer; a sign-out they
 *   choose sends it or asks first, then clears theirs (`forgetTypedWork`, clubhouse/lib/unsent-work.ts).
 * - **What:** message text only. Attachments, edits, reactions, deletes and group changes are refused offline as before
 *   (CH-1903).
 * - **Never twice:** an entry keeps the id the message was given when it was written, which becomes `golf_messages.id`;
 *   a second send of the same id collides on the primary key and the action reports it as the success it is, before
 *   any fan-out (71401). So a send that failed on the wire simply stays waiting and is tried again.
 * - **State:** an entry without `state` is waiting. A drained entry the server refused stays as `refused`, so a thread
 *   that was not open when it drained still shows it, marked, with Try again, when it opens. Only a waiting entry is
 *   ever sent by itself. (`unknown` is kept in the type for a list written by an earlier build; it is never resent.)
 * - **Failures:** private mode, a full quota or bad JSON read as "nothing waiting"; a refused write returns false, and
 *   the caller then keeps the message as Not delivered instead (it never pretends to have queued it).
 */

export const OUTBOX_PREFIX = 'golf.outbox:v1:';

/** What the writer reads when a send is held back because someone else, or nobody, is signed in by the time it goes. */
export const NOT_THE_WRITER_ERROR = 'You’re no longer signed in as the person who wrote this. Sign in again to send it.';

export interface OutboxEntry {
  /** The message's id, generated once on the device; it becomes `golf_messages.id`. */
  id: string;
  conversationId: string;
  content: string;
  replyToId: string | null;
  /** P-10: the coach chose Notify anyway when they wrote it. */
  notifyAnyway?: boolean;
  /** When it was written (ISO), which is also the bubble's time and the send order. */
  createdAt: string;
  /** Set once a drain tried it: the server refused it, or its send could not be confirmed. Absent: still waiting. */
  state?: 'refused' | 'unknown';
}

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function outboxKey(userId: string, conversationId: string): string {
  return `${OUTBOX_PREFIX}${userId}:${conversationId}`;
}

const isEntry = (x: unknown): x is OutboxEntry => {
  const e = x as Partial<OutboxEntry> | null;
  return !!e && typeof e.id === 'string' && typeof e.conversationId === 'string' && typeof e.content === 'string' && typeof e.createdAt === 'string';
};

const byTime = (a: OutboxEntry, b: OutboxEntry) => a.createdAt.localeCompare(b.createdAt);

/** One conversation's entries, oldest first. Empty for no user, no storage or anything unreadable. */
export function readOutbox(userId: string | null | undefined, conversationId: string | null | undefined): OutboxEntry[] {
  const s = store();
  if (!s || !userId || !conversationId) return [];
  try {
    const parsed: unknown = JSON.parse(s.getItem(outboxKey(userId, conversationId)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isEntry).filter((e) => e.conversationId === conversationId).sort(byTime) : [];
  } catch {
    return [];
  }
}

function writeOutbox(userId: string, conversationId: string, entries: readonly OutboxEntry[]): boolean {
  const s = store();
  if (!s) return false;
  try {
    const key = outboxKey(userId, conversationId);
    if (entries.length === 0) s.removeItem(key);
    else s.setItem(key, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

/** Keeps `entry` in its conversation's list; false when storage refused it (nothing was kept). */
export function addToOutbox(userId: string | null | undefined, entry: OutboxEntry): boolean {
  if (!userId) return false;
  const list = readOutbox(userId, entry.conversationId).filter((e) => e.id !== entry.id);
  return writeOutbox(userId, entry.conversationId, [...list, entry].sort(byTime));
}

/** Forgets one entry (it was sent, discarded, or tried again by hand). */
export function removeFromOutbox(userId: string | null | undefined, conversationId: string, id: string): void {
  if (!userId) return;
  const list = readOutbox(userId, conversationId);
  if (list.some((e) => e.id === id)) writeOutbox(userId, conversationId, list.filter((e) => e.id !== id));
}

/** Marks a drained entry refused or unknown, so it shows as such when its thread opens; it is not sent again by itself. */
export function markOutboxEntry(userId: string, conversationId: string, id: string, state: 'refused' | 'unknown'): void {
  const list = readOutbox(userId, conversationId);
  if (list.some((e) => e.id === id)) writeOutbox(userId, conversationId, list.map((e) => (e.id === id ? { ...e, state } : e)));
}

/** The user's conversations that have anything in the outbox. */
export function outboxConversations(userId: string | null | undefined): string[] {
  const s = store();
  if (!s || !userId) return [];
  const prefix = `${OUTBOX_PREFIX}${userId}:`;
  const out: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(prefix)) out.push(k.slice(prefix.length));
    }
  } catch {
    return [];
  }
  return out;
}

/** Every entry still waiting to be sent for this user, oldest first across conversations. */
export function waitingEntries(userId: string | null | undefined): OutboxEntry[] {
  return outboxConversations(userId)
    .flatMap((c) => readOutbox(userId, c))
    .filter((e) => !e.state)
    .sort(byTime);
}

/** Forgets everything one person has in the outbox: they chose to sign out and lose it, or their account is gone. */
export function clearOutboxes(userId: string): void {
  const s = store();
  if (!s) return;
  try {
    for (const c of outboxConversations(userId)) s.removeItem(outboxKey(userId, c));
  } catch {
    // Unreadable storage holds nothing that could be sent either.
  }
}
