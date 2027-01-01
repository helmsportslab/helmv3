import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What's new dated a matured insight by the row's last change, which the nightly job stamps on every row it touches, so
 * old notes read as this week's news. The engine now records the day (`metadata.matured_at`) and the feed goes by it.
 * And a name that didn't read used to become the start of the player's id.
 */
const mocks = vi.hoisted(() => ({
  answers: {} as Record<string, Array<{ data: unknown; error: unknown }>>,
  ors: [] as string[],
  logServerError: vi.fn(async (..._args: unknown[]) => {}),
}));

/** Any chain of filters, answered in the order each table is asked. */
function query(table: string) {
  const answer = mocks.answers[table]?.shift() ?? { data: [], error: null };
  const q: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok),
    or: (text: string) => (mocks.ors.push(text), q),
  };
  for (const m of ['select', 'eq', 'in', 'is', 'not', 'neq', 'gte', 'order', 'limit', 'maybeSingle', 'like', 'filter']) q[m] = () => q;
  return q;
}

vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn(async () => ({ coach: { id: 'coach-1', organization_id: 'org-1' } })) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: query })) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: mocks.logServerError }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: vi.fn(async () => ({ status: 'ready', teamId: 'team-1' })) }));

import { getWhatsNewForCoach } from '@/app/golf/actions/whats-new';

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const matured = (id: string, metadata: unknown) => ({ id, player_id: 'player-abcdef12', title: `Insight ${id}`, content: null, lifecycle_state: 'matured', resolved_at: null, updated_at: ago(0.3), metadata });

beforeEach(() => {
  mocks.ors.length = 0;
  mocks.logServerError.mockClear();
  mocks.answers = { golf_players: [{ data: [{ id: 'player-abcdef12', first_name: 'Test', last_name: 'Player' }], error: null }] };
});

describe('What’s new: when an insight matured', () => {
  it('lists it on the day the engine recorded, and leaves off one touched last night with no recorded day', async () => {
    const at = ago(2);
    mocks.answers.golf_coach_insights = [{ data: [matured('old', { observation_count: 4 }), matured('new', { matured_at: at }), matured('long-ago', { matured_at: ago(30) })], error: null }];
    const res = await getWhatsNewForCoach();
    expect(res.items!.map((i) => [i.type, i.insightId, i.occurredAt, i.playerName])).toEqual([['insight_matured', 'new', at, 'Test Player']]);
    expect(mocks.ors.join()).toContain('metadata->>matured_at.gte.');
    expect(mocks.ors.join()).not.toContain('updated_at');
  });

  it('a failed name read says "A player", names the failure and logs it', async () => {
    mocks.answers.golf_coach_insights = [{ data: [matured('new', { matured_at: ago(1) })], error: null }];
    mocks.answers.golf_players = [{ data: null, error: { message: 'timeout', code: '57014' } }];
    const res = await getWhatsNewForCoach();
    expect(res.items![0]!.playerName).toBe('A player');
    expect(res.failed).toEqual(['names']);
    expect(mocks.logServerError).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ action: 'getWhatsNewForCoach.names' }));
  });
});

describe('What’s new: focus areas', () => {
  const area = (id: string, over: Record<string, unknown>) => ({ id, player_id: 'player-abcdef12', title: `Area ${id}`, description: null, created_at: ago(1), completed_at: ago(1), status: 'active', outcome_status: null, ...over });

  it('leaves out one the player declined: it is not new work', async () => {
    mocks.answers.golf_player_focus_areas = [{ data: [area('kept', {}), area('no', { status: 'declined' })], error: null }];
    const res = await getWhatsNewForCoach();
    expect(res.items!.map((i) => i.focusAreaId)).toEqual(['kept']);
  });

  it('carries the outcome the coach recorded', async () => {
    mocks.answers.golf_player_focus_areas = [{ data: [], error: null }, { data: [area('worse', { status: 'completed', outcome_status: 'worsened' })], error: null }];
    const res = await getWhatsNewForCoach();
    expect(res.items!.map((i) => [i.type, i.outcome])).toEqual([['focus_area_completed', 'worsened']]);
  });
});

describe('What’s new: which insights still wait on someone', () => {
  const ev = { metric: 'putts_per_round', unit: 'count', your_value: 33, comparison_value: 30, comparison_source: 'tour_avg', strokes_impact: 1.2, strokes_impact_method: 'sg_baseline', sample_rounds: ['r1'] };
  const found = (id: string, over: Record<string, unknown> = {}) => ({ id, player_id: 'player-abcdef12', title: id, content: null, created_at: ago(1), lifecycle_state: 'detected', status: 'active', priority: 'high', category: 'putting', signature: 'v3:putts', evidence: ev, ...over });

  it('a finding is open; a strength, a note, a measured zero, and one resolved or acknowledged since are not', async () => {
    mocks.answers.golf_coach_insights = [
      { data: [], error: null },
      {
        data: [
          found('open'),
          found('strength', { priority: 'low', evidence: { ...ev, your_value: 27, polarity: 'lower_better' } }),
          found('note', { signature: 'v3:putt_bias:balanced' }),
          found('zero', { evidence: { ...ev, strokes_impact: 0.01 } }),
          found('resolved', { lifecycle_state: 'resolved' }),
          found('addressed', { lifecycle_state: 'addressed' }),
          found('acknowledged', { status: 'acknowledged' }),
          found('bare', { evidence: null }),
        ],
        error: null,
      },
    ];
    const res = await getWhatsNewForCoach();
    expect(res.items!.filter((i) => i.open).map((i) => i.insightId)).toEqual(['open']);
  });

  it('sends the estimate alone, never the rest of the evidence', async () => {
    mocks.answers.golf_coach_insights = [{ data: [], error: null }, { data: [found('open')], error: null }];
    const item = (await getWhatsNewForCoach()).items![0]!;
    expect(item.impact).toEqual({ strokes_impact: 1.2, strokes_impact_method: 'sg_baseline' });
    expect(JSON.stringify(item)).not.toContain('sample_rounds');
  });
});
