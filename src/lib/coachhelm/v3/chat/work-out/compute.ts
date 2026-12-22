/**
 * The counting behind `work_out_stat`. Pure: rows in, figures out, with the sample behind each and what was left out.
 *
 * One rule runs through it: what was not logged is not a miss. A row is counted only when every field the question turns on is
 * known for it; the rest are left out and said, so a stat is never made better or worse by a gap in the record.
 */
import { fieldOf, fieldsOf, PLACE_IDS, RESULTS, valueWords, type Cell, type Field, type Row, type Source } from './fields';

export const WHERE_OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'has'] as const;
export type WhereOp = (typeof WHERE_OPS)[number];
export interface Condition {
  field: string;
  op: WhereOp;
  value: string | number | boolean | Array<string | number>;
}
export const MEASURES = ['rate', 'average', 'median', 'total', 'count', 'lowest', 'highest', 'list'] as const;
export type MeasureKind = (typeof MEASURES)[number];
export interface Split {
  field: string;
  /** Upper edges of number bands: [5, 10, 20] is 5 or less, over 5 to 10, over 10 to 20, over 20. */
  cuts?: number[];
}
export interface StatSpec {
  of: Source;
  where: Condition[];
  measure: MeasureKind;
  field?: string;
  made: Condition[];
  per_18: boolean;
  by: Split[];
}

/** Groups a split may make. More is a table nobody reads on a phone, and a sign the split was meant to be in bands. */
export const GROUPS_MAX = 60;
/** Fewer holes or shots than this behind a rate or an average is said to be few. */
export const FEW = 10;
/** Fewer rounds than this behind a figure per 18 holes is said to be few. */
export const FEW_ROUNDS = 3;

export interface Figure {
  value: number | null;
  /** The rows the figure rests on: the chances of a rate, the rows averaged, the rows a count looked through. */
  n: number;
  /** For a rate: how many of `n` were done. */
  made: number | null;
  /** The rounds those rows are from. */
  rounds: number;
  few: boolean;
}
export interface Group extends Figure {
  keys: Array<{ field: string; value: Cell; label: string }>;
}
export interface Computed {
  overall: Figure;
  groups: Group[];
  /** Rows that met every filter that could be checked but had a field the question needs missing. */
  left_out: Array<{ field: string; label: string; rows: number }>;
}

const lower = (v: Cell): string => String(v).trim().toLowerCase();
const isYes = (v: Cell | Condition['value']): boolean | null => (typeof v === 'boolean' ? v : /^(yes|true)$/i.test(String(v)) ? true : /^(no|false)$/i.test(String(v)) ? false : null);
const compare = (a: number, op: WhereOp, b: number): boolean => (op === 'gt' ? a > b : op === 'gte' ? a >= b : op === 'lt' ? a < b : a <= b);

/** True, false, or null when the row does not say. */
function meets(row: Row, c: Condition, field: Field): boolean | null {
  const v = row[c.field] ?? null;
  if (v === null) return null;
  if (field.kind === 'yes_no') return c.op === 'neq' ? v !== isYes(c.value) : v === isYes(c.value);
  if (c.op === 'gt' || c.op === 'gte' || c.op === 'lt' || c.op === 'lte') return field.kind === 'number' ? compare(Number(v), c.op, Number(c.value)) : field.id === 'month' ? (lower(v) === lower(c.value as string) ? c.op.endsWith('e') : (lower(v) > lower(c.value as string)) === c.op.startsWith('g')) : null;
  const same = (x: string | number | boolean): boolean => (field.kind === 'number' ? Number(v) === Number(x) : lower(v) === lower(x) || (field.id === 'player' && row.player_id === x));
  if (c.op === 'has') return lower(v).split('_').includes(lower(c.value as string)) || lower(v) === lower(c.value as string);
  if (c.op === 'in') return (Array.isArray(c.value) ? c.value : [c.value]).some(same);
  const one = Array.isArray(c.value) ? c.value.some(same) : same(c.value);
  return c.op === 'neq' ? !one : one;
}

