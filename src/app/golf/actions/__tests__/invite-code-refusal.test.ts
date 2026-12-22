/**
 * @vitest-environment node
 *
 * Only a head coach can set a team's join code. When the rule refuses, the
 * update changes no rows and gives no error, so an assistant must be told to ask
 * the head coach and never be handed a code that was not saved.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  joinCode: null as string | null,
  changed: [] as Array<{ id: string }>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
    from: (table: string) => {
      let updating = false;
      let readBack = false;
      const builder: Record<string, unknown> = {
        eq: () => builder,
        select: () => ((readBack = updating), builder),
        update: () => ((updating = true), builder),
        single: async () => ({
          data: table === 'golf_coaches' ? { id: 'coach-1', organization_id: 'org-1' } : { name: 'Example Golf', join_code: state.joinCode },
          error: null,
        }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: readBack ? state.changed : null, error: null }),
      };
      return builder;
    },
  })),
}));
vi.mock('../golf-action-shared', () => ({ getCoachTeamId: vi.fn(async () => 'team-1') }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}), logServerException: vi.fn(async () => {}), logServerEvent: vi.fn(async () => {}) }));

import { invitePlayerToTeam } from '../team-management';

beforeEach(() => {
  state.joinCode = null;
  state.changed = [];
});

describe('invitePlayerToTeam when the team has no code', () => {
  it('tells an assistant to ask the head coach, and gives no code', async () => {
    const result = await invitePlayerToTeam('');
    expect(result).toEqual({ success: false, error: 'This team has no join code yet. Ask the head coach to make one.' });
  });
  it('gives the head coach the code that was saved', async () => {
    state.changed = [{ id: 'team-1' }];
    const result = await invitePlayerToTeam('');
    expect(result.success).toBe(true);
    expect(result.success && result.data?.inviteCode).toHaveLength(8);
  });
  it('gives anyone the code the team already has', async () => {
    state.joinCode = 'K7MQ2XPA';
    const result = await invitePlayerToTeam('');
    expect(result.success && result.data?.inviteCode).toBe('K7MQ2XPA');
  });
});
