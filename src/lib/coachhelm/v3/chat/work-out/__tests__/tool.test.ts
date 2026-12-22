import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('server-only', () => ({}));

import { fakeSb, type FakeTable } from '../../context/__tests__/fake-sb';
import type { ToolContext, ToolResult } from '../../engine/tool';
import { ToolEnvelope } from '../../provenance';
import { checkGrounding } from '../../grounding';
import { workOutMyStat, workOutStat, type WorkOutInput } from '../tool';

const TEAM = '11111111-1111-4111-8111-111111111111';
const ELI = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const MAYA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const OTHER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';
type Rec = Record<string, unknown>;

/** 18 holes of par 4 from a list of scores to par (repeated to 18). */
function card(id: string, player: string, date: string, toPar: number[], over: Rec = {}): { round: Rec; holes: Rec[] } {
  const all = Array.from({ length: 18 }, (_, i) => toPar[i % toPar.length]!);
  const sum = all.reduce((a, b) => a + b, 0);
  const front = all.slice(0, 9).reduce((a, b) => a + b, 0);
  return {
    round: { id, player_id: player, team_id: TEAM, round_date: date, round_type: 'tournament', course_name: 'Hilltop', holes_played: 18, total_score: 72 + sum, score_to_par: sum, front_nine: 36 + front, back_nine: 36 + sum - front, total_putts: 32, is_test: false, status: 'completed', ...over },
    holes: all.map((v, i) => ({ id: `${id}-h${i + 1}`, round_id: id, hole_number: i + 1, par: 4, yardage: 400, score: 4 + v, putts: 2, fairway_hit: true, gir: v <= 0, sand_save: null, penalty_strokes: 0 })),
  };
}

function world(cards: Array<{ round: Rec; holes: Rec[] }>, shots: Rec[] = []): Record<string, FakeTable> {
  return { golf_rounds: { rows: cards.map((c) => c.round) }, golf_holes: { rows: cards.flatMap((c) => c.holes) }, golf_shots: { rows: shots } };
}
const roster = [{ id: ELI, name: 'Eli Brandt' }, { id: MAYA, name: 'Maya Ortiz' }];
const ctxFor = (tables: Record<string, FakeTable>, over: Rec = {}) => {
  const sb = fakeSb(tables);
  const who = { team_id: TEAM, team_name: 'Rini University', timezone: 'America/New_York', gender: 'mens', coach_id: 'c1', roster, ...over };
  return { sb, ctx: { sb: (sb as { sb?: unknown }).sb ?? sb, who, conversationId: 'x', surface: 'ask', loaders: {}, signal: new AbortController().signal, reads: new Map() } as unknown as ToolContext };
};
const ask = (ctx: ToolContext, over: Partial<WorkOutInput>, tool = workOutStat): Promise<ToolResult> => tool.run(ctx, tool.input.parse({ name: 'Bounce-back', of: 'holes', where: [{ field: 'previous_to_par', op: 'gte', value: 1 }], measure: 'rate', made: [{ field: 'to_par', op: 'lte', value: -1 }], window: 'season', ...over }) as WorkOutInput);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-21T17:00:00Z'), toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

