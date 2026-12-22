/**
 * `work_out_stat`: a stat the app does not keep, worked out from every hole or shot the players logged.
 *
 * The model brings the golf: which holes or shots are the chances, what counts as done, how to split it. The server does all the
 * counting (`compute.ts`) over the rows it reads itself (`load.ts`), for the rounds the Stats page would count, and says how it was
 * counted in its own words, with the sample behind every figure.
 *
 * `measure: 'list'` hands back the holes or shots themselves, at most LIST_MAX. Until 22 Dec 2026 no row ever reached the model, so when two
 * figures disagreed it had no way to see why. They are to look at: every count and average is still the server's.
 *
 * It never replaces a stat the app keeps: the rules send those to the read that owns them, so there is one number for each.
 */
import { z } from 'zod';
import type { ReadTool, ToolContext, ToolResult } from '../engine/tool';
import { nowIso, readFigure, type CoverageState, type Measurement, type MeasurementSeries } from '../provenance';
import { dayWords, empty, failed, nameOf, notice, ownOr, playerOf, say, sgAgainst, teamOf, withText, wordsFor } from '../reader-kit';
import { lastSeasonDays, READ_WINDOWS, readScope, ROUND_TYPES, type ReadScope, type ScopeInput } from '../stats-scope';
import { newestRoundsFloor, seasonStartDate } from '../season-rule';
import { computeStat, definitionOf, FEW, FEW_ROUNDS, fieldsUsed, MEASURES, problemWith, rowsThatFit, WHERE_OPS, type Computed, type Condition, type Figure, type Group, type StatSpec } from './compute';
import { fieldList, fieldOf, valueWords, type Row, type Source } from './fields';
import { loadPlay, loadRounds, loadScale, type FoundRounds } from './load';
import { buildRows } from './rows';

export interface WorkOutInput extends ScopeInput {
  name: string;
  of: Source;
  player_ids?: string[];
  where: Condition[];
  measure: StatSpec['measure'];
  field?: string;
  made: Condition[];
  per_18: boolean;
  by: Array<{ field: string; cuts?: number[] }>;
  better?: 'higher' | 'lower';
}

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Value = z.union([z.string().max(80), z.number(), z.boolean(), z.array(z.union([z.string().max(80), z.number()])).min(1).max(12)]);
const ConditionInput = z.object({ field: z.string().max(40), op: z.enum(WHERE_OPS).default('eq'), value: Value });
const inputFields = {
  name: z.string().trim().min(2).max(60).describe('What a coach calls it.'),
  of: z.enum(['holes', 'shots']),
  where: z.array(ConditionInput).max(8).default([]).describe('Which holes or shots are the chances.'),
  measure: z.enum(MEASURES).describe('list: the holes or shots themselves.'),
  field: z.string().max(40).optional().describe('The number to average, total or list by, highest first.'),
  made: z.array(ConditionInput).max(6).default([]).describe('For a rate: what counts as done.'),
  per_18: z.boolean().default(false).describe('A count or total for every 18 holes.'),
  by: z.array(z.object({ field: z.string().max(40), cuts: z.array(z.number()).min(1).max(10).optional().describe('Upper edges of number bands.') })).max(2).default([]),
  better: z.enum(['higher', 'lower']).optional(),
  window: z.enum(READ_WINDOWS).default('last10').describe('last10 unless the question names another. season when the chances are rare.'),
  round_type: z.enum(ROUND_TYPES).optional(),
  from: Day.optional(),
  to: Day.optional(),
};

/** An id from words. The minus sign is kept as a word, or "−1" and "1" would be one figure; a group's label is given more room than a name. */
const slug = (s: string, room = 40): string => s.toLowerCase().replace(/\u2212/g, 'minus ').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, room);
const count = (n: number, one: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}s`}`;
const NEWEST: Partial<Record<ScopeInput['window'], number>> = { last5: 5, last10: 10, last20: 20 };
/** Numbers read against par or a yardstick carry their sign. */
const SIGNED = new Set(['sg', 'to_par', 'hole_to_par', 'previous_to_par', 'next_to_par', 'to_par_before']);

