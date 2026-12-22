import 'server-only';
import { createHash } from 'node:crypto';
import type { Measurement, MeasurementSeries, ToolEnvelope } from '../provenance';
import { uiOnlyOf } from '../ui-only';
import {
  COMPOSITION_SCHEMA_V2,
  COMPOSITION_SCHEMA_VERSION,
  MissShotsResolved,
  ResolvedBlock,
  ValidatedComposition,
  blockProblem,
  type ChartBlock,
  type ChartSpec,
  type CompositionBlockSpec,
  type CompositionBlockSpecV2,
  type CompositionSpec,
} from './composition';

/**
 * Turn the model's design into a drawable composition.
 *
 * Each block is resolved against the reads made this turn, and only those: a
 * figure is copied from a `Measurement` or `MeasurementSeries`, never taken from
 * the spec. A block that cannot be drawn honestly is dropped and the model is
 * told why in words; a composition with no figure left is refused, and the
 * generic evidence blocks draw instead.
 */

export type CompositionResult =
  /** `dropped`: what the coach does not see. `adjusted`: what is drawn, but not quite as designed. Both go back to the model in words. */
  | { ok: true; composition: ValidatedComposition; dropped: string[]; adjusted: string[] }
  | { ok: false; reason: 'nothing_to_draw' | 'invalid_composition'; message: string; dropped: string[] };

/** Below this a "trend" is a change between two rounds, not a trend. Same rule as the chat's renderers. */
const MIN_TREND_POINTS = 3;
/** A whole college roster: past this a comparison stops being readable on a phone. */
const MAX_COMPARE_PLAYERS = 12;

const hasDigit = (s: string) => /\p{N}/u.test(s);

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

// What the composition drew, by full content: two reads of the same metric over
// different windows are different observations, and drawing one must not hide the other.
const key = (m: Measurement) => canonical(m);
/** One player's one metric: where two reads must agree, or the later one wins. */
const slot = (m: Measurement) => `${m.entity.id}|${m.metric_id}`;
const seriesKey = (s: MeasurementSeries) => canonical(s);
const isBucketSeries = (s: MeasurementSeries) => s.points.some((p) => p.bucket !== null);
const drawable = (m: Measurement) => m.value !== null && m.coverage !== 'unavailable';

type Resolve = { ok: true; block: ResolvedBlock; drawn: { m: Measurement[]; s: MeasurementSeries[] }; notes?: string[]; adjusted?: string[] } | { ok: false; why: string };

/* ------------------------------------------------------------------------------------------------ the chart grammar */

/** Past these a chart stops reading on a phone: rows on one axis, small panels, lines on one panel. */
const MAX_CHART_ROWS = 14;
const MAX_PANELS = 6;
const MAX_LINES = 4;
/** A dot plot can set this many players side by side on each measure; more is a split. */
const MAX_DOT_GROUPS = 4;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Every way the model may name a round's point: its date as stored, "Sep 27", "27 Sep". */
function dateNames(at: string): string[] {
  const day = at.slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return [norm(at)];
  const mon = MONTHS[Number(m[2]) - 1];
  const d = String(Number(m[3]));
  return [day, `${mon} ${d}`, `${d} ${mon}`];
}

/** The things on a chart a highlight or a note can name, each under the key the browser lays it out by. */
function placesOf(ms: readonly Measurement[], series: readonly MeasurementSeries[]): Map<string, string> {
  const places = new Map<string, string>();
  const add = (name: string, key: string) => {
    const n = norm(name);
    if (n && !places.has(n)) places.set(n, key);
  };
  for (const m of ms) {
    add(m.entity.id, m.entity.id);
    add(m.entity.label, m.entity.id);
    add(m.metric_id, m.metric_id);
    add(m.metric_label, m.metric_id);
  }
  for (const s of series) {
    add(s.entity.id, s.entity.id);
    add(s.entity.label, s.entity.id);
    add(s.metric_id, s.metric_id);
    add(s.metric_label, s.metric_id);
    for (const p of s.points) {
      if (p.bucket !== null) add(p.bucket, p.bucket);
      else for (const n of dateNames(p.at)) add(n, p.at.slice(0, 10));
    }
  }
  return places;
}

