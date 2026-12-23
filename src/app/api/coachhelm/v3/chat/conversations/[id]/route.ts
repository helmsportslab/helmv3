/**
 * v3 coach chat: one conversation.
 *
 * GET    → { conversation, messages, has_more, next_before }: the newest page of messages, oldest first. `?limit=` (default 100, at most 200)
 *          and `?before=<created_at of the oldest message held>` read the page of older messages. A deleted chat is 404.
 * PATCH  → rename, pin or restore: `{ title?, pinned?, archived? }` (at least one). `archived: false` is the Undo of a delete. 200 with the
 *          chat as it now stands.
 * DELETE → soft delete: sets `archived_at`, so the chat leaves every list and its messages stay. Idempotent. Undo is the PATCH named in the
 *          response's `undo`.
 *
 * The coach comes from the session and the chat must be theirs; row-level security (`chat_conversations_coach_only`) backs both. No
 * migration is needed: that policy is FOR ALL, so the owning coach may update their own row.
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { logServerError } from '@/lib/server-error-logger';
import { isServerOnlyPart } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { getConversation, listMessagesPage, MESSAGE_PAGE_DEFAULT, MESSAGE_PAGE_MAX, patchConversation } from '@/lib/coachhelm/v3/chat/persistence';
import { describeError } from '@/lib/utils/describe-error';
import { chatCoachOf } from '@/lib/coachhelm/v3/chat/chat-coach';

type Params = { params: Promise<{ id: string }> };

/** A title a coach typed: one line, trimmed, never empty, and not longer than History can show. */
const Title = z
  .string()
  .transform((t) => Array.from(t, (c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1, 'A chat needs a name.').max(120, 'Keep the name under 120 characters.'));

const PatchBody = z
  .object({ title: Title.optional(), pinned: z.boolean().optional(), archived: z.boolean().optional() })
  .strict()
  .refine((b) => b.title !== undefined || b.pinned !== undefined || b.archived !== undefined, 'Nothing to change.');

const UuidParam = z.string().uuid();

const notFound = () => NextResponse.json({ error: 'Not found', kind: 'gone' }, { status: 404 });
const undoOf = (id: string) => ({ method: 'PATCH', url: `/api/coachhelm/v3/chat/conversations/${id}`, body: { archived: false } });

export async function GET(req: Request, { params }: Params) {
  try {
    const { id } = await params;
    if (!UuidParam.safeParse(id).success) return notFound();
    const supabase = await createClient();
    const who = await chatCoachOf(supabase);
    if (who instanceof NextResponse) return who;

    const conversation = await getConversation(supabase, id);
    // A chat the coach deleted is gone to them, whatever link they hold.
    if (!conversation || conversation.coach_id !== who.coach_id || conversation.archived_at) return notFound();

    const url = new URL(req.url);
    const asked = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(asked) && asked >= 1 ? Math.min(Math.floor(asked), MESSAGE_PAGE_MAX) : MESSAGE_PAGE_DEFAULT;
    const before = url.searchParams.get('before');
    if (before !== null && Number.isNaN(Date.parse(before))) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
    const page = await listMessagesPage(supabase, id, { limit, before });
    const messages = page.messages.map((m) => ({ ...m, ui_parts: m.ui_parts?.filter((p) => !isServerOnlyPart(p)) ?? null }));
    return NextResponse.json({ conversation, messages, has_more: page.has_more, next_before: page.next_before });
  } catch (err) {
    await logServerError(`chat/conversations/[id] failed: ${describeError(err)}`, { action: 'v3.chat.conversation' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: Params) {
  try {
    const { id } = await params;
    if (!UuidParam.safeParse(id).success) return notFound();
    const supabase = await createClient();
    const who = await chatCoachOf(supabase);
    if (who instanceof NextResponse) return who;

    const body = PatchBody.safeParse(await req.json().catch(() => null));
    if (!body.success) return NextResponse.json({ error: body.error.issues[0]?.message ?? 'Bad request' }, { status: 400 });

    const conversation = await patchConversation(supabase, { conversation_id: id, coach_id: who.coach_id, patch: body.data });
    if (!conversation) return notFound();
    return NextResponse.json({ conversation });
  } catch (err) {
    await logServerError(`chat/conversations/[id] patch failed: ${describeError(err)}`, { action: 'v3.chat.conversation.patch' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    if (!UuidParam.safeParse(id).success) return notFound();
    const supabase = await createClient();
    const who = await chatCoachOf(supabase);
    if (who instanceof NextResponse) return who;

    const conversation = await patchConversation(supabase, { conversation_id: id, coach_id: who.coach_id, patch: { archived: true } });
    if (!conversation) return notFound();
    return NextResponse.json({ ok: true, conversation_id: id, archived_at: conversation.archived_at, undo: undoOf(id) });
  } catch (err) {
    await logServerError(`chat/conversations/[id] delete failed: ${describeError(err)}`, { action: 'v3.chat.conversation.delete' });
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}
