import { describe, expect, it } from 'vitest';
import { inboxContextDesktop } from '../inbox/Rail';

/*
 * F-0021 (audit 2026-11-13): the rail's head read "1 unread · 1 conversation" while the sidebar badge read 2: one conversation held two
 * unread messages. The head counts conversations, so it says so ("1 unread conversation"); with none unread it gives the total.
 */
describe('F-0021 the inbox head names what it counts', () => {
  // Item 34: the line, the menu and the search say the same thing, messages and the chats they are in.
  it('says the messages and the chats they are in', () => {
    expect(inboxContextDesktop({ messages: 1, chats: 1 }, 1)).toBe('1 new in 1 chat');
    expect(inboxContextDesktop({ messages: 5, chats: 2 }, 7)).toBe('5 new in 2 chats');
  });

  it('with nothing unread, the conversations', () => {
    expect(inboxContextDesktop({ messages: 0, chats: 0 }, 1)).toBe('1 conversation');
    expect(inboxContextDesktop({ messages: 0, chats: 0 }, 7)).toBe('7 conversations');
  });
});
