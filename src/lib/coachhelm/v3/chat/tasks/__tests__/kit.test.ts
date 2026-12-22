import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { done, settle } from '../kit';

type Opts = Parameters<typeof settle>[0];
/** One write, looked for before and after. `looks`: what each look finds, in order; `null` is a look that could not be made. */
const run = (over: Partial<Opts>, looks: Array<boolean | null>) => {
  const look = vi.fn(async () => looks.shift() ?? null);
  const write = vi.fn(async () => ({ success: false, error: 'The calendar did not answer' }) as Awaited<ReturnType<Opts['write']>>);
  const opts: Opts = { action: 'Move practice', look, write, receipt: () => done('Move practice', 'Practice moved.'), nothing: 'Nothing was changed.', where: 'the Calendar', ...over };
  return { write: opts.write as typeof write, receipt: settle(opts) };
};

describe('settle: what a write that did not answer may say', () => {
  it('found before the write: done, and nothing is written twice', async () => {
    const r = run({}, [true]);
    expect((await r.receipt).status).toBe('completed');
    expect(r.write).not.toHaveBeenCalled();
  });

  it('found after a failed answer: done', async () => {
    expect((await run({}, [false, true]).receipt).status).toBe('completed');
  });

  it('looked for and not there: nothing was changed, and it can be tried again', async () => {
    const receipt = await run({}, [false, false]).receipt;
    expect(receipt).toMatchObject({ status: 'failed', retryable: true, summary: 'The calendar did not answer. Nothing was changed.' });
    expect(receipt.outcome_unknown).toBeUndefined();
  });

  it('could not be looked for: unknown, with where to look, and never that nothing was changed', async () => {
    const receipt = await run({}, [false, null]).receipt;
    expect(receipt).toMatchObject({ status: 'failed', retryable: false, outcome_unknown: true, summary: 'The calendar did not answer. I could not check whether it went through: look in the Calendar before trying again.' });
  });

  it('a look that throws is a look that could not be made', async () => {
    const look = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect(await run({ look }, []).receipt).toMatchObject({ status: 'failed', outcome_unknown: true });
  });

  it('a refusal on purpose is final: its sentence, no second look, no Try again', async () => {
    const r = run({ refusal: () => 'R3 is under way, so it can’t be changed' }, [false]);
    const receipt = await r.receipt;
    expect(receipt).toMatchObject({ status: 'failed', retryable: false, summary: 'R3 is under way, so it can’t be changed. Nothing was changed.' });
    expect(receipt.error).not.toBe('card_out_of_date');
    expect(receipt.outcome_unknown).toBeUndefined();
  });

  it('a refusal because the thing changed since carries the code that offers a new card', async () => {
    const receipt = await run({ refusal: () => ({ outOfDate: 'Practice was moved by someone else after this card was made' }) }, [false]).receipt;
    expect(receipt).toMatchObject({ status: 'failed', retryable: false, error: 'card_out_of_date', summary: 'Practice was moved by someone else after this card was made. Nothing was changed.' });
  });
});
