/**
 * One way to say what is unread (item 34). The menu, the command search and the list's line say "5 new in 2 chats"; a
 * row and a pinned tile show its number. A chat only marked unread counts as 1. A muted chat asks for nothing (MSG-6):
 * its row shows its number quietly, and it stays out of every total, as it stays out of the badge.
 */
import { plural } from './plural';

type Counted = { unread: number; markedUnread?: boolean; muted?: boolean };

/** What one chat's row counts. */
export function chatUnread(c: Counted): number {
  return c.unread > 0 ? c.unread : c.markedUnread ? 1 : 0;
}

/** The number drawn for one chat: empty with nothing unread. */
export function unreadFigure(n: number): string {
  return n > 99 ? '99+' : n > 0 ? String(n) : '';
}

export function unreadTotals(convs: readonly Counted[]): { messages: number; chats: number } {
  return convs.reduce(
    (total, c) => {
      const n = c.muted ? 0 : chatUnread(c);
      return n > 0 ? { messages: total.messages + n, chats: total.chats + 1 } : total;
    },
    { messages: 0, chats: 0 },
  );
}

/** "5 new in 2 chats". With the chats not known (a count that didn't come with them), "5 new". */
export function unreadLine(messages: number, chats?: number): string {
  return chats ? `${unreadFigure(messages)} new in ${plural(chats, 'chat')}` : `${unreadFigure(messages)} new`;
}
