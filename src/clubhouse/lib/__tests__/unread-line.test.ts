import { describe, expect, it } from 'vitest';
import { chatUnread, unreadLine, unreadTotals } from '../unread-line';

describe('one unread count everywhere (item 34)', () => {
  const convs = [{ unread: 4 }, { unread: 0, markedUnread: true }, { unread: 7, muted: true }, { unread: 0 }];
  it('counts messages and chats, a marked chat as 1 and a muted one not at all', () => {
    expect(unreadTotals(convs)).toEqual({ messages: 5, chats: 2 });
    expect(convs.map(chatUnread)).toEqual([4, 1, 7, 0]);
  });
  it('says it one way', () => {
    expect(unreadLine(5, 2)).toBe('5 new in 2 chats');
    expect(unreadLine(1, 1)).toBe('1 new in 1 chat');
    expect(unreadLine(140, 3)).toBe('99+ new in 3 chats');
    expect(unreadLine(3)).toBe('3 new');
  });
});