/** How a figure of this question is written and drawn. */
function unitFor(spec: StatSpec): { unit: Measurement['unit']; digits: number; signed: boolean; after: string } {
  if (spec.measure === 'rate') return { unit: 'percent', digits: 1, signed: false, after: '' };
  const field = spec.field ? fieldOf(spec.of, spec.field) : null;
  const whole = spec.measure === 'lowest' || spec.measure === 'highest' || (spec.measure === 'total' && !spec.per_18);
  if (spec.measure === 'count' || !field) return { unit: 'count', digits: spec.per_18 ? 2 : 0, signed: false, after: '' };
  const unit = field.unit ?? 'count';
  const strokes = field.id === 'sg' || field.id === 'strokes_to_finish';
  return { unit, digits: field.id === 'sg' ? 2 : unit === 'yards' ? 0 : unit === 'feet' ? 1 : whole && !strokes ? 0 : 2, signed: SIGNED.has(field.id), after: unit === 'yards' ? ' yards' : '' };
}

interface Voice {
  say: (v: number | null) => string;
  /** "12 of 50 holes", "over 214 shots", "over 180 holes". */
  sample: (f: Figure) => string;
  few: (f: Figure) => string;
}
function voiceFor(spec: StatSpec, against: string | null): Voice {
  const u = unitFor(spec);
  const row = spec.per_18 || spec.of === 'holes' ? 'hole' : 'shot';
  return {
    say: (v) => `${say(v, u.unit, u.digits, u.signed)}${v === null ? '' : `${u.after}${spec.per_18 ? ' for every 18 holes' : ''}${against ? ` ${against}` : ''}`}`,
    sample: (f) => (spec.measure === 'rate' ? `${f.made!.toLocaleString('en-US')} of ${count(f.n, row)}` : spec.measure === 'count' && !spec.per_18 ? `in ${count(f.rounds, 'round')}` : `over ${count(f.n, row)}`),
    few: (f) => (f.few && f.n > 0 ? (spec.per_18 ? `, fewer than ${FEW_ROUNDS} rounds, so an early read` : `, fewer than ${FEW}, so an early read`) : ''),
  };
}

/** Best first when the question says which way is good, else highest first; the ones with too few to lean on come after. */
const ranked = (groups: readonly Group[], better: WorkOutInput['better']): Group[] =>
  [...groups].sort((a, b) => Number(a.few) - Number(b.few) || (a.value === null ? 1 : 0) - (b.value === null ? 1 : 0) || ((a.value ?? 0) - (b.value ?? 0)) * (better === 'lower' ? 1 : -1));

/** "6. " for both of two players on the same figure. One with too few chances is not placed among those who have enough. */
function placeOf(g: Group, order: readonly Group[]): string {
  if (g.value === null) return '';
  return g.few && !order[0]!.few ? 'Too few to place, ' : `${order.findIndex((x) => x.value === g.value && x.few === g.few) + 1}. `;
}

