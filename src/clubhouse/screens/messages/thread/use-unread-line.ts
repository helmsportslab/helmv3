'use client';

import { useMemo, useState } from 'react';
import { firstUnreadId, type ChConv, type ChMsg } from '../model';

/**
 * The message the "New" line sits above (messages-92): the first one the viewer hadn't read when they opened the
 * conversation. Opening it clears the row's count, so the count and the row's newest message are kept from that moment.
 * Until that newest message has loaded there is no line: a copy kept on the device may stop short of what's new. The line
 * stays while the viewer reads, and goes once they write something below it.
 */
export function useUnreadLine(conv: Pick<ChConv, 'id' | 'unread' | 'lastAt'>, msgs: readonly ChMsg[]): string | null {
  const [kept, setKept] = useState({ id: conv.id, unread: conv.unread, lastAt: conv.lastAt });
  let open = kept;
  if (kept.id !== conv.id) {
    // Set while drawing, so one conversation's count is never read against another's messages.
    open = { id: conv.id, unread: conv.unread, lastAt: conv.lastAt };
    setKept(open);
  }
  const { unread, lastAt } = open;
  return useMemo(() => {
    if (unread <= 0 || !lastAt) return null;
    const newest = Date.parse(lastAt);
    let end = msgs.length - 1;
    while (end >= 0 && Date.parse(msgs[end]!.at) !== newest) end--;
    if (end < 0 || msgs.slice(end + 1).some((m) => m.mine)) return null;
    return firstUnreadId(msgs.slice(0, end + 1), unread);
  }, [unread, lastAt, msgs]);
}
