'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import type { AnswerRatingValue } from '@/lib/coachhelm/v3/chat/feedback';
import type { ChAskConversation, ChAskData } from '../../../data/coachhelm-chat-shape';

/**
 * The chat somebody left for another page (a player's file from an answer, the Team page), for when they come back with Back. The
 * router then hands this page back as the server first read it: the home, for a chat that began on that visit, or a saved chat without
 * what has been asked in it since. So the chat is opened as it was left, at the same place, and an answer that was still being written
 * is picked up where the server keeps it.
 *
 * Only in memory, for as long as this tab runs: signing out loads a new page (`lib/sign-out.ts`), and a chat is private. A page the
 * server has just read is always shown as it was read.
 */
export interface OpenedChat {
  /** Null until the server has named it, and always for a player's. */
  id: string | null;
  title: string | null;
  messages: ChatUIMessage[];
  /** The failure it was showing, if any. */
  error?: Error;
  ratings: Readonly<Record<string, AnswerRatingValue>>;
  /** Where the page of messages before these begins; null when these are the first. */
  earlier: string | null;
  /** Chats begun on that visit, which the list the server read does not have. */
  started: ChAskConversation[];
  /** How far down the thread was; null opens it at its newest words. */
  top: number | null;
}

const left = new Map<string, OpenedChat>();
/** Chats kept at once: more than anybody goes back through, and never the whole day's. */
const MOST_LEFT = 12;
/** What the server read, once it has been on screen. Met again, it is as old as that visit. */
const shown = new WeakSet<ChAskData>();

const keep = (chat: OpenedChat) => {
  const key = chat.id ?? '';
  left.delete(key);
  if (chat.messages.length === 0) return;
  left.set(key, chat);
  if (left.size > MOST_LEFT) left.delete(left.keys().next().value!);
};

const asRead = (data: ChAskData): OpenedChat => ({
  id: data.notFound ? null : (data.thread?.id ?? null),
  title: data.thread?.title ?? null,
  messages: data.thread?.messages ?? [],
  ratings: data.thread?.ratings ?? {},
  earlier: data.thread?.earlier?.before ?? null,
  started: [],
  top: null,
});

const NEW_CHAT: OpenedChat = { id: null, title: null, messages: [], ratings: {}, earlier: null, started: [], top: null };

/** The chat the address names, as it was left; null when the page is to be shown as the server read it. */
function asLeft(data: ChAskData): OpenedChat | null {
  if (!shown.has(data)) return null;
  const id = new URLSearchParams(window.location.search).get('c');
  // No chat in the address and none kept without a name: New chat was pressed on that visit, and nothing asked.
  return left.get(id ?? '') ?? (id === null ? NEW_CHAT : null);
}

/** What the page opens on, decided once. `back`: it is a chat somebody left, not what the server read. */
export function useOpenedChat(data: ChAskData): OpenedChat & { back: boolean } {
  const [opened] = useState(() => {
    const chat = asLeft(data);
    return { ...(chat ?? asRead(data)), back: chat !== null };
  });
  useEffect(() => void shown.add(data), [data]);
  // A chat without a name is opened once: from here on it is this page's, and it is kept again, by its name if it has one by then.
  useEffect(() => {
    if (opened.back && opened.id === null) left.delete('');
  }, [opened]);
  return opened;
}

/** Keeps the chat as it stands when the page is left. `now` is asked at that moment, while the page is still there to be measured. */
export function useKeepChat(now: () => OpenedChat): void {
  const latest = useRef(now);
  latest.current = now;
  useLayoutEffect(() => () => keep(latest.current()), []);
}