async function run(ctx: ToolContext, input: WorkOutInput): Promise<ToolResult> {
  const me = playerOf(ctx);
  const who = teamOf(ctx);
  const asked = ownOr(ctx, input.player_ids);
  const players = (asked.length ? asked : who.roster.map((p) => p.id)).map((id) => ({ id, name: nameOf(ctx, id) }));
  if (players.length === 0) return empty('There is nobody on the active roster to work this out for.');

  // Players asked about side by side are split, so none is hidden in the figure for all of them.
  const by = input.measure !== 'list' && asked.length > 1 && input.by.length < 2 && !input.by.some((b) => b.field === 'player') ? [{ field: 'player' }, ...input.by] : input.by;
  const spec: StatSpec = { of: input.of, where: input.where, measure: input.measure, made: input.made, per_18: input.per_18, by, ...(input.field && !['rate', 'count'].includes(input.measure) ? { field: input.field } : {}) };
  if (me && [...spec.by, ...spec.where, ...spec.made].some((x) => x.field === 'player')) return notice('Every figure here is your own, so there is no "player" to split or filter by.', { refused: true });
  const wrong = problemWith(spec);
  if (wrong) return notice(wrong, { refused: true });

  const scope = readScope(input, who.timezone);
  if ('error' in scope) return notice(scope.error, { refused: true });
  const used = fieldsUsed(spec);
  const everyKind = !input.round_type && used.some((f) => f.id === 'round_type');
  const days = input.from || input.to ? { from: scope.scope?.from ?? null, to: scope.scope?.to ?? null } : input.window === 'last_season' ? lastSeasonDays(new Date(), who.timezone) : { from: input.window === 'season' ? seasonStartDate(new Date(), who.timezone) : newestRoundsFloor(new Date(), who.timezone), to: null };
  const newest = input.from || input.to ? null : (NEWEST[input.window] ?? null);
  const found = await loadRounds(ctx.sb, { players, ...days, newest, round_type: input.round_type ?? null, every_kind: everyKind });
  if (!found) return failed('the rounds this needs');
  if (found.rounds.length === 0) return nothingIn(found, scope, newest, wordsFor(ctx));

  const needsShots = spec.of === 'shots' || used.some((f) => f.shots);
  const needsSg = used.some((f) => f.id === 'sg');
  const playing = [...new Set(found.rounds.map((r) => r.player_id))];
  const [play, scales] = await Promise.all([loadPlay(ctx.sb, found.rounds, needsShots), needsSg ? Promise.all(playing.map((id) => loadScale(ctx.sb, id))) : null]);
  if (!play) return failed(needsShots ? 'the shots this needs' : 'the holes this needs');
  if (scales?.some((s) => s === null)) return failed('the strokes gained yardstick', 'So no strokes gained figure was worked out.');
  const scaleOf = new Map(playing.map((id, i) => [id, scales?.[i] ?? null] as const));
  const built = buildRows(found.rounds, play.holes, play.shots, (id) => scaleOf.get(id) ?? null);

  // A question about shots is asked of the rounds that have them; the others are said, not counted as nothing.
  const counts = needsShots ? found.rounds.filter((r) => built.tracked.has(r.id)) : found.rounds;
  if (counts.length === 0) return empty(`None of ${theRounds(found.rounds.length, scope, newest)} has shots logged, and ${input.name} needs them.`);
  const inScope = new Set(counts.map((r) => r.id));
  const holes = built.holes.filter((h) => inScope.has(h.round_id));
  if (spec.measure === 'list') return listOf(ctx, input, spec, rowsThatFit(spec, spec.of === 'holes' ? holes : built.shots.filter((s) => inScope.has(s.round_id)), input.better === 'lower'), { rounds: counts.length, missing: notCovered({ totals: found.totals.length, counts: counts.length, all: found.rounds.length, more: found.more }), window: everyKind ? `${scope.words}, practice rounds included` : scope.words, one: players.length === 1 ? players[0]! : null });
  const computed = computeStat(spec, spec.of === 'holes' ? holes : built.shots.filter((s) => inScope.has(s.round_id)), holes);
  if ('error' in computed) return notice(computed.error, { refused: true });

  return answer(ctx, input, spec, computed, { players, asked, counts, totals: found.totals, all: found.rounds.length, more: found.more, words: scope.words, newest, everyKind, needsSg, scales });
}

/** Holes or shots one list shows. Enough to see what is going on, and no more than a phone or an answer can hold. */
const LIST_MAX = 40;
/** What the figure does not rest on, said with it: rounds with no holes or no shots, and rounds past the cap. */
const notCovered = (f: { totals: number; counts: number; all: number; more: number }): string[] =>
  [
    f.totals > 0 ? `${count(f.totals, 'round')} posted as a total only, with no holes, ${f.totals === 1 ? 'is' : 'are'} not in this.` : null,
    f.counts < f.all ? `${f.counts} of ${f.all} rounds have shots logged; the others are not in this.` : null,
    f.more > 0 ? `Only the newest ${count(f.all, 'round')} were read; ${f.more} older ones were not.` : null,
  ].filter((x): x is string => x !== null);