/** Signed figures, such as strokes gained: a diverging chart and a zero line are for these. */
const signedUnit = (unit: Measurement['unit']) => unit === 'strokes';

function chartReferences(
  kind: ChartSpec['reference'],
  ms: readonly Measurement[],
  series: readonly MeasurementSeries[],
): { refs: ChartBlock['references']; why: string | null } {
  const refs: ChartBlock['references'] = {};
  if (kind === 'none') return { refs, why: null };
  const metrics = new Map<string, Measurement['unit']>();
  for (const x of [...ms, ...series]) metrics.set(x.metric_id, x.unit);
  for (const [metric, unit] of metrics) {
    if (kind === 'zero') {
      if (signedUnit(unit)) refs[metric] = { kind: 'zero', label: 'Level with the baseline', value: 0 };
      continue;
    }
    const comparison = ms.flatMap((m) => (m.metric_id === metric ? (m.comparisons ?? []) : [])).find((c) => c.kind === kind && c.value !== null);
    if (comparison) {
      refs[metric] = { kind, label: comparison.label, value: comparison.value! };
      continue;
    }
    if (kind === 'tour') {
      const bench = [...ms, ...series].find((x) => x.metric_id === metric && x.benchmark && !x.benchmark.omitted_for_cohort)?.benchmark;
      if (bench) refs[metric] = { kind: 'tour', label: bench.source, value: bench.value };
    }
  }
  const why = Object.keys(refs).length === 0 ? `no ${kind === 'zero' ? 'zero line for figures that are not signed' : kind === 'team' ? 'team average' : 'Tour figure'} in those reads, so the chart has no reference line` : null;
  return { refs, why };
}

/**
 * How a chart's figures are laid out when the design names one thing twice or leaves a choice open. Only the layout is settled here, never
 * which figure is drawn or its value, and the model is told. Refusing instead cost the coach another model call each time (production, 15 Nov
 * to 18 Dec 2026: 14 of 22 visuals were refused, nearly all for a slip like these).
 */
function settleSplit(by: 'player' | 'metric', split: ChartSpec['split'], players: number, metrics: number): { by: 'player' | 'metric'; split: ChartSpec['split']; adjusted: string | null } {
  // One player, several measures: the measures run along the axis whatever the design called it.
  if (by === 'player' && players === 1 && metrics > 1 && split !== 'metric') return { by: 'metric', split: 'none', adjusted: 'one player, so the measures run along the axis' };
  if (by === 'metric' && split === 'metric') return players > 1 ? { by, split: 'player', adjusted: 'one panel per player' } : { by, split: 'none', adjusted: 'one panel, because there is one player' };
  if (by === 'player' && split === 'player') return metrics > 1 ? { by, split: 'metric', adjusted: 'one panel per measure' } : { by, split: 'none', adjusted: 'one panel, because there is one measure' };
  if (by === 'player' && split === 'none' && metrics > 1 && metrics <= MAX_PANELS) return { by, split: 'metric', adjusted: 'one panel per measure' };
  return { by, split, adjusted: null };
}

