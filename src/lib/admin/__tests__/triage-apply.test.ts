import { describe, it, expect, vi } from 'vitest';
import { applyPlan, resolveTriageMember, resolveTriageMembers, LEDGER_BATCH_SIZE } from '@/lib/admin/triage-apply';
import type { TriagePlan, TriageGroup } from '@/lib/admin/triage-engine';
import type { AdminClient } from '@/lib/admin/triage-collect';

function member(over: Partial<TriageGroup['members'][number]> = {}) {
  return {
    key: 'fp-1',
    origin: 'admin_events' as const,
    title: 'Boom',
    message: null,
    route: null,
    severity: 'error' as const,
    errorCode: null,
    feature: null,
    action: null,
    source: null,
    occurrences: 1,
    firstSeen: '2026-09-01T00:00:00.000Z',
    lastSeen: '2026-09-01T00:00:00.000Z',
    seenBy: ['admin_events'],
    evidenceUrl: null,
    existingAnalysisFix: null,
    ...over,
  };
}

function group(over: Partial<TriageGroup> = {}): TriageGroup {
  const members = over.members ?? [member()];
  return {
    causeKey: 'cause-1',
    title: 'Boom',
    severity: 'error',
    route: null,
    errorCode: null,
    verdict: 'not-a-defect',
    reason: 'Classified non-actionable',
    category: null,
    members,
    occurrences: members.length,
    firstSeen: '2026-09-01T00:00:00.000Z',
    lastSeen: '2026-09-01T00:00:00.000Z',
    origins: ['admin_events'],
    corroborated: false,
    evidenceUrls: [],
    ...over,
  };
}

function fakeAdmin(opts: {
  updateCount?: number | null;
  updateError?: { message: string } | null;
  rpcResult?: boolean | null;
  rpcError?: { message: string } | null;
  /** The bulk call itself fails (PGRST202 when the migration is not applied yet). */
  bulkError?: { message: string; code?: string } | null;
  /** Per fingerprint: the error one item of the bulk call raised. */
  bulkItemErrors?: Record<string, string>;
}) {
  const calls: { updates: unknown[]; rpc: unknown[] } = { updates: [], rpc: [] };
  const admin = {
    from: (table: string) => ({
      update: (payload: unknown) => {
        calls.updates.push({ table, payload });
        const chain = {
          eq: () => chain,
          then: (resolve: (v: unknown) => unknown) =>
            Promise.resolve({ error: opts.updateError ?? null, count: opts.updateCount ?? 1 }).then(resolve),
        };
        return chain;
      },
    }),
    rpc: (fn: string, args: unknown) => {
      calls.rpc.push({ fn, args });
      if (fn === 'admin_auto_resolve_error_fingerprints') {
        if (opts.bulkError) return Promise.resolve({ data: null, error: opts.bulkError });
        // One row per item, as the bulk function returns: the single function's answer for each.
        const items = (args as { p_items: Array<{ fingerprint: string }> }).p_items;
        const data = items.map((item, ord) => {
          const failed = opts.bulkItemErrors?.[item.fingerprint];
          if (failed) return { ord, recorded: null, error_message: failed };
          if (opts.rpcError) return { ord, recorded: null, error_message: opts.rpcError.message };
          return { ord, recorded: opts.rpcResult ?? true, error_message: null };
        });
        return Promise.resolve({ data, error: null });
      }
      return Promise.resolve({ data: opts.rpcResult ?? true, error: opts.rpcError ?? null });
    },
  };
  return { admin: admin as unknown as AdminClient, calls };
}

describe('resolveTriageMember', () => {
  it('resolves the admin_events row and records the ledger for an admin_events member', async () => {
    const { admin, calls } = fakeAdmin({ updateCount: 1, rpcResult: true });
    const result = await resolveTriageMember(admin, member(), 'triage: routine telemetry');
    expect(result).toEqual({ rowsResolved: 1, ledger: 'recorded' });
    expect(calls.updates).toHaveLength(1);
    expect(calls.rpc).toHaveLength(1);
  });

  it('never flips an admin_events row for a rel: reliability-signal member — ledger only', async () => {
    const { admin, calls } = fakeAdmin({ rpcResult: true });
    const result = await resolveTriageMember(
      admin,
      member({ key: 'rel:sig-1', origin: 'sentry', seenBy: ['sentry'] }),
      'triage: routine telemetry',
    );
    expect(result).toEqual({ rowsResolved: 0, ledger: 'recorded' });
    expect(calls.updates).toHaveLength(0);
    expect(calls.rpc).toHaveLength(1);
  });

  it('declines the ledger write when the RPC says a human already resolved it', async () => {
    const { admin } = fakeAdmin({ updateCount: 1, rpcResult: false });
    const result = await resolveTriageMember(admin, member(), 'triage: routine telemetry');
    expect(result).toEqual({ rowsResolved: 1, ledger: 'declined' });
  });

  it('reports the ledger write as failed without throwing on an RPC error', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin } = fakeAdmin({ updateCount: 1, rpcError: { message: 'timeout' } });
    const result = await resolveTriageMember(admin, member(), 'triage: routine telemetry');
    expect(result).toEqual({ rowsResolved: 1, ledger: 'failed' });
    errSpy.mockRestore();
  });

  it('reports failed and skips the RPC call when the UPDATE itself errors', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin({ updateError: { message: 'connection reset' } });
    const result = await resolveTriageMember(admin, member(), 'triage: routine telemetry');
    expect(result).toEqual({ rowsResolved: 0, ledger: 'failed' });
    expect(calls.rpc).toHaveLength(0);
    errSpy.mockRestore();
  });
});

