import { beforeEach, describe, expect, it, vi } from 'vitest';

const importMail = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/crm-mail-import', () => ({ importMail }));

import { importOlderMail } from '../import-older-mail';

const done = { sent: 1, replies: 2, other: 3, full: false };

beforeEach(() => importMail.mockReset().mockResolvedValue(done));

describe('importOlderMail', () => {
  it('covers every day from the start of outreach to now, without gaps', async () => {
    const now = Date.UTC(2026, 2, 18, 12);
    expect(await importOlderMail(vi.fn(), now)).toMatchObject({ sent: 3, replies: 6, other: 9 });
    const ranges = importMail.mock.calls as Array<[string, string]>;
    expect(ranges[0]![0]).toBe('2026-03-01T00:00:00.000Z');
    expect(ranges.at(-1)![1]).toBe(new Date(now).toISOString());
    ranges.slice(1).forEach(([after], i) => expect(after).toBe(ranges[i]![1]));
  });

  it('reads a week again in halves when it held too much for one run', async () => {
    importMail.mockResolvedValueOnce({ ...done, full: true });
    await importOlderMail(vi.fn(), Date.UTC(2026, 2, 8));
    expect(importMail.mock.calls.map(([after]) => after)).toEqual([
      '2026-03-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z', '2026-03-04T12:00:00.000Z',
    ]);
  });

  it('stops at the first failure', async () => {
    importMail.mockRejectedValueOnce(new Error('refused'));
    await expect(importOlderMail(vi.fn(), Date.UTC(2026, 3, 1))).rejects.toThrow('refused');
    expect(importMail).toHaveBeenCalledTimes(1);
  });
});
