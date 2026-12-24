/**
 * F-06 exemptions in the selection service (owner, 16 Nov 2026: "Exempt before, from coach picks"): closing selection
 * turns each exempt entrant into a coach's pick with the reason, never past the picks there are, and a pick for an exempt
 * player needs no scored round (Q-115 waived for them only).
 */

import { describe, it, expect, vi } from 'vitest';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';

type Sb = SupabaseClient<Database>;

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/qualifying/player-notify', () => ({ notifyPlayersOfSelectionOutcome: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/v3/qualifying/chat-push', () => ({ pushTravelBriefToChat: vi.fn(async () => {}) }));

import { setCoachPick, transitionSelectionState } from '../service';

function buildSb(o: { state?: string; picks?: number; out?: string; exempt?: Array<{ player_id: string; reason: string }>; selections?: Array<Record<string, unknown>>; names?: Array<Record<string, unknown>> | 'error' } = {}) {
  return createFakeSupabase({
    ...(o.names ? { rpc: { golf_qualifier_entrant_names: async () => (o.names === 'error' ? { data: null, error: { code: '57014', message: 'timed out' } } : { data: o.names, error: null }) } } : {}),
    tables: {
      golf_qualifier_selections: o.selections ?? [],
      golf_qualifiers: [{ id: 'q1', team_id: 't1', selection_state: o.state ?? 'scoring', selection_slots_coach_pick: o.picks ?? 1 }],
      golf_qualifier_entries: [
        { id: 'e1', qualifier_id: 'q1', player_id: 'p1', status: o.out ?? 'entered' },
        { id: 'e2', qualifier_id: 'q1', player_id: 'p2' },
        { id: 'e3', qualifier_id: 'q1', player_id: 'p3' },
      ],
      golf_qualifier_exemptions: (o.exempt ?? []).map((e, i) => ({ qualifier_id: 'q1', team_id: 't1', created_at: `2026-11-16T00:0${i}:00Z`, ...e })),
      golf_rounds: [{ id: 'r1', qualifier_id: 'q1', player_id: 'p2', status: 'completed', is_test: false, total_score: 72 }],
    },
  });
}
const selections = async (sb: ReturnType<typeof createFakeSupabase>) => (await sb.from('golf_qualifier_selections').select('*').eq('qualifier_id', 'q1')).data as Array<Record<string, unknown>>;

