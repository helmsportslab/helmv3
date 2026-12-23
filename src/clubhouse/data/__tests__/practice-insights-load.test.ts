import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Practice insights' loader: which practices count, where an area comes from, and that a read which fails is said, never drawn as
 * zero minutes. A stand-in for Supabase, not a database test. Synthetic ids only.
 */
type Row = Record<string, unknown>;
type Failure = { code?: string; message: string };
const tables: Record<string, Row[]> = {};
const failing: Record<string, Failure> = {};
const reads: Array<{ table: string; ins: Record<string, unknown[]> }> = [];
const roster = vi.hoisted(() => ({ value: { roster: [{ id: 'p1', name: 'Ada Park' }, { id: 'p2', name: 'Ben Ortiz' }], failed: false } as { roster: Array<{ id: string; name: string }>; failed: boolean } }));
const rounds = vi.hoisted(() => ({ value: { rounds: [] as unknown[], error: false } }));
/** What the strokes gained policy's measured-rounds read said (`sgPolicyAtSource`'s `early`); null under `include`. */
const sgEarly = vi.hoisted(() => ({ value: null as { measured: Set<string>; dropped: Set<string>; error: boolean } | null }));

function from(table: string) {
  const filters: Record<string, unknown> = {};
  const ins: Record<string, unknown[]> = {};
  const rows = () => (tables[table] ?? []).filter((r) => Object.entries(filters).every(([k, v]) => !(k in r) || r[k] === v) && Object.entries(ins).every(([k, vs]) => vs.includes(r[k])));
  const answer = <T,>(data: T) => {
    reads.push({ table, ins: { ...ins } });
    return failing[table] ? { data: null, error: failing[table] } : { data, error: null };
  };
  const chain = {
    select: () => chain,
    eq: (k: string, v: unknown) => ((filters[k] = v), chain),
    in: (k: string, vs: unknown[]) => ((ins[k] = vs), chain),
    gte: () => chain,
    lt: () => chain,
    order: () => chain,
    range: () => chain,
    limit: () => chain,
    maybeSingle: () => Promise.resolve(answer(rows()[0] ?? null)),
    then: (done: (r: { data: Row[] | null; error: Failure | null }) => unknown) => Promise.resolve(answer(rows())).then(done),
  };
  return chain;
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc: async () => ({ data: [], error: null }) }) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ loadActiveRosterResult: async () => roster.value }));
vi.mock('../season', async (orig) => ({ ...(await orig<typeof import('../season')>()), loadTeamZone: async () => 'America/New_York', loadSeasonRounds: async () => rounds.value }));
vi.mock('../stats-common', async (orig) => ({ ...(await orig<typeof import('../stats-common')>()), sgPolicyAtSource: async (_sb: unknown, r: unknown[]) => ({ rounds: r, early: sgEarly.value }) }));

import { loadPracticeInsights, sgOver } from '../practice-insights';

const NOW = new Date('2026-11-26T21:00:00Z');
const TIMEOUT: Failure = { code: '57014', message: 'canceling statement due to statement timeout' };
const flat = (blocks: Row[], drills: Row = {}) => ({ v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: ['p1', 'p2'], groups: [], variant: 'main', blocks, drills });
const block = (id: string, len: number, drill: Row | null) => ({ id, kind: 'team', title: 'Block', len, coach: null, note: '', place: '', drill });

beforeEach(() => {
  reads.length = 0;
  for (const k of Object.keys(tables)) delete tables[k];
  for (const k of Object.keys(failing)) delete failing[k];
  roster.value = { roster: [{ id: 'p1', name: 'Ada Park' }, { id: 'p2', name: 'Ben Ortiz' }], failed: false };
  rounds.value = { rounds: [], error: false };
  sgEarly.value = null;
  Object.assign(tables, {
    golf_teams: [{ id: 't1', name: 'Demo University' }],
    golf_events: [
      { id: 'ev-1', team_id: 't1', start_time: '2026-11-24T20:00:00Z', end_time: '2026-11-24T22:00:00Z', all_day: false, status: 'scheduled', cancelled_at: null },
      // Called off: its plan is still live, but it is no practice.
      { id: 'ev-2', team_id: 't1', start_time: '2026-11-25T20:00:00Z', end_time: '2026-11-25T22:00:00Z', all_day: false, status: 'cancelled', cancelled_at: '2026-11-25T12:00:00Z' },
    ],
    golf_practice_plan_versions: [
      // The snapshot names the putting drill's area; the approach drill isn't in it, so the drill row is read.
      { plan_id: 'plan-1', version: 2, title: 'Tuesday', event_id: 'ev-1', team_id: 't1', is_live: true, kind: 'event', body: flat([block('a', 60, { src: 'team', id: 'd-putt' }), block('b', 30, { src: 'team', id: 'd-appr' }), block('c', 15, null)], { 'team:d-putt': { src: 'team', area: 'putting' } }) },
      { plan_id: 'plan-2', version: 1, title: 'Wednesday', event_id: 'ev-2', team_id: 't1', is_live: true, kind: 'event', body: flat([block('a', 90, null)]) },
    ],
    golf_team_drills: [{ id: 'd-appr', team_id: 't1', area: 'approach' }],
    golf_drills: [],
  });
});

