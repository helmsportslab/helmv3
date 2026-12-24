/**
 * The rules a golf message is held to, stated once for the app and matching the database's
 * (20261223090400_golf_message_edit_window.sql, 20261223090700_golf_message_rules.sql). Plain module: the server actions
 * and the composer both read it.
 */

export const MESSAGE_MAX = 5000;
export const EDIT_WINDOW_MINUTES = 15;

export const BLANK_MESSAGE = 'Message cannot be empty';
export const TOO_LONG_MESSAGE = 'Messages can be at most 5,000 characters.';
export const EDIT_CLOSED_MESSAGE = 'Messages can be edited for 15 minutes.';

/** Whether a message sent at `sentAt` can still be edited. */
export function canEditMessage(sentAt: string, now: number = Date.now()): boolean {
  const sent = Date.parse(sentAt);
  return Number.isFinite(sent) && now - sent < EDIT_WINDOW_MINUTES * 60_000;
}

/** The plain words for a refusal the database names in its HINT; null for any other error. */
export function messageRuleText(error: unknown): string | null {
  const hint = (error as { hint?: unknown } | null)?.hint;
  if (hint === 'golf_message_blank') return BLANK_MESSAGE;
  if (hint === 'golf_message_too_long') return TOO_LONG_MESSAGE;
  if (hint === 'golf_edit_window') return EDIT_CLOSED_MESSAGE;
  return null;
}
