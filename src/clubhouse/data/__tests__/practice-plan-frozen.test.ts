import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * RULES R12, R15 and R18 in the plan's reads (1 Dec 2026): a published plan's drills come from the version's own freeze (players,
 * print and Run read it), an old version without one falls back to the bank, and the coach's page gets the drift, the shortened
 * practice and the roster gaps. A stand-in for Supabase, not a database test; synthetic ids only.
 */
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const reads: string[] = [];
/** The app deployed before 20261201090000: the player function is missing (staging walkthrough, 2 Dec 2026). */
let playerFnMissing = false;

function from(table: string) {
  const filters: Record<string, unknown> = {};
  const ins: Record<string, unknown[]> = {};
  // A plain column list answers only those columns, as PostgREST does: a read that forgets one gets nothing for it.
  let cols: string[] | null = null;
  const pick = (r: Row): Row => (cols ? Object.fromEntries(cols.filter((c) => c in r).map((c) => [c, r[c]])) : r);
  const rows = () => (tables[table] ?? []).filter((r) => Object.entries(filters).every(([k, v]) => !(k in r) || r[k] === v) && Object.entries(ins).every(([k, vs]) => vs.includes(r[k]))).map(pick);
  const answer = <T,>(data: T) => {
    reads.push(table);
    return { data, error: null };
  };
  const chain = {
    select: (list?: string) => ((cols = list && /^[\w\s,]+$/.test(list) ? list.split(',').map((c) => c.trim()) : null), chain),
    eq: (k: string, v: unknown) => ((filters[k] = v), chain),
    in: (k: string, vs: unknown[]) => ((ins[k] = vs), chain),
    order: () => chain,
    limit: () => chain,
    maybeSingle: () => Promise.resolve(answer(rows()[0] ?? null)),
    then: (done: (r: { data: Row[] | null; error: null }) => unknown) => Promise.resolve(answer(rows())).then(done),
  };
  return chain;
}
function rpc(fn: string, args: { p_team_ids?: string[]; p_plan_id?: string }) {
  // A player reads the live version through the player function (#2710), never the versions table. Its body keeps the frozen
  // `drills` (the projection drops only why, coach_why, variants and lines), so the stand-in answers the live row as stored.
  if (fn === 'golf_practice_plan_player_view') {
    reads.push(`rpc:${fn}`);
    if (playerFnMissing) return Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    return Promise.resolve({ data: (tables.golf_practice_plan_versions ?? []).filter((v) => v.plan_id === args.p_plan_id && v.is_live), error: null });
  }
  const teams = args.p_team_ids ?? [];
  const ids = new Set((tables.golf_team_members ?? []).filter((m) => teams.includes(m.team_id as string)).map((m) => m.player_id));
  return Promise.resolve({ data: (tables.golf_players ?? []).filter((p) => ids.has(p.id)), error: null });
}
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ from, rpc }) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

import { loadCoachPlan, loadPlanDrift, loadPlanDrills, loadPlayerPractice } from '../practice-plan';
import { parseVersionBody } from '@/lib/coachhelm/v3/practice-plan/model';