describe('loadPracticeInsights', () => {
  it('reads live published versions of practices that were not cancelled, with each drill’s area', async () => {
    const load = await loadPracticeInsights('t1', NOW);
    expect(load.status).toBe('ready');
    if (load.status !== 'ready') return;
    expect(load.data.practices.map((p) => p.planId)).toEqual(['plan-1']);
    expect(load.data.practices[0]!.buckets).toEqual({ putting: 60, approach: 30, unassigned: 15 });
    expect(load.data.practices[0]).toMatchObject({ day: '2026-11-24', minutes: 105, start: '3:00 PM', end: '4:45 PM' });
    // Live, event versions of the team only; the drill read asks for the drill the snapshot lacked, and only it.
    const versions = reads.find((r) => r.table === 'golf_practice_plan_versions');
    expect(versions?.ins.event_id).toEqual(['ev-1']);
    expect(reads.find((r) => r.table === 'golf_team_drills')?.ins.id).toEqual(['d-appr']);
    expect(load.data.teamName).toBe('Demo University');
    expect(load.data.sg[4].team).toEqual({ status: 'none' });
  });

  // PRAC-3 (owner, 3 Dec 2026): the Hours tab reads the team's own limits, Calendar's, never a flat 20 hours.
  it('reads the team’s hour limits as Calendar does: saved, else the division on Settings, else the default, and says when unread', async () => {
    tables.golf_team_hours_settings = [{ team_id: 't1', division: 'd2', autonomy: false, week_starts_on: 1, fall_from: null, fall_to: null, spring_from: null, spring_to: null, custom_day_hours: null, custom_week_hours: null, custom_days_off: 1, untimed_hours: null }];
    const saved = await loadPracticeInsights('t1', NOW);
    expect(saved.status === 'ready' && saved.data.limits).toMatchObject({ from: 'saved', failed: false, settings: { division: 'd2' } });
    delete tables.golf_team_hours_settings;
    const none = await loadPracticeInsights('t1', NOW);
    expect(none.status === 'ready' && none.data.limits).toMatchObject({ from: 'default', failed: false, settings: { division: 'd1' } });
    failing.golf_team_hours_settings = TIMEOUT;
    const unread = await loadPracticeInsights('t1', NOW);
    // The week still draws: the defaults stand in, and the page says the saved limits didn't load.
    expect(unread.status === 'ready' && unread.data.limits).toMatchObject({ from: 'default', failed: true });
  });

  it('a failed practices read is the page’s failure, never an empty window', async () => {
    failing.golf_events = TIMEOUT;
    expect(await loadPracticeInsights('t1', NOW)).toEqual({ status: 'failed' });
  });

  it('a failed plans read is the page’s failure', async () => {
    failing.golf_practice_plan_versions = TIMEOUT;
    expect(await loadPracticeInsights('t1', NOW)).toEqual({ status: 'failed' });
  });

  it('a failed drill read is the page’s failure, never minutes moved to Unassigned', async () => {
    failing.golf_team_drills = TIMEOUT;
    expect(await loadPracticeInsights('t1', NOW)).toEqual({ status: 'failed' });
  });

  it('a failed roster read is the page’s failure', async () => {
    roster.value = { roster: [], failed: true };
    expect(await loadPracticeInsights('t1', NOW)).toEqual({ status: 'failed' });
  });

  it('practice tables that are not there yet read as Practice not on', async () => {
    failing.golf_practice_plan_versions = { code: '42P01', message: 'relation does not exist' };
    expect(await loadPracticeInsights('t1', NOW)).toEqual({ status: 'unavailable' });
  });

  it('rounds that fail to read leave the minutes and mark strokes gained as not loaded', async () => {
    rounds.value = { rounds: [], error: true };
    const load = await loadPracticeInsights('t1', NOW);
    expect(load.status).toBe('ready');
    if (load.status !== 'ready') return;
    expect(load.data.practices).toHaveLength(1);
    for (const w of [2, 4, 6] as const) {
      expect(load.data.sg[w].team).toEqual({ status: 'failed' });
    }
  });
});