const twin = (r: Row): string => (r.twin_score == null ? '' : ` (the ${r.twin_score})`);
/** One hole or shot in full, for the model: where it was, and what happened. */
function rowWords(r: Row, of: Source, words: ReturnType<typeof wordsFor>, named: boolean): string {
  const has = (k: string) => r[k] !== null && r[k] !== undefined;
  const where = `${named ? `${r.player}, ` : ''}${dayWords(String(r.round), words)}${r.course ? `, ${r.course}` : ''}${twin(r)}, hole ${r.hole} (par ${r.par})`;
  const facts =
    of === 'holes'
      ? [has('score') ? `score ${r.score}` : 'no score', has('putts') ? `${r.putts} putts` : null, has('green_hit') ? (r.green_hit ? 'green hit' : 'green missed') : null, has('fairway_hit') ? (r.fairway_hit ? 'fairway hit' : 'fairway missed') : null, r.penalties ? `${r.penalties} penalty` : null]
      : [
          `shot ${r.shot}, ${valueWords(String(r.type))}`,
          has('from_feet') ? `from ${r.from_feet} feet` : has('from_yards') ? `from ${r.from_yards} yards${has('lie') ? `, ${r.lie}` : ''}` : 'start not logged',
          has('finish') ? `finished ${valueWords(String(r.finish))}` : 'finish not logged',
          has('miss') && r.miss !== 'none' ? `missed ${valueWords(String(r.miss))}` : null,
          r.holed ? null : has('left_feet') ? `${r.left_feet} feet left` : 'feet left not known',
          r.at_green === false && r.type === 'approach' ? 'a lay-up' : null,
        ];
  return `${where}: ${facts.filter(Boolean).join(', ')}`;
}
/** The same row for the coach's table: a phone fits three short columns, and a long one is cut before the figure that matters. */
const FINISHED: Record<string, string> = { fairway: 'in the fairway', rough: 'in the rough', sand: 'in the sand', green: 'on the green', penalty: 'with a penalty' };
const LIST_COLUMNS: Record<Source, string[]> = { holes: ['Hole', 'Score', 'Putts'], shots: ['Shot', 'From', 'Finished', 'Left'] };
function rowCells(r: Row, of: Source, words: ReturnType<typeof wordsFor>, named: boolean, year: string): string[] {
  const has = (k: string) => r[k] !== null && r[k] !== undefined;
  const day = dayWords(String(r.round), words);
  const where = `${named ? `${r.player}, ` : ''}${String(r.round).startsWith(year) ? day.replace(`, ${year}`, '') : day}${twin(r)}, hole ${r.hole}`;
  if (of === 'holes') return [`${where} (par ${r.par})`, has('score') ? String(r.score) : '\u2013', has('putts') ? String(r.putts) : '\u2013'];
  const start = has('from_feet') ? `${r.from_feet} ft` : has('from_yards') ? `${r.from_yards} yd` : null;
  return [where, [start, has('from_feet') || !has('lie') || r.lie === 'other' ? null : r.lie].filter(Boolean).join(', ') || '\u2013', r.holed ? '\u2013' : (FINISHED[String(r.finish)] ?? '\u2013'), r.holed ? 'Holed' : has('left_feet') ? `${r.left_feet} ft away` : '\u2013'];
}
function listOf(ctx: ToolContext, input: WorkOutInput, spec: StatSpec, rows: readonly Row[], f: { rounds: number; missing: string[]; window: string; one: { id: string; name: string } | null }): ToolResult {
  const words = wordsFor(ctx);
  const who = f.one?.name ?? teamOf(ctx).team_name;
  const one = spec.of === 'holes' ? 'hole' : 'shot';
  const summary = `${input.name}, ${who}, ${f.window} (${count(f.rounds, 'round')}): ${count(rows.length, one)}.`;
  const how = `${definitionOf(spec)}${spec.field ? ` In order of ${fieldOf(spec.of, spec.field)!.label}, ${input.better === 'lower' ? 'lowest' : 'highest'} first.` : ''}`;
  if (rows.length === 0) return withText({ ...empty(summary), ...(f.missing.length ? { coverage_note: f.missing.join(' ') } : {}) }, [`How it was counted: ${how}`], words);
  const shown = rows.slice(0, LIST_MAX);
  const year = rows.map((r) => String(r.round)).sort().at(-1)!.slice(0, 4);
  const cut = rows.length > shown.length ? `The ${spec.field ? 'first' : 'newest'} ${shown.length} of ${rows.length} are listed. For a figure over all of them, use a rate, a count or an average.` : null;
  return {
    ...withText(
      {
        summary,
        measurements: [],
        series: [],
        detail: { kind: 'worked_rows', name: input.name, who, how, window: f.window, rounds: f.rounds, matches: rows.length, columns: LIST_COLUMNS[spec.of], cells: shown.map((r) => rowCells(r, spec.of, words, !f.one, year)), ...(f.one ? { player_id: f.one.id } : { team_scope: true }) },
        coverage: cut || f.missing.length ? 'partial' : 'complete',
        coverage_note: [cut, ...f.missing].filter(Boolean).join(' ') || null,
        as_of: nowIso(),
        window_label: f.window,
      },
      [`How it was counted: ${how}`, ...shown.map((r) => `  ${rowWords(r, spec.of, words, !f.one)}`)],
      words,
    ),
    progress_detail: count(rows.length, one),
  };
}

