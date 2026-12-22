import { describe, expect, it } from 'vitest';
import { computeStat, definitionOf, FEW, GROUPS_MAX, problemWith, type StatSpec } from '../compute';
import { fieldList, fieldOf, HOLE_FIELDS, SHOT_FIELDS, type Row } from '../fields';

const spec = (s: Partial<StatSpec>): StatSpec => ({ of: 'holes', where: [], measure: 'rate', made: [], per_18: false, by: [], ...s });
/** Holes of one round from scores to par, all par 4 unless told otherwise. */
const holes = (toPar: Array<number | null>, over: Partial<Row> = {}): Row[] =>
  toPar.map((v, i) => ({
    round_id: 'r1',
    player_id: 'p1',
    player: 'Eli Brandt',
    round_type: 'tournament',
    course: 'Hilltop',
    month: '2026-10',
    round: '2026-10-04',
    hole: i + 1,
    par: 4,
    to_par: v,
    previous_to_par: i === 0 ? null : (toPar[i - 1] ?? null),
    result: v === null ? null : v < 0 ? 'birdie' : v === 0 ? 'par' : v === 1 ? 'bogey' : 'double_or_worse',
    ...over,
  }));
const ok = (r: ReturnType<typeof computeStat>) => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

const BOUNCE_BACK = spec({ where: [{ field: 'previous_to_par', op: 'gte', value: 1 }], made: [{ field: 'to_par', op: 'lte', value: -1 }] });

describe('a rate', () => {
  it('counts only the holes that are a chance: bounce-back is birdie or better straight after a bogey or worse', () => {
    const rows = holes([1, -1, 1, 0, 2, -1, 0]);
    const r = ok(computeStat(BOUNCE_BACK, rows, rows));
    expect(r.overall).toMatchObject({ value: 66.7, n: 3, made: 2, rounds: 1 });
  });

  it('never lets the first hole of a round, which has no hole before it, look like a gap in the record', () => {
    const rows = holes([1, -1]);
    expect(ok(computeStat(BOUNCE_BACK, rows, rows)).left_out).toEqual([]);
  });

  it('leaves out a hole whose score was not logged and says so: it is not a miss', () => {
    const rows = holes([1, null, 1, -1]);
    const r = ok(computeStat(BOUNCE_BACK, rows, rows));
    // Hole 2 has no score, so it is not a chance taken or missed; hole 3 follows a hole with no score.
    expect(r.overall).toMatchObject({ n: 1, made: 1, value: 100 });
    expect(r.left_out).toEqual([
      { field: 'to_par', label: 'score to par', rows: 1 },
      { field: 'previous_to_par', label: 'score to par on the hole before', rows: 1 },
    ]);
  });

  it('is of the holes it can apply to: a par 3 has no fairway to miss', () => {
    const rows = [...holes([0, 0], { fairway_hit: true }), ...holes([0], { par: 3, fairway_hit: null }), ...holes([0], { fairway_hit: false })];
    const r = ok(computeStat(spec({ made: [{ field: 'fairway_hit', op: 'eq', value: 'yes' }] }), rows, rows));
    expect(r.overall).toMatchObject({ n: 3, made: 2 });
    expect(r.left_out).toEqual([]);
  });

  it('has no figure when there was no chance, rather than a zero', () => {
    const rows = holes([0, 0, 0]);
    expect(ok(computeStat(BOUNCE_BACK, rows, rows)).overall).toMatchObject({ value: null, n: 0 });
  });

  it('says when the sample is few', () => {
    const few = holes(Array.from({ length: FEW - 1 }, () => 0));
    const enough = holes(Array.from({ length: FEW }, () => 0));
    const pars = spec({ made: [{ field: 'result', op: 'eq', value: 'par' }] });
    expect(ok(computeStat(pars, few, few)).overall.few).toBe(true);
    expect(ok(computeStat(pars, enough, enough)).overall.few).toBe(false);
  });
});

