/**
 * Renaming, deleting and restoring a saved chat from the Chats list (audit 2026-12-02, finding 2; decision C2). The server is
 * `app/api/coachhelm/v3/chat/conversations/[id]/route.ts`, coach-scoped: PATCH `{ title }` renames, DELETE archives (a soft
 * delete), PATCH `{ archived: false }` restores it (the toast's Undo). Client-safe; each call resolves, it never throws.
 */

export type ChatManageResult = { ok: true; title?: string } | { ok: false; message: string };

/** A title the server takes: 1 to 120 characters once trimmed. */
export const CHAT_TITLE_MAX = 120;

const FAILED = 'That didn’t save. Nothing changed; try again.';

const url = (id: string) => `/api/coachhelm/v3/chat/conversations/${encodeURIComponent(id)}`;

async function call(id: string, init: RequestInit): Promise<ChatManageResult> {
  try {
    const res = await fetch(url(id), { ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
    const body = (await res.json().catch(() => null)) as { error?: unknown; conversation?: { title?: unknown } } | null;
    if (!res.ok) {
      // A 400 carries the sentence to show (an empty or too long title); anything else is ours to word.
      const said = res.status === 400 && typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : FAILED;
      return { ok: false, message: said };
    }
    const title = typeof body?.conversation?.title === 'string' ? body.conversation.title : undefined;
    return { ok: true, title };
  } catch {
    return { ok: false, message: FAILED };
  }
}

/** The title as the coach typed it, trimmed; null when it cannot be saved (empty, too long, or unchanged). */
export function cleanChatTitle(next: string, current: string): string | null {
  const t = next.replace(/\s+/g, ' ').trim();
  if (!t || t.length > CHAT_TITLE_MAX || t === current.trim()) return null;
  return t;
}

export const renameChat = (id: string, title: string) => call(id, { method: 'PATCH', body: JSON.stringify({ title }) });
export const deleteChat = (id: string) => call(id, { method: 'DELETE' });
export const restoreChat = (id: string) => call(id, { method: 'PATCH', body: JSON.stringify({ archived: false }) });

/** A chat's title as the server now holds it (a new chat is renamed from its first answer), or null when it did not read. */
export async function readChatTitle(id: string): Promise<string | null> {
  try {
    const res = await fetch('/api/coachhelm/v3/chat/conversations', { headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { conversations?: Array<{ id?: unknown; title?: unknown }> } | null;
    const hit = body?.conversations?.find((c) => c.id === id);
    return typeof hit?.title === 'string' && hit.title.trim() ? hit.title : null;
  } catch {
    return null;
  }
}