describe('exempt players at close (F-06)', () => {
  it('90983 closing places each exempt entrant as a coach’s pick with the reason, in the closer’s name', async () => {
    const sb = buildSb({ exempt: [{ player_id: 'p1', reason: 'Conference champion' }] });
    expect((await transitionSelectionState(sb as unknown as Sb, 'q1', 'closed', 'u9')).ok).toBe(true);
    expect(await selections(sb)).toEqual([
      expect.objectContaining({ player_id: 'p1', selection_type: 'coach_pick', coach_reasoning: 'Exempt: Conference champion', selected_by_user_id: 'u9' }),
    ]);
  });

  it('never past the picks there are, and a pick already made stands', async () => {
    const sb = buildSb({
      picks: 1,
      exempt: [
        { player_id: 'p1', reason: 'a' },
        { player_id: 'p3', reason: 'b' },
      ],
    });
    await transitionSelectionState(sb as unknown as Sb, 'q1', 'closed', 'u9');
    expect((await selections(sb)).map((s) => s.player_id)).toEqual(['p1']);
  });

  it('says how many exempt players the picks did not reach', async () => {
    const sb = buildSb({ picks: 1, exempt: [{ player_id: 'p1', reason: 'a' }, { player_id: 'p3', reason: 'b' }] });
    expect(await transitionSelectionState(sb as unknown as Sb, 'q1', 'closed', 'u9')).toEqual({ ok: true, data: { exempt_not_placed: 1 } });
  });

  it('says so when the picks could not be written, or when who is exempt could not be read: the step still stands', async () => {
    const exempt = [{ player_id: 'p1', reason: 'a' }, { player_id: 'p3', reason: 'b' }];
    const refuse = (table: string) => {
      const sb = buildSb({ picks: 2, exempt });
      const from = sb.from.bind(sb);
      let calls = 0;
      sb.from = ((t: string) => {
        // The first read of the selections says who already holds a pick; the second call is the write.
        if (t === table && (table === 'golf_qualifier_exemptions' || ++calls > 1)) throw new Error('refused');
        return from(t as never);
      }) as typeof sb.from;
      return sb;
    };
    expect(await transitionSelectionState(refuse('golf_qualifier_selections') as unknown as Sb, 'q1', 'closed', 'u9')).toEqual({ ok: true, data: { exempt_not_placed: 2 } });
    expect(await transitionSelectionState(refuse('golf_qualifier_exemptions') as unknown as Sb, 'q1', 'closed', 'u9')).toEqual({ ok: true, data: { exempt_not_placed: null } });
  });

  it('a withdrawn exempt player is never placed, and is not counted as waiting', async () => {
    const sb = buildSb({ picks: 2, out: 'withdrawn', exempt: [{ player_id: 'p1', reason: 'a' }, { player_id: 'p3', reason: 'b' }] });
    expect(await transitionSelectionState(sb as unknown as Sb, 'q1', 'closed', 'u9')).toEqual({ ok: true, data: { exempt_not_placed: 0 } });
    expect((await selections(sb)).map((s) => s.player_id)).toEqual(['p3']);
  });

  it('an exempt player who left the team is never placed: the pick goes to the next exempt player still on it', async () => {
    const name = (player_id: string, on_team: boolean, member_status: string | null) => ({ qualifier_id: 'q1', player_id, first_name: 'A', last_name: 'B', on_team, member_status });
    const exempt = [{ player_id: 'p1', reason: 'a' }, { player_id: 'p3', reason: 'b' }];
    const left = buildSb({ picks: 1, exempt, names: [name('p1', false, 'removed'), name('p2', true, 'active'), name('p3', true, 'active')] });
    expect(await transitionSelectionState(left as unknown as Sb, 'q1', 'closed', 'u9')).toEqual({ ok: true, data: { exempt_not_placed: 0 } });
    expect((await selections(left)).map((s) => s.player_id)).toEqual(['p3']);
    // Injured or redshirted is still on the team, as the board has it.
    const hurt = buildSb({ picks: 1, exempt, names: [name('p1', false, 'inactive'), name('p3', true, 'active')] });
    await transitionSelectionState(hurt as unknown as Sb, 'q1', 'closed', 'u9');
    expect((await selections(hurt)).map((s) => s.player_id)).toEqual(['p1']);
  });

  it('who is still on the team could not be read: nobody is placed on a guess, and the coach is told', async () => {
    const sb = buildSb({ picks: 1, exempt: [{ player_id: 'p1', reason: 'a' }], names: 'error' });
    expect(await transitionSelectionState(sb as unknown as Sb, 'q1', 'closed', 'u9')).toEqual({ ok: true, data: { exempt_not_placed: null } });
    expect(await selections(sb)).toEqual([]);
  });

  it('nobody exempt, or another step: no pick is written', async () => {
    const sb = buildSb({ state: 'open' });
    await transitionSelectionState(sb as unknown as Sb, 'q1', 'scoring', 'u9');
    expect(await selections(sb)).toEqual([]);
  });
});

describe('a coach’s pick for an exempt player (F-06)', () => {
  it('90183 needs no scored round when the player is exempt; Q-115 still holds for everyone else', async () => {
    const sb = buildSb({ state: 'closed', picks: 2, exempt: [{ player_id: 'p1', reason: 'Medical redshirt return' }] });
    expect((await setCoachPick(sb as unknown as Sb, { qualifier_id: 'q1', player_id: 'p1', reasoning: 'Exempt', user_id: 'u9' })).ok).toBe(true);
    expect(await setCoachPick(sb as unknown as Sb, { qualifier_id: 'q1', player_id: 'p3', reasoning: 'Senior', user_id: 'u9' })).toEqual({
      ok: false,
      error: 'player has no scored round in this qualifier',
    });
  });
});