const draft = {
  v: 2,
  focus: 'Lag',
  notes: 'Bring a towel.',
  place: 'Lakeside',
  arrivalBufferMin: 15,
  bring: [],
  players: ['p1'],
  groups: [],
  variants: {
    main: {
      blocks: [
        { id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Range', drill: { src: 'team', id: 'td-1' } },
        { id: 'c', kind: 'team', title: 'Chipping', len: 90, coach: null, note: '', place: 'Green', drill: { src: 'lib', id: 'ld-1' } },
      ],
    },
    rain: null,
  },
};
/** The version as golf_practice_plan_publish writes it: flat blocks, and the drills frozen as they were (the team drill only here). */
const frozenBody = (withDrills: boolean, eventEnd = '2026-11-05T21:00:00+00:00') => ({
  v: 2,
  focus: 'Lag',
  notes: 'Bring a towel.',
  place: 'Lakeside',
  arrivalBufferMin: 15,
  bring: [],
  players: ['p1'],
  groups: [],
  variant: 'main',
  blocks: draft.variants.main.blocks,
  eventEnd,
  ...(withDrills ? { drills: { 'team:td-1': { src: 'team', name: 'Ladder (as published)', area: 'putting', minutes: 15, setup: 'Five tees', goal: 'Make three in a row', scoring: [], levels: {}, diagram: 'auto' } } } : {}),
});

beforeEach(() => {
  reads.length = 0;
  playerFnMissing = false;
  for (const k of Object.keys(tables)) delete tables[k];
  Object.assign(tables, {
    golf_practice_plans: [{ id: 'plan-1', team_id: 't-1', event_id: 'ev-1', title: 'Thursday practice', step: 'review', body: draft, version: 3, status: 'published', published_version: 3, edited_after_publish: false, coach_why: {} }],
    golf_practice_plan_versions: [{ plan_id: 'plan-1', version: 3, is_live: true, title: 'Thursday practice', event_id: 'ev-1', published_at: '2026-11-04T17:30:00Z', published_by: null, body: frozenBody(true) }],
    golf_practice_plan_lines: [],
    golf_practice_plan_opens: [],
    golf_practice_plan_formats: [],
    // The practice now ends at 3:00 PM New York; it was published to end at 4:00 PM, and the plan runs to 4:00.
    golf_events: [{ id: 'ev-1', start_time: '2026-11-05T19:00:00Z', end_time: '2026-11-05T20:00:00Z', team_id: 't-1', location: 'Lakeside' }],
    golf_teams: [{ id: 't-1', name: 'Demo Golf', organization_id: 'o-1' }],
    golf_team_members: [
      { team_id: 't-1', status: 'active', player_id: 'p1' },
      { team_id: 't-1', status: 'active', player_id: 'p2' },
    ],
    golf_players: [
      { id: 'p1', user_id: null, first_name: 'Maya', last_name: 'Reed' },
      { id: 'p2', user_id: null, first_name: 'Ava', last_name: 'Ruiz' },
    ],
    golf_coaches: [{ organization_id: 'o-1', full_name: 'Coach Lin' }],
    // The bank since: the team drill's goal was edited after the publish.
    golf_team_drills: [{ id: 'td-1', name: 'Ladder', area: 'putting', minutes: 15, setup: 'Five tees', goal: 'Make five in a row', diagram: 'auto', scoring: [], levels: {}, archived_at: null }],
    golf_drills: [{ id: 'ld-1', title: 'Up and down', category: 'short_game', duration_min: 20, description: 'Nine balls' }],
  });
});

/** The published drill on a player's stop, with the rest of its card behind it (PRAC-C4). */
const LADDER = {
  name: 'Ladder (as published)',
  goal: 'Make three in a row',
  more: { line: 'Putting · 15 min', setup: 'Five tees', equipment: [], scoring: [], levels: null, diagram: 'rings', mediaUrl: null },
};

describe('the app deployed before the player function (20261201090000)', () => {
  it('the player still gets their plan, from the live version, instead of "Practice isn’t on yet"', async () => {
    playerFnMissing = true;
    const load = await loadPlayerPractice('plan-1', 'p1');
    if (load.status !== 'ready') throw new Error(load.status);
    expect(reads).toContain('golf_practice_plan_versions');
    expect(load.data.stops[0]!.drill).toEqual(LADDER);
  });
});

describe('R12: the player reads the drill as it was published', () => {
  it('a stop names the frozen drill, not the bank’s edit, and the notes for players come through', async () => {
    const load = await loadPlayerPractice('plan-1', 'p1');
    if (load.status !== 'ready') throw new Error(load.status);
    expect(reads).toContain('rpc:golf_practice_plan_player_view');
    expect(reads).not.toContain('golf_practice_plan_versions');
    expect(load.data.stops[0]!.drill).toEqual(LADDER);
    expect(load.data.stops[0]!.kind).toBe('team');
    expect(load.data.notes).toBe('Bring a towel.');
    expect(reads).not.toContain('golf_team_drills');
  });
});

describe('R12: print reads the freeze, and falls back for what it lacks', () => {
  it('a frozen drill prints as published; a drill the freeze lacks is read from the bank', async () => {
    const live = { body: parseVersionBody(frozenBody(true))!, drills: { 'team:td-1': { src: 'team' as const, name: 'Ladder (as published)', goal: 'Make three in a row' } } };
    const drills = await loadPlanDrills('plan-1', live);
    expect(drills.map((d) => d.name)).toEqual(['Ladder (as published)', 'Up and down']);
    expect(drills[0]!.goal).toBe('Make three in a row');
    expect(reads).not.toContain('golf_team_drills');
  });
  it('an old version with no freeze reads every drill as it is now', async () => {
    const drills = await loadPlanDrills('plan-1', { body: parseVersionBody(frozenBody(false))!, drills: null });
    expect(drills.map((d) => d.name)).toEqual(['Ladder', 'Up and down']);
    expect(drills[0]!.goal).toBe('Make five in a row');
  });
});

describe('the coach’s page: drift (R12), the shortened practice (R15) and the roster (R18)', () => {
  it('says the drill changed since publish, the plan now runs past the practice, and who isn’t in the plan', async () => {
    const load = await loadCoachPlan('plan-1');
    if (load.status !== 'ready' || !load.coach) throw new Error(load.status);
    const c = load.coach;
    expect(c.liveDrills?.['team:td-1']?.name).toBe('Ladder (as published)');
    expect(c.drift).toEqual([{ key: 'team:td-1', name: 'Ladder (as published)', why: 'changed' }]);
    expect(c.overrun?.over).toBe(60);
    expect(c.draftOver).toBe(60);
    expect(c.roster).toEqual({ out: [{ id: 'p2', name: 'Ava Ruiz' }], missing: 1, ungrouped: 0 });
    expect(c.status.publishedLine).toMatch(/^Published /);
  });
  it('an old version without a freeze claims no drift', async () => {
    tables.golf_practice_plan_versions![0]!.body = frozenBody(false);
    const load = await loadCoachPlan('plan-1');
    if (load.status !== 'ready' || !load.coach) throw new Error(load.status);
    expect(load.coach.liveDrills).toBeNull();
    expect(load.coach.drift).toEqual([]);
  });
  it('a practice published over time on purpose is not flagged again', async () => {
    tables.golf_practice_plan_versions![0]!.body = frozenBody(true, '2026-11-05T20:00:00+00:00');
    const load = await loadCoachPlan('plan-1');
    if (load.status !== 'ready' || !load.coach) throw new Error(load.status);
    expect(load.coach.overrun).toBeNull();
  });
  it('the builder hears about an archived drill too', async () => {
    tables.golf_team_drills![0]!.archived_at = '2026-11-20T00:00:00Z';
    tables.golf_team_drills![0]!.goal = 'Make three in a row';
    expect(await loadPlanDrift('plan-1')).toEqual([{ key: 'team:td-1', name: 'Ladder (as published)', why: 'archived' }]);
  });
});

/** Codex review (Dec 2026): two stations can share a place and note; each rotation stop shows the drill of the station it is at. */
describe('R12: a rotation through two stations with the same place and note', () => {
  const rotation = {
    ...frozenBody(false),
    players: ['p1', 'p2'],
    groups: [
      { id: 'gA', name: 'A', players: ['p1'], savedGroupId: null },
      { id: 'gB', name: 'B', players: ['p2'], savedGroupId: null },
    ],
    blocks: [
      {
        id: 'st',
        kind: 'stations',
        title: 'Putting',
        len: 30,
        coach: null,
        note: '',
        place: 'Lakeside',
        stations: [
          { id: 'st-1', place: 'Putting green', coach: null, drill: { src: 'team', id: 'td-1' }, note: '' },
          { id: 'st-2', place: 'Putting green', coach: null, drill: { src: 'team', id: 'td-2' }, note: '' },
        ],
        groupIds: ['gA', 'gB'],
        turnMin: 15,
        moveMin: 0,
        turns: 2,
        grid: null,
      },
    ],
    drills: {
      'team:td-1': { src: 'team', name: 'Ladder (as published)', goal: 'Make three in a row' },
      'team:td-2': { src: 'team', name: 'Gate (as published)', goal: 'Ten through the gate' },
    },
  };
  it.each([
    ['the player function', false],
    ['the fallback read', true],
  ])('group A’s second stop names the second station’s drill (%s)', async (_, missing) => {
    playerFnMissing = missing;
    tables.golf_practice_plan_versions![0]!.body = rotation;
    const load = await loadPlayerPractice('plan-1', 'p1');
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.stops.map((s) => s.place)).toEqual(['Putting green', 'Putting green']);
    expect(load.data.stops.map((s) => s.drill)).toEqual([
      { name: 'Ladder (as published)', goal: 'Make three in a row' },
      { name: 'Gate (as published)', goal: 'Ten through the gate' },
    ]);
    // PRAC-C15: each stop carries its block and drill, so a score is entered at the stop it belongs to.
    expect(load.data.stops.map((s) => [s.blockId, s.drillId])).toEqual([
      ['st', 'td-1'],
      ['st', 'td-2'],
    ]);
  });
});