describe('a split', () => {
  const putts = (feet: number[], three: (f: number) => boolean): Row[] => feet.map((f, i) => ({ ...holes([0])[0]!, hole: (i % 18) + 1, first_putt_feet: f, three_putt: three(f) }));

  it('puts a number on the band whose top it is, as every distance band in the app does', () => {
    const rows = putts([10, 20, 20.5, 40, 41], (f) => f > 40);
    const r = ok(computeStat(spec({ made: [{ field: 'three_putt', op: 'eq', value: 'yes' }], by: [{ field: 'first_putt_feet', cuts: [40, 20] }] }), rows, rows));
    expect(r.groups.map((g) => [g.keys[0]!.label, g.made, g.n])).toEqual([
      ['20 feet or less', 0, 2],
      ['20 to 40 feet', 0, 2],
      ['over 40 feet', 1, 1],
    ]);
  });

  it('names whole numbers by the ones a band holds, so no two bands share one', () => {
    const bands = (field: string, cuts: number[], rows: Row[]) => ok(computeStat(spec({ measure: 'count', by: [{ field, cuts }] }), rows, rows)).groups.map((g) => [g.keys[0]!.label, g.n]);
    const round = holes(Array(18).fill(0));
    expect(bands('hole', [6, 12], round)).toEqual([['6 or less', 6], ['7 to 12', 6], ['13 or more', 6]]);
    // A band of one is that number, a cut between two whole numbers is the lower one, and under par keeps its minus sign.
    expect(bands('to_par', [-1, 0], holes([-2, -1, 0, 0, 1]))).toEqual([['\u22121 or less', 2], ['0', 2], ['1 or more', 1]]);
    expect(bands('hole', [9.5], round)).toEqual([['9 or less', 9], ['10 or more', 9]]);
  });

  it('says which band a distance on the edge is in, and only for a distance', () => {
    const made: StatSpec['made'] = [{ field: 'three_putt', op: 'eq', value: 'yes' }];
    expect(definitionOf(spec({ made, by: [{ field: 'first_putt_feet', cuts: [10, 20] }] }))).toMatch(/ Each band includes its upper end\.$/);
    expect(definitionOf(spec({ made, by: [{ field: 'hole', cuts: [9] }] }))).not.toContain('band');
    expect(definitionOf(spec({ made }))).not.toContain('band');
  });

  it('adds up to the figure for everything', () => {
    const rows = [...holes([1, 0, -1, 0]), ...holes([0, 0, 1], { par: 5 }), ...holes([0], { par: 3 })];
    const r = ok(computeStat(spec({ made: [{ field: 'to_par', op: 'lte', value: 0 }], by: [{ field: 'par' }] }), rows, rows));
    expect(r.groups.map((g) => g.keys[0]!.label)).toEqual(['par 3s', 'par 4s', 'par 5s']);
    expect(r.groups.reduce((a, g) => a + g.n, 0)).toBe(r.overall.n);
    expect(r.groups.reduce((a, g) => a + g.made!, 0)).toBe(r.overall.made);
  });

  it('keeps two players with one name apart', () => {
    const rows = [...holes([0]), ...holes([1], { player_id: 'p2' })];
    expect(ok(computeStat(spec({ measure: 'count', by: [{ field: 'player' }] }), rows, rows)).groups).toHaveLength(2);
  });

  it('is refused, with what to do instead, when it makes more groups than anyone can read', () => {
    const rows = putts(Array.from({ length: GROUPS_MAX + 1 }, (_, i) => i + 1), () => false);
    const r = computeStat(spec({ made: [{ field: 'three_putt', op: 'eq', value: 'yes' }], by: [{ field: 'first_putt_feet' }] }), rows, rows);
    expect(r).toEqual({ error: expect.stringContaining('Give "first_putt_feet" cuts') });
  });
});

describe('a figure per 18 holes', () => {
  const card = (id: string, type: string, birdies: number, over: Partial<Row> = {}): Row[] => holes(Array.from({ length: 18 }, (_, i) => (i < birdies ? -1 : 0)), { round_id: id, round_type: type, ...over });
  const rows = [...card('r1', 'tournament', 3), ...card('r2', 'tournament', 1), ...card('r3', 'qualifier', 8)];
  const birdies = (over: Partial<StatSpec> = {}) => spec({ measure: 'count', per_18: true, where: [{ field: 'result', op: 'eq', value: 'birdie' }], ...over });

  it('spreads the count over every hole of the rounds asked about', () => {
    expect(ok(computeStat(birdies(), rows, rows)).overall).toMatchObject({ value: 4, n: 54 });
  });

  it('is over the rounds named, not over all of them', () => {
    const r = ok(computeStat(birdies({ where: [{ field: 'result', op: 'eq', value: 'birdie' }, { field: 'round_type', op: 'eq', value: 'tournament' }] }), rows, rows));
    expect(r.overall).toMatchObject({ value: 2, n: 36 });
  });

  it('gives a kind of round its own holes, and a par every hole of the rounds', () => {
    expect(ok(computeStat(birdies({ by: [{ field: 'round_type' }] }), rows, rows)).groups.map((g) => g.value)).toEqual([2, 8]);
    expect(ok(computeStat(birdies({ by: [{ field: 'par' }] }), rows, rows)).groups).toMatchObject([{ value: 4, n: 54 }]);
  });
});