function resolveChart(block: ChartSpec, evidence: ReadonlyMap<string, ToolEnvelope>): Resolve {
  const adjusted: string[] = [];
  const title = block.title && hasDigit(block.title) ? null : (block.title ?? null);
  if (block.title && title === null) adjusted.push('its own title held a number and was left out');
  let by = block.by;
  let split = block.split;
  const envs: ToolEnvelope[] = [];
  for (const ref of block.refs) {
    const e = evidence.get(ref);
    if (!e || e.coverage === 'unavailable') return { ok: false, why: `no usable read named ${ref} this answer` };
    envs.push(e);
  }
  const want = block.metricIds ? new Set(block.metricIds) : null;
  let ms: Measurement[] = [];
  let series: MeasurementSeries[] = [];

  if (block.by === 'player' || block.by === 'metric') {
    if (block.mark === 'line') return { ok: false, why: 'a line runs over rounds; use by "round", or a bar or dot mark' };
    const bySlot = new Map<string, Measurement>();
    for (const m of envs.flatMap((e) => e.measurements)) {
      if (!drawable(m) || (want && !want.has(m.metric_id))) continue;
      const had = bySlot.get(slot(m));
      if (had && had.value !== m.value && had.window_start === m.window_start && had.window_end === m.window_end) return { ok: false, why: `two reads disagree on ${m.metric_label}` };
      bySlot.set(slot(m), m);
    }
    ms = [...bySlot.values()];
    // Bars either side of zero are for strokes gained. With no measure named, the read's other figures are not part of that chart.
    if (block.mark === 'diverging' && !want && ms.some((m) => signedUnit(m.unit)) && !ms.every((m) => signedUnit(m.unit))) {
      ms = ms.filter((m) => signedUnit(m.unit));
      adjusted.push('only the strokes gained figures are drawn');
    }
    const players = new Set(ms.map((m) => m.entity.id));
    const metrics = new Set(ms.map((m) => m.metric_id));
    if (ms.length < 2) return { ok: false, why: 'a chart needs at least two figures; one figure is a kpis block' };
    const settled = settleSplit(block.by, block.split, players.size, metrics.size);
    by = settled.by;
    split = settled.split;
    if (settled.adjusted) adjusted.push(settled.adjusted);
    if (by === 'player' && metrics.size > 1 && split !== 'metric') return { ok: false, why: 'several measures by player: name one with metricIds, or split by metric' };
    if (by === 'metric') {
      if (players.size > 1 && split !== 'player' && !(block.mark === 'dot' && players.size <= MAX_DOT_GROUPS)) {
        return { ok: false, why: `several players by metric: split by player, or use dots for up to ${MAX_DOT_GROUPS} players` };
      }
      if (new Set(ms.map((m) => m.unit)).size > 1) return { ok: false, why: 'measures on one axis must share a unit; split by metric instead' };
    }
    const panels = split === 'player' ? players.size : split === 'metric' ? metrics.size : 1;
    if (panels > MAX_PANELS) return { ok: false, why: `at most ${MAX_PANELS} panels; narrow the players or measures` };
    const rows = by === 'player' ? players.size : metrics.size;
    if (rows > MAX_CHART_ROWS) return { ok: false, why: `at most ${MAX_CHART_ROWS} rows on one axis; rank the top ones` };
    if (block.mark === 'diverging' && !ms.every((m) => signedUnit(m.unit))) return { ok: false, why: 'diverging is for signed figures, such as strokes gained' };
  } else {
    const bucketed = block.by === 'band';
    series = envs.flatMap((e) => e.series).filter((x) => isBucketSeries(x) === bucketed && (!want || want.has(x.metric_id)));
    if (series.length === 0) return { ok: false, why: bucketed ? 'those reads have no distance bands' : 'those reads have no series over rounds' };
    const short = series.filter((x) => x.points.length < (bucketed ? 2 : MIN_TREND_POINTS));
    series = series.filter((x) => !short.includes(x));
    if (series.length === 0) return { ok: false, why: bucketed ? 'bars need at least two bands' : `a chart over rounds needs at least ${MIN_TREND_POINTS} rounds` };
    const entities = new Set(series.map((x) => x.entity.id));
    const metrics = new Set(series.map((x) => x.metric_id));
    const panels = block.split === 'player' ? entities.size : block.split === 'metric' ? metrics.size : 1;
    if (panels > MAX_PANELS) return { ok: false, why: `at most ${MAX_PANELS} panels; narrow the players or measures` };
    const perPanel = Math.ceil(series.length / panels);
    if (perPanel > MAX_LINES) return { ok: false, why: `at most ${MAX_LINES} series on one panel; split by player or by metric` };
    if (block.split !== 'metric' && new Set(series.map((x) => x.unit)).size > 1) return { ok: false, why: 'series on one panel must share a unit; split by metric' };
    if (block.mark === 'diverging' && !series.every((x) => signedUnit(x.unit))) return { ok: false, why: 'diverging is for signed figures, such as strokes gained' };
    if (block.mark !== 'line' && block.mark !== 'dot' && perPanel > 2) return { ok: false, why: 'bars hold two series a row at most; use dots, or split by player or by metric' };
    if (series.some((x) => x.points.length > 40)) return { ok: false, why: 'at most forty points a series; use a shorter window' };
  }

  const notes: string[] = [];
  const places = placesOf(ms, series);
  const highlight = [...new Set(block.highlight.map((h) => places.get(norm(h))).filter((k): k is string => !!k))];
  if (highlight.length < block.highlight.length) notes.push('a highlight named nothing on the chart and was left out');
  const pinned: ChartBlock['notes'] = [];
  for (const n of block.notes) {
    if (hasDigit(n.text)) {
      notes.push('a chart note may not contain a number and was left out');
      continue;
    }
    const key = places.get(norm(n.on));
    if (!key) {
      notes.push(`a note on "${n.on}" named nothing on the chart and was left out`);
      continue;
    }
    pinned.push({ key, text: n.text });
  }
  const { refs, why } = chartReferences(block.reference, ms, series);
  if (why) notes.push(why);

  return {
    ok: true,
    block: { type: 'chart', mark: block.mark, by, split, sort: block.sort, title, measurements: ms, series, references: refs, highlight, notes: pinned },
    drawn: { m: ms, s: series },
    notes,
    adjusted,
  };
}