describe('strokes gained beside the minutes (Team stats’ figure over a span of days)', () => {
  const round = (id: string, player: string, date: string, sg: number, putting: number, type = 'tournament') => ({
    id,
    player_id: player,
    course_name: 'Lakeside',
    tees_played: null,
    round_date: date,
    round_type: type,
    total_score: 72,
    score_to_par: 0,
    front_nine: 36,
    back_nine: 36,
    holes_played: 18,
    total_putts: 30,
    total_gir: 10,
    total_gir_possible: 18,
    total_fairways_hit: 8,
    total_fairways: 14,
    strokes_gained_total: sg,
    strokes_gained_tee: 0,
    strokes_gained_approach: 0,
    strokes_gained_around_green: 0,
    strokes_gained_putting: putting,
  });
  const span = { from: '2026-11-02', to: '2026-11-26', priorFrom: '2026-10-05', priorTo: '2026-11-01' };

  it('reads the window and its change on the weeks before', () => {
    const rs = [
      round('n1', 'p1', '2026-11-05', -1, 0.5),
      round('n2', 'p1', '2026-11-12', -1, 0.5),
      round('n3', 'p1', '2026-11-19', -1, 0.5),
      round('o1', 'p1', '2026-10-08', -2, -0.5),
      round('o2', 'p1', '2026-10-15', -2, -0.5),
      round('o3', 'p1', '2026-10-22', -2, -0.5),
    ];
    expect(sgOver(rs as never, ['p1'], span, '2026-08-01')).toMatchObject({ status: 'ready', rounds: 3, players: 1, level: { total: -1, putting: 0.5 }, change: { total: 1, putting: 1 } });
  });

  it('says no rounds, and too few rounds, apart; practice rounds never count', () => {
    expect(sgOver([] as never, ['p1'], span, '2026-08-01')).toEqual({ status: 'none' });
    const practiceOnly = [1, 2, 3].map((i) => round(`p${i}`, 'p1', `2026-11-1${i}`, 2, 1, 'practice'));
    expect(sgOver(practiceOnly as never, ['p1'], span, '2026-08-01')).toEqual({ status: 'none' });
    const two = [round('a', 'p1', '2026-11-05', -1, 0), round('b', 'p1', '2026-11-06', -1, 0)];
    expect(sgOver(two as never, ['p1'], span, '2026-08-01')).toEqual({ status: 'thin', rounds: 2 });
  });

  // Codex review (Dec 2026): under `exclude` a failed measured read hands back the rounds untouched (early.error) instead of
  // throwing, so the page read them as counted and drew a change worked out from scorecard estimates.
  it('a measured-rounds read that fails marks strokes gained as not loaded, and keeps the minutes', async () => {
    const rs = [round('n1', 'p1', '2026-11-19', -1, 0.5), round('n2', 'p1', '2026-11-20', -1, 0.5), round('n3', 'p1', '2026-11-21', -1, 0.5)];
    rounds.value = { rounds: rs, error: false };
    sgEarly.value = { measured: new Set(), dropped: new Set(), error: true };
    const load = await loadPracticeInsights('t1', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.practices).toHaveLength(1);
    for (const w of [2, 4, 6] as const) expect(load.data.sg[w].team).toEqual({ status: 'failed' });
    // The same rounds with the read answering are drawn.
    sgEarly.value = { measured: new Set(['n1', 'n2', 'n3']), dropped: new Set(), error: false };
    const read = await loadPracticeInsights('t1', NOW);
    if (read.status !== 'ready') throw new Error(read.status);
    expect(read.data.sg[2].team.status).toBe('ready');
  });

  it('with no figure in the weeks before, the change is left empty, not zero', () => {
    const rs = [round('n1', 'p1', '2026-11-05', -1, 0.5), round('n2', 'p1', '2026-11-12', -1, 0.5), round('n3', 'p1', '2026-11-19', -1, 0.5)];
    expect(sgOver(rs as never, ['p1'], span, '2026-08-01')).toMatchObject({ status: 'ready', change: { total: null, putting: null } });
  });
});
