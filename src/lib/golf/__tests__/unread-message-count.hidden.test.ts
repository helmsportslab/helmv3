import { beforeEach, describe, expect, it } from 'vitest';
import { __resetHiddenRuleForTests } from '../hidden-messages';
import { countUnreadMessages } from '../unread-message-count';

/** messages-02: the badge leaves out what the reader hid (a blocked sender, a reported message) by the database's own rule. */

type Answer = { count: number | null; error: { code?: string; message?: string } | null; status?: number };

function client(answer: (hides: boolean) => Answer) {
  const asked: boolean[] = [];
  const from = () => {
    let hides = false;
    const q = {
      select: () => q,
      neq: () => q,
      gt: () => q,
      eq: (column: string, value: unknown) => {
        if (column === 'hidden_from_me' && value === false) hides = true;
        return q;
      },
      then: (ok: (a: Answer) => unknown) => {
        asked.push(hides);
        return Promise.resolve(answer(hides)).then(ok);
      },
    };
    return q;
  };
  return { sb: { from } as never, asked };
}

const row = { conversation_id: 'c1', last_read_at: '2026-12-01T00:00:00Z' };

describe('countUnreadMessages and hidden messages', () => {
  beforeEach(__resetHiddenRuleForTests);

  it('asks the database to leave out blocked and reported messages', async () => {
    const { sb, asked } = client((hides) => ({ count: hides ? 0 : 1, error: null }));
    expect(await countUnreadMessages(sb, 'me', [row])).toBe(0);
    expect(asked).toEqual([true]);
  });

  it('a hidden conversation does not come back for a message the reader hid', async () => {
    const { sb, asked } = client((hides) => ({ count: hides ? 0 : 1, error: null }));
    expect(await countUnreadMessages(sb, 'me', [{ ...row, hidden_at: '2026-12-02T00:00:00Z' }])).toBe(0);
    expect(asked).toEqual([true]);
  });

  it('counts as before on a database without the rule (a count read answers 400 with no body)', async () => {
    const { sb } = client((hides) => (hides ? { count: null, error: { message: '' }, status: 400 } : { count: 3, error: null, status: 200 }));
    expect(await countUnreadMessages(sb, 'me', [row])).toBe(3);
  });

  it('any other failure stays unknown', async () => {
    const { sb } = client(() => ({ count: null, error: { code: '57014', message: 'timeout' }, status: 500 }));
    expect(await countUnreadMessages(sb, 'me', [row])).toBeNull();
  });
});
