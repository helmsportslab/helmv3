import { describe, expect, it } from 'vitest';

/** messages-10: a deleted message's files stayed in storage, and anyone in the chat could still open them. */

import { removeDeletedMessageFiles } from '../deleted-message-files';

type Row = Record<string, unknown>;
const CONV = 'c1';
const file = (message_id: string, name: string) => ({ message_id, storage_path: `u1/${CONV}/${name}` });

function admin(tables: Record<string, Row[]>, fail: { table?: string; storage?: boolean } = {}) {
  const removed: string[][] = [];
  const client = {
    storage: { from: (bucket: string) => ({ remove: async (paths: string[]) => { expect(bucket).toBe('golf-attachments'); removed.push(paths); return { error: fail.storage ? { message: 'down' } : null }; } }) },
    from(table: string) {
      let rows = tables[table] ?? [];
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] === v); return q; },
        neq: (k: string, v: unknown) => { rows = rows.filter((r) => r[k] !== v); return q; },
        in: (k: string, v: unknown[]) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
        limit: () => q,
        maybeSingle: async () => (fail.table === table ? { data: null, error: { message: 'down' } } : { data: rows[0] ?? null, error: null }),
        then: (ok: (a: unknown) => unknown) => Promise.resolve(fail.table === table ? { data: null, error: { message: 'down' } } : { data: rows, error: null }).then(ok),
      };
      return q;
    },
  };
  return { client: client as never, removed };
}
const deleted = { id: 'm1', conversation_id: CONV, is_deleted: true };

describe('removeDeletedMessageFiles', () => {
  it('takes a deleted message’s files out of storage', async () => {
    const { client, removed } = admin({ golf_messages: [deleted], golf_message_attachments: [file('m1', 'a.png'), file('m1', 'b.pdf'), file('m2', 'c.png')] });
    await removeDeletedMessageFiles(client, 'm1');
    expect(removed).toEqual([[`u1/${CONV}/a.png`, `u1/${CONV}/b.pdf`]]);
  });

  it('touches nothing while the message still stands', async () => {
    const { client, removed } = admin({ golf_messages: [{ ...deleted, is_deleted: false }], golf_message_attachments: [file('m1', 'a.png')] });
    await removeDeletedMessageFiles(client, 'm1');
    expect(removed).toEqual([]);
  });

  it('keeps the files of a reported message for the admin who reads the report', async () => {
    const { client, removed } = admin({ golf_messages: [deleted], golf_content_reports: [{ id: 'r1', message_id: 'm1' }], golf_message_attachments: [file('m1', 'a.png')] });
    await removeDeletedMessageFiles(client, 'm1');
    expect(removed).toEqual([]);
  });

  it('keeps them when the reports can’t be read, and says so', async () => {
    const { client, removed } = admin({ golf_messages: [deleted], golf_message_attachments: [file('m1', 'a.png')] }, { table: 'golf_content_reports' });
    expect((await removeDeletedMessageFiles(client, 'm1')).error).toMatch(/down/);
    expect(removed).toEqual([]);
  });

  it('never takes a file from another chat, or one another message also names', async () => {
    const { client, removed } = admin({
      golf_messages: [deleted],
      golf_message_attachments: [{ message_id: 'm1', storage_path: 'u2/c9/theirs.png' }, file('m1', 'shared.png'), file('m2', 'shared.png'), file('m1', 'own.png')],
    });
    await removeDeletedMessageFiles(client, 'm1');
    expect(removed).toEqual([[`u1/${CONV}/own.png`]]);
  });

  it('a storage failure is reported and never thrown: the message is already deleted', async () => {
    const { client } = admin({ golf_messages: [deleted], golf_message_attachments: [file('m1', 'a.png')] }, { storage: true });
    expect((await removeDeletedMessageFiles(client, 'm1')).error).toMatch(/down/);
  });
});
