import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));

import type { CoachChatContext } from '../context';
import type { PlayerChatContext, ReadTool, ToolContext, ToolResult } from '../engine/tool';
import { toolsFor } from '../registry';
import { person, pgrst, type Tables } from './pgrst-double';

/** "What is already in this practice plan?": one saved plan, block by block, for a coach. Synthetic plan and players only. */

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const NOAH = '00000000-0000-4000-8000-000000000003';
const GONE = '00000000-0000-4000-8000-0000000000ff';
const PLAN = '00000000-0000-4000-8000-0000000000a1';
const OTHER_PLAN = '00000000-0000-4000-8000-0000000000a2';
const EVENT = '00000000-0000-4000-8000-0000000000e1';
const EMPTY_EVENT = '00000000-0000-4000-8000-0000000000e2';
const GATE = '00000000-0000-4000-8000-0000000000d1';
const LADDER = '00000000-0000-4000-8000-0000000000d2';
const coach: CoachChatContext = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: 'America/New_York', roster: [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz'), person(NOAH, 'Noah Kim')] };
const maya: PlayerChatContext = { ...coach, roster: [person(MAYA, 'Maya Ortiz')], player_id: MAYA };

const blocks = [
  { id: 'b1', kind: 'team', title: 'Warm-up', len: 15, coach: 'Coach Lin', note: 'Start short', place: 'Putting green', drill: { src: 'team', id: GATE } },
  { id: 'b2', kind: 'stations', title: 'Short game', len: 42, coach: null, note: '', groupIds: ['ga', 'gb'], turnMin: 20, moveMin: 2, turns: 2, grid: null, stations: [
    { id: 's1', place: 'Bunker', coach: null, drill: { src: 'lib', id: LADDER }, note: '' },
    { id: 's2', place: 'Chipping green', coach: 'Coach Lin', drill: null, note: 'One ball' },
  ] },
  { id: 'b3', kind: 'break', title: 'Water', len: 5, coach: null, note: '', place: '' },
  { id: 'b4', kind: 'course', title: 'On course', len: 45, coach: null, note: '', holeFrom: 1, holeTo: 3, format: 'best_ball', pairings: [{ teeMin: 0, players: [ELI, MAYA] }, { teeMin: 8, players: [NOAH] }], qualifierId: null },
  { id: 'b5', kind: 'own', title: 'Own work', len: 13, coach: null, note: '', place: 'Range', lines: { [ELI]: 'Twenty wedges' } },
];
const body = (over: object = {}) => ({ v: 2, focus: 'Short game under time', notes: 'Bring rain gear', place: 'Pine Hill', arrivalBufferMin: 10, bring: [{ item: 'Alignment sticks', qty: 4 }], players: [ELI, MAYA, NOAH], groups: [{ id: 'ga', name: 'Group A', players: [ELI, GONE], savedGroupId: null }, { id: 'gb', name: 'Group B', players: [MAYA, NOAH], savedGroupId: null }], variants: { main: { blocks }, rain: { blocks: [{ id: 'r1', kind: 'team', title: 'Indoor putting', len: 60, coach: null, note: '', place: 'Gym', drill: null }] } }, ...over });
const plan = (over: object = {}) => ({ id: PLAN, team_id: 'team-1', kind: 'event', for_player_id: null, due_on: null, event_id: EVENT, title: 'Tuesday short game', step: 'build', body: body(), version: 3, status: 'draft', published_version: null, edited_after_publish: false, publish_at: null, coach_why: {}, active_variant: 'main', updated_at: '2026-11-10T12:00:00Z', ...over });
const tables = (over: Tables = {}): Tables => ({
  golf_practice_plans: { rows: [plan(), plan({ id: OTHER_PLAN, team_id: 'team-2', event_id: null, title: 'Another team' })] },
  golf_events: { rows: [{ id: EVENT, team_id: 'team-1', title: 'Practice', start_time: '2026-11-17T20:00:00Z', end_time: '2026-11-17T22:00:00Z', status: 'scheduled', cancelled_at: null, all_day: false }, { id: EMPTY_EVENT, team_id: 'team-1', title: 'Thursday practice', start_time: '2026-11-19T20:00:00Z', end_time: null, status: 'scheduled', cancelled_at: null, all_day: false }] },
  golf_team_drills: { rows: [{ id: GATE, team_id: 'team-1', name: 'Gate drill' }] },
  golf_drills: { rows: [{ id: LADDER, title: 'Bunker ladder' }] },
  ...over,
});

type Read = ToolResult & { model_text: string };
async function run(input: object, opts: { tables?: Tables; open?: string; windows?: unknown[]; surface?: 'ask' | 'practice_helper' } = {}): Promise<{ out: Read; lines: string[]; db: ReturnType<typeof pgrst> }> {
  const db = pgrst(opts.tables ?? tables());
  Object.assign(db.sb as object, { rpc: vi.fn(async () => ({ data: opts.windows ?? [], error: null })) });
  const surface = opts.surface ?? 'practice_helper';
  const tool = toolsFor(surface, coach).find((t) => t.name === 'get_practice') as ReadTool<unknown>;
  const ctx: ToolContext = { sb: db.sb, who: coach, conversationId: 'conv-1', surface, loaders: {}, signal: new AbortController().signal, reads: new Map(), ...(opts.open ? { open: { plan_id: opts.open } } : {}) };
  const out = (await tool.run(ctx, tool.input.parse({ what: ['plan'], ...input }))) as Read;
  return { out, lines: out.model_text.split('\n').map((l) => l.trim()), db };
}

describe('get_practice, part plan: what is already in this plan', () => {
  it('title, when, state and minutes, then each block in order with its minutes, place, drill, stations and who it is for', async () => {
    const { out, lines } = await run({ plan_id: PLAN });
    expect(out.coverage).toBe('complete');
    expect(out.summary).toBe('Tuesday short game: 5 blocks, 120 minutes, a draft.');
    expect(lines).toContain('Tuesday, November 17, 3:00 pm to 5:00 pm, 120 minutes. The blocks add up to 120.');
    expect(lines).toContain('A draft: players have not been sent it.');
    expect(lines).toContain('Focus: Short game under time');
    expect(lines).toContain('Place: Pine Hill. Players arrive 10 minutes before. Bring: 4 Alignment sticks.');
    expect(lines).toContain('Groups: Group A: Eli Brandt and 1 who is no longer on the roster; Group B: Maya Ortiz, Noah Kim.');
    expect(lines).toContain(`1. 3:00 pm, 15 minutes: Warm-up, whole team, at Putting green. Drill: Gate drill [ref team:${GATE}]. Coach: Coach Lin. Note: Start short`);
    expect(lines).toContain('2. 3:15 pm, 42 minutes: Short game, 2 stations, 2 turns of 20 minutes with 2 minutes to move. Groups: Group A, Group B.');
    expect(lines).toContain(`Station 1, Bunker: Bunker ladder [ref lib:${LADDER}]. Turn by turn: Group A, Group B.`);
    expect(lines).toContain('Station 2, Chipping green: no drill set. Turn by turn: Group B, Group A. Coach: Coach Lin. Note: One ball');
    expect(lines).toContain('3. 3:57 pm, 5 minutes: Water, a break, whole team.');
    expect(lines).toContain('4. 4:02 pm, 45 minutes: On course, holes 1 to 3, best ball. Pairings: Eli Brandt and Maya Ortiz at the start; Noah Kim 8 minutes later.');
    expect(lines).toContain('5. 4:47 pm, 13 minutes: Own work, each player on their own, at Range. Eli Brandt: Twenty wedges. Nothing written for Maya Ortiz, Noah Kim.');
    expect(lines).toContain('A rain plan is saved beside it, 60 minutes: Indoor putting (60).');
    expect(out.detail).toMatchObject({ kind: 'practice_plan', plan_id: PLAN, event_id: EVENT, href: `/golf/dashboard/practice/plan/${PLAN}`, status: 'draft', total_minutes: 120, blocks: expect.arrayContaining([expect.objectContaining({ n: 1, minutes: 15, title: 'Warm-up', drill: 'Gate drill' })]) });
    expect((out.detail as { blocks: unknown[] }).blocks).toHaveLength(5);
  });

  it('the practice\u2019s own id finds its plan, and so does the plan open on the coach\u2019s screen', async () => {
    expect((await run({ plan_id: EVENT })).out.summary).toContain('Tuesday short game');
    expect((await run({}, { open: PLAN })).out.summary).toContain('Tuesday short game');
    // A plan the coach names wins over the one that is open.
    expect((await run({ plan_id: EMPTY_EVENT }, { open: PLAN })).out.summary).toBe('Thursday practice has no plan saved yet.');
  });

  it('a practice with no plan is empty; no such plan, and another team\u2019s, are not found', async () => {
    const none = (await run({ plan_id: EMPTY_EVENT })).out;
    expect(none.coverage).toBe('empty');
    for (const id of [OTHER_PLAN, GONE]) {
      const { out, db } = await run({ plan_id: id });
      expect([out.coverage, out.coverage_note]).toEqual(['unavailable', 'plan: There is no plan with that id on this team.']);
      expect(out.model_text).not.toContain('Another team');
      expect(db.of('golf_practice_plans').some((c) => c.method === 'eq' && c.args[0] === 'team_id' && c.args[1] === 'team-1')).toBe(true);
    }
  });

  it('with no plan named and none open it says so, and reads nothing', async () => {
    const { out, db } = await run({});
    expect(out.coverage).toBe('unavailable');
    expect(out.coverage_note).toContain('No plan is open and none was named.');
    expect(db.calls).toEqual([]);
  });

  it('a failed read is failed, a missing table is not set up, and neither is an empty plan', async () => {
    const down = (await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { error: { code: '57014', message: 'timeout' } } }) })).out;
    expect([down.coverage, down.coverage_note]).toEqual(['unavailable', 'plan: The plan could not be read. This is not the same as an empty plan.']);
    const missing = (await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { error: { code: '42P01', message: 'no table' } } }) })).out;
    expect(missing.coverage_note).toBe('plan: Practice plans are not set up for this team yet.');
    const broken = (await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { rows: [plan({ body: { v: 1 } })] } }) })).out;
    expect([broken.coverage, broken.coverage_note]).toEqual(['unavailable', 'plan: The plan was found, but its contents could not be read.']);
  });

  it('a plan with no blocks is empty, and says so', async () => {
    const { out } = await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { rows: [plan({ body: body({ variants: { main: { blocks: [] }, rain: null } }) })] } }) });
    expect([out.coverage, out.summary]).toEqual(['empty', 'Tuesday short game: no blocks yet, a draft.']);
  });

  it('says what players have: published, published and edited since, and a publish that is set', async () => {
    const withPlan = (over: object) => run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { rows: [plan(over)] } }) });
    expect((await withPlan({ status: 'published', published_version: 3 })).lines).toContain('Published: players have this version.');
    expect((await withPlan({ status: 'published', published_version: 2, edited_after_publish: true })).lines).toContain('Published, then edited: players still have the version before these edits.');
    expect((await withPlan({ publish_at: '2026-11-16T13:00:00Z' })).lines).toContain('A draft: players have not been sent it. It is set to publish on Monday, November 16, 8:00 am.');
  });

  it('the plan\u2019s own time wins over its practice\u2019s, and an overrun is worked out', async () => {
    const { lines } = await run({ plan_id: PLAN }, { windows: [{ event_id: EVENT, starts_at: '2026-11-17T20:30:00Z', ends_at: '2026-11-17T22:00:00Z' }] });
    expect(lines).toContain('Tuesday, November 17, 3:30 pm to 5:00 pm, 90 minutes. The blocks add up to 120, 30 more than the practice has.');
    expect(lines.some((l) => l.startsWith('2. 3:45 pm'))).toBe(true);
  });

  it('the rain plan is the one read out when it is the one in use', async () => {
    const { out, lines } = await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { rows: [plan({ active_variant: 'rain' })] } }) });
    expect(out.summary).toBe('Tuesday short game: 1 block, 60 minutes, a draft.');
    expect(lines).toContain('The rain plan is the one in use.');
    expect(lines).toContain('The main plan is saved beside it, 120 minutes: Warm-up (15), Short game (42), Water (5), On course (45), Own work (13).');
  });

  it('CoachHelm\u2019s own reasoning saved in an old draft\u2019s note is not read out as a note to players', async () => {
    const { out } = await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { rows: [plan({ coach_why: { b1: { aim: 'x', because: null, sources: [], lean: false, routine: true } } })] } }) });
    expect(out.model_text).not.toContain('Note: Start short');
  });

  it('a drill whose name could not be read is said, and the plan is still read', async () => {
    const { out } = await run({ plan_id: PLAN }, { tables: tables({ golf_drills: { error: { code: '57014', message: 'timeout' } } }) });
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toContain('Some drill names could not be read.');
    expect(out.model_text).toContain(`Station 1, Bunker: a drill whose name could not be read [ref lib:${LADDER}]`);
  });

  it('rides with the other parts, so the helper reads the plan and the bank in one call', async () => {
    const { out } = await run({ what: ['plan', 'plan_format', 'drill_bank', 'activity', 'drill_outcomes'], plan_id: PLAN });
    expect(out.model_text).toContain('1. 3:00 pm, 15 minutes: Warm-up');
  });

  it('a make-up plan is one player\u2019s, due on a day: never the whole team\u2019s, and nobody is called missing from it', async () => {
    const only = [{ ...blocks[0] }];
    const row = plan({ kind: 'makeup', event_id: null, for_player_id: MAYA, due_on: '2026-11-20', body: body({ players: [MAYA], groups: [], variants: { main: { blocks: only }, rain: null } }) });
    const { out, lines } = await run({ plan_id: PLAN }, { tables: tables({ golf_practice_plans: { rows: [row] } }) });
    expect(lines).toContain('A make-up plan for Maya Ortiz, due November 20.');
    expect(lines).toContain(`1. 15 minutes: Warm-up, Maya Ortiz, at Putting green. Drill: Gate drill [ref team:${GATE}]. Coach: Coach Lin. Note: Start short`);
    expect(out.model_text).not.toContain('whole team');
    expect(out.model_text).not.toContain('not on this plan');
    expect(out.detail).toMatchObject({ for_player: 'Maya Ortiz', due_on: '2026-11-20' });
  });

  it('the activity part gives each plan\u2019s id, so the next read can open it', async () => {
    const { out } = await run({ what: ['activity'], since_days: 180 }, { tables: tables({ golf_events: { rows: [{ id: EVENT, team_id: 'team-1', title: 'Practice', event_type: 'practice', start_time: new Date(Date.now() - 86_400_000).toISOString(), end_time: null, status: 'scheduled', cancelled_at: null, all_day: false }] } }) });
    expect(out.model_text).toContain(PLAN);
  });

  it('is a coach\u2019s read: a player\u2019s Ask has no practice read at all', () => {
    expect(toolsFor('player', maya).some((t) => t.name === 'get_practice')).toBe(false);
  });
});
