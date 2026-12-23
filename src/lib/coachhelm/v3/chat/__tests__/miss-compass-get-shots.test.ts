/**
 * The Miss Compass's drawer is asked for by `get_shots` for a coach, on any team: never for a player's own Ask, whose read is
 * made without it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const pattern = vi.fn(async (_sb: unknown, _who: unknown, _input: Record<string, unknown>) => ({ summary: 's', measurements: [], series: [], detail: { kind: 'miss_pattern' }, coverage: 'complete', coverage_note: null, as_of: 'now' }));
vi.mock('../shot-reads', async (orig) => ({ ...(await orig<typeof import('../shot-reads')>()), getShotPattern: (...a: Parameters<typeof pattern>) => pattern(...a) }));

import type { ToolContext } from '../engine/tool';
import { getShots } from '../readers-direct';

afterEach(() => {
  pattern.mockClear();
});

const coach = { who: { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Finley University', timezone: 'America/New_York', roster: [] }, sb: {} } as unknown as ToolContext;
const player = { who: { player_id: 'p1', user_id: 'u2', team_id: 'team-1', team_name: 'Finley University', timezone: 'America/New_York', roster: [{ id: 'p1', name: 'Jonah Okafor' }] }, sb: {} } as unknown as ToolContext;
const input = { since_days: 60 };

describe('get_shots asks for the drawer for a coach, never for a player', () => {
  it('a coach: drawer on', async () => {
    await getShots.run(coach, input as never);
    expect(pattern.mock.calls[0]![2]).toMatchObject({ drawer: true, since_days: 60 });
  });

  it('a coach on another team: drawer on as well', async () => {
    const other = { ...coach, who: { ...(coach as unknown as { who: object }).who, team_id: 'team-2' } } as unknown as ToolContext;
    await getShots.run(other, input as never);
    expect(pattern.mock.calls[0]![2]).toMatchObject({ drawer: true, since_days: 60 });
  });

  it('a player’s own Ask never gets it', async () => {
    await getShots.run(player, input as never);
    expect(Object.keys(pattern.mock.calls[0]![2])).not.toContain('drawer');
  });
});