/** Codex review (Dec 2026): the print's "as players have it" sheet never carries a title the coach changed without republishing. */
describe('R13: the live sheet’s title is the published one', () => {
  it('a title edited since publish is on the draft sheet only', async () => {
    tables.golf_practice_plans![0]!.title = 'Thursday practice (moved inside)';
    tables.golf_practice_plans![0]!.edited_after_publish = true;
    const load = await loadCoachPlan('plan-1');
    if (load.status !== 'ready' || !load.coach) throw new Error(load.status);
    expect(load.coach.livePlan?.title).toBe('Thursday practice');
    expect(load.plan.title).toBe('Thursday practice (moved inside)');
    expect(load.coach.status.title).toBe('Thursday practice (moved inside)');
  });
});

describe('PRAC-C23: the published copy a coach prints is whole', () => {
  const own = (lines: Record<string, string>) => ({ id: 'o', kind: 'own', title: 'Own work', len: 30, coach: null, note: '', place: 'Green', lines });
  const load = async () => {
    const read = await loadCoachPlan('plan-1');
    if (read.status !== 'ready') throw new Error(read.status);
    return read.coach!.livePlan!;
  };
  beforeEach(() => {
    // The version stores own work without its lines: they sit in golf_practice_plan_lines. The draft has moved on.
    const body = frozenBody(true);
    tables.golf_practice_plan_versions![0]!.body = { ...body, blocks: [...body.blocks, own({})] };
    tables.golf_practice_plans![0]!.body = { ...draft, variants: { main: { blocks: [...draft.variants.main.blocks, own({ p1: 'Bunkers (draft)' })] }, rain: null } };
    tables.golf_practice_plan_lines = [{ plan_id: 'plan-1', version: 3, player_id: 'p1', block_id: 'o', line: 'Wedges to 60' }];
  });

  it('carries each player’s own work as it went out', async () => {
    const sheet = JSON.stringify(await load());
    expect(sheet).toContain('Wedges to 60');
    expect(sheet).not.toContain('Bunkers (draft)');
  });

  it('names a drill as it was published, and one the freeze lacks as the bank has it', async () => {
    const sheet = JSON.stringify(await load());
    expect(sheet).toContain('Ladder (as published)');
    expect(sheet).toContain('Up and down');
  });

  it('a drill on the print page says where the plan runs it', async () => {
    const drills = await loadPlanDrills('plan-1', { body: parseVersionBody(frozenBody(true))!, drills: null });
    expect(drills.map((d) => d.where)).toEqual(['Warm-up', 'Chipping']);
  });
});