describe('applyPlan', () => {
  it('closes every member of every closeable group and sums BOTH writes across the whole plan', async () => {
    const { admin } = fakeAdmin({ updateCount: 1, rpcResult: true });
    const plan: TriagePlan = {
      windowHours: 72,
      generatedAt: '2026-09-02T00:00:00.000Z',
      groups: [],
      queue: [],
      closeable: [
        group({ members: [member({ key: 'fp-1' }), member({ key: 'fp-2' })] }),
        group({ members: [member({ key: 'fp-3' })] }),
      ],
      quiet: [],
      sourceHealth: [],
      blindSources: [],
      counts: {
        candidates: 3,
        groups: 2,
        analysed: 0,
        notADefect: 2,
        needsAnalysis: 0,
        corroborated: 0,
        collapsed: 0,
        quietUnrecognised: 0,
      },
    };

    const result = await applyPlan(admin, plan);
    expect(result).toEqual({ rowsResolved: 3, ledgerRecorded: 3, ledgerDeclined: 0 });
  });
});

function planOf(closeable: TriageGroup[]): TriagePlan {
  return {
    windowHours: 72,
    generatedAt: '2026-09-02T00:00:00.000Z',
    groups: [],
    queue: [],
    closeable,
    quiet: [],
    sourceHealth: [],
    blindSources: [],
    counts: {
      candidates: 0,
      groups: closeable.length,
      analysed: 0,
      notADefect: closeable.length,
      needsAnalysis: 0,
      corroborated: 0,
      collapsed: 0,
      quietUnrecognised: 0,
    },
  };
}

// Sentry JAVASCRIPT-NEXTJS-T9: one ledger RPC per member. The ledger writes now go in one call.
describe('applyPlan — one ledger call for the whole plan', () => {
  it('sends every member in one admin_auto_resolve_error_fingerprints call, in plan order, with the single call’s arguments', async () => {
    const { admin, calls } = fakeAdmin({ updateCount: 1, rpcResult: true });
    const plan = planOf([
      group({ reason: 'Noise', members: [member({ key: 'fp-1' }), member({ key: 'rel:sig-2', origin: 'sentry', lastSeen: '2026-09-01T05:00:00.000Z' })] }),
      group({ reason: 'Other', members: [member({ key: 'fp-3' })] }),
    ]);
    const result = await applyPlan(admin, plan);
    expect(result).toEqual({ rowsResolved: 2, ledgerRecorded: 3, ledgerDeclined: 0 });
    expect(calls.updates).toHaveLength(2);
    expect(calls.rpc).toEqual([
      {
        fn: 'admin_auto_resolve_error_fingerprints',
        args: {
          p_items: [
            { fingerprint: 'fp-1', last_seen_at: '2026-09-01T00:00:00.000Z', fixed_in_sha: null, note: 'triage: Noise' },
            { fingerprint: 'rel:sig-2', last_seen_at: '2026-09-01T05:00:00.000Z', fixed_in_sha: null, note: 'triage: Noise' },
            { fingerprint: 'fp-3', last_seen_at: '2026-09-01T00:00:00.000Z', fixed_in_sha: null, note: 'triage: Other' },
          ],
        },
      },
    ]);
  });

  it('counts a declined member (a human resolved it) as declined, not recorded', async () => {
    const { admin } = fakeAdmin({ updateCount: 1, rpcResult: false });
    const result = await applyPlan(admin, planOf([group({ members: [member({ key: 'fp-1' }), member({ key: 'fp-2' })] })]));
    expect(result).toEqual({ rowsResolved: 2, ledgerRecorded: 0, ledgerDeclined: 2 });
  });

  it('makes no ledger call for an empty plan', async () => {
    const { admin, calls } = fakeAdmin({});
    expect(await applyPlan(admin, planOf([]))).toEqual({ rowsResolved: 0, ledgerRecorded: 0, ledgerDeclined: 0 });
    expect(calls.rpc).toHaveLength(0);
  });

  it('truncates the note to 500 characters, as the single call did', async () => {
    const { admin, calls } = fakeAdmin({});
    await applyPlan(admin, planOf([group({ reason: 'x'.repeat(600) })]));
    const items = (calls.rpc[0] as { args: { p_items: Array<{ note: string }> } }).args.p_items;
    expect(items[0]!.note).toHaveLength(500);
  });
});

