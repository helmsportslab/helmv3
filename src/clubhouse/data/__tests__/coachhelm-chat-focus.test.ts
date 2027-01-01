/**
 * The player's Ask home reads their own open focus areas. "The player has none" and "the read failed" are different
 * answers: the first is an empty list, the second leaves `focus` off the data, so nothing downstream can take a failed
 * read for a player with no focus areas. Synthetic ids only.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  rounds: { data: [], error: null } as { data: unknown; error: { code?: string; message: string } | null },
  roundFilters: [] as Array<[string, unknown]>,
  /** The players whose rounds the home's figures read (1 Jan 2027). */
  figuresFor: [] as unknown[],
  focus: { data: [], error: null } as { data: unknown; error: { code?: string; message: string } | null },
  filters: [] as Array<[string, unknown]>,
  log: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: state.log }));
vi.mock('@/lib/coachhelm/v3/chat/request-cache', () => ({ getCoachChatContext: vi.fn(), getCoachProgramPulse: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/ask-knows', () => ({ readAskKnows: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/player-context', () => ({
  resolvePlayerChatContext: async () => ({ player_id: 'player-1', user_id: 'user-1', team_id: 'team-1', team_name: 'Finley University', timezone: 'America/New_York', roster: [{ id: 'player-1', name: 'Jonah Okafor' }] }),
}));
vi.mock('@/lib/coachhelm/v3/chat/player-allowance', () => ({ readBucket: async () => 'plenty' }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table === 'golf_rounds') {
        // The figures' own paged read (loadSgRounds): any chain, no rows.
        const figures: object = new Proxy({}, { get: (_, key) => (key === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) : () => figures) });
        const r = { select: () => r, in: (_column: string, ids: unknown) => (state.figuresFor.push(ids), figures), eq: (column: string, value: unknown) => (state.roundFilters.push([column, value]), r), gte: () => r, order: () => r, limit: async () => state.rounds };
        return r;
      }
      if (table !== 'golf_player_focus_areas') throw new Error(`unexpected table ${table}`);
      const q = {
        select: () => q,
        eq: (column: string, value: unknown) => (state.filters.push([column, value]), q),
        order: () => q,
        limit: async () => state.focus,
      };
      return q;
    },
  }),
}));

import { loadAskPlayer } from '../coachhelm-chat';

async function ready() {
  const load = await loadAskPlayer();
  if (load.status !== 'ready') throw new Error(`expected the player's Ask to load, got ${load.status}`);
  return load.data;
}

beforeEach(() => {
  state.focus = { data: [], error: null };
  state.filters = [];
  state.rounds = { data: [], error: null };
  state.roundFilters = [];
  state.figuresFor = [];
  state.log.mockClear();
});

describe('the player’s focus lines on Ask’s home', () => {
  it('a failed read leaves focus off the data and is logged: it is not an empty list', async () => {
    state.focus = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };

    const data = await ready();

    expect(data.focus).toBeUndefined();
    expect('focus' in data && data.focus !== undefined).toBe(false);
    expect(state.log).toHaveBeenCalledWith('coachhelm.ask', 'player focus', expect.objectContaining({ code: '57014' }), 'coachhelm');
    // The rest of the home still loads: one failed side read does not take the page down.
    expect(data.role).toBe('player');
    expect(data.firstName).toBe('Jonah');
  });

  it('a player with no open focus areas gets an empty list, and nothing is logged', async () => {
    const data = await ready();

    expect(data.focus).toEqual([]);
    expect(state.log).not.toHaveBeenCalled();
  });

  it('the home’s figures read that player’s rounds and nobody else’s', async () => {
    await ready();
    expect(state.figuresFor.length).toBeGreaterThan(0);
    for (const ids of state.figuresFor) expect(ids).toEqual(['player-1']);
  });

  it('reads only the session player’s own active focus areas, with how each is going', async () => {
    state.focus = { data: [{ title: 'Lag putting', outcome_status: 'improved' }, { title: 'Wedges inside 100', outcome_status: 'worsened' }, { title: 'Tee shots', outcome_status: null }], error: null };

    const data = await ready();

    expect(state.filters).toEqual([['player_id', 'player-1'], ['status', 'active']]);
    expect(data.focus).toEqual([
      { text: 'Lag putting', ask: 'How is Lag putting going for me?', trend: 'up' },
      { text: 'Wedges inside 100', ask: 'How is Wedges inside 100 going for me?', trend: 'warn' },
      { text: 'Tee shots', ask: 'How is Tee shots going for me?', trend: undefined },
    ]);
  });
});

describe('the questions a player’s Ask home opens with', () => {
  const round = (id: string, over: Record<string, unknown> = {}) => ({ id, round_type: 'tournament', holes_played: 18, total_score: 74, score_to_par: 2, front_nine: 37, back_nine: 37, total_putts: 30, ...over });
  const asks = async () => (await ready()).suggestions.map((s) => s.text);

  it('a player with rounds is asked about their own golf first, from their own completed rounds', async () => {
    state.rounds = { data: [round('r1'), round('r2'), round('r3')], error: null };
    expect(await asks()).toEqual(['How did my last round go?', 'What is costing me the most shots?', 'What should I practice this week?', 'What’s on this week?']);
    expect(state.roundFilters).toEqual([['player_id', 'player-1'], ['status', 'completed'], ['is_test', false]]);
  });

  it('never offers a question the rounds cannot answer', async () => {
    expect(await asks()).toEqual(['What’s on this week?']);
    state.rounds = { data: [round('r1')], error: null };
    expect(await asks()).toEqual(['How did my last round go?', 'What’s on this week?']);
  });

  it('practice and part rounds are not in their figures, so they do not open the questions about their game', async () => {
    state.rounds = { data: [round('r1', { round_type: 'practice' }), round('r2', { round_type: 'practice' }), round('r3', { holes_played: 9, total_score: 38, back_nine: null }), round('r4')], error: null };
    expect(await asks()).toEqual(['How did my last round go?', 'What’s on this week?']);
  });

  it('a failed read is logged and offers only the week', async () => {
    state.rounds = { data: null, error: { code: '57014', message: 'timeout' } };
    expect(await asks()).toEqual(['What’s on this week?']);
    expect(state.log).toHaveBeenCalledWith('coachhelm.ask', 'player rounds', expect.objectContaining({ code: '57014' }), 'coachhelm');
  });
});