/** "the 14 rounds this season", "the newest 10 rounds", "the one round since September 3". */
const theRounds = (n: number, scope: ReadScope, newest: number | null): string =>
  newest === null ? `the ${n === 1 ? 'one round' : count(n, 'round')} ${scope.when}` : `the newest ${n === 1 ? 'round' : count(n, 'round')}`;

/**
 * No round with holes to count. The coach can see on Stats the rounds that are there, so "none" is never the whole answer: it says
 * whether they were posted as totals, or were practice or nine holes. The model is told which question would reach some.
 */
function nothingIn(found: FoundRounds, scope: ReadScope, newest: number | null, words: ReturnType<typeof wordsFor>): ToolResult {
  const n = found.totals.length;
  const left = [found.practice ? count(found.practice, 'practice round') : null, found.nine ? count(found.nine, 'nine-hole round') : null].filter((x): x is string => x !== null);
  const posted = theRounds(n, scope, newest).replace(/^t/, 'T');
  const summary = n
    ? `${posted} ${n === 1 ? 'was posted as a total' : 'were posted as totals'}, with no holes, so there is nothing to count.`
    : left.length
      ? `${scope.none.replace(/\.$/, '')}: ${left.join(' and ')} ${found.practice + found.nine === 1 ? 'is' : 'are'} left out.`
      : scope.none;
  return withText(
    empty(summary),
    [
      !n && found.practice ? 'With round_type practice, the practice rounds are counted.' : null,
      n && newest === null ? 'The window last10 goes back a year, so it may reach rounds with their holes.' : null,
      n && newest !== null ? 'A wider window, or a from date, may reach rounds with their holes.' : null,
    ],
    words,
  );
}

interface Facts {
  players: Array<{ id: string; name: string }>;
  asked: string[];
  counts: Array<{ id: string; player_id: string; date: string }>;
  /** Rounds of the window posted as a total only: no holes, so in no figure here. */
  totals: Array<{ player_id: string }>;
  all: number;
  more: number;
  words: string;
  newest: number | null;
  everyKind: boolean;
  needsSg: boolean;
  scales: Array<number | null> | null;
}