describe('a true zero', () => {
  const three = (n: number, of: number, over: Partial<Row> = {}): Row[] => holes(Array(of).fill(0), over).map((h, i) => ({ ...h, hole: i + 1, putts: i < n ? 3 : 2, three_putt: i < n }));
  const ask = (over: Partial<StatSpec> = {}) => spec({ measure: 'count', where: [{ field: 'three_putt', op: 'eq', value: 'yes' }], ...over });
  const rows = [...three(2, 18, { round_id: 'r1', player_id: 'p1', player: 'Ana', month: '2026-10' }), ...three(0, 18, { round_id: 'r2', player_id: 'p2', player: 'Bea', month: '2026-11' })];

  it('keeps the player who had none, as a count and per 18 holes', () => {
    expect(ok(computeStat(ask({ by: [{ field: 'player' }] }), rows, rows)).groups.map((g) => [g.keys[0]!.label, g.value])).toEqual([['Ana', 2], ['Bea', 0]]);
    expect(ok(computeStat(ask({ per_18: true, by: [{ field: 'player' }] }), rows, rows)).groups.map((g) => [g.keys[0]!.label, g.value, g.n])).toEqual([['Ana', 2, 18], ['Bea', 0, 18]]);
  });

  it('keeps the month and the round with none', () => {
    expect(ok(computeStat(ask({ by: [{ field: 'month' }] }), rows, rows)).groups.map((g) => g.value)).toEqual([2, 0]);
  });

  it('is a total of 0 when what was asked about never came up, over the holes that were looked at', () => {
    const r = ok(computeStat(spec({ measure: 'total', field: 'putts', where: [{ field: 'three_putt', op: 'eq', value: 'yes' }] }), three(0, 18), three(0, 18)));
    expect(r.overall).toMatchObject({ value: 0, n: 18 });
  });

  it('is not given to a player whose holes do not say: that is no answer, and is left out', () => {
    const bare = rows.map((h) => (h.player_id === 'p2' ? { ...h, putts: null, three_putt: null } : h));
    const r = ok(computeStat(ask({ by: [{ field: 'player' }] }), bare, bare));
    expect(r.groups.map((g) => g.keys[0]!.label)).toEqual(['Ana']);
    expect(r.left_out).toEqual([{ field: 'three_putt', label: 'three-putt or worse', rows: 18 }]);
    const only = bare.filter((h) => h.player_id === 'p2');
    expect(ok(computeStat(ask(), only, only)).overall.value).toBeNull();
    expect(ok(computeStat(ask({ per_18: true }), only, only)).overall.value).toBeNull();
    expect(ok(computeStat(spec({ measure: 'total', field: 'putts', per_18: true }), only, only)).overall.value).toBeNull();
  });

  it('never makes up a group for a bare number nobody asked about', () => {
    const lengths = [...three(1, 1, { hole_yards: 400 }), ...three(0, 1, { hole_yards: 410 })];
    expect(ok(computeStat(ask({ by: [{ field: 'hole_yards' }] }), lengths, lengths)).groups).toHaveLength(1);
  });
});

describe('a figure per 18 holes with gaps in the record', () => {
  it('is spread over the holes that say, not over the ones that were not logged', () => {
    const rows = holes(Array(18).fill(0)).map((h, i) => ({ ...h, hole: i + 1, putts: i < 9 ? 3 : null, three_putt: i < 9 ? true : null }));
    const r = ok(computeStat(spec({ measure: 'count', per_18: true, where: [{ field: 'three_putt', op: 'eq', value: 'yes' }] }), rows, rows));
    expect(r.overall).toMatchObject({ value: 18, n: 9 });
    expect(r.left_out).toEqual([{ field: 'three_putt', label: 'three-putt or worse', rows: 9 }]);
  });

  it('leaves a hole with no shots out of a figure that rests on shots', () => {
    const scope = holes(Array(18).fill(0)).map((h, i) => ({ ...h, hole: i + 1, has_shots: i < 9 }));
    const shots: Row[] = Array.from({ length: 9 }, (_, i) => ({ round_id: 'r1', player_id: 'p1', hole: i + 1, type: 'putt', holed: true }));
    expect(ok(computeStat(spec({ of: 'shots', measure: 'count', per_18: true, where: [{ field: 'type', op: 'eq', value: 'putt' }] }), shots, scope)).overall).toMatchObject({ value: 18, n: 9 });
  });
});

