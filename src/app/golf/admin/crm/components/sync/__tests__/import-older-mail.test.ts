import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { importOlderMail } from '../import-older-mail';

const done = { sent: 1, replies: 2, other: 3, missed: 0, full: false };
const answers: object[] = [];
const asked: Array<[string, string]> = [];

beforeEach(() => {
  answers.length = 0;
  asked.length = 0;
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const { after, before } = JSON.parse(init.body) as { after: string; before: string };
    asked.push([after, before]);
    return Response.json(answers.shift() ?? done);
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('importOlderMail', () => {
  it('covers every day from the start of outreach until the hourly job takes over, without gaps', async () => {
    const now = Date.UTC(2026, 2, 24, 12);
    expect(await importOlderMail(vi.fn(), now)).toMatchObject({ sent: 3, replies: 6, other: 9 });
    expect(asked[0]![0]).toBe('2026-03-01T00:00:00.000Z');
    expect(asked.at(-1)![1]).toBe('2026-03-18T12:00:00.000Z');
    asked.slice(1).forEach(([after], i) => expect(after).toBe(asked[i]![1]));
  });

  it('reads a week again in halves when it held too much for one run', async () => {
    answers.push({ ...done, missed: 9, full: true }, { ...done, missed: 2 });
    // What the first try missed is read again by the halves, so only theirs counts.
    expect(await importOlderMail(vi.fn(), Date.UTC(2026, 2, 14))).toMatchObject({ missed: 2 });
    expect(asked.map(([after]) => after)).toEqual([
      '2026-03-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z', '2026-03-04T12:00:00.000Z',
    ]);
  });

  it('stops at the first failure', async () => {
    answers.push({ error: 'refused' });
    await expect(importOlderMail(vi.fn(), Date.UTC(2026, 3, 1))).rejects.toThrow('refused');
    expect(asked).toHaveLength(1);
  });
});
