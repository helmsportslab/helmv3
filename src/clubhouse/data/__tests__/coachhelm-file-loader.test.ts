import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldRoundInput } from '@/lib/coachhelm/v3/field-day/field';
import type { Goal } from '@/lib/coachhelm/v3/goals/types';

/**
 * Lenses W-LNS-1, W-LNS-4, W-LNS-5, W-LNS-9, W-LNS-10, S-FILE 31 and S-BOARD 6 to 8: the coach's own plan and track reach the coach's file only, through the
 * session client; the lens and the player's "Your week" carry neither, and neither carries a teammate's figure.
 */

const SECRET_NOTE = 'secret-coach-note';
const SECRET_TRACK = 'secret-track-title';
const SECRET_DISMISSED = 'secret-dismissed-title';
const TEAMMATE_SCORE = 11;

type Res = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Res>,
  calls: [] as Array<{ table: string; filters: Array<[string, string, unknown]> }>,
  // RPC answers by function name. A function with no answer is not in the database (PGRST202), as PostgREST says: the loaders
  // then read the tables as they did before the function (golf_round_tracked_holes, migration 20261216153200).
  rpcs: {} as Record<string, Res>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    rpc(name: string, args: unknown) {
      db.calls.push({ table: `rpc:${name}`, filters: [['args', name, args]] });
      return Promise.resolve(db.rpcs[name] ?? { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}` } });
    },
    from(table: string) {
      const call = { table, filters: [] as Array<[string, string, unknown]> };
      db.calls.push(call);
      const res = () => db.tables[table] ?? { data: [], error: null };
      const chain: Record<string, unknown> = {
        select: () => chain,
        order: () => chain,
        limit: () => chain,
        range: () => chain,
        eq: (c: string, v: unknown) => (call.filters.push(['eq', c, v]), chain),
        gte: (c: string, v: unknown) => (call.filters.push(['gte', c, v]), chain),
        in: (c: string, v: unknown) => (call.filters.push(['in', c, v]), chain),
        or: (expr: string) => (call.filters.push(['or', expr, null]), chain),
        not: () => chain,
        gt: () => chain,
        maybeSingle: async () => {
          const r = res();
          return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error };
        },
        then: (ok: (r: Res) => unknown) => Promise.resolve(res()).then(ok),
      };
      return chain;
    },
  })),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => {
    throw new Error('the file reads with the session client, never the admin client');
  },
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/read/flag', () => ({ isReadEnabled: () => true }));
const field = vi.hoisted(() => ({ rounds: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/field-day/loader', () => ({ loadTeamFieldRounds: field.rounds }));
vi.mock('@/lib/coachhelm/v3/effectiveness/attribution-read', () => ({ readAttributionForPlayer: vi.fn(async () => ({ ok: true, rows: [] })) }));
vi.mock('@/lib/coachhelm/focus-areas/practice-log-loader', () => ({ loadFocusAreaPracticeLogData: vi.fn(async () => ({})) }));
const goals = vi.hoisted(() => ({ active: vi.fn(), done: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/goals/loader', () => ({ loadActiveGoals: goals.active, loadRecentlyAchievedGoals: goals.done }));
vi.mock('../coachhelm', () => ({
  loadPlayerHelmGate: vi.fn(async () => ({ status: 'on' })),
  loadProposals: vi.fn(async () => ({ list: [], failed: false })),
  playerTeam: vi.fn(async () => ({ teamId: 'team-1' })),
  roundsProgress: vi.fn(async () => ({ floor: 4, counted: 1, days: 90 })),
  topInsights: vi.fn(async () => new Map()),
}));
const dive = vi.hoisted(() => ({ player: vi.fn(), coach: vi.fn() }));
vi.mock('../coachhelm-dive', () => ({ playerDiveCore: dive.player }));
vi.mock('../coachhelm-player', () => ({ coachDiveCore: dive.coach, loadCoachPlayerStanding: vi.fn(async () => ({ status: 'failed' })) }));
vi.mock('../coachhelm-standing', () => ({ loadPlayerStanding: vi.fn(async () => ({ status: 'failed' })), readStandingRows: vi.fn(async () => ({ ok: true, rows: [] })) }));
vi.mock('../season', async (orig) => ({ ...(await orig<typeof import('../season')>()), loadTeamZone: vi.fn(async () => 'America/New_York') }));

const corrections = vi.hoisted(() => ({ read: vi.fn(async (_db: unknown, _in: unknown) => null as Map<string, unknown> | null) }));
vi.mock('../coachhelm-corrections', () => ({ readCorrections: corrections.read }));

import { loadProposals, playerTeam, roundsProgress, topInsights } from '../coachhelm';
import { loadCoachPlayerStanding } from '../coachhelm-player';
import { loadPlayerStanding, readStandingRows } from '../coachhelm-standing';
import { coachCards, currentFocus, loadCoachPlayerFile, loadFileRoster, loadFileField, loadFileIntent, loadFilePlan, loadFileTrack, loadPlayerYourWeek, undoneTo } from '../coachhelm-file';
import { HELM_PLAYERS, penalties, slope } from '../../preview/fixtures-coachhelm';
import { readTextFor } from '../coachhelm-voice';
import type { ChDeepInsight } from '../coachhelm-dive-shape';
import type { ChCoachPlayerScope } from '../coachhelm-player';
import { sgPolicy } from '../stats-sg-mix';
import { V3_ENGINE_FILTER } from '@/lib/coachhelm/v3/insight-visibility';

// These tests pin figures and reads written for every stored strokes gained figure, so they run under `include`. The shipped policy
// (`exclude`, SC-07) and what it changes are pinned in src/clubhouse/data/__tests__/sg-mix.test.ts.
const SG_POLICY_SHIPPED = sgPolicy.estimated;
beforeEach(() => { sgPolicy.estimated = 'include'; });
afterEach(() => { sgPolicy.estimated = SG_POLICY_SHIPPED; });

const scope = { coachId: 'coach-1', teamId: 'team-1', playerId: 'p1', head: { first: 'Eli', name: 'Eli Stone' } } as unknown as ChCoachPlayerScope;
const ready = { status: 'ready', data: { list: [], cleared: [], rounds: 8 } };

const round = (player_id: string, score_to_par: number): FieldRoundInput => ({ round_id: `r-${player_id}`, player_id, team_id: 'team-1', date: '2026-10-05', course_id: 'c1', score_to_par, holes: 18 });
const FIELD_OF_FIVE = [round('p1', 2), round('mate-1', TEAMMATE_SCORE), round('mate-2', 4), round('mate-3', 6), round('mate-4', 8)];

beforeEach(() => {
  db.tables = {};
  db.calls = [];
  db.rpcs = {};
  field.rounds.mockReset();
  goals.active.mockReset().mockResolvedValue([]);
  goals.done.mockReset().mockResolvedValue([]);
  dive.player.mockReset().mockResolvedValue({ load: ready, raw: new Map() });
  dive.coach.mockReset().mockResolvedValue({ load: ready, raw: new Map(), lens: [] });
});

describe('loadFileIntent (W-LNS-9)', () => {
  it('no row is No plan set: null, never a made-up default', async () => {
    db.tables.golf_coach_player_intent = { data: null, error: null };
    await expect(loadFileIntent(scope)).resolves.toBeNull();
  });

  it('a failed read is undefined, so the card says so instead of No plan set', async () => {
    db.tables.golf_coach_player_intent = { data: null, error: { message: 'down' } };
    await expect(loadFileIntent(scope)).resolves.toBeUndefined();
  });

  it('reads this coach and this player only, and maps the row as written', async () => {
    db.tables.golf_coach_player_intent = { data: { narrative_goal: 'develop', alert_posture: 'quiet', highlight_categories: null, notes: SECRET_NOTE }, error: null };
    await expect(loadFileIntent(scope)).resolves.toEqual({ aim: 'develop', alerts: 'quiet', watching: [], note: SECRET_NOTE });
    expect(db.calls[0]?.filters).toEqual(
      expect.arrayContaining([
        ['eq', 'coach_id', 'coach-1'],
        ['eq', 'player_id', 'p1'],
      ]),
    );
  });
});

describe('loadFilePlan (W-LNS-1, W-LNS-5)', () => {
  const focus = { id: 'f1', title: 'Approach', status: 'active', created_at: '2026-10-01T12:00:00Z', started_at: '2026-10-02T12:00:00Z', updated_at: null, from_insight_id: 'ins-1', drill_ids: null };
  const goal = (over: Partial<Goal>) => ({ id: 'g', title: 'g', player_id: 'p1', team_id: 'team-1', creator_role: 'coach', shared_with_coach: false, baseline_value: 1, target_value: 2, snapshots: [], origin_insight_id: null, ...over }) as Goal;

  it('Shown reads the player feed only, at or after the focus was made', async () => {
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    db.tables.golf_insight_exposure = { data: [], error: null };
    db.tables.golf_coaches = { data: { full_name: 'Sam Reed' }, error: null };
    const plan = await loadFilePlan(scope, 'America/New_York');
    expect(plan?.coach).toBe('Coach Reed');
    const seen = db.calls.find((c) => c.table === 'golf_insight_exposure');
    expect(seen?.filters).toEqual(
      expect.arrayContaining([
        ['eq', 'insight_id', 'ins-1'],
        ['eq', 'surface', 'player_feed'],
        ['gte', 'shown_at', focus.created_at],
      ]),
    );
  });

  it('a private player goal never reaches the coach, even as the only goal', async () => {
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    goals.active.mockResolvedValue([goal({ title: 'private-goal', creator_role: 'player', shared_with_coach: false })]);
    const plan = await loadFilePlan(scope, 'America/New_York');
    expect(plan?.goal).toBeNull();
    expect(JSON.stringify(plan)).not.toContain('private-goal');
  });

  it('another team\'s goal never reaches this team\'s coach, even when a coach set it', async () => {
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    goals.active.mockResolvedValue([goal({ title: 'other-team-goal', team_id: 'team-2' }), goal({ title: 'other-team-shared', team_id: 'team-2', creator_role: 'player', shared_with_coach: true })]);
    const plan = await loadFilePlan(scope, 'America/New_York');
    expect(plan?.goal).toBeNull();
    expect(JSON.stringify(plan)).not.toContain('other-team');
  });

  it('a shared player goal and a coach goal do, and the goal made from this read wins', async () => {
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    goals.active.mockResolvedValue([goal({ title: 'shared', creator_role: 'player', shared_with_coach: true }), goal({ title: 'from-read', origin_insight_id: 'ins-1' })]);
    expect((await loadFilePlan(scope, 'America/New_York'))?.goal?.title).toBe('from-read');
  });

  it('a goal about something else is not drawn as this plan’s goal', async () => {
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    goals.active.mockResolvedValue([goal({ title: 'about-putting', origin_insight_id: 'ins-9' }), goal({ title: 'about-nothing' })]);
    expect((await loadFilePlan(scope, 'America/New_York'))?.goal).toBeNull();
  });

  it('a failed exposure read is a failed plan, never a false tick', async () => {
    db.tables.golf_player_focus_areas = { data: [{ ...focus, status: 'proposed' }], error: null };
    db.tables.golf_insight_exposure = { data: null, error: { message: 'down' } };
    await expect(loadFilePlan(scope, 'America/New_York')).resolves.toBeNull();
  });
});

describe('loadFileField (W-LNS-10)', () => {
  const at = { teamId: 'team-1', playerId: 'p1', lastRound: '2026-10-05' };

  it('no last round never calls the loader', async () => {
    await expect(loadFileField({ ...at, lastRound: null }, { role: 'coach', first: 'Eli' }, 'UTC')).resolves.toBeNull();
    expect(field.rounds).not.toHaveBeenCalled();
  });

  it('a coach gets the others as bare numbers; a player gets dots null', async () => {
    field.rounds.mockResolvedValue(FIELD_OF_FIVE);
    const coach = await loadFileField(at, { role: 'coach', first: 'Eli' }, 'UTC');
    expect(coach?.dots).toEqual([4, 6, 8, TEAMMATE_SCORE]);
    const player = await loadFileField(at, { role: 'player' }, 'UTC');
    expect(player?.dots).toBeNull();
  });

  it('a field under five gives a player nothing', async () => {
    field.rounds.mockResolvedValue(FIELD_OF_FIVE.slice(0, 4));
    await expect(loadFileField(at, { role: 'player' }, 'UTC')).resolves.toBeNull();
  });

  it('a failed read is undefined, so the card can say so', async () => {
    field.rounds.mockResolvedValue(null);
    await expect(loadFileField(at, { role: 'player' }, 'UTC')).resolves.toBeUndefined();
  });
});

describe('the coach file and its lens (W-LNS-4, S-FILE 31)', () => {
  function seedCoachOnly() {
    db.tables.golf_coach_player_intent = { data: { narrative_goal: 'develop', alert_posture: 'quiet', highlight_categories: [], notes: SECRET_NOTE }, error: null };
    db.tables.golf_player_focus_areas = { data: [{ id: 'f1', title: SECRET_TRACK, status: 'proposed', outcome_status: 'improved', created_at: '2026-10-01T12:00:00Z', started_at: null, from_insight_id: null, drill_ids: null, completed_at: null }], error: null };
    db.tables.golf_coach_insights = { data: [{ id: 'd1', title: SECRET_DISMISSED, lifecycle_state: 'detected' }], error: null };
    db.tables.golf_rounds = { data: [], error: null };
  }

  it('the coach cards hold the plan and track; the lens cards hold neither, nor the dismissed reads', async () => {
    seedCoachOnly();
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.intent?.note).toBe(SECRET_NOTE);
    expect(load.data.cards.dismissed?.[0]?.title).toBe(SECRET_DISMISSED);
    const lens = load.data.lens;
    expect(lens).not.toBeNull();
    expect(Object.keys(lens ?? {})).not.toContain('intent');
    expect(Object.keys(lens ?? {})).not.toContain('track');
    expect(lens?.dismissed).toEqual([]);
    expect(JSON.stringify(lens)).not.toContain(SECRET_NOTE);
    expect(JSON.stringify(lens)).not.toContain(SECRET_DISMISSED);
  });

  it('CH-C28 a dismissed read says who dismissed it last and when; a failed read leaves the line out', async () => {
    seedCoachOnly();
    db.tables.golf_insight_action = { data: [{ insight_id: 'd1', actor_id: 'u-2', created_at: '2026-12-02T15:00:00Z' }, { insight_id: 'd1', actor_id: 'u-1', created_at: '2026-11-01T15:00:00Z' }], error: null };
    db.tables.golf_coaches = { data: [{ user_id: 'u-1', full_name: 'Sam Hill' }, { user_id: 'u-2', full_name: 'Pat Reed' }], error: null };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error('not ready');
    expect(load.data.cards.dismissed?.[0]?.by).toBe('Coach Reed, Dec 2');
    db.tables.golf_insight_action = { data: null, error: { message: 'x' } };
    const again = await loadCoachPlayerFile({ scope });
    if (again.status !== 'ready') throw new Error('not ready');
    expect(again.data.cards.dismissed?.[0]).toMatchObject({ title: SECRET_DISMISSED, by: null });
  });

  it('Undo on a dismissed read puts it back on the list: a dismissal files it as archived, which is not a state to go back to', async () => {
    seedCoachOnly();
    db.tables.golf_coach_insights = { data: [{ id: 'd1', title: SECRET_DISMISSED, lifecycle_state: 'archived' }, { id: 'd2', title: 't', lifecycle_state: 'matured' }], error: null };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error('not ready');
    expect(load.data.cards.dismissed?.map((d) => d.lifecycle)).toEqual(['detected', 'matured']);
    expect((['addressed', 'resolved', 'archived', 'anything', null] as const).map(undoneTo)).toEqual(['addressed', 'resolved', 'detected', 'detected', 'detected']);
  });

  it('the coach’s own answer on a read reaches the coach’s cards and never the lens; a failed read of it leaves the read as it was', async () => {
    seedCoachOnly();
    const list = [{ base: { id: 'a', metric: 'm', strength: false, severity: 'high', kind: 'finding', engine: {} }, firmness: 'Solid read' }];
    dive.coach.mockResolvedValue({ load: { status: 'ready', data: { list, cleared: [], rounds: 8, lastRound: null } }, raw: new Map([['a', { evidence: { ladder: 'working' } }]]), lens: structuredClone(list) });
    corrections.read.mockClear();
    corrections.read.mockResolvedValueOnce(new Map([['a', { role: 'coach', latest: { kind: 'wrong_cause', reason: null }, laterRounds: null }]]));
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error('not ready');
    expect(corrections.read.mock.calls[0]?.[1]).toEqual({ role: 'coach', reads: [{ id: 'a', playerId: 'p1' }] });
    expect(load.data.cards.feat?.base.engine?.corrections).toMatchObject({ role: 'coach', latest: { kind: 'wrong_cause' } });
    // The player's copy of the same read is there, without the coach's word on it.
    expect(JSON.stringify(load.data.lens)).toContain('"id":"a"');
    expect(JSON.stringify(load.data.lens)).not.toContain('wrong_cause');
    const failed = await loadCoachPlayerFile({ scope });
    if (failed.status !== 'ready') throw new Error('not ready');
    expect(failed.data.cards.feat?.base.id).toBe('a');
    expect(failed.data.cards.feat?.base.engine?.corrections).toBeUndefined();
  });

  it('the Undo list reads v3 rows only: a v2 row the retired writer swept to dismissed is not a coach dismissal', async () => {
    seedCoachOnly();
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    const dismissedRead = db.calls.find((c) => c.table === 'golf_coach_insights' && c.filters.some(([op, col, v]) => op === 'eq' && col === 'status' && v === 'dismissed'));
    expect(dismissedRead).toBeDefined();
    expect(dismissedRead?.filters).toContainEqual(['eq', 'player_id', 'p1']);
    expect(dismissedRead?.filters).toContainEqual(['or', V3_ENGINE_FILTER, null]);
    expect(V3_ENGINE_FILTER).toBe('engine_version.eq.v3,signature.like.v3:%');
  });

  it('the lens has no last round in context, whatever the coach card has: the player’s own page can never draw it', async () => {
    seedCoachOnly();
    const rounds = FIELD_OF_FIVE;
    field.rounds.mockResolvedValue(rounds);
    db.tables.golf_rounds = { data: [{ round_date: '2026-10-05', total_score: 74, course_name: 'Hilltop' }], error: null };
    dive.coach.mockResolvedValue({ load: { status: 'ready', data: { list: [], cleared: [], rounds: 8, lastRound: '2026-10-05' } }, raw: new Map(), lens: [] });
    const load = await loadCoachPlayerFile({ scope: { ...scope, lastRound: '2026-10-05' } as unknown as ChCoachPlayerScope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.field?.dots).toEqual([4, 6, 8, TEAMMATE_SCORE]);
    expect(load.data.lens).not.toBeNull();
    expect(load.data.lens?.field).toBeNull();
  });

  it('a failed intent read is flagged, not drawn as empty', async () => {
    db.tables.golf_coach_player_intent = { data: null, error: { message: 'down' } };
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_coach_insights = { data: [], error: null };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.failed.intent).toBe(true);
    expect(load.data.cards.intent).toBeNull();
  });
});

describe('the player Your week (S-BOARD 6 to 8, W-LNS-15)', () => {
  it('never reads the coach-only tables, and its payload has no plan, track or dots', async () => {
    db.tables.golf_rounds = { data: [{ round_date: '2026-10-05', total_score: 74, course_name: 'Hilltop', total_penalties: 0 }], error: null };
    db.tables.golf_player_focus_areas = { data: [], error: null };
    field.rounds.mockResolvedValue(FIELD_OF_FIVE);
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    const tables = db.calls.map((c) => c.table);
    expect(tables).not.toContain('golf_coach_player_intent');
    expect(tables).not.toContain('golf_coach_insights');
    expect(Object.keys(load.data.cards)).not.toContain('intent');
    expect(Object.keys(load.data.cards)).not.toContain('track');
    expect(load.data.cards.field?.dots).toBeNull();
  });

  it('F-0013 its own reads start beside the feed, not after it: the standings and the rounds are in flight while the feed is still loading', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    vi.mocked(roundsProgress).mockClear();
    vi.mocked(readStandingRows).mockClear();
    let landed!: () => void;
    dive.player.mockImplementation(() => new Promise((resolve) => (landed = () => resolve({ load: ready, raw: new Map() }))));
    const pending = loadPlayerYourWeek({ playerId: 'p1' });
    // The gate answers first; then the feed is asked, and the reads that need only the player are sent with it.
    await vi.waitFor(() => expect(dive.player).toHaveBeenCalled());
    await vi.waitFor(() => expect(roundsProgress).toHaveBeenCalled());
    expect(readStandingRows).toHaveBeenCalledTimes(1);
    expect(db.calls.map((c) => c.table)).toContain('golf_rounds');
    // Nothing is drawn until the feed lands, and what the feed lands on is still the page.
    landed();
    const { load } = await pending;
    expect(load.status).toBe('ready');
  });

  it('F-0013 a feed that is not ready is that page, and the reads started beside it change nothing', async () => {
    dive.player.mockResolvedValue({ load: { status: 'failed' }, raw: new Map() });
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    expect(load).toEqual({ status: 'failed' });
  });

  it('asks Standing for no ladder, never an empty feed in its place: an empty feed beside visible reads is logged as a failed read (e1c5ca86)', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    vi.mocked(loadPlayerStanding).mockClear();
    await loadPlayerYourWeek({ playerId: 'p1' });
    expect(vi.mocked(loadPlayerStanding).mock.calls).toEqual([[{ playerId: 'p1', ladder: false }]]);
  });

  it('nor does the coach’s file, whose reads may all be notes (an empty list that did not fail)', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_coach_insights = { data: [], error: null };
    vi.mocked(loadCoachPlayerStanding).mockClear();
    await loadCoachPlayerFile({ scope });
    expect(vi.mocked(loadCoachPlayerStanding).mock.calls).toEqual([[{ scope, ladder: false }]]);
  });

  it('with no coach name to hand the plan says Your coach', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.plan?.coach).toBe('Your coach');
  });
});

describe('Where the strokes go reads the rounds, the one strokes-gained source', () => {
  // Rounds as `golf_rounds` holds them: hole by hole (the nines add up), with strokes gained.
  const sgRound = (player_id: string, i: number, sg: number) => ({
    id: `${player_id}-r${i}`,
    player_id,
    round_date: new Date(Date.now() - (i + 1) * 3 * 86_400_000).toISOString().slice(0, 10),
    round_type: 'tournament',
    status: 'completed',
    holes_played: 18,
    total_score: 74,
    score_to_par: 2,
    front_nine: 37,
    back_nine: 37,
    total_putts: 31,
    total_penalties: 0,
    course_name: 'Hilltop',
    strokes_gained_total: sg,
    strokes_gained_tee: sg / 4,
    strokes_gained_approach: sg / 4,
    strokes_gained_around_green: sg / 4,
    strokes_gained_putting: sg / 4,
  });
  const MATES = ['mate-1', 'mate-2', 'mate-3', 'mate-4'];
  const all = ['p1', ...MATES].flatMap((id, n) => Array.from({ length: 4 }, (_, i) => sgRound(id, i, id === 'p1' ? -2 : -4 - n)));

  it('a player’s own page asks for their own rounds only, and carries no team figure', async () => {
    // Even if the database handed back teammates’ rounds, none is asked for and none is drawn.
    db.tables.golf_rounds = { data: all.filter((r) => r.player_id === 'p1'), error: null };
    db.tables.golf_team_members = { data: MATES.map((player_id) => ({ player_id })), error: null };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(db.calls.some((c) => c.table === 'golf_team_members')).toBe(false);
    for (const c of db.calls.filter((x) => x.table === 'golf_rounds')) for (const [op, col, v] of c.filters) if (op === 'in' && col === 'player_id') expect(v).toEqual(['p1']);
    const sg = load.data.cards.sg;
    expect(sg?.rows.map((r) => r.figure)).toEqual(['−0.5', '−0.5', '−0.5', '−0.5']);
    expect(sg?.rows.every((r) => r.team == null)).toBe(true);
    expect(sg?.hasTeam).toBe(false);
    expect(sg?.source).toBe('Based on the last 4 rounds');
    expect(load.data.failed.sg).toBeUndefined();
    // No shot rows for these rounds: their strokes gained was estimated from the scorecard, and the card carries that.
    expect(sg?.mix).toEqual({ measured: 0, estimated: 4, estimatedCounted: true });
    // The shots asked about are the player's own rounds, never a teammate's.
    for (const c of db.calls.filter((x) => x.table === 'golf_shots')) for (const [op, col, v] of c.filters) if (op === 'in' && col === 'round_id') expect((v as string[]).every((id) => id.startsWith('p1-'))).toBe(true);
  });

  it('the card carries how many of the player’s rounds were shot-tracked, on the coach’s file and on the lens alike', async () => {
    db.tables.golf_rounds = { data: all, error: null };
    db.tables.golf_team_members = { data: MATES.map((player_id) => ({ player_id })), error: null };
    // Three of the player's four rounds have a usable shot on every hole (S3: a round needs 14 of 18 holes to count as shot-tracked).
    db.tables.golf_shots = {
      data: ['p1-r0', 'p1-r1', 'p1-r2'].flatMap((round_id) => Array.from({ length: 18 }, (_, i) => ({ round_id, hole_number: i + 1, distance_to_hole_after: 100, putt_made: null, result: null }))),
      error: null,
    };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.sg?.mix).toEqual({ measured: 3, estimated: 1, estimatedCounted: true });
    expect(load.data.lens?.sg?.mix).toEqual({ measured: 3, estimated: 1, estimatedCounted: true });
    // The figures themselves are untouched: every round still counts.
    expect(load.data.cards.sg?.rows[0]?.strokes).toBeCloseTo(-0.5, 9);
    delete db.tables.golf_shots;
  });

  it('with golf_round_tracked_holes in the database, the same mix comes from one call, asked of the player’s own rounds only', async () => {
    db.tables.golf_rounds = { data: all, error: null };
    db.tables.golf_team_members = { data: MATES.map((player_id) => ({ player_id })), error: null };
    // The function's answer for the same three rounds: every hole has a usable first shot. No golf_shots rows at all, so the
    // mix can only come from the function.
    db.rpcs.golf_round_tracked_holes = { data: ['p1-r0', 'p1-r1', 'p1-r2'].map((round_id) => ({ round_id, first: 18, any: 18 })), error: null };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.sg?.mix).toEqual({ measured: 3, estimated: 1, estimatedCounted: true });
    expect(load.data.lens?.sg?.mix).toEqual({ measured: 3, estimated: 1, estimatedCounted: true });
    expect(db.calls.some((c) => c.table === 'golf_shots')).toBe(false);
    const asked = db.calls.filter((c) => c.table === 'rpc:golf_round_tracked_holes').map((c) => (c.filters[0]![2] as { p_round_ids: string[] }).p_round_ids);
    expect(asked.length).toBeGreaterThan(0);
    for (const ids of asked) expect(ids.every((id) => id.startsWith('p1-'))).toBe(true);
  });

  it('a failed golf_round_tracked_holes call claims no mix, and the figures still draw', async () => {
    db.tables.golf_rounds = { data: all, error: null };
    db.rpcs.golf_round_tracked_holes = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.sg?.mix?.unknown).toBe(true);
    expect(load.data.cards.sg?.rows.map((r) => r.figure)).toEqual(['−0.5', '−0.5', '−0.5', '−0.5']);
    expect(db.calls.some((c) => c.table === 'golf_shots')).toBe(false);
  });

  it('a coach’s file reads the active roster for the team’s tick; the lens, the player’s page, has none', async () => {
    db.tables.golf_rounds = { data: all, error: null };
    db.tables.golf_team_members = { data: MATES.map((player_id) => ({ player_id })), error: null };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    const roster = db.calls.find((c) => c.table === 'golf_team_members');
    expect(roster?.filters).toEqual(expect.arrayContaining([['eq', 'team_id', 'team-1'], ['eq', 'status', 'active']]));
    const sg = load.data.cards.sg;
    expect(sg?.rows[0]?.strokes).toBeCloseTo(-0.5, 9);
    // The team’s tick is the roster’s rounds pooled (Team stats’ figure): (−2 −5 −6 −7 −8) / 5 a round, a quarter of it a leg.
    expect(sg?.rows[0]?.team).toBeCloseTo(-1.4, 9);
    expect(sg?.hasTeam).toBe(true);
    expect(load.data.lens?.sg?.rows.every((r) => r.team == null)).toBe(true);
    expect(load.data.lens?.sg?.rows.map((r) => r.strokes)).toEqual(sg?.rows.map((r) => r.strokes));
  });

  it('a failed rounds read is a failed card, never an empty one', async () => {
    db.tables.golf_rounds = { data: null, error: { message: 'down' } };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.sg).toBeNull();
    expect(load.data.failed.sg).toBe(true);
  });
});

// Prod audit 2026-11-15, PL-CH-03, PL-CH-04, N13P-16: no test round reaches a player's week, a failed read is said, and a focus nobody
// has touched since last season is not "your focus" now.
describe('Your week reads only real, current data', () => {
  const filtersOn = (table: string) => db.calls.filter((c) => c.table === table).map((c) => c.filters);

  it('penalties and the newest round day leave out test rounds', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: [], error: null };
    await loadPlayerYourWeek({ playerId: 'p1' });
    const rounds = filtersOn('golf_rounds');
    expect(rounds.length).toBeGreaterThanOrEqual(2);
    for (const f of rounds) expect(f).toContainEqual(['eq', 'is_test', false]);
  });

  it('the focus read is this season’s: made, started or changed since 1 August in the team’s zone', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: [], error: null };
    await loadPlayerYourWeek({ playerId: 'p1' });
    const [focus] = filtersOn('golf_player_focus_areas');
    const or = (focus ?? []).find(([kind]) => kind === 'or');
    expect(or?.[1]).toMatch(/^created_at\.gte\.\d{4}-08-01,updated_at\.gte\.\d{4}-08-01,started_at\.gte\.\d{4}-08-01$/);
  });

  it('EAR-C44: the plan names the coach who made it, not the coach of whichever proposal comes first', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: [{ id: 'f1', coach_id: 'coach-2', title: 'Lag putting', status: 'active', created_at: '2026-10-01T12:00:00Z', started_at: '2026-10-02T12:00:00Z', updated_at: null, from_insight_id: null }], error: null };
    db.tables.golf_coaches = { data: { full_name: 'Dana Whitlock' }, error: null };
    vi.mocked(loadProposals).mockResolvedValueOnce({ list: [{ id: 'f9', title: 'Tee shots', from: null, coachUserId: 'u1', coachName: 'Coach Reed' }], error: false });
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.cards.plan?.coach).toBe('Coach Whitlock');
    expect(db.calls.filter((c) => c.table === 'golf_coaches').map((c) => c.filters)).toContainEqual([['eq', 'id', 'coach-2']]);
  });

  it('a failed focus read is flagged for the plan card, not drawn as no focus', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: null, error: { message: 'down' } };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.failed.plan).toBe(true);
  });

  it('a failed newest-day read is the field failing, not "no round"', async () => {
    db.tables.golf_rounds = { data: null, error: { message: 'down' } };
    db.tables.golf_player_focus_areas = { data: [], error: null };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.failed.field).toBe(true);
  });
});

describe('audit sweep 2026-12-02: a failed read is not an empty answer', () => {
  it('a player whose team could not be read gets proposals that say they did not load, not "none"', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: [], error: null };
    vi.mocked(loadProposals).mockClear();
    vi.mocked(playerTeam).mockResolvedValueOnce({ teamId: null, tour: null, error: true, tourError: false } as never);
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.proposals).toEqual({ list: [], error: true });
    expect(loadProposals).not.toHaveBeenCalled();
  });

  it('the file rail marks a row whose top read did not load, and leaves rows alone when it did (S8)', async () => {
    db.tables.golf_team_members = { data: [{ player_id: 'p1', player: { id: 'p1', first_name: 'Eli', last_name: 'Stone', graduation_year: 2028 } }], error: null };
    vi.mocked(topInsights).mockImplementationOnce(async (_ids: string[], opts?: { onFail?: () => void }) => {
      opts?.onFail?.();
      return new Map();
    });
    expect((await loadFileRoster(scope))?.[0]?.readFailed).toBe(true);
    expect((await loadFileRoster(scope))?.[0]?.readFailed).toBeUndefined();
  });

  it('a dismissed-reads read that failed is said, not an empty Undo list (S8)', async () => {
    db.tables.golf_coach_player_intent = { data: null, error: null };
    db.tables.golf_player_focus_areas = { data: [], error: null };
    db.tables.golf_coach_insights = { data: null, error: { message: 'down' } };
    db.tables.golf_rounds = { data: [], error: null };
    const load = await loadCoachPlayerFile({ scope });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.failed.dismissed).toBe(true);
    expect(load.data.cards.dismissed).toEqual([]);
  });

  it('the file rail keeps a member whose player row could not be read, under a neutral name', async () => {
    db.tables.golf_team_members = {
      data: [
        { player_id: 'p1', player: { id: 'p1', first_name: 'Eli', last_name: 'Stone', graduation_year: 2028 } },
        { player_id: 'p2', player: null },
      ],
      error: null,
    };
    const rail = await loadFileRoster(scope);
    expect(rail?.map((r) => r.id).sort()).toEqual(['p1', 'p2']);
    expect(rail?.find((r) => r.id === 'p2')).toMatchObject({ name: 'Player', first: 'Player' });
  });
});

describe('CH-C25 the track record holds every coach’s focuses', () => {
  const focus = (id: string, coach_id: string, outcome_status: string, team_id: string | null = 'team-1') => ({ id, title: id, coach_id, team_id, outcome_status, completed_at: null, from_insight_id: null, created_at: '2026-10-01T12:00:00Z' });

  it('asks for the player’s focuses whoever set them, and names who did', async () => {
    db.tables.golf_player_focus_areas = { data: [focus('a', 'coach-1', 'improved'), focus('b', 'coach-2', 'worsened')], error: null };
    db.tables.golf_coaches = { data: [{ id: 'coach-1', full_name: 'Sam Reed' }, { id: 'coach-2', full_name: 'Lee Vale' }], error: null };
    const track = await loadFileTrack(scope, 'UTC');
    const read = db.calls.find((c) => c.table === 'golf_player_focus_areas');
    expect(read?.filters.map(([, col]) => col)).not.toContain('coach_id');
    expect(read?.filters).toContainEqual(['eq', 'player_id', 'p1']);
    expect(track).toMatchObject({ improved: 1, worse: 1 });
    expect(track?.rows.map((r) => r.meta)).toEqual(['Coach Reed', 'Coach Vale']);
  });

  it('a focus from another team the player was on never reaches this team’s coach, whoever set it', async () => {
    db.tables.golf_player_focus_areas = { data: [focus('ours', 'coach-2', 'improved'), focus('other-team', 'coach-9', 'worsened', 'team-2'), focus('my-other-team', 'coach-1', 'worsened', 'team-2')], error: null };
    db.tables.golf_coaches = { data: [{ id: 'coach-2', full_name: 'Lee Vale' }], error: null };
    const track = await loadFileTrack(scope, 'UTC');
    expect(track).toMatchObject({ assigned: 1, improved: 1, worse: 0 });
    expect(JSON.stringify(track)).not.toContain('other-team');
    expect(db.calls.find((c) => c.table === 'golf_coaches')?.filters).toContainEqual(['in', 'id', ['coach-2']]);
  });

  it('an older focus with no team is kept when this coach set it, and left out when another did', async () => {
    db.tables.golf_player_focus_areas = { data: [focus('mine', 'coach-1', 'improved', null), focus('someone-elses', 'coach-9', 'worsened', null)], error: null };
    db.tables.golf_coaches = { data: [], error: null };
    const track = await loadFileTrack(scope, 'UTC');
    expect(track).toMatchObject({ assigned: 1, improved: 1, worse: 0 });
    expect(track?.rows.map((r) => r.id)).toEqual(['mine']);
  });

  it('a failed name read leaves the names out and keeps the outcomes', async () => {
    db.tables.golf_player_focus_areas = { data: [focus('a', 'coach-1', 'improved')], error: null };
    db.tables.golf_coaches = { data: null, error: { message: 'down' } };
    const track = await loadFileTrack(scope, 'UTC');
    expect(track).toMatchObject({ assigned: 1, improved: 1 });
    expect(track?.rows[0]?.meta).toBe('');
  });
});

describe('CH-C26 the file rail holds a read back as the board does', () => {
  const eli = HELM_PLAYERS.eli.id;
  const rated = (i: ReturnType<typeof slope>, ladder: string) => ({ ...i, evidence: { ...i.evidence, ladder } }) as ReturnType<typeof slope>;
  const roster = async (list: Array<ReturnType<typeof slope>>) => {
    let counted: readonly string[] = [];
    db.tables.golf_team_members = { data: [{ player_id: eli, player: { id: eli, first_name: 'Eli', last_name: 'Stone', graduation_year: 2028 } }], error: null };
    vi.mocked(topInsights).mockImplementationOnce(async (_ids: string[], opts?: { drawnLater?: (shown: Map<string, never[]>) => Promise<readonly string[]> }) => {
      const shown = new Map([[eli, list]]);
      counted = (await opts?.drawnLater?.(shown as never)) ?? [];
      return shown as never;
    });
    return { row: (await loadFileRoster(scope))?.[0], counted };
  };

  it('a player whose only read isn’t firm says so, and nothing counts as shown', async () => {
    const { row, counted } = await roster([rated(slope(eli), 'not_enough_yet')]);
    expect(row?.line).toMatch(/^Nothing firm yet/);
    expect(row?.line).not.toContain(slope(eli).title);
    expect(counted).toEqual([]);
  });

  it('a top read that isn’t firm gives way to the next firm one, the only one counted', async () => {
    const firm = penalties(eli);
    const { row, counted } = await roster([rated(slope(eli), 'not_enough_yet'), firm]);
    expect(row?.line).toBe(readTextFor(firm, true).title);
    expect(counted).toEqual([firm.id]);
  });
});

describe('CH-C35 the file’s lead read follows the board’s rule', () => {
  const read = (id: string, over: object = {}) => ({ base: { id, metric: null, strength: false, severity: 'high', kind: 'leak', ...over }, firmness: 'Solid read' }) as unknown as ChDeepInsight;
  const rows = (ladders: Record<string, string | undefined>) => new Map(Object.entries(ladders).map(([id, ladder]) => [id, { evidence: ladder ? { ladder } : {} }]));

  it('a read never rated does not lead, and does not call itself solid', () => {
    const cards = coachCards([read('a')], rows({ a: undefined }), [], []);
    expect(cards.feat).toBeNull();
    expect(cards.reads.map((r) => r.firmness)).toEqual(['Not firm yet']);
  });

  it('a firm read leads in its place, and keeps its own word', () => {
    const cards = coachCards([read('a'), read('b')], rows({ a: undefined, b: 'working' }), [], []);
    expect(cards.feat?.base.id).toBe('b');
    expect(cards.reads.map((r) => r.firmness)).toEqual(['Not firm yet', 'Solid read']);
  });
});

describe('CH-C36 the player’s own plan shows what the coach’s file shows', () => {
  const focus = { id: 'f1', title: 'Approach', status: 'active', created_at: '2026-10-01T12:00:00Z', started_at: '2026-10-02T12:00:00Z', updated_at: null, from_insight_id: 'ins-1', drill_ids: ['dr-1'] };
  const goal = { id: 'g', title: 'Approach under 30 ft', player_id: 'p1', team_id: 'team-1', creator_role: 'coach', shared_with_coach: false, baseline_value: 38, target_value: 30, snapshots: [], origin_insight_id: 'ins-1' } as unknown as Goal;

  it('a focus with a target, a drill and a session shows all three, and no coach-only note', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    db.tables.golf_insight_exposure = { data: [{ shown_at: '2026-10-01T18:00:00Z' }], error: null };
    db.tables.golf_coach_player_intent = { data: { narrative_goal: 'develop', notes: SECRET_NOTE }, error: null };
    goals.active.mockResolvedValue([goal]);
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    const mine = load.data.cards.plan;
    const theirs = await loadFilePlan(scope, 'America/New_York');
    expect(mine?.goal?.title).toBe('Approach under 30 ft');
    expect(mine?.goal).toEqual(theirs?.goal);
    expect(mine?.practice).toEqual(theirs?.practice);
    expect(mine?.stage).toEqual(theirs?.stage);
    expect(load.data.failed.plan).toBeUndefined();
    expect(JSON.stringify(load.data)).not.toContain(SECRET_NOTE);
  });

  it('a failed read behind the plan is a failed plan, never a false tick', async () => {
    db.tables.golf_rounds = { data: [], error: null };
    db.tables.golf_player_focus_areas = { data: [focus], error: null };
    db.tables.golf_insight_exposure = { data: null, error: { message: 'down' } };
    const { load } = await loadPlayerYourWeek({ playerId: 'p1' });
    if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
    expect(load.data.failed.plan).toBe(true);
    expect(load.data.cards.plan).toBeNull();
  });
});

describe('currentFocus (CH-C47)', () => {
  const rows = (...s: string[]) => s.map((status, i) => ({ id: i, status }));
  it('an accepted focus stands when a newer one is declined or only proposed', () => {
    expect(currentFocus(rows('declined', 'active'))?.id).toBe(1);
    expect(currentFocus(rows('proposed', 'declined', 'in_progress'))?.id).toBe(2);
  });
  it('then the newest waiting on an answer, then the newest of any', () => {
    expect(currentFocus(rows('declined', 'proposed', 'proposed'))?.id).toBe(1);
    expect(currentFocus(rows('declined', 'declined'))?.id).toBe(0);
    expect(currentFocus([])).toBeNull();
  });
});