describe('the rain plan, on (PRAC-C12)', () => {
  const rain = { blocks: [{ id: 'r', kind: 'team', title: 'Indoor putting', len: 45, coach: null, note: '', place: 'Studio', drill: null }] };
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-11-05T12:00:00Z'), toFake: ['Date'] });
    Object.assign(tables.golf_practice_plans![0]!, { status: 'draft', published_version: null, active_variant: 'rain', body: { ...draft, variants: { main: draft.variants.main, rain } } });
  });
  afterEach(() => vi.useRealTimers());
  it('the coach’s page draws the rain stops, keeps the whole draft for saves, and offers the switch back', async () => {
    const r = await loadCoachPlan('plan-1');
    if (r.status !== 'ready') throw new Error(r.status);
    expect(JSON.stringify(r.plan)).toContain('Indoor putting');
    expect(JSON.stringify(r.plan)).not.toContain('Chipping');
    expect(r.coach).toMatchObject({ variant: 'rain', body: { variants: { main: { blocks: [{ id: 'w' }, { id: 'c' }] }, rain: { blocks: [{ id: 'r' }] } } } });
    expect(r.coach!.status.rain).toBe('rain');
  });
  it('a practice that is over offers no switch', async () => {
    vi.setSystemTime(new Date('2026-11-06T12:00:00Z'));
    const r = await loadCoachPlan('plan-1');
    if (r.status !== 'ready') throw new Error(r.status);
    expect(r.coach!.status.rain).toBeUndefined();
  });
});