/** A shot or engine block: figures come from the read's `detail`, and a ref that isn't that kind of read is refused. */
function resolveV2(block: Exclude<CompositionBlockSpecV2, CompositionBlockSpec | ChartSpec>, evidence: ReadonlyMap<string, ToolEnvelope>): Resolve {
  const d = evidence.get(block.ref)?.detail as Record<string, unknown> | undefined;
  const none = { ok: false as const, why: `read ${block.ref} is not a read this block can draw` };
  const drawn = { m: [], s: [] };
  if (!d) return { ok: false, why: `no usable read named ${block.ref} this answer` };
  if (block.type === 'miss_pattern') {
    if (d.kind !== 'miss_pattern') return none;
    const p = d.pattern as { total: number; no_direction: number; inside_15: number; inside_25: number; wedges: Array<{ direction: string; count: number; avg_left_ft: number | null }> };
    // The shots behind each wedge (the Miss Compass), only where the read kept them (its team's flag) and only as the read
    // kept them: each direction's count must be its wedge's, or none are drawn. The model never names a shot.
    const kept = MissShotsResolved.omit({ ref: true }).safeParse(uiOnlyOf(d)?.miss_shots);
    const agrees = kept.success && p.wedges.every((w) => (kept.data.directions[w.direction]?.count ?? 0) === w.count);
    const shots = agrees ? { shots: { ref: block.ref, ...kept.data } } : {};
    return { ok: true, block: { type: 'miss_pattern', total: p.total, no_direction: p.no_direction, inside_15: p.inside_15, inside_25: p.inside_25, wedges: p.wedges, ...shots }, drawn };
  }
  if (block.type === 'putt_profile') {
    if (d.kind !== 'putt_profile') return none;
    return { ok: true, block: { type: 'putt_profile', buckets: (d.profile as { buckets: Array<{ id: string; label: string; attempts: number; made: number; rate: number | null }> }).buckets }, drawn };
  }
  if (block.type === 'season_compare') {
    if (d.kind !== 'season_compare') return none;
    const x = d as unknown as { metric: string; this_season: { mean: number; lo: number; hi: number; n: number } | null; last_season: { mean: number; lo: number; hi: number; n: number } | null; method: string };
    return { ok: true, block: { type: 'season_compare', metric: x.metric, this_season: x.this_season, last_season: x.last_season, method: x.method }, drawn };
  }
  if (d.kind !== 'hole_strip') return none;
  const holes = (d.holes as Array<{ hole_number: number; par: number; score?: number | null; team?: { to_par: number | null } }>).map((h) => ({ hole_number: h.hole_number, to_par: h.team?.to_par ?? (h.score != null ? h.score - h.par : null) }));
  return { ok: true, block: { type: 'hole_strip', holes }, drawn };
}

