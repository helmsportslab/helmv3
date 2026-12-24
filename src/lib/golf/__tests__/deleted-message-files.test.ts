import { describe, expect, it } from 'vitest';

/**
 * messages-10: a deleted message's files stayed in storage, and anyone in the chat could still open them. Which files
 * may go is the database's answer; its rules are proved in supabase/tests/rls/golf_deleted_message_files.sql.
 */

import { removeDeletedMessageFiles } from '../deleted-message-files';

const file = (name: string, verdict: string) => ({ storage_path: `conversations/c1/m1/${name}`, verdict });

function admin(rows: { storage_path: string; verdict: string }[] | null, fail: { rpc?: string; storage?: boolean } = {}) {
  const removed: string[][] = [];
  const asked: unknown[] = [];
  const client = {
    rpc: async (fn: string, args: unknown) => { asked.push([fn, args]); return fail.rpc ? { data: null, error: { message: fail.rpc } } : { data: rows, error: null }; },
    storage: { from: (bucket: string) => ({ remove: async (paths: string[]) => { expect(bucket).toBe('golf-attachments'); removed.push(paths); return { error: fail.storage ? { message: 'down' } : null }; } }) },
  };
  return { client: client as never, removed, asked };
}

describe('removeDeletedMessageFiles', () => {
  it('takes only the files the database says to remove, and counts what it left', async () => {
    const { client, removed, asked } = admin([
      file('a', 'remove'), file('b', 'other_owner'), file('c', 'other_place'), file('d', 'shared'), file('e', 'gone'), file('f', 'remove'), file('g', 'a word it has not said before'),
    ]);
    const found = await removeDeletedMessageFiles(client, 'm1');
    expect(asked).toEqual([['golf_deleted_message_files', { p_message_id: 'm1' }]]);
    expect(removed).toEqual([['conversations/c1/m1/a', 'conversations/c1/m1/f']]);
    expect(found).toMatchObject({ left: 4, kept: null, error: null });
  });

  it('touches nothing when the message has no files, or still stands', async () => {
    const { client, removed } = admin([]);
    await removeDeletedMessageFiles(client, 'm1');
    expect(removed).toEqual([]);
  });

  it('keeps the files of a reported message for the admin who reads the report', async () => {
    const { client, removed } = admin([file('a', 'reported')]);
    expect((await removeDeletedMessageFiles(client, 'm1')).kept).toBe('reported');
    expect(removed).toEqual([]);
  });

  it('removes nothing when the database can’t answer, or the migration isn’t applied, and says so', async () => {
    const { client, removed } = admin(null, { rpc: 'Could not find the function' });
    expect((await removeDeletedMessageFiles(client, 'm1')).error).toMatch(/Could not find/);
    expect(removed).toEqual([]);
  });

  it('a storage failure is reported and never thrown: the message is already deleted', async () => {
    const { client } = admin([file('a', 'remove')], { storage: true });
    expect((await removeDeletedMessageFiles(client, 'm1')).error).toMatch(/down/);
  });
});
