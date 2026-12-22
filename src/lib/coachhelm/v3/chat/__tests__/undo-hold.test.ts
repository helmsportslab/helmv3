import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionReceipt } from '../action-types';
import { cancelHeld, commitHeldNow, releaseHeld, sweepHeld, undoStopped, windowOver, type HeldRow } from '../undo-hold';

type Row = HeldRow & { coach_id: string; idempotency_key: string; status: string; decided_at: string | null; result: ActionReceipt | null };

const receipt = (status: ActionReceipt['status'] = 'completed'): ActionReceipt => ({ status, action: 'x', summary: 'Done.', created: [], notifications: [], partial_failures: [], retryable: false, at: '2026-11-04T00:00:00Z' });

/** Enough of PostgREST for the ledger: conditional updates race on the row, as the database does. */
function ledger(rows: Row[], hooks: { beforeUpdate?: () => void } = {}) {
  return {
    from: () => {
      const filters: Array<(r: Row) => boolean> = [];
      let patch: Partial<Row> | null = null;
      const chain = {
        select: () => chain,
        update: (p: Partial<Row>) => ((patch = p), chain),
        eq: (k: keyof Row, v: unknown) => (filters.push((r) => r[k] === v), chain),
        lte: (k: keyof Row, v: string) => (filters.push((r) => String(r[k]) <= v), chain),
        gt: (k: keyof Row, v: string) => (filters.push((r) => String(r[k]) > v), chain),
        in: (k: keyof Row, v: unknown[]) => (filters.push((r) => v.includes(r[k])), chain),
        order: () => chain,
        limit: () => chain,
        run() {
          if (patch) hooks.beforeUpdate?.();
          const hit = rows.filter((r) => filters.every((f) => f(r)));
          if (patch) for (const r of hit) Object.assign(r, patch);
          return hit;
        },
        maybeSingle: async () => ({ data: chain.run()[0] ?? null, error: null }),
        then: (ok: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: chain.run(), error: null }).then(ok),
      };
      return chain;
    },
  } as never;
}

const row = (over: Partial<Row> = {}): Row => ({ id: 'r1', coach_id: 'c1', team_id: 't1', idempotency_key: 'k1', tool_name: 'create_event', proposed_input: {}, status: 'held', run_at: '2020-01-01T00:00:00.000Z', decided_at: '2020-01-01T00:00:00.000Z', result: null, ...over });

