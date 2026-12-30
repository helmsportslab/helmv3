import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Suspend and lift from the reported-message queue (item 05). The queue could only remove a message, though the report
 * sheet promises that a person's access is removed too.
 */

const h = vi.hoisted(() => ({
  calls: [] as string[],
  report: { id: 'r1', reported_user_id: 'target', message_id: 'm1', status: 'open' } as Record<string, unknown> | null,
  superAdminRows: [] as { user_id: string }[],
  targetEmail: 'someone@example.test',
  insertError: null as { code?: string; message: string } | null,
  banError: null as { message: string } | null,
  writes: [] as { table: string; op: string; values?: unknown; filters: [string, unknown][] }[],
}));

vi.mock('@/lib/admin/require-super-admin', () => ({ requireSuperAdmin: vi.fn(async () => ({ userId: 'admin-1', email: 'a@b.test' })) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/demo/shared-demo-account', () => ({ isSharedDemoAccount: (u: { email?: string }) => u.email === 'demo@example.test' }));

function table(name: string) {
  const q = { table: name, op: 'select', values: undefined as unknown, filters: [] as [string, unknown][] };
  const result = () => {
    if (q.op === 'select') {
      if (name === 'golf_content_reports') return { data: h.report, error: null };
      if (name === 'admin_allowlist') return { data: h.superAdminRows, error: null };
      return { data: [], error: null };
    }
    h.writes.push({ ...q });
    h.calls.push(`${q.op}:${name}`);
    if (name === 'golf_account_suspensions' && q.op === 'upsert') return { data: null, error: h.insertError };
    return { data: null, error: null };
  };
  const chain: Record<string, unknown> = {
    select: () => chain,
    insert: (v: unknown) => ((q.op = 'insert'), (q.values = v), chain),
    upsert: (v: unknown) => ((q.op = 'upsert'), (q.values = v), chain),
    update: (v: unknown) => ((q.op = 'update'), (q.values = v), chain),
    delete: () => ((q.op = 'delete'), chain),
    eq: (c: string, v: unknown) => (q.filters.push([c, v]), chain),
    maybeSingle: () => Promise.resolve(result()),
    then: (ok: (r: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, no),
  };
  return chain;
}

const updateUserById = vi.fn(async (id: string, attrs: { ban_duration: string }) => {
  h.calls.push(`ban:${id}:${attrs.ban_duration}`);
  return { data: {}, error: h.banError };
});
const getUserById = vi.fn(async (id: string) => ({ data: { user: { id, email: h.targetEmail, user_metadata: {} } }, error: null }));

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: table })) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: table, auth: { admin: { updateUserById, getUserById } } }) }));

import { suspendReportedAccount, liftSuspension } from '../content-reports';

beforeEach(() => {
  h.calls = [];
  h.writes = [];
  h.report = { id: 'r1', reported_user_id: 'target', message_id: 'm1', status: 'open' };
  h.superAdminRows = [];
  h.targetEmail = 'someone@example.test';
  h.insertError = null;
  h.banError = null;
  updateUserById.mockClear();
});

describe('suspendReportedAccount', () => {
  it('records the suspension, bans the sign in, turns off push and keeps who did it', async () => {
    expect(await suspendReportedAccount('r1')).toEqual({ ok: true });
    expect(h.calls).toEqual(['upsert:golf_account_suspensions', 'ban:target:876000h', 'update:device_tokens', 'insert:audit_log']);
    expect(h.writes[0]!.values).toMatchObject({ user_id: 'target', suspended_by: 'admin-1', report_id: 'r1' });
    expect(h.writes[1]).toMatchObject({ values: { active: false }, filters: [['user_id', 'target']] });
  });

  it.each([
    ['your own account', () => (h.report = { id: 'r1', reported_user_id: 'admin-1', message_id: 'm1', status: 'open' }), /your own/],
    ['a platform admin', () => (h.superAdminRows = [{ user_id: 'target' }]), /platform admin/],
    ['the shared demo account', () => (h.targetEmail = 'demo@example.test'), /demo/],
    ['an account that is gone', () => (h.report = { id: 'r1', reported_user_id: null, message_id: 'm1', status: 'open' }), /gone/],
    ['a report that is gone', () => (h.report = null), /report is gone/],
  ])('refuses %s', async (_what, arrange, message) => {
    arrange();
    const res = await suspendReportedAccount('r1');
    expect(res.ok).toBe(false);
    expect(res.ok === false && res.error).toMatch(message);
    expect(h.calls).toEqual([]);
  });

  it('says suspensions are not set up, and bans nobody, before the migration is applied', async () => {
    h.insertError = { code: 'PGRST205', message: 'not found in the schema cache' };
    const res = await suspendReportedAccount('r1');
    expect(res.ok === false && res.error).toMatch(/aren’t set up/);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('a ban that fails leaves no suspension behind', async () => {
    h.banError = { message: 'auth is down' };
    const res = await suspendReportedAccount('r1');
    expect(res.ok).toBe(false);
    expect(h.calls).toEqual(['upsert:golf_account_suspensions', 'ban:target:876000h', 'delete:golf_account_suspensions']);
  });
});

describe('liftSuspension', () => {
  it('lifts the ban, then removes the row, and keeps who did it', async () => {
    expect(await liftSuspension('target')).toEqual({ ok: true });
    expect(h.calls).toEqual(['ban:target:none', 'delete:golf_account_suspensions', 'insert:audit_log']);
  });

  it('keeps the suspension when the ban cannot be lifted', async () => {
    h.banError = { message: 'auth is down' };
    const res = await liftSuspension('target');
    expect(res.ok).toBe(false);
    expect(h.calls).toEqual(['ban:target:none']);
  });
});
