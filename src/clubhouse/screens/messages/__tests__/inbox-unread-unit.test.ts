import { describe, expect, it } from 'vitest';
import { inboxContextDesktop, newCountLabel } from '../inbox/model';

/*
 * messages-34: the rail's head, its rows and the menu's badge count the same thing, new messages. The head counted chats ("2 unread
 * conversations") beside a badge of 5, and only groups with two or more said their number, so nothing on the page added up.
 */
const conv = (over: { unread?: number; muted?: boolean; markedUnread?: boolean } = {}) => ({ unread: 0, muted: false, markedUnread: false, ...over });

describe('messages-34 the inbox counts one thing', () => {
  it('the head adds up what the rows say', () => {
    const convs = [conv({ unread: 4 }), conv({ unread: 1 }), conv()];
    expect(inboxContextDesktop(convs)).toBe('5 new in 2 chats');
    expect(convs.map(newCountLabel)).toEqual(['4 new', '1 new', null]);
    expect(inboxContextDesktop([conv({ unread: 1 }), conv()])).toBe('1 new in 1 chat');
  });

  it('a muted chat is not in the sum, as it is not in the badge', () => {
    expect(inboxContextDesktop([conv({ unread: 2 }), conv({ unread: 9, muted: true })])).toBe('2 new in 1 chat');
  });

  it('with no number to give, the chats still unread; with none, the conversations', () => {
    expect(inboxContextDesktop([conv({ markedUnread: true }), conv({ unread: 3, muted: true }), conv()])).toBe('2 unread conversations');
    expect(inboxContextDesktop([conv(), conv()])).toBe('2 conversations');
    expect(inboxContextDesktop([conv()])).toBe('1 conversation');
  });
});