describe('sweepHeld', () => {
  it('commits an overdue held row once, and records the outcome', async () => {
    const rows = [row()];
    const run = vi.fn(async () => receipt());
    const n = await sweepHeld(ledger(rows), { coach_id: 'c1', team_id: 't1', resolve: () => ({ run }) });
    expect(n).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(rows[0]!.status).toBe('completed');
  });

  it('does not start the write when it loses the row to the release (no double write under the race)', async () => {
    const rows = [row()];
    const run = vi.fn(async () => receipt());
    // The other runner takes the row between the sweep's read and its take.
    const sb = ledger(rows, { beforeUpdate: () => { rows[0]!.status = 'approved'; } });
    const n = await sweepHeld(sb, { coach_id: 'c1', team_id: 't1', resolve: () => ({ run }) });
    expect(n).toBe(0);
    expect(run).not.toHaveBeenCalled();
  });

  it('leaves a row still inside its hold alone', async () => {
    const rows = [row({ run_at: new Date(Date.now() + 8000).toISOString() })];
    const run = vi.fn(async () => receipt());
    await sweepHeld(ledger(rows), { coach_id: 'c1', team_id: 't1', resolve: () => ({ run }) });
    expect(run).not.toHaveBeenCalled();
    expect(rows[0]!.status).toBe('held');
  });

  it('never commits a row of another team (the coach switched teams)', async () => {
    const rows = [row({ team_id: 't2' })];
    const run = vi.fn(async () => receipt());
    await sweepHeld(ledger(rows), { coach_id: 'c1', team_id: 't1', resolve: () => ({ run }) });
    expect(run).not.toHaveBeenCalled();
    expect(rows[0]!.status).toBe('held');
  });

  it('restarts the in-flight clock when it takes an overdue row, so a late sweep is not read as abandoned', async () => {
    const rows = [row()];
    let seen: string | null = null;
    await sweepHeld(ledger(rows), { coach_id: 'c1', team_id: 't1', resolve: () => ({ run: async () => { seen = rows[0]!.decided_at; return receipt(); } }) });
    expect(Date.parse(seen!)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('records completed when the action reports failure but the read-back finds the row', async () => {
    const rows = [row()];
    await sweepHeld(ledger(rows), { coach_id: 'c1', team_id: 't1', resolve: () => ({ run: async () => receipt('failed'), readBack: async () => receipt() }) });
    expect(rows[0]!.status).toBe('completed');
  });

  it('a write that broke part way is recorded as unknown, never as "not saved" and never as safe to repeat', async () => {
    const rows = [row()];
    const run = async (): Promise<ActionReceipt> => {
      throw new Error('socket hang up');
    };
    await sweepHeld(ledger(rows), { coach_id: 'c1', team_id: 't1', resolve: () => ({ run }) });
    expect(rows[0]).toMatchObject({ status: 'failed', result: { status: 'failed', outcome_unknown: true, retryable: false } });
    expect(rows[0]!.result!.summary).toMatch(/may or may not have gone through/);
    expect(rows[0]!.result!.summary).not.toMatch(/nothing was|socket/i);
  });
});

describe('commitHeldNow', () => {
  it('Open commits inside the window; the release then finds nothing to take', async () => {
    const rows = [row({ run_at: new Date(Date.now() + 5000).toISOString() })];
    const run = vi.fn(async () => receipt());
    const first = await commitHeldNow(ledger(rows), { coach_id: 'c1', idempotency_key: 'k1', resolve: () => ({ run }) });
    const second = await commitHeldNow(ledger(rows), { coach_id: 'c1', idempotency_key: 'k1', resolve: () => ({ run }) });
    expect(first?.status).toBe('completed');
    expect(second).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('due_only never cuts the window short', async () => {
    const rows = [row({ run_at: new Date(Date.now() + 5000).toISOString() })];
    const run = vi.fn(async () => receipt());
    expect(await commitHeldNow(ledger(rows), { coach_id: 'c1', idempotency_key: 'k1', due_only: true, resolve: () => ({ run }) })).toBeNull();
    expect(run).not.toHaveBeenCalled();
    expect(rows[0]!.status).toBe('held');
  });

  it('does nothing to an undone row', async () => {
    const rows = [row({ status: 'cancelled' })];
    const run = vi.fn(async () => receipt());
    expect(await commitHeldNow(ledger(rows), { coach_id: 'c1', idempotency_key: 'k1', resolve: () => ({ run }) })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });
});

describe('how long a held write waits', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const run_at = () => new Date(Date.now() + 8000).toISOString();
  /** How long the wait lasted, with `then` done to the rows two seconds in. */
  const waited = async (rows: Row[], then: () => void, sb = ledger(rows)) => {
    const from = Date.now();
    let took: number | null = null;
    void windowOver(sb, { run_ids: rows.map((r) => r.id), run_at: rows[0]!.run_at }).then(() => (took = Date.now() - from));
    await vi.advanceTimersByTimeAsync(2000);
    expect(took).toBeNull();
    then();
    await vi.advanceTimersByTimeAsync(10_000);
    return took;
  };

  it('ends soon after everything it holds has been undone, not at the end of a window nobody is waiting for', async () => {
    const rows = [row({ run_at: run_at() }), row({ id: 'r2', run_at: run_at() })];
    expect(await waited(rows, () => rows.forEach((r) => (r.status = 'cancelled')))).toBeLessThanOrEqual(2750);
  });

  it.each([
    ['one of two is undone', 'cancelled'],
    ['a row is opened early, and is still being written', 'approved'],
    ['nothing happens', 'held'],
  ])('waits the window out when %s', async (_what, status) => {
    const rows = [row({ run_at: run_at() }), row({ id: 'r2', run_at: run_at() })];
    expect(await waited(rows, () => (rows[0]!.status = status))).toBe(8000);
  });

  it('a look that fails says nothing about the card, so the window is waited out', async () => {
    const rows = [row({ run_at: run_at() })];
    const failing = { from: () => ({ select: () => ({ eq: () => ({ in: async () => ({ data: null, error: { code: 'x' } }) }) }) }) } as never;
    expect(await waited(rows, () => (rows[0]!.status = 'cancelled'), failing)).toBe(8000);
  });

  it('an undone card is never written, however soon the wait ended', async () => {
    const rows = [row({ run_at: run_at() })];
    const write = vi.fn(async () => receipt());
    let result: ActionReceipt | null | undefined;
    void releaseHeld(ledger(rows), { run_id: 'r1', run_at: rows[0]!.run_at, run: write }).then((r) => (result = r));
    await vi.advanceTimersByTimeAsync(1000);
    await cancelHeld(ledger(rows), { coach_id: 'c1', idempotency_key: 'k1' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(result).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });
});

describe('cancelHeld', () => {
  it('Undo inside the window cancels and the action never runs; after the window it is late', async () => {
    const inside = [row({ run_at: new Date(Date.now() + 5000).toISOString() })];
    expect(await cancelHeld(ledger(inside), { coach_id: 'c1', idempotency_key: 'k1' })).toBe('cancelled');
    expect(inside[0]!.status).toBe('cancelled');
    const after = [row()];
    expect(await cancelHeld(ledger(after), { coach_id: 'c1', idempotency_key: 'k1' })).toBe('late');
    expect(after[0]!.status).toBe('held');
  });
});

describe('undoStopped: Stop while a card is going through', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const soon = () => new Date(Date.now() + 8000).toISOString();
  const card = (id: string, over: Partial<Row> = {}) => row({ id, idempotency_key: `k-${id}`, run_at: soon(), ...over });
  /** Presses Stop on every card, lets `ms` pass, and says which were taken back (null while it is still waiting). */
  const pressed = async (rows: Row[], ms: number, owner: Parameters<typeof undoStopped>[1] = { coach_id: 'c1' }) => {
    let undone: string[] | null = null;
    void undoStopped(ledger(rows), owner, rows.map((r) => r.idempotency_key)).then((keys) => (undone = keys));
    await vi.advanceTimersByTimeAsync(ms);
    return () => undone;
  };

  it('takes back what is held, at once', async () => {
    const rows = [card('1'), card('2')];
    expect((await pressed(rows, 0))()).toEqual(['k-1', 'k-2']);
    expect(rows.map((r) => r.status)).toEqual(['cancelled', 'cancelled']);
  });

  it('waits for a card that is on its way to its hold, and takes it back there', async () => {
    const rows = [card('1', { status: 'approved' }), card('2', { status: 'proposed' })];
    const undone = await pressed(rows, 900);
    expect(undone()).toBeNull();
    for (const r of rows) Object.assign(r, { status: 'held', run_at: soon() });
    await vi.advanceTimersByTimeAsync(400);
    expect(undone()).toEqual(['k-1', 'k-2']);
  });

  it('leaves what is written, and counts one that was already taken back', async () => {
    const rows = [card('1', { status: 'completed' }), card('2', { status: 'cancelled' }), card('3', { status: 'denied' })];
    expect((await pressed(rows, 0))()).toEqual(['k-2']);
    expect(rows.map((r) => r.status)).toEqual(['completed', 'cancelled', 'denied']);
  });

  it('gives up on a card that never reaches a hold, and says so by leaving it out', async () => {
    const rows = [card('1', { status: 'proposed' }), card('2')];
    const undone = await pressed(rows, 9_000);
    expect(undone()).toBeNull();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(undone()).toEqual(['k-2']);
    expect(rows[0]!.status).toBe('proposed');
  });

  it('never reaches a card that is somebody else’s', async () => {
    const rows = [card('1', { coach_id: 'c2' })];
    expect((await pressed(rows, 0))()).toEqual([]);
    expect(rows[0]!.status).toBe('held');
  });
});
