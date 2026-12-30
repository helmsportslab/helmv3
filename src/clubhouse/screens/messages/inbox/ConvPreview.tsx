'use client';

import { messagesCacheKey, type MessageWithReadStatus } from '@/hooks/golf/use-golf-messages';
import { readCachedResource } from '@/lib/golf/client-resource-cache';
import { decodeMessageContent } from '@/lib/utils/decode-message-content';
import type { ChMessagesApi } from '../api/types';
import { firstName, isUnread, type ChConv } from '../model';
import { personOf } from '../person-of';
import { COVERED_TEXT } from '../safety';
import type { GlassPreview } from '../overlays/GlassMenu';

/** At most this many of the newest messages are shown; the card clips the oldest of them, never the newest. */
export const CH_PREVIEW_MESSAGES = 3;

export interface ChPreviewMsg {
  id: string;
  text: string;
  mine: boolean;
  senderId: string | null;
}

/**
 * CB-4 (owner pick, 3 Dec 2026): what a held conversation's preview shows, from what this device already holds, and
 * nothing it would have to ask for. The thread's cached page (written while it was last open) gives the newest few
 * messages; when that page is older than the row's own last message (the usual case for an unread thread, whose cache was
 * written before the new message came), only the row's last message is shown, so the preview never skips the messages in
 * between. No cache, the row's last message alone; nothing known (its read failed), no preview. Pure: reading it writes
 * no read receipt, no `last_read_at` and no device mark.
 */
export function previewMessages(c: ChConv, viewerUserId: string, cached: readonly MessageWithReadStatus[] | null, limit = CH_PREVIEW_MESSAGES): ChPreviewMsg[] {
  const rows: Array<ChPreviewMsg & { at: string | null }> = (cached ?? [])
    .filter((m) => m.conversation_id === c.id && !m.is_deleted && !m.sendFailed && !m.pending)
    .map((m) => ({ id: m.id, text: decodeMessageContent(m.content).trim(), mine: m.sender_id === viewerUserId, senderId: m.sender_id, at: m.created_at ?? null }))
    .filter((m) => m.text.length > 0);
  const last: ChPreviewMsg | null = c.lastText.trim() ? { id: `${c.id}:last`, text: c.lastText.trim(), mine: c.lastSenderId === viewerUserId, senderId: c.lastSenderId } : null;
  const newest = rows[rows.length - 1]?.at;
  const stale = !!c.lastAt && (!newest || Date.parse(c.lastAt) > Date.parse(newest));
  if (!rows.length || stale) return last ? [last] : [];
  return rows.slice(-limit).map(({ at: _at, ...m }) => m);
}

/** The thread's cached page on this device, if it has one: a read of local memory, never of the network. */
export function cachedThread(conversationId: string, viewerUserId: string): MessageWithReadStatus[] | null {
  return readCachedResource<MessageWithReadStatus[]>(messagesCacheKey(conversationId, viewerUserId))?.data ?? null;
}

/**
 * The preview a hold raises above a conversation's menu (GlassMenu `preview`): its newest messages, read-only, and a line
 * saying it stays unread. Tapping it opens the thread, which is what marks it read; the preview itself never does. Null
 * when there is nothing to show.
 */
export function convPreview(api: ChMessagesApi, c: ChConv, open: () => void): GlassPreview | null {
  // Nothing is previewed until the viewer's own list of blocked people is known.
  if (api.safety && api.safety.status !== 'ready') return null;
  const me = api.viewer.userId;
  // The device's copy may hold messages the viewer hid since: those are left out, a covered one keeps its neutral line.
  const seen = (m: MessageWithReadStatus) => api.safety?.visibility({ id: m.id, senderId: m.sender_id, mine: m.sender_id === me }, c) ?? 'shown';
  const cached = cachedThread(c.id, me)
    ?.filter((m) => seen(m) !== 'hidden')
    .map((m) => (seen(m) === 'covered' ? { ...m, content: COVERED_TEXT.blocked } : m));
  const msgs = previewMessages(c, me, cached ?? null);
  if (!msgs.length) return null;
  const unread = isUnread(c);
  return {
    label: `Open conversation with ${c.title}`,
    onOpen: open,
    content: (
      <>
        <span className="ch-mso-pv__head">
          <b>{c.title}</b>
          {c.subtitle && <span>{c.subtitle}</span>}
        </span>
        <span className="ch-mso-pv__msgs">
          {msgs.map((m) => (
            <span key={m.id} className={'ch-mso-pv__b' + (m.mine ? ' is-mine' : '')}>
              {c.group && !m.mine && m.senderId && <span className="ch-mso-pv__who">{firstName(personOf(api, m.senderId)?.name ?? '') || 'Someone'}</span>}
              {m.text}
            </span>
          ))}
        </span>
        <span className="ch-mso-pv__note">{unread ? 'Still unread. Tap to open the conversation.' : 'Tap to open the conversation.'}</span>
      </>
    ),
  };
}