function resolveBlock(block: CompositionBlockSpecV2, evidence: ReadonlyMap<string, ToolEnvelope>): Resolve {
  if (block.type === 'chart') return resolveChart(block, evidence);
  if (block.type === 'miss_pattern' || block.type === 'putt_profile' || block.type === 'season_compare' || block.type === 'hole_strip') return resolveV2(block, evidence);
  const read = (ref: string): ToolEnvelope | null => {
    const e = evidence.get(ref);
    return e && e.coverage !== 'unavailable' ? e : null;
  };
  const missing = (ref: string) => ({ ok: false as const, why: `no usable read named ${ref} this answer` });

  switch (block.type) {
    case 'note': {
      if (hasDigit(block.text)) return { ok: false, why: 'a note may not contain a number' };
      return { ok: true, block: { type: 'note', kind: block.kind, text: block.text }, drawn: { m: [], s: [] } };
    }
    case 'headline': {
      const e = read(block.ref);
      if (!e) return missing(block.ref);
      const m = e.measurements.find((x) => x.metric_id === block.metricId && drawable(x));
      if (!m) return { ok: false, why: `read ${block.ref} has no figure for ${block.metricId}` };
      if (block.label && hasDigit(block.label)) return { ok: false, why: 'a headline label may not contain a number' };
      return { ok: true, block: { type: 'headline', measurement: m, label: block.label ?? null }, drawn: { m: [m], s: [] } };
    }
    case 'kpis': {
      const e = read(block.ref);
      if (!e) return missing(block.ref);
      const want = block.metricIds ? new Set(block.metricIds) : null;
      const ms = e.measurements.filter((x) => drawable(x) && (!want || want.has(x.metric_id))).slice(0, 6);
      if (ms.length === 0) return { ok: false, why: `read ${block.ref} has none of those figures` };
      return { ok: true, block: { type: 'kpis', measurements: ms }, drawn: { m: ms, s: [] } };
    }
    case 'trend': {
      const e = read(block.ref);
      if (!e) return missing(block.ref);
      const s = e.series.find((x) => !isBucketSeries(x) && (!block.metricId || x.metric_id === block.metricId));
      if (!s) return { ok: false, why: `read ${block.ref} has no series over time` };
      if (s.points.length < MIN_TREND_POINTS) {
        return { ok: false, why: `a trend needs at least ${MIN_TREND_POINTS} rounds and this read has ${s.points.length}` };
      }
      // A benchmark is only drawn when the read carried a real one; otherwise the player's own average stands in.
      const reference =
        block.reference === 'benchmark' && !(s.benchmark && !s.benchmark.omitted_for_cohort) ? 'average' : block.reference;
      // The series' own mean measurement (`<metric>_mean`) is what the reference line already says.
      const mean = e.measurements.filter((x) => x.metric_id === `${s.metric_id}_mean` && x.entity.id === s.entity.id);
      return { ok: true, block: { type: 'trend', series: s, reference }, drawn: { m: mean, s: [s] } };
    }
    case 'bars': {
      const e = read(block.ref);
      if (!e) return missing(block.ref);
      const bands = e.series.find((x) => isBucketSeries(x) && (!block.metricId || x.metric_id === block.metricId));
      if (bands) {
        if (bands.points.length < 2) return { ok: false, why: 'bars need at least two bands' };
        // By name however it is cased: the read's words say "over 40 feet" and its bar is labelled "Over 40 feet".
        const lit = bands.points.find((p) => p.bucket !== null && !!block.highlight && norm(p.bucket) === norm(block.highlight))?.bucket ?? null;
        // Bucket tools also return one measurement per band; those are the same figures.
        const mirror = e.measurements.filter((x) => x.entity.id === bands.entity.id && x.unit === bands.unit);
        return {
          ok: true,
          block: { type: 'bands', series: bands, highlight: lit },
          drawn: { m: mirror, s: [bands] },
        };
      }
      const metricIds = new Set(e.measurements.filter(drawable).map((x) => x.metric_id));
      const metric = block.metricId ?? (metricIds.size === 1 ? [...metricIds][0] : undefined);
      if (!metric) return { ok: false, why: `read ${block.ref} has several metrics; name one with metricId` };
      const ms = e.measurements.filter((x) => x.metric_id === metric && drawable(x));
      if (new Set(ms.map((x) => x.entity.id)).size < 2) return { ok: false, why: 'bars need at least two players or bands' };
      const hit = ms.find((x) => x.entity.id === block.highlight || x.entity.label === block.highlight);
      return {
        ok: true,
        block: {
          type: 'ranking',
          measurements: ms,
          // Best-first needs to know which way is best; without a direction it would be a guess.
          order: block.order === 'best_first' && ms[0]!.direction ? 'best_first' : 'as_read',
          highlight: hit ? hit.entity.id : null,
        },
        drawn: { m: ms, s: [] },
      };
    }
    case 'split': {
      const envs: ToolEnvelope[] = [];
      for (const ref of block.refs) {
        const e = read(ref);
        if (!e) return missing(ref);
        envs.push(e);
      }
      const want = block.metricIds ? new Set(block.metricIds) : null;
      const byKey = new Map<string, Measurement>();
      for (const m of envs.flatMap((e) => e.measurements)) {
        if (!drawable(m) || m.unit !== 'strokes' || (want && !want.has(m.metric_id))) continue;
        // `sg_total` is the whole, not a part; a split of the parts leaves it out unless asked for.
        if (!want && m.metric_id === 'sg_total') continue;
        const had = byKey.get(slot(m));
        if (had && had.value !== m.value) return { ok: false, why: `two reads disagree on ${m.metric_label}` };
        byKey.set(slot(m), m);
      }
      const ms = [...byKey.values()];
      if (ms.length < 2) return { ok: false, why: 'a split needs at least two signed figures' };
      if (new Set(ms.map((m) => m.entity.id)).size > 1) return { ok: false, why: 'a split shows one player; use compare for several' };
      if (new Set(ms.map((m) => `${m.window_start}|${m.window_end}`)).size > 1) {
        return { ok: false, why: 'those figures cover different date windows' };
      }
      return { ok: true, block: { type: 'split', measurements: ms }, drawn: { m: ms, s: [] } };
    }
    case 'compare': {
      const envs: ToolEnvelope[] = [];
      for (const ref of block.refs) {
        const e = read(ref);
        if (!e) return missing(ref);
        envs.push(e);
      }
      const want = block.metricIds ? new Set(block.metricIds) : null;
      const byKey = new Map<string, Measurement>();
      for (const m of envs.flatMap((e) => e.measurements)) {
        if (drawable(m) && (!want || want.has(m.metric_id))) byKey.set(slot(m), m);
      }
      const ms = [...byKey.values()];
      const players = new Set(ms.map((m) => m.entity.id));
      if (players.size < 2) return { ok: false, why: 'a comparison needs at least two players' };
      if (players.size > MAX_COMPARE_PLAYERS) return { ok: false, why: `compare at most ${MAX_COMPARE_PLAYERS} players; use bars to rank the rest` };
      return { ok: true, block: { type: 'compare', measurements: ms }, drawn: { m: ms, s: [] } };
    }
  }
}

