import { describe, expect, it, vi } from 'vitest';
import {
  CASE_INSENSITIVE_CHUNK,
  escapeLikePattern,
  ilikeAnyList,
  resolveCoachIdsCaseInsensitive,
  writeInBatches,
  type CoachLookupClient,
} from '../ingest-batching';

interface Coach {
  id: string;
  email: string | null;
}

/**
 * A fake crm_coaches that answers `ilike(any)` the way PostgREST does: a row
 * matches when its email equals one of the list's patterns case-insensitively
 * (the patterns here carry no live wildcards, since every one is escaped).
 * It records each request so a test can count them.
 */
function fakeCoaches(coaches: Coach[], opts: { failCall?: number } = {}) {
  const calls: string[] = [];
  const parseList = (value: string): string[] => {
    const out: string[] = [];
    const re = /"((?:[^"\\]|\\.)*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(value))) out.push(m[1]!.replace(/\\(.)/g, '$1'));
    return out;
  };
  const unescapeLike = (p: string) => p.replace(/\\(.)/g, '$1');
  const client: CoachLookupClient = {
    from: () => ({
      select: () => ({
        filter: (_column, operator, value) => ({
          limit: async (count) => {
            calls.push(`${operator}:${value}`);
            if (opts.failCall === calls.length) return { data: null, error: { message: 'boom' } };
            const patterns = parseList(value).map((p) => unescapeLike(p).toLowerCase());
            const rows = coaches.filter((c) => c.email && patterns.includes(c.email.toLowerCase()));
            return { data: rows.slice(0, count), error: null };
          },
        }),
      }),
    }),
  };
  return { client, calls };
}

/** The old shape: one `.ilike()` per sender, limit 5, first exact-verified row wins. */
function perSenderReference(coaches: Coach[], senders: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const sender of senders) {
    const rows = coaches.filter((c) => c.email?.toLowerCase() === sender).slice(0, 5);
    const verified = rows.find((r) => r.email?.toLowerCase() === sender);
    if (verified) out.set(sender, verified.id);
  }
  return out;
}

describe('ilikeAnyList', () => {
  it('quotes every element and escapes quote and backslash so a From header cannot leave its element', () => {
    expect(ilikeAnyList(['a@x.edu', 'we,ird"}{x\\y@a.b'])).toBe('{"a@x.edu","we,ird\\"}{x\\\\y@a.b"}');
  });

  it('keeps LIKE escapes intact inside the list', () => {
    expect(ilikeAnyList([escapeLikePattern('john_smith@x.edu')])).toBe('{"john\\\\_smith@x.edu"}');
  });
});

describe('resolveCoachIdsCaseInsensitive', () => {
  const coaches: Coach[] = [
    { id: 'c1', email: 'Christopher.Jones@LR.edu' },
    { id: 'c2', email: 'JOHN_SMITH@X.EDU' },
    { id: 'c3', email: null },
    { id: 'c4', email: 'someone.else@x.edu' },
  ];

  it('answers every sender with one request, the same answers the per-sender lookups gave', async () => {
    const senders = ['christopher.jones@lr.edu', 'john_smith@x.edu', 'nobody@x.edu'];
    const { client, calls } = fakeCoaches(coaches);
    const got = await resolveCoachIdsCaseInsensitive(client, senders);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.startsWith('ilike(any):{')).toBe(true);
    expect(got).toEqual(perSenderReference(coaches, senders));
    expect(got).toEqual(
      new Map([
        ['christopher.jones@lr.edu', 'c1'],
        ['john_smith@x.edu', 'c2'],
      ]),
    );
  });

  it('chunks the senders: 100 senders are two requests', async () => {
    const senders = Array.from({ length: 100 }, (_, i) => `s${i}@x.edu`);
    const many: Coach[] = senders.map((s, i) => ({ id: `id${i}`, email: s.toUpperCase() }));
    const { client, calls } = fakeCoaches(many);
    const got = await resolveCoachIdsCaseInsensitive(client, senders);
    expect(calls).toHaveLength(Math.ceil(100 / CASE_INSENSITIVE_CHUNK));
    expect(got).toEqual(perSenderReference(many, senders));
    expect(got.size).toBe(100);
  });

  it('never matches a row whose email differs, even if the database returns it', async () => {
    const client: CoachLookupClient = {
      from: () => ({
        select: () => ({
          filter: () => ({
            limit: async () => ({ data: [{ id: 'wrong', email: 'johnXsmith@x.edu' }], error: null }),
          }),
        }),
      }),
    };
    const got = await resolveCoachIdsCaseInsensitive(client, ['john_smith@x.edu']);
    expect(got.size).toBe(0);
  });

  it('a failed chunk leaves only its own senders unmatched', async () => {
    const senders = Array.from({ length: 60 }, (_, i) => `s${i}@x.edu`);
    const many: Coach[] = senders.map((s, i) => ({ id: `id${i}`, email: s }));
    const { client } = fakeCoaches(many, { failCall: 1 });
    const got = await resolveCoachIdsCaseInsensitive(client, senders);
    expect(got.size).toBe(60 - CASE_INSENSITIVE_CHUNK);
    expect(got.has('s0@x.edu')).toBe(false);
    expect(got.get('s59@x.edu')).toBe('id59');
  });

  it('makes no request for no senders', async () => {
    const { client, calls } = fakeCoaches(coaches);
    expect(await resolveCoachIdsCaseInsensitive(client, [])).toEqual(new Map());
    expect(calls).toHaveLength(0);
  });
});

