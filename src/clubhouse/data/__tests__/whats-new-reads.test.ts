import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * "This read is no longer open" on a row found this morning (known problem I-1). What's new lists every finding by its own id;
 * the page a row opens knows only the feed's finished list, where the three par rows are one card, a double is dropped, reads
 * that overlap are folded and a cleared read is out. `loadOpenReads` answers, for each finding, the card that carries it, for
 * the whole roster in a few queries. The joining, ranking and visibility rules here are the real ones; only the tables are fake.
 */
type Rec = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, queries: [] as string[], fail: new Set<string>(), log: vi.fn(), goals: new Map<string, unknown[]>(), exposed: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: db.log }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/best-effort-miss', () => ({ logBestEffortMiss: vi.fn(async () => {}) }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyPlayerAccess: vi.fn(async () => ({ allowed: true })) }));
vi.mock('@/lib/coachhelm/v3/effectiveness/event-ledger', () => ({ recordInsightExposure: db.exposed }));
vi.mock('@/lib/coachhelm/v3/goals/loader', () => ({ loadActiveGoals: vi.fn(async (id: string) => db.goals.get(id) ?? []) }));
vi.mock('@/lib/supabase/server', () => {
  const from = (table: string) => {
    db.queries.push(table);
    let rows = [...(db.tables[table] ?? [])];
    const answer = () => (db.fail.has(table) ? { data: null, error: { message: 'down' } } : { data: rows, error: null });
    const keep = (f: (r: Rec) => boolean) => {
      rows = rows.filter(f);
      return q;
    };
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => keep((r) => r[c] === v),
      neq: (c: string, v: unknown) => keep((r) => r[c] !== v),
      in: (c: string, v: unknown[]) => keep((r) => v.includes(r[c])),
      not: (c: string) => keep((r) => r[c] != null),
      is: (c: string) => keep((r) => r[c] == null),
      gte: (c: string, v: number) => keep((r) => Number(r[c]) >= v),
      or: () => keep((r) => r.engine_version === 'v3'),
      order: () => q,
      limit: () => q,
      range: (a: number, b: number) => {
        rows = rows.slice(a, b + 1);
        return q;
      },
      maybeSingle: async () => ({ ...answer(), data: rows[0] ?? null }),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(answer()).then(ok, no),
    };
    return q;
  };
  return { createClient: vi.fn(async () => ({ from, rpc: async () => ({ data: null, error: null }), auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) } })) };
});

import { getInsightsForCoach } from '@/app/golf/actions/insight-delivery';
import { isNote } from '../coachhelm-classify';
import { shapeReadsLifecycle } from '../coachhelm-engine-shape';
import { loadOpenReads } from '../whats-new-reads';

const row = (id: string, metric: string, over: Rec = {}, evidence: Rec = {}): Rec => ({
  id,
  player_id: 'p1',
  category: 'scoring',
  insight_type: 'gen',
  title: `Read ${id}`,
  content: null,
  signature: null,
  metadata: null,
  engine_version: 'v3',
  lifecycle_state: 'detected',
  status: 'active',
  priority: 'medium',
  acknowledged_at: null,
  resolved_at: null,
  created_at: '2026-12-29T10:00:00Z',
  updated_at: '2026-12-29T10:00:00Z',
  evidence: { metric, strokes_impact: 0.4, confidence: 0.8, your_value: 4.2, ...evidence },
  ...over,
});
const found = (...rows: Rec[]) => {
  db.tables.golf_coach_insights = rows;
};
const news = (...ids: string[]) => ids.map((insightId) => ({ playerId: 'p1', insightId }));

/** The ids the read page opens for a player, by its own steps (data/coachhelm-player.ts), with that player's goals. */
async function pageOpens(playerId: string): Promise<string[]> {
  const feed = await getInsightsForCoach('coach-1', { player_id: playerId, limit: 30, includeMore: true, drawnLater: async () => [] });
  return shapeReadsLifecycle(feed.filter((i) => i.player_id === playerId && !isNote(i)), { role: 'coach', first: '' }, new Date().toISOString()).kept.map((i) => i.id);
}

beforeEach(() => {
  db.tables = {};
  db.queries = [];
  db.fail.clear();
  db.goals.clear();
  db.log.mockReset();
  db.exposed.mockReset();
});