function answer(ctx: ToolContext, input: WorkOutInput, spec: StatSpec, computed: Computed, f: Facts): ToolResult {
  const who = teamOf(ctx);
  const me = playerOf(ctx);
  const one = me || f.players.length === 1 ? f.players[0]! : null;
  const entity: Measurement['entity'] = one ? { kind: 'player', id: one.id, label: one.name } : { kind: 'team', id: who.team_id, label: f.asked.length ? `${f.players.length} players together` : who.team_name };
  const against = spec.field === 'sg' ? sgAgainst(ctx, f.scales?.every((s) => s === 1) ? 'pga_tour' : 'womens') : null;
  const voice = voiceFor(spec, against);
  const unit = unitFor(spec);
  const how = definitionOf(spec);
  const words = wordsFor(ctx);
  const window = f.everyKind ? `${f.words}, practice rounds included` : f.words;
  const dates = f.counts.map((r) => r.date).sort();
  const [start, end] = [dates[0] ?? null, dates[dates.length - 1] ?? null];
  // A score against par says so in its id, which is how every card knows to print its sign ("+0.6").
  const id = `worked_${slug(input.name)}${unit.unit === 'score' && unit.signed ? '_to_par' : ''}`;
  const label = (g: Group, skipPlayer = false): string => g.keys.filter((k) => !(skipPlayer && k.field === 'player')).map((k) => (k.field === 'round' ? k.label.replace(/^\d{4}-\d{2}-\d{2}/, (d) => dayWords(d, words)) : k.label)).join(', ');

  const notes = notCovered({ totals: f.totals.length, counts: f.counts.length, all: f.all, more: f.more });
  const coverage: CoverageState = notes.length ? 'partial' : 'complete';

  if (computed.overall.n === 0 && computed.overall.value === null) {
    return withText({ ...empty(`${input.name}, ${window} (${count(f.counts.length, 'round')}): ${computed.left_out.length ? 'what it needs was not logged' : `no ${spec.of} fit`}.`), coverage_note: notes.join(' ') || null }, [`How it was counted: ${how}`, leftOut(computed, spec)], words);
  }

  const counted: Measurement['sample_unit'] = spec.per_18 || spec.of === 'holes' ? 'holes' : 'shots';
  const direction: Measurement['direction'] = input.better === 'higher' ? 'higher_better' : input.better === 'lower' ? 'lower_better' : null;
  const figure = (g: Figure, e: Measurement['entity'], metric: string, name: string): Measurement => ({
    ...readFigure({
      metric_id: metric,
      metric_label: name,
      unit: unit.unit,
      value: g.value,
      entity: e,
      window_start: start,
      window_end: end,
      sample_size: g.n,
      sample_unit: counted,
      source: spec.of === 'holes' && f.counts.length === f.all ? 'holes logged' : 'shots logged',
      method: how,
      denominator: spec.measure === 'rate' ? g.n : null,
      direction,
    }),
    ...(g.few ? { coverage: 'partial' as const, coverage_note: 'Few chances, so an early read.' } : {}),
  });

  // One split by player is a ranking; everything else reads in its own order (bands, pars, months).
  const fields = spec.by.map((b) => b.field);
  const overTime = fields.find((x) => x === 'round' || x === 'month');
  const groups = fields.length === 1 && fields[0] === 'player' ? ranked(computed.groups, input.better) : computed.groups;
  const entityOf = (g: Group): Measurement['entity'] => {
    const at = fields.indexOf('player');
    const p = at === -1 ? null : f.players.find((x) => x.name === g.keys[at]!.value);
    return p ? { kind: 'player', id: p.id, label: p.name } : entity;
  };
  // Players named to be compared are the figures; the one for them together stays in the words, or the comparison would be titled with it.
  const compared = f.asked.length > 1 && fields.includes('player');
  const measurements = [
    ...(compared ? [] : [figure(computed.overall, entity, id, input.name)]),
    ...(overTime ? [] : groups.map((g) => {
      const rest = label(g, true);
      return figure(g, entityOf(g), rest ? `${id}_${slug(rest, 90)}` : id, rest ? `${input.name}, ${rest}` : input.name);
    })),
  ];

  // A line over rounds or months, or bars over bands, for each player or for them all.
  const across = fields.find((x) => x !== 'player');
  const lines = new Map<string, MeasurementSeries>();
  if (across && fields.filter((x) => x !== 'player').length === 1) {
    for (const g of computed.groups) {
      if (g.value === null) continue;
      const e = entityOf(g);
      const key = g.keys.find((k) => k.field === across)!;
      const at = across === 'round' ? String(key.value) : across === 'month' ? `${key.value}-01` : (end ?? nowIso().slice(0, 10));
      let s = lines.get(e.id);
      if (!s) lines.set(e.id, (s = { metric_id: id, metric_label: input.name, unit: unit.unit, entity: e, points: [], sample_unit: counted, window_start: start, window_end: end, as_of: nowIso(), coverage, coverage_note: notes.join(' ') || null, source: 'holes and shots logged', method: how, benchmark: null, direction }));
      s.points.push({ at, value: g.value, bucket: overTime ? null : key.label.replace(/^[a-z]/, (c) => c.toUpperCase()), sample_size: g.n });
    }
  }

  const together = f.players.length > 1 ? `${f.asked.length ? 'Together' : 'Whole team, every player\u2019s ' + spec.of + ' together'}: ` : '';
  const gap = groups.length === 2 && groups.every((g) => g.value !== null) ? Math.abs(groups[0]!.value! - groups[1]!.value!) : null;
  const ranking = fields.length === 1 && fields[0] === 'player';
  const text = [
    `How it was counted: ${how}`,
    `${together}${voice.say(computed.overall.value)}, ${voice.sample(computed.overall)}${voice.few(computed.overall)}`,
    ranking && groups.length > 1 ? `${input.better ? 'Best' : 'Highest'} first, a tie sharing its place:` : null,
    ...groups.map((g) => `  ${ranking ? placeOf(g, groups) : ''}${label(g)}: ${voice.say(g.value)}, ${voice.sample(g)}${overTime ? '' : voice.few(g)}`),
    gap !== null ? `The gap between the two: ${say(gap, unit.unit === 'percent' ? '' : unit.unit, unit.digits)}${unit.unit === 'percent' ? ' percentage points' : unit.after}.` : null,
    overTime === 'round' ? 'One round holds few chances: read the run of them, not one round.' : null,
    leftOut(computed, spec),
    f.newest !== null && f.players.length > 1 ? `The window is each player\u2019s own newest ${f.newest}.` : null,
    noRounds(f),
    nothingToCount(f, computed, fields),
  ];
  return {
    ...withText(
      {
        summary: `${input.name}, ${one ? one.name : entity.label}, ${window} (${count(f.counts.length, 'round')}).`,
        measurements,
        series: [...lines.values()],
        detail: {
          kind: 'worked_stat',
          split_by: fields,
          name: input.name,
          who: one ? one.name : entity.label,
          how,
          overall: { value: computed.overall.value, sample: voice.sample(computed.overall), few: computed.overall.few },
          rows: groups.map((g) => ({ ...Object.fromEntries(g.keys.map((k) => [k.field, k.field === 'round' ? label({ ...g, keys: [k] }) : k.label])), value: g.value, ...(g.made === null ? {} : { made: g.made }), [counted]: g.n, rounds: g.rounds, few: g.few })),
          window,
          rounds: f.counts.length,
        },
        coverage,
        coverage_note: notes.join(' ') || null,
        as_of: nowIso(),
        window_label: window,
      },
      text,
      words,
    ),
    progress_detail: count(computed.overall.n, spec.per_18 || spec.of === 'holes' ? 'hole' : 'shot'),
  };
}

