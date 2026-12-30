import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { loadRowFollow, readAll, rollFollow } from '../practice-home-follow';
import { followParts } from '../../screens/practice/PracticeHome';

/** PRAC-8 (owner, 3 Dec 2026): a coach row's follow-up line, batched for the team; a count that didn't read is left off. */
const roster = new Set(['a', 'b', 'c']);
const base = { seenIds: ['up'], pastIds: ['old'], roster, liveVersion: new Map([['old', 2]]) };

describe('rollFollow', () => {
  it('Seen by counts the roster’s players who opened it, once each', () => {
    const f = rollFollow({ ...base, opens: [{ plan_id: 'up', player_id: 'a' }, { plan_id: 'up', player_id: 'a' }, { plan_id: 'up', player_id: 'gone' }], lines: [], marks: [] });
    expect(f.get('up')).toEqual({ seen: { n: 1, of: 3 } });
  });
  it('own work counts the live version’s lines only', () => {
    const f = rollFollow({
      ...base,
      opens: [],
      lines: [
        { plan_id: 'old', player_id: 'a', block_id: 'o', version: 2 },
        { plan_id: 'old', player_id: 'b', block_id: 'o', version: 2 },
        { plan_id: 'old', player_id: 'c', block_id: 'o', version: 1 },
      ],
      marks: [{ plan_id: 'old', player_id: 'a', block_id: 'o' }],
    });
    expect(f.get('old')).toEqual({ ownWork: { done: 1, of: 2 } });
  });
  it('a read that failed leaves its count off, never a zero', () => {
    const f = rollFollow({ ...base, opens: null, lines: null, marks: [] });
    expect(f.size).toBe(0);
  });
});

describe('the row’s words', () => {
  it('says what still needs someone in champagne, and nothing else', () => {
    expect(followParts({ seen: { n: 7, of: 9 } })).toEqual([{ text: 'Seen by 7 of 9', attention: true }]);
    expect(followParts({ seen: { n: 9, of: 9 } })).toEqual([{ text: 'Seen by 9 of 9', attention: false }]);
    expect(followParts({ ownWork: { done: 8, of: 8 } })).toEqual([
      { text: 'Own work 8 of 8 done', attention: false },
    ]);
  });
});

describe('loadRowFollow', () => {
  it('reads in batches, and a failed read never fails Home', async () => {
    const calls: string[] = [];
    const from = (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: (_c: string, ids: string[]) => {
          calls.push(`${table}:${ids.length}`);
          return chain;
        },
        then: (done: (r: unknown) => unknown) => Promise.resolve(table === 'golf_practice_plan_opens' ? { data: null, error: { code: '57014', message: 'timeout' } } : { data: [], error: null }).then(done),
      };
      return chain;
    };
    const seen = Array.from({ length: 150 }, (_, i) => ({ id: `p${i}` }));
    const f = await loadRowFollow({ from } as never, { seen, past: [{ id: 'old', liveVersion: 2 }], roster });
    expect(calls.filter((c) => c.startsWith('golf_practice_plan_opens'))).toEqual(['golf_practice_plan_opens:20', 'golf_practice_plan_opens:20', 'golf_practice_plan_opens:20', 'golf_practice_plan_opens:20', 'golf_practice_plan_opens:20', 'golf_practice_plan_opens:20', 'golf_practice_plan_opens:20', 'golf_practice_plan_opens:10']);
    expect([...f.values()].some((v) => v.seen)).toBe(false);
  });
});

describe('readAll', () => {
  it('a chunk the row cap cut short is a failed read, so its count is left off rather than drawn too small', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ plan_id: 'old', player_id: `p${i}` }));
    expect(await readAll(['old'], 5, () => Promise.resolve({ data: rows, error: null, count: 1400 }), 'own work')).toBeNull();
    expect(await readAll(['old'], 5, () => Promise.resolve({ data: rows, error: null, count: 1000 }), 'own work')).toHaveLength(1000);
  });
  it('a past plan whose own-work read came back short shows no own-work figure', async () => {
    const from = (table: string) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        then: (done: (r: unknown) => unknown) =>
          Promise.resolve(
            table === 'golf_practice_plan_lines'
              ? { data: [{ plan_id: 'old', player_id: 'a', block_id: 'o', version: 2 }], error: null, count: 1200 }
              : { data: [], error: null, count: 0 },
          ).then(done),
      };
      return chain;
    };
    const f = await loadRowFollow({ from } as never, { seen: [], past: [{ id: 'old', liveVersion: 2 }], roster });
    expect(f.get('old')?.ownWork).toBeUndefined();
  });
});