describe('loadOpenReads', () => {
  it('a read on the player’s list opens itself, and nothing is recorded as shown', async () => {
    found(row('a', 'putts_made'));
    expect(await loadOpenReads(news('a'))).toEqual({ a: 'a' });
    expect(db.exposed).not.toHaveBeenCalled();
  });

  it('par 3, par 4 and par 5 findings all open the one card that joins them', async () => {
    found(row('p4', 'scoring_par_4'), row('p3', 'scoring_par_3'), row('p5', 'scoring_par_5'));
    expect(await loadOpenReads(news('p3', 'p4', 'p5'))).toEqual({ p3: 'p3', p4: 'p3', p5: 'p3' });
  });

  it('a double opens the copy that stands', async () => {
    found(row('old', 'putts_made', { updated_at: '2026-12-01T10:00:00Z' }), row('fresh', 'putts_made'));
    expect(await loadOpenReads(news('old', 'fresh'))).toEqual({ old: 'fresh', fresh: 'fresh' });
  });

  it('a read folded into another opens the one that names it', async () => {
    found(row('lead', 'penalty_rate_per_round', {}, { strokes_impact: 1.5 }), row('folded', 'big_number_rate', { category: 'mental' }, { strokes_impact: 0.3 }));
    expect(await loadOpenReads(news('folded', 'lead'))).toEqual({ folded: 'lead', lead: 'lead' });
  });

  it('two joined reads a player’s goal could swap open neither: the row opens the player’s reads', async () => {
    found(row('lead', 'penalty_rate_per_round', {}, { strokes_impact: 0.5 }), row('folded', 'big_number_rate', { category: 'mental' }, { strokes_impact: 0.4 }), row('other', 'driving_left', { category: 'driving' }));
    expect(await loadOpenReads(news('folded', 'lead', 'other'))).toEqual({ other: 'other' });
  });

  it('a goal that could only tie the two still opens neither, as the page then takes the newer', async () => {
    found(row('lead', 'penalty_rate_per_round', { created_at: '2026-12-01T10:00:00Z' }, { strokes_impact: 0.8 }), row('folded', 'big_number_rate', { category: 'mental' }, { strokes_impact: 0.4 }));
    expect(await loadOpenReads(news('folded', 'lead'))).toEqual({});
  });

  it('two generators on one subject are lifted alike by any goal, so the higher one opens', async () => {
    found(row('a', 'scrambling_pct_sand', { insight_type: 'one' }, { strokes_impact: 0.5 }), row('b', 'scrambling_pct_sand', { insight_type: 'two' }, { strokes_impact: 0.4 }));
    expect(await loadOpenReads(news('a', 'b'))).toEqual({ a: 'a', b: 'a' });
  });

  it('of two urgent joined reads, one far ahead opens whatever the goals', async () => {
    found(row('lead', 'penalty_rate_per_round', { priority: 'urgent' }, { strokes_impact: 1.5 }), row('folded', 'big_number_rate', { category: 'mental', priority: 'urgent' }, { strokes_impact: 0.3 }));
    expect(await loadOpenReads(news('folded', 'lead'))).toEqual({ folded: 'lead', lead: 'lead' });
  });

  it('a read past the 30 the page keeps has no read to open', async () => {
    found(...Array.from({ length: 31 }, (_, i) => row(`r${i}`, `made_up_${i}`, { category: 'approach' }, { strokes_impact: i === 30 ? 0.1 : 1 })));
    const reads = await loadOpenReads(news('r0', 'r30'));
    expect(reads.r30).toBeUndefined();
  });

  it('a read behind a live focus area keeps its own card', async () => {
    found(row('lead', 'penalty_rate_per_round', {}, { strokes_impact: 1.5 }), row('pinned', 'big_number_rate', { category: 'mental' }, { strokes_impact: 0.3 }));
    db.tables.golf_player_focus_areas = [{ player_id: 'p1', status: 'active', from_insight_id: 'pinned' }];
    expect(await loadOpenReads(news('pinned', 'lead'))).toEqual({ pinned: 'pinned', lead: 'lead' });
  });

  it('a cleared read, a dismissed one and one that isn’t there have no read to open', async () => {
    const recheck = { outcome: 'cleared', recent_value: 80, recent_unit: 'putts', recent_n: 10, rounds_n: 3, benchmark: 70, old_value: 50, old_n: 12, computed_at: '2026-12-28T00:00:00Z' };
    found(row('cleared', 'putts_made', {}, { recheck }), row('dismissed', 'bunker_saves', { status: 'dismissed' }), row('other', 'driving_left', { category: 'driving' }));
    expect(await loadOpenReads(news('cleared', 'dismissed', 'gone', 'other'))).toEqual({ other: 'other' });
  });

  it('a card that only describes (the read page leaves it out) has no read to open', async () => {
    found(row('p3', 'scoring_par_3', {}, { feed_exempt: true }), row('p4', 'scoring_par_4', {}, { feed_exempt: true }));
    expect(await loadOpenReads(news('p3', 'p4'))).toEqual({});
  });

  it('never opens another player’s card', async () => {
    found(row('x', 'putts_made', { player_id: 'p2' }), row('y', 'putts_made', { player_id: 'p3' }));
    expect(await loadOpenReads([...news('x'), { playerId: 'p3', insightId: 'x' }])).toEqual({});
  });

  it('reads that failed open no read, and it is logged', async () => {
    found(row('a', 'putts_made'));
    db.fail.add('golf_coach_insights');
    expect(await loadOpenReads(news('a'))).toEqual({});
    expect(db.log).toHaveBeenCalled();
  });

  it('asks nothing when the week has no insights', async () => {
    expect(await loadOpenReads([])).toEqual({});
    expect(db.queries).toEqual([]);
  });
});

