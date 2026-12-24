import { beforeEach, describe, expect, it } from 'vitest';
import { __resetHiddenRuleForTests } from '../hidden-messages';
import { countUnreadMessages, readViewerParticipants } from '../unread-message-count';

/** Item 33: a chat the viewer marked unread counts as 1 when nothing in it is new. */

function client(perChat: Record<string, number>) {
  const from = () => {
    let chat = '';
    const q = {
      select: () => q,
      neq: () => q,
      gt: () => q,
      eq: (column: string, value: unknown) => {
        if (column === 'conversation_id') chat = value as string;
        return q;
      },
      then: (ok: (a: unknown) => unknown) => Promise.resolve({ count: perChat[chat] ?? 0, error: null }).then(ok),
    };
    return q;
  };
  return { from } as never;
}

const seat = (id: string, extra: Record<string, unknown> = {}) => ({ conversation_id: id, last_read_at: '2026-12-01T00:00:00Z', ...extra });
const marked = { marked_unread_at: '2026-12-02T00:00:00Z' };

describe('marked unread in the badge', () => {
  beforeEach(__resetHiddenRuleForTests);

  it('counts a marked chat with nothing new as 1, and never adds to new messages', async () => {
    const sb = client({ b: 3 });
    expect(await countUnreadMessages(sb, 'me', [seat('a', marked), seat('b', marked), seat('c')])).toBe(4);
  });

  it('leaves a muted chat out, marked or not', async () => {
    expect(await countUnreadMessages(client({}), 'me', [seat('a', { ...marked, notification_level: 'muted' })])).toBe(0);
  });

  /** The marks are read beside the seats, so a database without the column still counts. */
  function seats(marks: { data: unknown; error: unknown }) {
    const from = () => {
      let cols = '';
      const q = {
        select: (c: string) => ((cols = c), q),
        eq: () => q,
        then: (ok: (a: unknown) => unknown) =>
          Promise.resolve(cols.includes('marked_unread_at') ? marks : { data: [seat('a'), seat('b')], error: null }).then(ok),
      };
      return q;
    };
    return { from } as never;
  }

  it('reads each seat’s mark', async () => {
    const res = await readViewerParticipants(seats({ data: [{ conversation_id: 'b', marked_unread_at: marked.marked_unread_at }, { conversation_id: 'a', marked_unread_at: null }], error: null }), 'me');
    expect(res.data?.map((s) => !!s.marked_unread_at)).toEqual([false, true]);
  });

  it('reads the seats without marks on a database that has none', async () => {
    const res = await readViewerParticipants(seats({ data: null, error: { code: '42703', message: 'column does not exist' } }), 'me');
    expect(res.error).toBeFalsy();
    expect(res.data).toEqual([seat('a'), seat('b')]);
  });
});