/** Every condition: 'none' when one cannot apply to this row (a par 3 has no fairway), false when one fails, else the first field that is not known, else true. */
function all(row: Row, conditions: readonly Condition[], source: Source): true | false | 'none' | { unknown: string } {
  let unknown: string | null = null;
  let failed = false;
  for (const c of conditions) {
    const field = fieldOf(source, c.field)!;
    const ok = meets(row, c, field);
    if (ok === null && field.absent?.(row)) return 'none';
    if (ok === false) failed = true;
    if (ok === null) unknown ??= c.field;
  }
  return failed ? false : unknown === null ? true : { unknown };
}

/** What is wrong with a question, in words the model can fix it from; null when it can be worked out. */
export function problemWith(spec: StatSpec): string | null {
  const known = () => `A ${spec.of === 'holes' ? 'hole' : 'shot'} has: ${fieldsOf(spec.of).map((f) => f.id).join(', ')}.`;
  for (const c of [...spec.where, ...spec.made]) {
    const f = fieldOf(spec.of, c.field);
    if (!f) return `There is no field "${c.field}" on ${spec.of}. ${known()}`;
    if (f.id === 'round') return '"round" can only be used to split.';
    const values = Array.isArray(c.value) ? c.value : [c.value];
    if (f.kind === 'yes_no' && (values.length !== 1 || isYes(values[0]!) === null || !['eq', 'neq'].includes(c.op))) return `"${f.id}" is yes or no: use eq with "yes" or "no".`;
    if (f.kind === 'number' && (c.op === 'has' || values.some((v) => typeof v === 'boolean' || !Number.isFinite(Number(v))))) return `"${f.id}" is a number: compare it with a number.`;
    if (f.kind === 'text') {
      if (['gt', 'gte', 'lt', 'lte'].includes(c.op) && f.id !== 'month') return `"${f.id}" is not a number, so ${c.op} does not apply.`;
      const wrong = f.values && c.op !== 'has' ? values.find((v) => !f.values!.includes(lower(v as Cell))) : undefined;
      if (wrong !== undefined) return `"${f.id}" is never "${wrong}". It is one of: ${f.values!.join(', ')}.`;
    }
  }
  if (spec.measure === 'rate' && spec.made.length === 0) return 'A rate needs "made": what counts as done among the holes or shots that count.';
  if (spec.measure !== 'rate' && spec.made.length > 0) return '"made" belongs to a rate. For a count, put the condition in "where".';
  if (spec.measure === 'list' && (spec.per_18 || spec.by.length > 0)) return `A list is the ${spec.of} themselves: it takes "where", and "field" to put them in order.`;
  if (!['rate', 'count', 'list'].includes(spec.measure) || (spec.measure === 'list' && spec.field)) {
    const f = spec.field ? fieldOf(spec.of, spec.field) : null;
    if (!f) return `${spec.measure} needs "field": the number to work on. ${known()}`;
    if (f.kind !== 'number') return `"${f.id}" is not a number, so it has no ${spec.measure}. Use a rate or a count.`;
  }
  if (spec.per_18 && !['count', 'total'].includes(spec.measure)) return 'per_18 goes with a count or a total.';
  if (new Set(spec.by.map((b) => b.field)).size !== spec.by.length) return 'Split by two different fields.';
  for (const b of spec.by) {
    const f = fieldOf(spec.of, b.field);
    if (!f) return `There is no field "${b.field}" on ${spec.of}. ${known()}`;
    if (b.cuts?.length && f.kind !== 'number') return `"${f.id}" is not a number, so it takes no cuts.`;
  }
  return null;
}

/** Every field a question touches. */
export const fieldsUsed = (spec: StatSpec): Field[] => [...spec.where.map((c) => c.field), ...spec.made.map((c) => c.field), ...(spec.field ? [spec.field] : []), ...spec.by.map((b) => b.field)].flatMap((id) => fieldOf(spec.of, id) ?? []);