/**
 * The limits the reads in this answer were made with: yardage bounds of a band or table row, and the number of rounds in a window.
 * A title may state one of these ("inside 150 yards", "last 10 rounds"): it is the question's own filter, not a figure from the data.
 */
export function boundNumbersOf(evidence: ReadonlyMap<string, ToolEnvelope>): { yards: Set<number>; rounds: Set<number> } {
  const yards = new Set<number>();
  const rounds = new Set<number>();
  const walk = (v: unknown, depth: number): void => {
    if (depth > 6 || v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.slice(0, 200).forEach((x) => walk(x, depth + 1));
    for (const [k, x] of Object.entries(v)) {
      if ((k === 'from_yards' || k === 'to_yards') && typeof x === 'number') yards.add(x);
      else if ((k === 'rounds' || k === 'last_rounds') && typeof x === 'number') rounds.add(x);
      else walk(x, depth + 1);
    }
  };
  for (const e of evidence.values()) {
    walk(e.detail, 0);
    const words = /last (\d+) rounds/.exec(`${(e as { window_label?: string }).window_label ?? ''} ${e.summary ?? ''}`);
    if (words) rounds.add(Number(words[1]));
  }
  return { yards, rounds };
}

/** True when every number in the text is a bound limit written next to its unit ("150 yards", "10 rounds"); no number at all is true. */
export function numbersAreBound(text: string, bound: { yards: Set<number>; rounds: Set<number> }): boolean {
  if (!hasDigit(text)) return true;
  const stripped = text.replace(/(\d+)\s*(yards?|yds?|rounds?)\b/giu, (whole, n: string, unit: string) => {
    const set = /^r/i.test(unit) ? bound.rounds : bound.yards;
    return set.has(Number(n)) ? '' : whole;
  });
  return !hasDigit(stripped);
}

/** A window said in a title: "last 10 rounds", "over his last 10 rounds". The chart carries its own window, so a title loses nothing without it. */
const WINDOW_WORDS = /[\s,]*(?:\b(?:over|in|across|for|from)\s+)?(?:\b(?:the|his|her|their|your)\s+)?\b(?:last|past)\s+\d+\s+rounds?\b/giu;

/**
 * A title or lede without the figure the model typed: the window first, then any clause that still holds a number. Null when nothing that can
 * stand as a heading is left. A distance is never cut out of the middle of a clause: "worst from 175 yards" must not become "worst".
 */
export function withoutTypedFigures(text: string, bound: { yards: Set<number>; rounds: Set<number> }): string | null {
  if (numbersAreBound(text, bound)) return text;
  const clauses = text.replace(WINDOW_WORDS, (whole) => (numbersAreBound(whole, bound) ? whole : '')).match(/[^,;:\u2013\u2014]+(?:[,;:\u2013\u2014]+\s*|$)/gu) ?? [];
  const kept = clauses
    .filter((clause) => numbersAreBound(clause, bound))
    .join('')
    .replace(/^[\s,;:.\u2013\u2014-]+|[\s,;:\u2013\u2014-]+$/gu, '');
  if (kept.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length < 2) return null;
  return kept[0]!.toUpperCase() + kept.slice(1);
}

const PLAIN_TITLE = 'What the reads show';

/** What a title may not promise once the block that would have shown it was not drawn. */
const PROMISES: Array<{ drops: string; promise: RegExp }> = [
  { drops: 'split', promise: /strokes[- ]gained|\bSG\b/i },
  { drops: 'putt_profile', promise: /\bputt/i },
  { drops: 'miss_pattern', promise: /\bmiss/i },
  { drops: 'bands', promise: /proximity|feet left|distance left/i },
];

export function compileComposition(
  spec: CompositionSpec | (Omit<CompositionSpec, 'blocks'> & { blocks: CompositionBlockSpecV2[] }),
  evidence: ReadonlyMap<string, ToolEnvelope>,
  now: Date = new Date(),
): CompositionResult {
  const dropped: string[] = [];
  const adjusted: string[] = [];
  // Every figure comes from the reads. A number is allowed in the words only as the limit the reads were made with, next to its unit ("150
  // yards", "10 rounds"). Any other is taken out, and the chart is still drawn: refusing it made the coach wait for a second try over a title.
  const bound = boundNumbersOf(evidence);
  const cleanTitle = withoutTypedFigures(spec.title, bound) ?? PLAIN_TITLE;
  const cleanLede = spec.lede ? withoutTypedFigures(spec.lede, bound) : null;
  if (cleanTitle !== spec.title) adjusted.push(`the title held a number and now reads "${cleanTitle}"`);
  if (spec.lede && cleanLede !== spec.lede) adjusted.push(cleanLede ? `the line under the title held a number and now reads "${cleanLede}"` : 'the line under the title held a number and was left out');

  const blocks: ResolvedBlock[] = [];
  const drawnM = new Set<string>();
  const drawnS = new Set<string>();
  spec.blocks.forEach((b, i) => {
    const r = resolveBlock(b, evidence);
    if (!r.ok) {
      dropped.push(`block ${i + 1} (${b.type}): ${r.why}`);
      return;
    }
    // Every block is checked against what the thread will parse before it is kept: a read whose `detail` is not the shape the
    // block draws (a team season table where a band belongs) is not drawn, and the model is told so, instead of storing a
    // composition the thread then drops whole.
    const checked = ResolvedBlock.safeParse(r.block);
    if (!checked.success) {
      dropped.push(`block ${i + 1} (${b.type}): not drawn, ${blockProblem(checked.error)}`);
      return;
    }
    blocks.push(checked.data);
    r.notes?.forEach((n) => dropped.push(`block ${i + 1} (${b.type}): ${n}`));
    r.adjusted?.forEach((n) => adjusted.push(`block ${i + 1} (${b.type}): ${n}`));
    r.drawn.m.forEach((m) => drawnM.add(key(m)));
    r.drawn.s.forEach((s) => drawnS.add(seriesKey(s)));
  });

  if (!blocks.some((b) => b.type !== 'note')) {
    return {
      ok: false,
      reason: 'nothing_to_draw',
      message: 'None of the blocks could be drawn from the reads you named.',
      dropped,
    };
  }

  // A read is hidden from the generic evidence only when this composition draws every figure in it. (A turn with a designed
  // chart goes further in the thread: every read is a source under it, coachhelm-chat-thread.ts.)
  const refs = [...new Set(spec.blocks.flatMap((b) => ('ref' in b ? [b.ref] : 'refs' in b ? b.refs : [])))];
  const evidenceRefs = refs.filter((ref) => {
    const e = evidence.get(ref);
    if (!e || (e.measurements.length === 0 && e.series.length === 0)) return false;
    return e.measurements.every((m) => drawnM.has(key(m))) && e.series.every((s) => drawnS.has(seriesKey(s)));
  });
  const coverageNotes = [
    ...new Set(
      evidenceRefs
        .map((ref) => evidence.get(ref)!)
        // The read's own note, and every figure's: a stale cache marks the
        // measurement partial while the envelope can still say complete.
        .flatMap((e) => [e, ...e.measurements, ...e.series])
        .filter((x) => x.coverage !== 'complete' && x.coverage_note)
        .map((x) => x.coverage_note as string),
    ),
  ];

  // A title that names what a dropped block would have shown, with no drawn block of that kind, would promise a picture that is not there.
  const asked = new Set<string>(spec.blocks.map((b) => b.type));
  const promised = PROMISES.find((p) => asked.has(p.drops) && !blocks.some((d) => d.type === p.drops) && (p.promise.test(cleanTitle) || (cleanLede ? p.promise.test(cleanLede) : false)));
  const title = promised ? PLAIN_TITLE : cleanTitle;
  const lede = promised ? null : cleanLede;
  if (promised) dropped.push(`title reworded: it named ${promised.drops === 'split' ? 'strokes gained' : promised.drops.replace('_', ' ')}, which could not be drawn`);
  const body = { title, lede, layout: spec.layout, blocks, coverageNotes };
  const dataHash = createHash('sha256').update(canonical(body)).digest('hex');
  const composition = {
    artifactId: `vc-${dataHash.slice(0, 12)}`,
    schemaVersion: blocks.some((b) => b.type === 'miss_pattern' || b.type === 'putt_profile' || b.type === 'season_compare' || b.type === 'hole_strip' || b.type === 'chart') ? COMPOSITION_SCHEMA_V2 : COMPOSITION_SCHEMA_VERSION,
    kind: 'compose' as const,
    ...body,
    evidenceRefs,
    dataHash,
    createdAt: now.toISOString(),
  };
  // Never store what the thread would reject: the whole composition is parsed as the thread parses it.
  const stored = ValidatedComposition.safeParse(composition);
  if (!stored.success) {
    return { ok: false, reason: 'invalid_composition', message: `The visual could not be drawn: ${blockProblem(stored.error)}. Answer in words, or draw fewer blocks.`, dropped };
  }
  return {
    ok: true,
    dropped,
    adjusted,
    composition: stored.data,
  };
}