/** What the figures rest on nothing for: said by field, and never taken as a miss. */
function leftOut(c: Computed, spec: StatSpec): string | null {
  if (c.left_out.length === 0) return null;
  const row = spec.of === 'holes' ? 'hole' : 'shot';
  return `Left out, not counted as misses, because it was not logged: ${c.left_out.map((l) => `${l.label} (${count(l.rows, row)})`).join(', ')}.${spec.per_18 && spec.of === 'shots' ? ' The holes they were on are out too.' : ''}`;
}
function noRounds(f: Facts): string | null {
  const played = new Set(f.counts.map((r) => r.player_id));
  const posted = new Set(f.totals.map((r) => r.player_id));
  const none = f.players.filter((p) => !played.has(p.id));
  const [totals, nothing] = [none.filter((p) => posted.has(p.id)), f.asked.length ? none.filter((p) => !posted.has(p.id)) : []].map((list) => list.map((p) => p.name).join(', '));
  return [totals ? `Posted only totals, with no holes, so no figure: ${totals}.` : null, nothing ? `No rounds that count for this: ${nothing}.` : null].filter(Boolean).join(' ') || null;
}

/** Players with rounds and no figure: said, so nobody is taken for the best, the worst or a zero by being missing. */
function nothingToCount(f: Facts, c: Computed, fields: readonly string[]): string | null {
  const at = fields.indexOf('player');
  if (at === -1) return null;
  const shown = new Set(c.groups.filter((g) => g.value !== null).map((g) => g.keys[at]!.value));
  const played = new Set(f.counts.map((r) => r.player_id));
  const none = f.players.filter((p) => played.has(p.id) && !shown.has(p.name)).map((p) => p.name);
  return none.length ? `Played, but with nothing logged that fits, so no figure: ${none.join(', ')}.` : null;
}

