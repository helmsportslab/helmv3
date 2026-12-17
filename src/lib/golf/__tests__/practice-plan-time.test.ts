import { describe, expect, it, vi } from 'vitest';
import { planTimeOf, readPlanWindows } from '../practice-plan-time';

/** O-2: a plan's own time, read for coaches and players through golf_practice_plan_windows, in chunks of 200. */
type Rpc = (fn: string, args: { p_event_ids: string[] }) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;
const client = (rpc: Rpc) => ({ rpc }) as unknown as Parameters<typeof readPlanWindows>[0];

describe('readPlanWindows', () => {
  it('maps each event with its own time, and asks nothing for no events', async () => {
    const rpc = vi.fn<Rpc>(async () => ({ data: [{ event_id: 'e1', starts_at: '2026-12-18T20:00:00+00:00', ends_at: null }], error: null }));
    const r = await readPlanWindows(client(rpc), ['e1', 'e2', 'e1']);
    expect(rpc).toHaveBeenCalledWith('golf_practice_plan_windows', { p_event_ids: ['e1', 'e2'] });
    expect(r).toEqual({ byEvent: new Map([['e1', { start: '2026-12-18T20:00:00+00:00', end: null }]]), ready: true, error: null });
    const none = vi.fn<Rpc>();
    expect((await readPlanWindows(client(none), [])).ready).toBe(true);
    expect(none).not.toHaveBeenCalled();
  });

  it('reads 450 events in three calls', async () => {
    const rpc = vi.fn<Rpc>(async () => ({ data: [], error: null }));
    await readPlanWindows(client(rpc), Array.from({ length: 450 }, (_, i) => `e${i}`));
    expect(rpc.mock.calls.map(([, a]) => a.p_event_ids.length)).toEqual([200, 200, 50]);
  });

  it('before the migration (no function) every plan follows its event and the builder is told it is not ready', async () => {
    const r = await readPlanWindows(client(async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } })), ['e1']);
    expect(r).toEqual({ byEvent: new Map(), ready: false, error: null });
  });

  it('a failed read follows the events and carries the error to report', async () => {
    const r = await readPlanWindows(client(async () => ({ data: null, error: { code: '57014', message: 'timeout' } })), ['e1']);
    expect(r.byEvent.size).toBe(0);
    expect(r.ready).toBe(true);
    expect(r.error?.message).toBe('timeout');
  });
});

describe('planTimeOf', () => {
  const event = { start_time: '2026-12-18T19:00:00+00:00', end_time: '2026-12-18T23:00:00+00:00' };
  it('is the plan’s own time when it has one, else the event’s', () => {
    expect(planTimeOf(event, { start: '2026-12-18T20:00:00+00:00', end: '2026-12-18T22:00:00+00:00' })).toEqual({ start_time: '2026-12-18T20:00:00+00:00', end_time: '2026-12-18T22:00:00+00:00', own: true });
    expect(planTimeOf(event, undefined)).toEqual({ ...event, own: false });
  });
});
