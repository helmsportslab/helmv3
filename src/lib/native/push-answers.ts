/**
 * Answering from a notification (App Store 4.2): a push can carry buttons the phone shows on the Lock Screen.
 *
 * - An event that asks for replies: **Accept**.
 * - A message: **Reply**, typed on the notification.
 *
 * The phone never writes anything itself. A button opens the app, and the page does the write through the same server
 * actions its own screens use (`respondToEvent`, the Messages outbox), with the signed-in person's session, so every
 * rule those actions enforce still applies. The push also says whom it was for, and an answer is dropped when someone
 * else is signed in (clubhouse/shell/PushAnswers.tsx).
 *
 * The category and action ids are also written in ios/App/App/AppDelegate.swift; __tests__/push-answers.test.ts keeps
 * the two in step. A binary that predates them ignores the category and shows the notification as before.
 *
 * Imported by the server (lib/notifications/push.ts) and the page, so nothing here touches the browser at load.
 */

export const PUSH_CATEGORY = { event: 'HELM_EVENT', message: 'HELM_MESSAGE' } as const;
export const PUSH_ACTION = { accept: 'HELM_ACCEPT', reply: 'HELM_REPLY' } as const;

/** The longest reply taken from a notification; anything longer belongs in the thread. */
const REPLY_MAX = 2_000;
const ID = /^[\w-]{1,64}$/;
const idOf = (value: unknown): string | null => (typeof value === 'string' && ID.test(value) ? value : null);

export interface AnswerablePush {
  category: (typeof PUSH_CATEGORY)[keyof typeof PUSH_CATEGORY];
  /** Merged into the push's own data: what the answer is about and whom the push was for. */
  data: Record<string, string>;
}

/** The buttons a push of this type gets, or null: only when the sender named the event or the thread. */
export function answerablePush(type: string, data: Record<string, unknown>, userId: string): AnswerablePush | null {
  const forUser = idOf(userId);
  if (!forUser) return null;
  if (type === 'event_rsvp_reminder') {
    const eventId = idOf(data.eventId);
    return eventId ? { category: PUSH_CATEGORY.event, data: { eventId, forUser } } : null;
  }
  if (type === 'new_message') {
    const conversationId = idOf(data.conversationId);
    return conversationId ? { category: PUSH_CATEGORY.message, data: { conversationId, forUser } } : null;
  }
  return null;
}

export type PushAnswer =
  | { kind: 'accept'; forUser: string; eventId: string }
  | { kind: 'reply'; forUser: string; conversationId: string; text: string };

/** What a tapped button asks for. Null for a plain tap, an unknown button, or a payload missing what it needs. */
export function pushAnswerFrom(actionId: unknown, inputValue: unknown, data: unknown): PushAnswer | null {
  const d = (data ?? {}) as Record<string, unknown>;
  const forUser = idOf(d.forUser);
  if (!forUser) return null;
  if (actionId === PUSH_ACTION.accept) {
    const eventId = idOf(d.eventId);
    return eventId ? { kind: 'accept', forUser, eventId } : null;
  }
  if (actionId === PUSH_ACTION.reply) {
    const conversationId = idOf(d.conversationId);
    const text = typeof inputValue === 'string' ? inputValue.trim().slice(0, REPLY_MAX) : '';
    return conversationId && text ? { kind: 'reply', forUser, conversationId, text } : null;
  }
  return null;
}

/** Fired when an answer is parked, for a shell that is already mounted. */
export const PUSH_ANSWER_EVENT = 'helm:push-answer';
const PARKED = 'helm.push-answer';
/** An answer nobody took in this long is stale: the person has moved on. */
const PARKED_FOR_MS = 10 * 60_000;

/**
 * Keeps the answer until the signed-in shell can act on it: on a cold launch the tap arrives before the shell exists.
 * sessionStorage survives a full page load in the same web view and is gone when the app is closed.
 */
export function parkPushAnswer(answer: PushAnswer, now = Date.now()): void {
  try {
    sessionStorage.setItem(PARKED, JSON.stringify({ answer, at: now }));
  } catch {
    // Storage off: the notification still opens the event or thread, where they can answer.
    return;
  }
  window.dispatchEvent(new Event(PUSH_ANSWER_EVENT));
}

/** The parked answer, once: reading it removes it. */
export function takePushAnswer(now = Date.now()): PushAnswer | null {
  try {
    const raw = sessionStorage.getItem(PARKED);
    if (!raw) return null;
    sessionStorage.removeItem(PARKED);
    const { answer, at } = JSON.parse(raw) as { answer: PushAnswer; at: number };
    return now - at <= PARKED_FOR_MS ? answer : null;
  } catch {
    return null;
  }
}