describe('writeInBatches', () => {
  it('writes 45 rows in three requests and counts them all', async () => {
    const items = Array.from({ length: 45 }, (_, i) => i);
    const writeMany = vi.fn(async () => ({ error: null }));
    const writeOne = vi.fn(async () => true);
    const written = await writeInBatches(items, { batchSize: 20, writeMany, writeOne });
    expect(written).toBe(45);
    expect(writeMany).toHaveBeenCalledTimes(3);
    expect(writeMany.mock.calls.map((c) => (c as unknown as [number[]])[0].length)).toEqual([20, 20, 5]);
    expect(writeOne).not.toHaveBeenCalled();
  });

  it('retries only a failed batch row by row, so one bad row costs only itself', async () => {
    const items = Array.from({ length: 6 }, (_, i) => i);
    const writeMany = vi.fn(async (batch: readonly number[]) => ({ error: batch.includes(4) ? { message: 'bad row' } : null }));
    const writeOne = vi.fn(async (n: number) => n !== 4);
    const written = await writeInBatches(items, { batchSize: 3, writeMany, writeOne });
    // Same count the one-request-per-row loop produced: every row but the bad one.
    expect(written).toBe(5);
    expect(writeMany).toHaveBeenCalledTimes(2);
    expect(writeOne.mock.calls.map((c) => c[0])).toEqual([3, 4, 5]);
  });

  it('after a failed answer that did commit, writes only the rows still missing (no duplicate send records)', async () => {
    const items = [1, 2, 3];
    // The insert landed rows 1 and 2 but the reply was lost.
    const writeMany = vi.fn(async () => ({ error: { message: 'fetch failed' } }));
    const writeOne = vi.fn(async (_n: number) => true);
    const unwritten = vi.fn(async (batch: readonly number[]) => batch.filter((n) => n === 3));
    const written = await writeInBatches(items, { batchSize: 3, writeMany, writeOne, unwritten });
    expect(written).toBe(3);
    expect(unwritten).toHaveBeenCalledTimes(1);
    expect(writeOne.mock.calls.map((c) => c[0])).toEqual([3]);
  });

  it('skips the batch, writing nothing, when the re-read itself fails', async () => {
    const writeMany = vi.fn(async (batch: readonly number[]) => ({ error: batch.includes(1) ? { message: 'reset' } : null }));
    const writeOne = vi.fn(async () => true);
    const onSkipped = vi.fn();
    const written = await writeInBatches([1, 2, 3, 4], {
      batchSize: 2,
      writeMany,
      writeOne,
      unwritten: async () => {
        throw new Error('lookup failed');
      },
      onSkipped,
    });
    // The second batch still writes; the first waits for the next run's dedupe read.
    expect(written).toBe(2);
    expect(writeOne).not.toHaveBeenCalled();
    expect(onSkipped).toHaveBeenCalledWith([1, 2], expect.any(Error));
  });

  it('makes no request for no rows', async () => {
    const writeMany = vi.fn(async () => ({ error: null }));
    expect(await writeInBatches([], { writeMany, writeOne: async () => true })).toBe(0);
    expect(writeMany).not.toHaveBeenCalled();
  });
});