describe('a stat worked out for a coach', () => {
  // Eli: bogey then birdie, over and over: 9 bogeys, all followed by a birdie. Maya: bogey then par.
  const cards = [card('r1', ELI, '2026-10-04', [1, -1]), card('r2', ELI, '2026-10-11', [1, -1]), card('r3', MAYA, '2026-10-04', [1, 0]), card('r4', MAYA, '2026-10-11', [1, 0])];

  it('gives the figure, the sample and how it was counted, best player first', async () => {
    const r = await ask(ctxFor(world(cards)).ctx, { by: [{ field: 'player' }], better: 'higher' });
    expect(r.summary).toBe('Bounce-back, Rini University, this season (4 rounds).');
    expect(r.model_text).toContain('How it was counted: Of the holes where score to par on the hole before is at least 1, the share where score to par is at most \u22121.');
    expect(r.model_text).toContain('Whole team, every player\u2019s holes together: 50.0%, 18 of 36 holes');
    expect(r.model_text).toMatch(/1\. Eli Brandt: 100\.0%, 18 of 18 holes\n\s+2\. Maya Ortiz: 0\.0%, 0 of 18 holes/);
    expect(r.model_text).toContain('The gap between the two: 100.0 percentage points.');
    expect(r.measurements.map((m) => [m.metric_id, m.entity.label, m.value, m.denominator, m.direction])).toEqual([
      ['worked_bounce_back', 'Rini University', 50, 36, 'higher_better'],
      ['worked_bounce_back', 'Eli Brandt', 100, 18, 'higher_better'],
      ['worked_bounce_back', 'Maya Ortiz', 0, 18, 'higher_better'],
    ]);
    expect(r.progress_detail).toBe('36 holes');
  });

  it('is a stored read like any other: it parses, holds no raw row, and an answer built from it is grounded', async () => {
    const r = await ask(ctxFor(world(cards)).ctx, { by: [{ field: 'player' }] });
    expect(() => ToolEnvelope.parse(r)).not.toThrow();
    expect(JSON.stringify(r)).not.toContain('r1-h1');
    const reads = new Map([['e1', r]]) as never;
    expect(JSON.stringify(checkGrounding('Eli bounces back 100% of the time, 18 of 18 holes, against 50% for the team.', reads))).not.toMatch(/"unsupported":\[[^\]]/);
  });

  it('splits by player when two are named, so neither is hidden in one figure', async () => {
    const r = await ask(ctxFor(world(cards)).ctx, { player_ids: [ELI, MAYA] });
    expect(r.model_text).toContain('Together: 50.0%');
    expect(r.model_text).toContain('Eli Brandt: 100.0%');
    expect(r.measurements.map((m) => m.entity.label)).toEqual(['Eli Brandt', 'Maya Ortiz']);
  });

  it('takes only players on the coach\u2019s own roster', async () => {
    await expect(ask(ctxFor(world(cards)).ctx, { player_ids: [OTHER] })).rejects.toThrow();
  });

  it('reads this team\u2019s rounds and those logged with no team, never another team\u2019s', async () => {
    const mixed = [...cards, card('r5', ELI, '2026-10-12', [1, 0], { team_id: '22222222-2222-4222-8222-222222222222' }), card('r6', ELI, '2026-10-13', [1, 0], { team_id: null })];
    const r = await ask(ctxFor(world(mixed)).ctx, { player_ids: [ELI] });
    expect(r.summary).toBe('Bounce-back, Eli Brandt, this season (3 rounds).');
  });

  it('counts the rounds Stats counts: practice, test, unfinished and last season\u2019s are out, and the last 5 are each player\u2019s own', async () => {
    const extra = [
      card('p1', ELI, '2026-10-20', [1, 0], { round_type: 'practice' }),
      card('t1', ELI, '2026-10-21', [1, 0], { is_test: true }),
      card('u1', ELI, '2026-10-22', [1, 0], { status: 'in_progress' }),
      card('l1', ELI, '2026-05-02', [1, 0]),
    ];
    const { ctx } = ctxFor(world([...cards, ...extra]));
    expect((await ask(ctx, { player_ids: [ELI] })).summary).toContain('(2 rounds)');
    expect((await ask(ctx, { player_ids: [ELI], round_type: 'practice' })).summary).toBe('Bounce-back, Eli Brandt, practice rounds this season (1 round).');
    const kinds = await ask(ctx, { player_ids: [ELI], by: [{ field: 'round_type' }] });
    expect(kinds.summary).toContain('practice rounds included (3 rounds)');
    const five = Array.from({ length: 7 }, (_, i) => card(`m${i}`, MAYA, `2026-11-0${i + 1}`, [1, 0]));
    const last = await ask(ctxFor(world([...cards, ...five])).ctx, { window: 'last5' });
    expect(last.summary).toContain('(7 rounds)');
    expect(last.model_text).toContain('The window is each player\u2019s own newest 5.');
  });

  it('a trend is a line over the rounds, and bands are bars', async () => {
    const { ctx } = ctxFor(world(cards));
    const trend = await ask(ctx, { player_ids: [ELI], by: [{ field: 'round' }] });
    expect(trend.series).toHaveLength(1);
    expect(trend.series[0]!.points.map((p) => [p.at, p.value, p.bucket])).toEqual([['2026-10-04', 100, null], ['2026-10-11', 100, null]]);
    expect(trend.model_text).toContain('4 October, Hilltop: 100.0%');
    const bands = await ask(ctx, { by: [{ field: 'hole', cuts: [9] }] });
    expect(bands.series[0]!.points.map((p) => p.bucket)).toEqual(['9 or less', 'over 9']);
  });
});