describe('an average', () => {
  it('is over the holes that have the number, with the rest said', () => {
    const rows = [...holes([0], { hole_yards: 400 }), ...holes([0], { hole_yards: 450 }), ...holes([0], { hole_yards: null })];
    const r = ok(computeStat(spec({ measure: 'average', field: 'hole_yards' }), rows, rows));
    expect(r.overall).toMatchObject({ value: 425, n: 2 });
    expect(r.left_out).toEqual([{ field: 'hole_yards', label: 'hole length', rows: 1 }]);
  });

  it('gives the middle value of an even list between its two middle ones', () => {
    const rows = holes([0, 0, 1, 4]);
    expect(ok(computeStat(spec({ measure: 'median', field: 'to_par' }), rows, rows)).overall.value).toBe(0.5);
  });
});

describe('a miss with two sides', () => {
  it('counts for each side it names', () => {
    const shot = (miss: string | null): Row => ({ round_id: 'r1', player_id: 'p1', type: 'approach', miss });
    const rows = [shot('short_left'), shot('short'), shot('right'), shot('long_right')];
    const r = ok(computeStat(spec({ of: 'shots', made: [{ field: 'miss', op: 'has', value: 'short' }] }), rows, []));
    expect(r.overall).toMatchObject({ n: 4, made: 2 });
  });
});

describe('a question that cannot be worked out', () => {
  it.each<[string, Partial<StatSpec>, string]>([
    ['a field nobody records', { made: [{ field: 'club_speed', op: 'gt', value: 100 }] }, 'There is no field "club_speed"'],
    ['a value a field never takes', { made: [{ field: 'result', op: 'eq', value: 'albatross' }] }, 'never "albatross"'],
    ['a rate with nothing to count as done', {}, 'needs "made"'],
    ['an average of words', { measure: 'average', field: 'result' }, 'is not a number'],
    ['yes or no asked as a number', { made: [{ field: 'three_putt', op: 'gt', value: 1 }] }, 'is yes or no'],
    ['a rate per 18 holes', { made: [{ field: 'three_putt', op: 'eq', value: true }], per_18: true }, 'per_18 goes with'],
    ['a round as a filter', { measure: 'count', where: [{ field: 'round', op: 'eq', value: 'x' }] }, 'only be used to split'],
  ])('%s is refused in words that say what to change', (_name, over, words) => {
    expect(problemWith(spec(over))).toContain(words);
  });

  it('lets a good question through', () => {
    expect(problemWith(BOUNCE_BACK)).toBeNull();
  });
});

describe('the definition', () => {
  it('is written from the question that was run', () => {
    expect(definitionOf(BOUNCE_BACK)).toBe('Of the holes where score to par on the hole before is at least 1, the share where score to par is at most \u22121.');
    expect(definitionOf(spec({ of: 'shots', measure: 'average', field: 'left_feet', where: [{ field: 'from_yards', op: 'lte', value: 120 }, { field: 'lie', op: 'in', value: ['rough', 'sand'] }] }))).toBe(
      'The average feet left over shots where distance to the hole is at most 120 yards, and lie is rough or sand.',
    );
    expect(definitionOf(spec({ measure: 'count', per_18: true, where: [{ field: 'three_putt', op: 'eq', value: 'yes' }] }))).toBe('The number of holes where there was a three-putt or worse, for every 18 holes played.');
    // No is said as no, whichever way it is asked.
    for (const c of [{ op: 'eq', value: 'no' }, { op: 'neq', value: 'yes' }] as const) expect(definitionOf(spec({ made: [{ field: 'fairway_hit', ...c }] }))).toBe('Of all holes, the share where the fairway was missed.');
  });
});

describe('the fields', () => {
  it('have one entry each, and the tool is told every one of them', () => {
    for (const [source, fields] of [['holes', HOLE_FIELDS], ['shots', SHOT_FIELDS]] as const) {
      expect(new Set(fields.map((f) => f.id)).size).toBe(fields.length);
      const said = `${fieldList('holes', false)}, ${fieldList(source, false)}`;
      for (const f of fields) expect(said).toContain(f.id);
    }
  });

  it('say yes and no in words a coach would use', () => {
    for (const f of [...HOLE_FIELDS, ...SHOT_FIELDS].filter((x) => x.kind === 'yes_no')) {
      expect(f.says?.yes, f.id).toBeTruthy();
      expect(f.says?.no, f.id).toMatch(/\b(no|not|missed)\b/);
      expect(f.says?.yes, f.id).not.toMatch(/\b(no|not|missed)\b/);
    }
  });

  it('never offer a player a split by player, or anyone a note, a name of a club or a contact column', () => {
    expect(fieldList('holes', true)).not.toMatch(/\bplayer\b/);
    for (const id of ['notes', 'club', 'email', 'weather']) for (const source of ['holes', 'shots'] as const) expect(fieldOf(source, id)).toBeNull();
  });
});