const UNIT_AFTER: Partial<Record<string, string>> = { yards: ' yards', feet: ' feet' };
const signed = (n: number): string => String(n).replace(/^-/, '\u2212');

/** A number that only comes whole: a hole, a score, a count of putts. A distance and strokes gained do not. */
const isWhole = (f: Field): boolean => f.unit === null || f.unit === 'score' || f.unit === 'count';

/** Which band a number is in, (lo, hi] as every distance band in the app is, and how a coach says it: "10 to 20 feet", and holes "10 to 18". */
function bandOf(v: number, cuts: readonly number[], f: Field): { order: number; label: string } {
  const after = f.unit ? (UNIT_AFTER[f.unit] ?? '') : '';
  const i = cuts.findIndex((c) => v <= c);
  if (i === 0) return { order: 0, label: `${signed(cuts[0]!)}${after} or less` };
  // The next whole number after the band below: holes "9 or less" is followed by "10 or more".
  const from = cuts.at(i === -1 ? -1 : i - 1)! + (isWhole(f) ? 1 : 0);
  if (i === -1) return { order: cuts.length, label: isWhole(f) ? `${signed(from)} or more` : `over ${signed(from)}${after}` };
  return { order: i, label: from === cuts[i] ? signed(from) : `${signed(from)} to ${signed(cuts[i]!)}${after}` };
}