describe('what a coach would catch at once', () => {
  it('who three-putts least is led by the player with none, who is not left off the list', async () => {
    const none = card('r1', ELI, '2026-10-04', [0]);
    const some = card('r2', MAYA, '2026-10-04', [0]);
    some.holes = some.holes.map((h, i) => (i < 4 ? { ...h, putts: 3 } : h));
    const { ctx } = ctxFor(world([none, some]));
    const r = await ask(ctx, { name: 'Three-putts', where: [{ field: 'three_putt', op: 'eq', value: 'yes' }], measure: 'count', made: [], per_18: true, by: [{ field: 'player' }], better: 'lower' });
    expect(r.model_text).toMatch(/1\. Eli Brandt: 0\.00 for every 18 holes[^\n]*\n\s*2\. Maya Ortiz: 4\.00/);
  });

  it('says who played and has nothing logged that fits, so nobody is taken for a zero', async () => {
    const bare = card('r2', MAYA, '2026-10-04', [0]);
    bare.holes = bare.holes.map((h) => ({ ...h, putts: null }));
    const { ctx } = ctxFor(world([card('r1', ELI, '2026-10-04', [0]), bare]));
    const r = await ask(ctx, { name: 'Three-putts', where: [{ field: 'three_putt', op: 'eq', value: 'yes' }], measure: 'count', made: [], by: [{ field: 'player' }] });
    expect(r.model_text).toContain('no figure: Maya Ortiz.');
  });

  it('the newest rounds go back a year and no further, as on Stats', async () => {
    const { ctx } = ctxFor(world([card('r1', ELI, '2026-10-04', [1, -1]), card('r2', ELI, '2025-12-22', [1, -1]), card('r3', ELI, '2025-12-20', [1, -1])]));
    expect((await ask(ctx, { player_ids: [ELI], window: 'last10' })).summary).toContain('(2 rounds)');
  });

  it('one under and one over are two figures, never one', async () => {
    const { ctx } = ctxFor(world([card('r1', ELI, '2026-10-04', [1, -1, 0])]));
    const r = await ask(ctx, { name: 'Holes', where: [], measure: 'count', made: [], by: [{ field: 'to_par' }] });
    const ids = r.measurements.map((m) => m.metric_id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['worked_holes_minus_1', 'worked_holes_1']));
  });
});

describe('when it cannot be worked out', () => {
  const cards = [card('r1', ELI, '2026-10-04', [1, -1])];

  it('a failed read is a failed read, never no data', async () => {
    const tables = world(cards);
    tables.golf_holes = { error: { message: 'timeout' } };
    expect((await ask(ctxFor(tables).ctx, {})).coverage).toBe('unavailable');
    expect((await ask(ctxFor({ ...world(cards), golf_rounds: { error: { message: 'timeout' } } }).ctx, {})).coverage).toBe('unavailable');
  });

  it('no rounds, and rounds with no shots for a stat about shots, are each said as what they are', async () => {
    expect((await ask(ctxFor(world([])).ctx, {})).coverage).toBe('empty');
    const r = await ask(ctxFor(world(cards)).ctx, { name: 'Three-putts from long range', where: [{ field: 'first_putt_feet', op: 'gt', value: 30 }], made: [{ field: 'three_putt', op: 'eq', value: 'yes' }] });
    expect(r.coverage).toBe('empty');
    expect(r.summary).toContain('has shots logged');
  });

  it('a field that is not there is refused with the list of those that are, and is not evidence', async () => {
    const r = await ask(ctxFor(world(cards)).ctx, { made: [{ field: 'club_speed', op: 'gt', value: 100 }] });
    expect(r).toMatchObject({ evidence: false, coverage: 'unavailable' });
    expect(r.summary).toContain('first_putt_feet');
  });
});

describe('a player\u2019s own', () => {
  const me = { roster: [roster[0]], player_id: ELI };
  const cards = [card('r1', ELI, '2026-10-04', [1, -1]), card('r2', MAYA, '2026-10-04', [1, 0])];

  it('is only ever theirs: no player to give, no split by player, and a teammate\u2019s rounds are never read', async () => {
    const schema = JSON.stringify(z.toJSONSchema(workOutMyStat.input, { io: 'input', unrepresentable: 'any' }));
    expect(schema).not.toContain('player_ids');
    expect(workOutMyStat.description).not.toMatch(/teammate|roster/);
    const r = await ask(ctxFor(world(cards), me).ctx, { player_ids: [MAYA] } as never, workOutMyStat);
    expect(r.summary).toBe('Bounce-back, Eli Brandt, this season (1 round).');
    expect(JSON.stringify(r)).not.toContain('Maya');
    expect((await ask(ctxFor(world(cards), me).ctx, { by: [{ field: 'player' }] }, workOutMyStat)).coverage).toBe('unavailable');
  });

  it('counts a round they logged for another team, as their own Stats page does', async () => {
    const moved = [...cards, card('r3', ELI, '2026-10-05', [1, -1], { team_id: '22222222-2222-4222-8222-222222222222' })];
    expect((await ask(ctxFor(world(moved), me).ctx, {}, workOutMyStat)).summary).toContain('(2 rounds)');
  });
});
