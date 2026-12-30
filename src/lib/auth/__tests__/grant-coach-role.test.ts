import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The server is what makes an account a coach, once its code or invite has been checked. */

type Role = 'player' | 'coach' | 'admin';
const users = new Map<string, Role>();
let failures = 0;
const logServerError = vi.fn(async (..._args: unknown[]) => undefined);

vi.mock('@/lib/server-error-logger', () => ({ logServerError: (...args: unknown[]) => logServerError(...args) }));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      update: (row: { role: Role }) => {
        const filters: Record<string, string> = {};
        const chain = {
          eq: (column: string, value: string) => { filters[column] = value; return chain; },
          then: (ok: (r: { error: null | { message: string } }) => unknown) => {
            expect(table).toBe('users');
            if (failures > 0) { failures -= 1; return Promise.resolve({ error: { message: 'timeout' } }).then(ok); }
            const id = filters.id!;
            if (users.has(id) && (!filters.role || users.get(id) === filters.role)) users.set(id, row.role);
            return Promise.resolve({ error: null }).then(ok);
          },
        };
        return chain;
      },
    }),
  }),
}));

import { grantCoachRole } from '../grant-coach-role';

describe('grantCoachRole', () => {
  beforeEach(() => { users.clear(); failures = 0; logServerError.mockClear(); });

  it('makes a new account a coach and touches no other account', async () => {
    users.set('new', 'player').set('other', 'player');
    expect(await grantCoachRole('new', 'test')).toBe(true);
    expect([...users]).toEqual([['new', 'coach'], ['other', 'player']]);
  });

  it('never takes the admin role away', async () => {
    users.set('boss', 'admin');
    expect(await grantCoachRole('boss', 'test')).toBe(true);
    expect(users.get('boss')).toBe('admin');
  });

  it('tries once more when the first save fails', async () => {
    users.set('new', 'player');
    failures = 1;
    expect(await grantCoachRole('new', 'test')).toBe(true);
    expect(users.get('new')).toBe('coach');
    expect(logServerError).not.toHaveBeenCalled();
  });

  it('says so and logs it when both saves fail', async () => {
    users.set('new', 'player');
    failures = 2;
    expect(await grantCoachRole('new', 'test')).toBe(false);
    expect(logServerError).toHaveBeenCalledTimes(1);
  });
});
