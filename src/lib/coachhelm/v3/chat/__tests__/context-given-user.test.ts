import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/golf/resolve-team-server', () => ({ resolveCoachTeamIdWithCookie: vi.fn(async () => 'team-1') }));

import { CoachContextError, resolveCoachChatContext } from '../context';

/**
 * The chat route reads the user once (for the AI consent too) and hands it in (security review of #2988, L2): the resolver
 * then makes no `getUser` of its own, and a handed-in null is "not signed in", never a second read.
 */
function sb(user: { id: string } | null) {
  const rows: Record<string, unknown> = {
    golf_coaches: { id: 'c1', organization_id: 'o1' },
    golf_teams: { id: 'team-1', name: 'Finley', timezone: 'America/New_York' },
    golf_team_settings: { timezone: 'America/Denver' },
  };
  const chain = (table: string) => {
    const result = { data: rows[table] ?? [], error: null };
    const c: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'in', 'order']) c[m] = vi.fn(() => c);
    c.maybeSingle = vi.fn(async () => result);
    c.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return c;
  };
  const getUser = vi.fn(async () => ({ data: { user } }));
  return { client: { from: vi.fn(chain), auth: { getUser } } as never, getUser };
}

describe('resolveCoachChatContext with the user handed in', () => {
  it('uses it and makes no getUser of its own', async () => {
    const { client, getUser } = sb({ id: 'someone-else' });
    const ctx = await resolveCoachChatContext(client, { user: { id: 'u1' } as never });
    expect(ctx.user_id).toBe('u1');
    expect(getUser).not.toHaveBeenCalled();
  });

  it('keeps the clock the coach picked in Settings, not the old copy on the team row', async () => {
    const { client } = sb({ id: 'u1' });
    expect((await resolveCoachChatContext(client)).timezone).toBe('America/Denver');
  });

  it('a handed-in null is not signed in (401), without asking again', async () => {
    const { client, getUser } = sb({ id: 'u1' });
    await expect(resolveCoachChatContext(client, { user: null })).rejects.toMatchObject({ status: 401 });
    await expect(resolveCoachChatContext(client, { user: null })).rejects.toBeInstanceOf(CoachContextError);
    expect(getUser).not.toHaveBeenCalled();
  });

  it('with nothing handed in it asks the auth server, as before', async () => {
    const { client, getUser } = sb({ id: 'u1' });
    expect((await resolveCoachChatContext(client)).user_id).toBe('u1');
    expect(getUser).toHaveBeenCalledTimes(1);
  });
});
