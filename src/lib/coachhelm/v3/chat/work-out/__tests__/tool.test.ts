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
const FOURTH = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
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
    // Its name in the answer's sources is made of these.
    expect(r.detail).toMatchObject({ kind: 'worked_stat', name: 'Bounce-back', who: 'Rini University' });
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

  it('leaves which rounds a coach may see to the database, as Stats does: a round for their other team, or for none, counts', async () => {
    const mixed = [...cards, card('r5', ELI, '2026-10-12', [1, 0], { team_id: '22222222-2222-4222-8222-222222222222' }), card('r6', ELI, '2026-10-13', [1, 0], { team_id: null })];
    const r = await ask(ctxFor(world(mixed)).ctx, { player_ids: [ELI] });
    expect(r.summary).toBe('Bounce-back, Eli Brandt, this season (4 rounds).');
    expect(r.detail).toMatchObject({ name: 'Bounce-back', who: 'Eli Brandt' });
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
    expect(trend.model_text).toContain('October 4, Hilltop: 100.0%');
    const bands = await ask(ctx, { by: [{ field: 'hole', cuts: [9] }] });
    expect(bands.series[0]!.points.map((p) => p.bucket)).toEqual(['9 or less', '10 or more']);
    // What a band counts, in its own word, and its name as a label.
    expect(bands.series[0]!.sample_unit).toBe('holes');
    expect((await ask(ctx, { by: [{ field: 'par' }] })).series[0]!.points.map((p) => p.bucket)).toEqual(['Par 4s']);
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

  // Staging, 22 Dec 2026: two players on 16 of 144 holes were 6 and 7, and an answer named one of them as the worst.
  it('a tie shares its place, and a player with too few chances is not placed among those who have enough', async () => {
    const all = [{ id: ELI, name: 'Eli Brandt' }, { id: MAYA, name: 'Maya Ortiz' }, { id: OTHER, name: 'Noah Kim' }, { id: FOURTH, name: 'Theo Marchetti' }];
    const rounds = (who: string, bogeys: number[]) => bogeys.map((n, i) => card(`${who.slice(-1)}${i}`, who, `2026-10-0${i + 1}`, [...Array(n).fill(1), ...Array(18 - n).fill(0)]));
    const few = card('few', FOURTH, '2026-10-09', [1, 0]);
    const cards = [...rounds(ELI, [2, 2, 2]), ...rounds(MAYA, [4, 4, 4]), ...rounds(OTHER, [3, 4, 5]), { ...few, holes: few.holes.map((h, i) => (i < 6 ? h : { ...h, score: null })) }];
    const r = await ask(ctxFor(world(cards), { roster: all }).ctx, { name: 'Bogey rate', where: [], made: [{ field: 'to_par', op: 'gte', value: 1 }], by: [{ field: 'player' }], better: 'lower' });
    const list = r.model_text!.split('\n').filter((l) => /^ {2}/.test(l));
    expect(r.model_text).toContain('Best first, a tie sharing its place:');
    expect(list.map((l) => l.trim().split(':')[0])).toEqual(['1. Eli Brandt', '2. Maya Ortiz', '2. Noah Kim', 'Too few to place, Theo Marchetti']);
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

describe('the examples it is given (STAT-C5)', () => {
  it('greens hit from the rough counts one approach a hole, as the Stats page does, not every shot at the green', () => {
    for (const t of [workOutStat, workOutMyStat]) {
      expect(t.description).toContain('where approach_lie rough, made approach_on_green yes');
      expect(t.description).not.toContain('at_green yes and lie rough');
    }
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
    const none = await ask(ctxFor(world([])).ctx, {});
    expect([none.coverage, none.summary]).toEqual(['empty', 'No rounds that count this season.']);
    const r = await ask(ctxFor(world(cards)).ctx, { name: 'Three-putts from long range', where: [{ field: 'first_putt_feet', op: 'gt', value: 30 }], made: [{ field: 'three_putt', op: 'eq', value: 'yes' }] });
    expect([r.coverage, r.summary]).toEqual(['empty', 'None of the one round this season has shots logged, and Three-putts from long range needs them.']);
  });

  // Staging, 21 Dec 2026: 14 qualifier rounds in September, every one a total with no holes, and Ask said "No rounds that count in this season."
  const total = (id: string, player: string, date: string, over: Rec = {}) => ({ ...card(id, player, date, [0], { front_nine: null, back_nine: null, total_putts: null, ...over }), holes: [] });

  it('a season of rounds posted as totals is said as that, never as no rounds', async () => {
    const { ctx } = ctxFor(world([total('t1', ELI, '2026-09-25'), total('t2', MAYA, '2026-09-25'), total('t3', ELI, '2026-09-26')]));
    const r = await ask(ctx, {});
    expect([r.coverage, r.summary]).toEqual(['empty', 'The 3 rounds this season were posted as totals, with no holes, so there is nothing to count.']);
    expect(r.model_text).toContain('The window last10 goes back a year');
    expect((await ask(ctx, { player_ids: [MAYA], window: 'last10' })).summary).toBe('The newest round was posted as a total, with no holes, so there is nothing to count.');
    expect((await ask(ctx, { player_ids: [MAYA] })).summary).toBe('The one round this season was posted as a total, with no holes, so there is nothing to count.');
  });

  it('practice and nine-hole rounds that were left out are said when they are all there is', async () => {
    const nine = card('n1', ELI, '2026-10-03', [0], { holes_played: 9, total_score: 36, score_to_par: 0, back_nine: null, total_putts: 15 });
    const { ctx } = ctxFor(world([card('p1', ELI, '2026-10-04', [0], { round_type: 'practice' }), card('p2', ELI, '2026-10-05', [0], { round_type: 'practice' }), { ...nine, holes: nine.holes.slice(0, 9) }]));
    const r = await ask(ctx, {});
    expect(r.summary).toBe('No rounds that count this season: 2 practice rounds and 1 nine-hole round are left out.');
    expect(r.model_text).toContain('With round_type practice, the practice rounds are counted.');
  });

  it('some totals among the rounds: the figure says they are not in it, and names the player who has nothing else', async () => {
    const { ctx } = ctxFor(world([...cards, total('t1', ELI, '2026-10-18'), total('t2', MAYA, '2026-10-18')]));
    const r = await ask(ctx, { by: [{ field: 'player' }] });
    expect(r.summary).toBe('Bounce-back, Rini University, this season (1 round).');
    expect([r.coverage, r.coverage_note]).toEqual(['partial', '2 rounds posted as a total only, with no holes, are not in this.']);
    expect(r.model_text).toContain('Posted only totals, with no holes, so no figure: Maya Ortiz.');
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

describe('the holes and shots behind a figure', () => {
  const cards = [card('r1', ELI, '2026-10-04', [1, -1]), card('r2', ELI, '2026-10-11', [1, -1]), card('r3', MAYA, '2026-10-04', [1, 0])];

  it('are listed as they were played, newest round first, with how they were chosen and no figure to add up', async () => {
    const r = await ask(ctxFor(world(cards)).ctx, { name: 'Birdies on the first four', measure: 'list', where: [{ field: 'to_par', op: 'lte', value: -1 }, { field: 'hole', op: 'lte', value: 4 }], made: [], player_ids: [ELI] });
    expect(r.measurements).toEqual([]);
    expect(r.detail).toMatchObject({ kind: 'worked_rows', matches: 4, who: 'Eli Brandt', player_id: ELI });
    const lines = r.model_text!.split('\n').filter((l) => l.startsWith('  '));
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/^ {2}October 11(?: 2026)?, Hilltop, hole 2 \(par 4\): score 3, 2 putts, green hit, fairway hit$/);
    expect(lines[2]).toMatch(/^ {2}October 4/);
    expect(r.model_text).toContain('How it was counted: Every one of');
  });

  it('for the team each says whose it was, and a long list says how many it left out', async () => {
    const r = await ask(ctxFor(world(cards)).ctx, { name: 'Every hole', measure: 'list', where: [], made: [] });
    expect(r.coverage).toBe('partial');
    expect(r.coverage_note).toBe('The newest 40 of 54 are listed. For a figure over all of them, use a rate, a count or an average.');
    expect(r.model_text!.split('\n').filter((l) => l.startsWith('  '))).toHaveLength(40);
    expect(r.model_text).toMatch(/ {2}Eli Brandt, October 11/);
  });

  it('takes no split and no per 18, and a player\u2019s own list names nobody', async () => {
    const wrong = await ask(ctxFor(world(cards)).ctx, { measure: 'list', made: [], by: [{ field: 'par' }] });
    expect(wrong.model_text).toMatch(/A list is the holes themselves/);
    const mine = await ask(ctxFor(world(cards), { coach_id: undefined, player_id: ELI, roster: [roster[0]] }).ctx, { measure: 'list', made: [], where: [{ field: 'hole', op: 'eq', value: 1 }] }, workOutMyStat);
    expect(mine.model_text).not.toMatch(/ {2}Eli Brandt,/);
  });

  it('come in the order of a number when asked, the highest first, and say so', async () => {
    const shot = (id: string, hole: number, left: number | null) => ({ id, round_id: 'r1', hole_id: `r1-h${hole}`, hole_number: hole, shot_number: 2, shot_type: 'approach', lie_before: 'rough', distance_to_hole_before: 190, distance_unit_before: 'yards', result: 'fairway', lie_after: 'fairway', distance_to_hole_after: left, distance_unit_after: 'feet', miss_direction: 'short' });
    const tables = world([cards[0]!], [shot('a', 1, 40), shot('b', 2, 300), shot('c', 3, 90)]);
    const over = { name: 'Furthest approaches', of: 'shots' as const, measure: 'list' as const, field: 'left_feet', made: [], where: [{ field: 'type', op: 'eq' as const, value: 'approach' }], player_ids: [ELI] };
    const far = await ask(ctxFor(tables).ctx, over);
    expect((far.detail as { cells: string[][] }).cells).toEqual([['October 4, hole 2', '190 yd, rough', 'in the fairway', '300 ft away'], ['October 4, hole 3', '190 yd, rough', 'in the fairway', '90 ft away'], ['October 4, hole 1', '190 yd, rough', 'in the fairway', '40 ft away']]);
    expect(far.model_text).toContain('In order of feet left, highest first.');
    const near = await ask(ctxFor(tables).ctx, { ...over, better: 'lower' });
    expect((near.detail as { cells: string[][] }).cells.map((c) => c[3])).toEqual(['40 ft away', '90 ft away', '300 ft away']);
    expect((await ask(ctxFor(tables).ctx, { ...over, field: 'lie' })).model_text).toMatch(/is not a number/);
  });

  it('say what they do not cover, as a figure does: rounds with no shots, and rounds posted as a total', async () => {
    const shot = { id: 'a', round_id: 'r1', hole_id: 'r1-h1', hole_number: 1, shot_number: 2, shot_type: 'approach', lie_before: 'rough', distance_to_hole_before: 190, distance_unit_before: 'yards', distance_to_hole_after: 40, distance_unit_after: 'feet', result: 'fairway', is_penalty: false };
    const list = await ask(ctxFor(world(cards, [shot] as never)).ctx, { name: 'Approaches', of: 'shots', measure: 'list', made: [], where: [{ field: 'type', op: 'eq', value: 'approach' }], player_ids: [ELI] });
    expect(list.coverage).toBe('partial');
    expect(list.coverage_note).toBe('1 of 2 rounds have shots logged; the others are not in this.');
  });

  it('tell two rounds on one day at one course apart by their scores', async () => {
    const day = [card('m1', ELI, '2026-10-04', [1, -1]), card('m2', ELI, '2026-10-04', [1, 1])];
    const list = await ask(ctxFor(world(day)).ctx, { name: 'First holes', measure: 'list', made: [], where: [{ field: 'hole', op: 'eq', value: 1 }], player_ids: [ELI] });
    expect((list.detail as { cells: string[][] }).cells.map((c) => c[0])).toEqual(['October 4 (the 72), hole 1 (par 4)', 'October 4 (the 90), hole 1 (par 4)']);
    const split = await ask(ctxFor(world(day)).ctx, { name: 'Bogeys', measure: 'count', made: [], where: [{ field: 'to_par', op: 'gte', value: 1 }], by: [{ field: 'round' }], player_ids: [ELI] });
    expect(split.model_text).toMatch(/\(the 72\)/);
    expect(split.model_text).toMatch(/\(the 90\)/);
  });
});