describe('resolveTriageMembers', () => {
  it('fails only the item that raised, with the single call’s log line, and records the rest', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin } = fakeAdmin({ updateCount: 2, bulkItemErrors: { 'fp-2': 'new row violates check constraint' } });
    const results = await resolveTriageMembers(admin, [
      { member: member({ key: 'fp-1' }), reason: 'r' },
      { member: member({ key: 'fp-2' }), reason: 'r' },
      { member: member({ key: 'fp-3' }), reason: 'r' },
    ]);
    expect(results).toEqual([
      { rowsResolved: 2, ledger: 'recorded' },
      { rowsResolved: 2, ledger: 'failed' },
      { rowsResolved: 2, ledger: 'recorded' },
    ]);
    expect(errSpy).toHaveBeenCalledWith('  ledger fp-2 FAILED: new row violates check constraint');
    errSpy.mockRestore();
  });

  it('skips the ledger for a member whose UPDATE failed, and reports it failed', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin, calls } = fakeAdmin({ updateError: { message: 'connection reset' } });
    const results = await resolveTriageMembers(admin, [
      { member: member({ key: 'fp-1' }), reason: 'r' },
      { member: member({ key: 'rel:sig-1', origin: 'sentry' }), reason: 'r' },
    ]);
    expect(results).toEqual([
      { rowsResolved: 0, ledger: 'failed' },
      { rowsResolved: 0, ledger: 'recorded' },
    ]);
    const items = (calls.rpc[0] as { args: { p_items: Array<{ fingerprint: string }> } }).args.p_items;
    expect(items.map((i) => i.fingerprint)).toEqual(['rel:sig-1']);
    expect(errSpy).toHaveBeenCalledWith('  resolve fp-1 FAILED: connection reset');
    errSpy.mockRestore();
  });

  it('fails every item, each with its own log line, when the bulk call itself errors', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { admin } = fakeAdmin({ updateCount: 1, bulkError: { message: 'timeout', code: '57014' } });
    const results = await resolveTriageMembers(admin, [
      { member: member({ key: 'fp-1' }), reason: 'r' },
      { member: member({ key: 'fp-2' }), reason: 'r' },
    ]);
    expect(results.map((r) => r.ledger)).toEqual(['failed', 'failed']);
    expect(errSpy).toHaveBeenCalledWith('  ledger fp-1 FAILED: timeout');
    expect(errSpy).toHaveBeenCalledWith('  ledger fp-2 FAILED: timeout');
    errSpy.mockRestore();
  });

  it.each(['PGRST202', '42883'])('falls back to one single call per member when the bulk function is missing (%s)', async (code) => {
    const { admin, calls } = fakeAdmin({ updateCount: 1, rpcResult: true, bulkError: { message: 'Could not find the function', code } });
    const results = await resolveTriageMembers(admin, [
      { member: member({ key: 'fp-1' }), reason: 'r', fixedInSha: 'abc1234' },
      { member: member({ key: 'fp-2' }), reason: 'r' },
    ]);
    expect(results).toEqual([
      { rowsResolved: 1, ledger: 'recorded' },
      { rowsResolved: 1, ledger: 'recorded' },
    ]);
    expect(calls.rpc.map((c) => (c as { fn: string }).fn)).toEqual([
      'admin_auto_resolve_error_fingerprints',
      'admin_auto_resolve_error_fingerprint',
      'admin_auto_resolve_error_fingerprint',
    ]);
    expect((calls.rpc[1] as { args: unknown }).args).toEqual({
      p_fingerprint: 'fp-1',
      p_last_seen_at: '2026-09-01T00:00:00.000Z',
      p_fixed_in_sha: 'abc1234',
      p_note: 'r',
    });
  });

  it('splits a very large close into batches of LEDGER_BATCH_SIZE', async () => {
    const { admin, calls } = fakeAdmin({ rpcResult: true });
    const n = LEDGER_BATCH_SIZE + 3;
    const results = await resolveTriageMembers(
      admin,
      Array.from({ length: n }, (_, i) => ({ member: member({ key: `rel:${i}`, origin: 'sentry' }), reason: 'r' })),
    );
    expect(results.every((r) => r.ledger === 'recorded')).toBe(true);
    expect(calls.rpc.map((c) => (c as { args: { p_items: unknown[] } }).args.p_items.length)).toEqual([LEDGER_BATCH_SIZE, 3]);
  });
});