interface Key {
  id: string;
  order: number | string;
  value: Cell;
  label: string;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-10" as "October 2026". */
const monthWords = (m: string): string => (/^\d{4}-\d{2}$/.test(m) && MONTHS[Number(m.slice(5)) - 1] ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : m);
const TEXT_ORDER: Record<string, readonly string[]> = { result: RESULTS, hole_result: RESULTS };

function keyOf(row: Row, split: Split, field: Field): Key | null {
  const v = row[split.field] ?? null;
  if (v === null) return null;
  if (split.cuts?.length) {
    const cuts = [...new Set(isWhole(field) ? split.cuts.map(Math.floor) : split.cuts)].sort((a, b) => a - b);
    const band = bandOf(Number(v), cuts, field);
    return { id: `band ${band.order}`, order: band.order, value: band.label, label: band.label };
  }
  if (field.id === 'player') return { id: row.player_id, order: lower(v), value: v, label: String(v) };
  if (field.id === 'round') return { id: row.round_id, order: `${v} ${row.round_id}`, value: v, label: `${v}${row.course ? `, ${row.course}` : ''}${row.twin_score == null ? '' : ` (the ${row.twin_score})`}` };
  if (field.kind === 'number') return { id: String(v), order: Number(v), value: v, label: field.id === 'par' ? `par ${v}s` : field.id === 'hole' ? `hole ${v}` : `${signed(Number(v))}${field.unit ? (UNIT_AFTER[field.unit] ?? '') : ''}` };
  if (field.kind === 'yes_no') return { id: String(v), order: v ? 0 : 1, value: v, label: `${field.label}, ${v ? 'yes' : 'no'}` };
  const order = (TEXT_ORDER[field.id] ?? field.values)?.indexOf(String(v)) ?? -1;
  return { id: String(v), order: order === -1 ? String(v) : order, value: v, label: field.id === 'month' ? monthWords(String(v)) : field.id === 'nine' ? `${v} nine` : field.id === 'round_type' ? `${v} rounds` : valueWords(String(v)) };
}

const byOrder = (a: Key['order'], b: Key['order']): number => (typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === 'number' ? -1 : typeof b === 'number' ? 1 : a < b ? -1 : a > b ? 1 : 0);
const decimals = (v: number, d: number): number => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d;

const roundsOf = (rows: readonly Row[]): number => new Set(rows.map((r) => r.round_id)).size;

/**
 * One figure over rows already known to count. `holes`: the holes a per-18 figure is spread over. `looked`: every row a count or a total
 * could have counted and was logged well enough to tell. None of those is no answer; some of those and nothing counted is a true zero.
 */
function figureOf(spec: StatSpec, counted: readonly Row[], holes: number, looked: readonly Row[]): Figure {
  const rounds = roundsOf(counted);
  if (spec.measure === 'rate') {
    const made = counted.filter((r) => all(r, spec.made, spec.of) === true).length;
    return { value: counted.length ? decimals((made / counted.length) * 100, 1) : null, n: counted.length, made, rounds, few: counted.length < FEW };
  }
  const per18 = (v: number): number | null => (spec.per_18 ? (holes > 0 ? decimals((v / holes) * 18, 2) : null) : decimals(v, 2));
  if (spec.measure === 'count') return { value: spec.per_18 || looked.length ? per18(counted.length) : null, n: spec.per_18 ? holes : looked.length, made: null, rounds: roundsOf(looked), few: spec.per_18 && holes < FEW_ROUNDS * 18 };
  const xs = counted.map((r) => Number(r[spec.field!])).sort((a, b) => a - b);
  if (xs.length === 0) {
    const over = spec.measure !== 'total' ? 0 : spec.per_18 ? holes : looked.length;
    return { value: over > 0 ? 0 : null, n: over, made: null, rounds: over > 0 ? roundsOf(looked) : 0, few: spec.measure !== 'total' || (spec.per_18 && holes < FEW_ROUNDS * 18) };
  }
  const sum = xs.reduce((a, b) => a + b, 0);
  const mid = Math.floor(xs.length / 2);
  if (spec.measure === 'total') return { value: per18(sum), n: spec.per_18 ? holes : xs.length, made: null, rounds, few: spec.per_18 && holes < FEW_ROUNDS * 18 };
  const value = spec.measure === 'average' ? sum / xs.length : spec.measure === 'median' ? (xs.length % 2 ? xs[mid]! : (xs[mid - 1]! + xs[mid]!) / 2) : spec.measure === 'lowest' ? xs[0]! : xs[xs.length - 1]!;
  return { value: decimals(value, 2), n: xs.length, made: null, rounds, few: xs.length < FEW };
}

/** The rows a question is about, newest round first and in the order they were played: what stands behind a figure, to be looked at. */
export function rowsThatFit(spec: StatSpec, rows: readonly Row[], lowestFirst = false): Row[] {
  const at = (r: Row, k: string) => Number(r[k] ?? 0);
  // By the field asked for, highest first unless lower is better; a row without it comes last.
  const byField = (a: Row, b: Row): number => {
    const [x, y] = [a[spec.field ?? ''] ?? null, b[spec.field ?? ''] ?? null];
    return x === null || y === null ? Number(x === null) - Number(y === null) : (Number(y) - Number(x)) * (lowestFirst ? -1 : 1);
  };
  return rows
    .filter((r) => all(r, spec.where, spec.of) === true)
    .sort((a, b) => byField(a, b) || String(b.round).localeCompare(String(a.round)) || a.round_id.localeCompare(b.round_id) || at(a, 'hole') - at(b, 'hole') || at(a, 'shot') - at(b, 'shot'));
}

/**
 * The figure for all the rows, then for each group. `scope` is every hole the rows could have come from (for a figure per 18
 * holes): the caller has already kept it to holes with shots logged when the question needs one.
 */
export function computeStat(spec: StatSpec, rows: readonly Row[], scope: readonly Row[]): Computed | { error: string } {
  const missing = new Map<string, number>();
  const splits = spec.by.map((b) => ({ split: b, field: fieldOf(spec.of, b.field)! }));
  const number = spec.field && spec.measure !== 'rate' && spec.measure !== 'count' ? fieldOf(spec.of, spec.field) : null;
  let counted: Row[] = [];
  const groups = new Map<string, { keys: Key[]; rows: Row[]; looked: Row[] }>();
  const groupFor = (keys: Key[]) => {
    const id = keys.map((k) => k.id).join('|');
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { keys, rows: [], looked: [] }));
    return g;
  };

  // A count or a total has true zeros: a player with no three-putts belongs in a list of who three-putts least. So every row that could
  // have counted is looked at: one of the rounds, holes and bands asked about, whatever happened on it.
  const tally = spec.measure === 'count' || spec.measure === 'total';
  const setting = spec.where.filter((c) => fieldOf(spec.of, c.field)!.round || PLACE_IDS.has(c.field) || spec.by.some((b) => b.field === c.field));
  const onShots = spec.of === 'shots' || fieldsUsed(spec).some((f) => f.shots);
  const looked: Row[] = [];
  /** Holes where the record cannot say: out of what a figure per 18 is spread over, or a gap in it would read as a zero. */
  const unsaid = new Set<string>();
  const holeOf = (r: Row): string => `${r.round_id}|${r.hole}`;
  const lookAt = (row: Row) => {
    if (tally && row.has_shots !== false && all(row, setting, spec.of) === true) looked.push(row);
  };
  for (const row of rows) {
    // Not one of the holes or shots asked about: passed over, and nothing to say about it.
    const fits = all(row, spec.where, spec.of);
    if (fits === false || fits === 'none') {
      lookAt(row);
      continue;
    }
    const done = spec.made.length ? all(row, spec.made, spec.of) : true;
    if (done === 'none') continue;
    const keys = splits.map(({ split, field }) => keyOf(row, split, field));
    // One of them, but something the question turns on was not logged: left out of every figure, and counted as left out.
    const gap =
      (fits !== true ? fits.unknown : null) ??
      (typeof done === 'object' ? done.unknown : null) ??
      (number && (row[number.id] ?? null) === null ? number.id : null) ??
      splits.find((_s, i) => keys[i] === null)?.field.id ??
      null;
    if (gap !== null) {
      if (!fieldOf(spec.of, gap)!.absent?.(row)) {
        missing.set(gap, (missing.get(gap) ?? 0) + 1);
        unsaid.add(holeOf(row));
      }
      continue;
    }
    counted.push(row);
    lookAt(row);
  }
  // Per 18, a hole is in or out whole: its other shots do not count over a hole that is not there.
  if (spec.per_18) counted = counted.filter((r) => !unsaid.has(holeOf(r)));
  if (splits.length > 0) {
    const keysOf = (row: Row): Key[] | null => {
      const keys = splits.map(({ split, field }) => keyOf(row, split, field));
      return keys.every((k): k is Key => k !== null) ? keys : null;
    };
    for (const row of counted) groupFor(keysOf(row)!).rows.push(row);
    // A bare number (a length, a distance) has no list of groups to fill in; everything else has: the players, months, pars and bands there were.
    const listed = splits.every(({ split, field }) => field.kind !== 'number' || split.cuts?.length || field.id === 'par' || field.id === 'hole');
    for (const row of looked) {
      const keys = keysOf(row);
      if (keys && (listed || groups.has(keys.map((k) => k.id).join('|')))) groupFor(keys).looked.push(row);
    }
  }
  if (groups.size > GROUPS_MAX) {
    const wide = splits.find(({ split, field }) => field.kind === 'number' && !split.cuts?.length);
    return { error: `That split makes ${groups.size} groups. ${wide ? `Give "${wide.field.id}" cuts, such as [${wide.field.unit === 'feet' ? '5, 10, 20' : '100, 150, 200'}]` : 'Split by one field, or ask for fewer players'}.` };
  }

  // A figure per 18 holes is spread over every hole of the rounds asked about: "birdies on par 5s" over all of them, "in tournaments" over those rounds.
  const ofRounds = spec.where.filter((c) => fieldOf(spec.of, c.field)!.round);
  const spread = spec.per_18 ? scope.filter((h) => all(h, ofRounds, 'holes') === true && !unsaid.has(holeOf(h)) && !(onShots && h.has_shots === false)) : [];
  // A group that is a part of the rounds (a player, a month) is spread over its own holes; one that is a part of a round (a par, a band) over all of them.
  const holesFor = (keys: Key[]): number => {
    const whole = splits.flatMap(({ split, field }, i) => (field.round ? [{ split, field, id: keys[i]!.id }] : []));
    return whole.length === 0 ? spread.length : spread.filter((h) => whole.every(({ split, field, id }) => keyOf(h, split, field)?.id === id)).length;
  };
  const out: Group[] = [...groups.values()]
    .sort((a, b) => a.keys.reduce((d, k, i) => d || byOrder(k.order, b.keys[i]!.order), 0))
    .map((g) => ({ ...figureOf(spec, g.rows, holesFor(g.keys), g.looked), keys: g.keys.map((k, i) => ({ field: splits[i]!.field.id, value: k.value, label: k.label })) }));

  return {
    overall: figureOf(spec, counted, spread.length, looked),
    groups: out,
    left_out: [...missing.entries()].map(([id, count]) => ({ field: id, label: fieldOf(spec.of, id)!.label, rows: count })).sort((a, b) => b.rows - a.rows),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The definition, said back
// ---------------------------------------------------------------------------------------------------------------------

const OP_WORDS: Record<WhereOp, string> = { eq: 'is', neq: 'is not', gt: 'is over', gte: 'is at least', lt: 'is under', lte: 'is at most', in: 'is', has: 'includes' };

function conditionWords(c: Condition, source: Source): string {
  const f = fieldOf(source, c.field)!;
  if (f.kind === 'yes_no') return f.says![isYes(c.value) === (c.op !== 'neq') ? 'yes' : 'no'];
  const one = (v: string | number | boolean): string => (typeof v === 'number' || f.kind === 'number' ? signed(Number(v)) : f.id === 'month' ? monthWords(String(v)) : valueWords(String(v)));
  const values = (Array.isArray(c.value) ? c.value : [c.value]).map(one);
  const said = values.length > 1 ? `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}` : values[0]!;
  return `${f.label} ${OP_WORDS[c.op]} ${said}${f.unit ? (UNIT_AFTER[f.unit] ?? '') : ''}`;
}

/**
 * What was counted, written from the question the server actually ran and never from the model's own description of it: the
 * definition a coach is shown is the one behind the figure.
 */
export function definitionOf(spec: StatSpec): string {
  const of = spec.of === 'holes' ? 'holes' : 'shots';
  const join = (cs: readonly Condition[]) => cs.map((c) => conditionWords(c, spec.of)).join(', and ');
  const from = spec.where.length ? `${of} where ${join(spec.where)}` : `all ${of}`;
  // Only a distance can fall on an edge between two bands: whole numbers are named by the ones they hold.
  const edges = spec.by.some((b) => b.cuts?.length && !isWhole(fieldOf(spec.of, b.field)!)) ? ' Each band includes its upper end.' : '';
  if (spec.measure === 'rate') return `Of ${spec.where.length ? `the ${from}` : from}, the share where ${join(spec.made)}.${edges}`;
  if (spec.measure === 'list') return `Every one of ${from}.`.replace('of all', 'of the').replace('of holes', 'of the holes').replace('of shots', 'of the shots');
  const per = spec.per_18 ? ', for every 18 holes played' : '';
  if (spec.measure === 'count') return `The number of ${from}${per}.${edges}`;
  const label = fieldOf(spec.of, spec.field!)!.label;
  const word = { average: 'The average', median: 'The middle value of', total: 'The total', lowest: 'The lowest', highest: 'The highest' }[spec.measure];
  return `${word} ${label} over ${from}${per}.${edges}`;
}