/** Made-up players, each with their own reads, team, coach and (for the read page) goals. */
const METRICS: Array<[string, string]> = [
  ['putts_made', 'putting'], ['three_putt_chain', 'putting'], ['putts_made_25_plus_ft_pct', 'putting'], ['penalty_rate_per_round', 'scoring'], ['big_number_rate', 'mental'],
  ['driver_sg_per_shot', 'driving'], ['sg_ott', 'driving'], ['scoring_par_3', 'scoring'], ['scoring_par_4', 'scoring'], ['scoring_par_5', 'scoring'], ['opening_hole_delta', 'mental'], ['opening_hole_delta', 'scoring'],
];
function roster(size: number, readsEach: number) {
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const players = Array.from({ length: size }, (_, i) => `pl-${i}`);
  db.tables.golf_coach_insights = players.flatMap((player_id, p) =>
    Array.from({ length: readsEach }, (_, i) => {
      const [metric, category] = i < METRICS.length * 1.5 ? METRICS[Math.floor(rnd() * METRICS.length)]! : [`made_up_${i}`, 'approach'];
      return row(`r-${p}-${i}`, metric, { player_id, category, insight_type: `gen-${Math.floor(rnd() * 2)}`, updated_at: `2026-12-${10 + Math.floor(rnd() * 19)}T10:00:00Z` }, { strokes_impact: Math.round(rnd() * 200) / 100, confidence: 0.5 + rnd() / 2 });
    }),
  );
  db.tables.golf_team_members = players.map((player_id) => ({ player_id, team_id: 't1', status: 'active', joined_at: '2026-08-01' }));
  // The team's head coach, with learned weights, so the ranking reads everything it can.
  db.tables.golf_team_coach_staff = [{ id: 's1', team_id: 't1', coach_id: 'coach-1', is_primary: true }];
  db.tables.golf_coaches = [{ id: 'coach-1', user_id: 'u1' }];
  db.tables.golf_coachhelm_coach_weights = [{ coach_id: 'coach-1', insight_type: 'gen-1', weight: 1.7, sample_n: 30, intent: 'general' }];
  for (const id of players) db.goals.set(id, METRICS.filter(() => rnd() < 0.25).map(([metric_id, category]) => ({ state: 'active', metric_id, category })));
  return db.tables.golf_coach_insights.map((r) => ({ playerId: r.player_id as string, insightId: r.id as string }));
}

describe('a full roster', () => {
  it('takes the same few queries for 1 player and for 40', async () => {
    const one = roster(1, 20);
    await loadOpenReads(one);
    const forOne = db.queries.length;
    db.queries = [];
    const all = roster(40, 20);
    expect(Object.keys(await loadOpenReads(all)).length).toBeGreaterThan(300);
    expect(db.queries.length).toBe(forOne);
    expect(db.queries.length).toBe(7);
    expect(db.queries.filter((t) => t === 'golf_coach_insights')).toHaveLength(1);
  });

  it('every read it names is one the read page opens for that player, whatever their goals', async () => {
    const all = roster(40, 40);
    const reads = await loadOpenReads(all);
    const opens = new Map<string, string[]>();
    for (const id of new Set(all.map((n) => n.playerId))) opens.set(id, await pageOpens(id));
    const dead = all.filter((n) => reads[n.insightId] && !opens.get(n.playerId)!.includes(reads[n.insightId]!));
    expect(dead).toEqual([]);
    // And it isn't safe by naming nothing: most of what the page lists is opened by its own row.
    const own = [...opens.values()].flat();
    expect(own.filter((id) => reads[id] === id).length / own.length).toBeGreaterThan(0.6);
  });
});