/** The words and the fields, from the calculator's own list. `player`: no teammates, no player to name. */
const describe = (player: boolean): string =>
  `${player ? 'A stat of yours' : 'A stat'} no other read gives, worked out from every hole or shot logged. You bring the golf: which holes or shots are the chances (where), what counts as done (made), how to split it (by). The server counts, and says how.
Of holes: three-putts from long range, where first_putt_feet gt 30, made three_putt yes. Scoring on long par 4s, where par 4 and hole_yards gt 440, average to_par. Closing holes, where hole gte 16, average to_par. Of shots: greens hit from the rough, where at_green yes and lie rough, made on_green yes.
${player ? 'Your bounce-back and birdie conversion are in get_player_stats, under splits.' : 'Bounce-back and birdie conversion for one player are in get_player_stats, under splits. To set the roster side by side count them the same way: where previous_to_par gte 1, made to_par lte -1; where green_hit yes, made to_par lte -1.'}
Hole fields: ${fieldList('holes', player)}.
Shot fields, besides the round, hole, par and course: ${fieldList('shots', player)}.
Numbers split by "cuts": [5,10,20] is 5 or less, over 5 to 10, over 10 to 20, over 20.`;

/** The stat's name inside a sentence. The row is worded before the input is checked, so a missing name is not a throw. */
const named = (i: Partial<WorkOutInput>): string => (i.name ? i.name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : 'a stat');
const step = { kind: 'calculate' as const, doneLabel: (i: WorkOutInput) => `${i.measure === 'list' ? 'Listed' : 'Worked out'} ${named(i)}` };
const progress = (i: WorkOutInput) => `${i.measure === 'list' ? 'Listing' : 'Working out'} ${named(i)}`;

export const workOutStat: ReadTool<WorkOutInput> = {
  kind: 'read',
  name: 'work_out_stat',
  description: describe(false),
  input: z.object({ ...inputFields, player_ids: z.array(z.string().uuid()).min(1).max(12).optional().describe('Left out: the whole active roster.') }),
  progress,
  step,
  run,
};

/** A player's own. There is no player to give: it is always the caller, and the rounds are read as theirs. */
export const workOutMyStat: ReadTool<WorkOutInput> = { ...workOutStat, description: describe(true), input: z.object(inputFields) };
