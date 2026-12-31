/**
 * Qualifiers audit 2026-12-02, the selection writes: the squad freezes at confirm (P1 1), confirm asks first when rounds
 * are owed (P1 3), confirm can't be clobbered by a concurrent one (P2 11), and Reopen squad tells the squad.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';
import type { Database } from '@/lib/types/database';
import type { QualifyingWorkspace, SelectionCandidate } from '../types';

type Sb = SupabaseClient<Database>;

vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerException: vi.fn(), logServerEvent: vi.fn() }));
const pushes: string[] = [];
const bells: Array<{ userIds: readonly string[]; title: string }> = [];
const bellWrites = { ok: true };
vi.mock('@/lib/notifications/email', () => ({ sendEmailNotification: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/notifications/push', () => ({
  sendPushNotification: vi.fn(async (_t: string, userId: string) => {
    pushes.push(userId);
    return { success: true };
  }),
}));
vi.mock('@/lib/notifications/in-app', () => ({
  recordInAppNotification: vi.fn(async (input: { userIds: readonly string[]; title: string }) => {
    bells.push(input);
    return bellWrites.ok;
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => createFakeSupabase({ tables: { users: [{ id: 'u1', email: 'a@example.com' }] } }) }));
vi.mock('../loader', () => ({ loadQualifyingWorkspace: vi.fn() }));

const { loadQualifyingWorkspace } = await import('../loader');
const { confirmSelection, removeCoachPick, reopenSelection, setCoachPick, SQUAD_FROZEN } = await import('../service');
const loader = vi.mocked(loadQualifyingWorkspace);

const cand = (id: string, o: Partial<SelectionCandidate> = {}): SelectionCandidate => ({
  player_id: id,
  player_first_name: id,
  player_last_name: 'X',
  rounds_completed: 2,
  total_score: 150,
  total_to_par: 6,
  leaderboard_rank: 1,
  selection: null,
  is_top_score_slot: true,
  ...o,
});
const ws = (o: Partial<QualifyingWorkspace> = {}): QualifyingWorkspace => ({
  qualifier_id: 'q1',
  team_id: 't1',
  name: 'Fall Qualifier',
  start_date: '2026-09-01',
  end_date: null,
  status: 'completed',
  selection_state: 'closed',
  selection_slots_total: 1,
  selection_slots_coach_pick: 0,
  target_tournament_id: null,
  coach_picks_complete: true,
  candidates: [cand('p1')],
  ...o,
});
const world = (selection_state: string) =>
  createFakeSupabase({
    tables: {
      golf_qualifiers: [{ id: 'q1', team_id: 't1', name: 'Fall Qualifier', selection_state, selection_slots_coach_pick: 1 }],
      golf_qualifier_selections: [{ qualifier_id: 'q1', player_id: 'p1', selection_type: 'top_score' }],
      golf_qualifier_entries: [{ qualifier_id: 'q1', player_id: 'p1', status: 'entered' }],
      golf_players: [{ id: 'p1', user_id: 'u1' }],
      golf_team_coach_staff: [],
      users: [],
    },
  });
const stateOf = async (sb: ReturnType<typeof world>) => ((await sb.from('golf_qualifiers').select('selection_state').eq('id', 'q1').single()).data as { selection_state: string }).selection_state;

beforeEach(() => {
  pushes.length = 0;
  bells.length = 0;
  bellWrites.ok = true;
  loader.mockReset();
});

describe('P1 1: a confirmed squad is frozen until reopened', () => {
  it('setCoachPick and removeCoachPick refuse once the squad is confirmed, and write nothing', async () => {
    const sb = world('selected');
    await expect(setCoachPick(sb as unknown as Sb, { qualifier_id: 'q1', player_id: 'p1', reasoning: 'Steady', user_id: 'u-coach' })).resolves.toEqual({ ok: false, error: SQUAD_FROZEN });
    await expect(removeCoachPick(sb as unknown as Sb, 'q1', 'p1')).resolves.toEqual({ ok: false, error: SQUAD_FROZEN });
    const { data } = await sb.from('golf_qualifier_selections').select('player_id, selection_type').eq('qualifier_id', 'q1');
    expect(data).toMatchObject([{ player_id: 'p1', selection_type: 'top_score' }]);
    expect(data).toHaveLength(1);
  });
});

describe('P1 3: confirm asks first when rounds are owed', () => {
  it('refuses with the count, and goes ahead when the coach says confirm anyway', async () => {
    const sb = world('closed');
    loader.mockResolvedValue(ws({ rounds_owed: 2, num_rounds: 3 }));
    await expect(confirmSelection(sb as unknown as Sb, { qualifier_id: 'q1', user_id: 'u-coach' })).resolves.toEqual({ ok: false, error: 'cannot confirm: rounds outstanding (2)' });
    expect(await stateOf(sb)).toBe('closed');
    const r = await confirmSelection(sb as unknown as Sb, { qualifier_id: 'q1', user_id: 'u-coach', allow_outstanding: true });
    expect(r.ok).toBe(true);
    expect(await stateOf(sb)).toBe('selected');
  });
});

describe('P2 11: only the confirm that wins the state writes the squad', () => {
  it('a confirm that loses the compare-and-set writes no rows', async () => {
    // Another coach confirmed between this one's read and its write: the state is already 'selected'.
    const sb = world('selected');
    await sb.from('golf_qualifier_selections').delete().eq('qualifier_id', 'q1');
    loader.mockResolvedValue(ws({ candidates: [cand('p2')] }));
    await expect(confirmSelection(sb as unknown as Sb, { qualifier_id: 'q1', user_id: 'u-coach' })).resolves.toEqual({ ok: false, error: 'illegal transition: the squad was already confirmed' });
    const { data } = await sb.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', 'q1');
    expect(data).toEqual([]);
  });
});

describe('Reopen squad', () => {
  it('moves a confirmed squad back to closed and tells the players who were on it', async () => {
    const sb = world('selected');
    await expect(reopenSelection(sb as unknown as Sb, { qualifier_id: 'q1' })).resolves.toEqual({ ok: true, data: { notified: true } });
    expect(await stateOf(sb)).toBe('closed');
    expect(pushes).toEqual(['u1']);
    expect(bells.map((b) => [b.userIds, b.title])).toEqual([[['u1'], 'Your coach is reviewing the squad']]);
  });
  it('stays reopened but says nobody was told when no channel reached the players', async () => {
    // The bell insert failed and the push reached no device (it only reported success): the coach is asked to tell them.
    bellWrites.ok = false;
    const sb = world('selected');
    await expect(reopenSelection(sb as unknown as Sb, { qualifier_id: 'q1' })).resolves.toEqual({ ok: true, data: { notified: false } });
    expect(await stateOf(sb)).toBe('closed');
  });
  it('refuses a squad that is not confirmed', async () => {
    const sb = world('closed');
    const r = await reopenSelection(sb as unknown as Sb, { qualifier_id: 'q1' });
    expect(r.ok).toBe(false);
    expect(pushes).toEqual([]);
  });
});

describe('the reason a place at a tied cut was given', () => {
  const given = { qualifier_id: 'q1', player_id: 'p1', selection_type: 'top_score' as const, coach_reasoning: 'Won the last hole', selected_at: '', selected_by_user_id: 'u-coach' };
  const pick = { ...given, player_id: 'p2', selection_type: 'coach_pick' as const, coach_reasoning: 'Course fit' };
  const reasonAfterConfirm = async (candidates: SelectionCandidate[]) => {
    const sb = world('closed');
    loader.mockResolvedValue(ws({ candidates, selection_slots_total: 2, selection_slots_coach_pick: 1 }));
    expect((await confirmSelection(sb as unknown as Sb, { qualifier_id: 'q1', user_id: 'u-coach' })).ok).toBe(true);
    const { data, error } = await sb.from('golf_qualifier_selections').select('player_id, coach_reasoning').eq('qualifier_id', 'q1').eq('player_id', 'p1');
    expect(error).toBeNull();
    return (data as Array<{ coach_reasoning: string | null }>)[0]!.coach_reasoning ?? null;
  };

  it('is kept at confirm when the other level player became the coach’s pick, which ends the tie', async () => {
    const level = { leaderboard_position: 2, leaderboard_tied: true };
    expect(await reasonAfterConfirm([cand('p1', { ...level, selection: given }), cand('p2', { ...level, leaderboard_rank: 2, is_top_score_slot: false, selection: pick })])).toBe('Won the last hole');
  });
  it('goes when the player is on score outright, level with nobody', async () => {
    expect(await reasonAfterConfirm([cand('p1', { leaderboard_position: 1, selection: given }), cand('p2', { leaderboard_position: 2, leaderboard_rank: 2, is_top_score_slot: false, selection: pick })])).toBeNull();
  });
});
