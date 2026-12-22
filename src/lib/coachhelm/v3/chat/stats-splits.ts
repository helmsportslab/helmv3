/**
 * CoachHelm chat: what the Stats page holds beyond its table, for `get_player_stats`.
 *
 *   trend    this window against the one before it, strokes gained by area over the same two windows, and the personal bests
 *            (the loader's `compare`, `sgCompare`, `bests`), with the per-round series a trend chart draws (`series`).
 *   splits   the window by kind of round, by round of an event (day 1, 2, 3), by course; the hole conversions (birdies on greens
 *            hit, par or better, bounce-back); putting by break and driving distance from the shot-level read.
 *
 * Every figure is the loader's, or worked out here from the rows the same loader returned for the same window: rates pooled from
 * counts (made over chances), averages per 18 holes with a nine counting half, each beside the count it rests on. The one read made
 * here is which tournament round a round was (`golf_tournament_player_rounds`, `golf_tournament_rounds`), through the session's
 * client, so row-level security applies.
 */
import { chunkIds } from '@/lib/supabase/chunk-ids';
import type { ToolContext } from './engine/tool';
import { nowIso, readFigure, type Measurement, type MeasurementSeries } from './provenance';
import { round, say } from './reader-kit';
import type { PlayerStatsScreen, StatsCount, StatsRoundRow, StatsScope } from './screen-loaders';

type Entity = { kind: 'player'; id: string; label: string };
type Dates = { start: string | null; end: string | null };
const SOURCE = 'Stats page';

const pct = (c: StatsCount): number => (c.made / c.of) * 100;
const countWords = (c: StatsCount, noun: string): string => `${c.made} of ${c.of} ${noun}`;

function figure(entity: Entity, dates: Dates, f: { id: string; label: string; unit: Measurement['unit']; value: number; n: number; sampleUnit: Measurement['sample_unit']; method: string; denominator?: number | null; lowerBetter?: boolean; note?: string | null }): Measurement {
  const m = readFigure({ metric_id: f.id, metric_label: f.label, unit: f.unit, value: f.value, entity, window_start: dates.start, window_end: dates.end, sample_size: f.n, sample_unit: f.sampleUnit, source: SOURCE, method: f.method, denominator: f.denominator ?? null, direction: f.lowerBetter === undefined ? null : f.lowerBetter ? 'lower_better' : 'higher_better' });
  return f.note ? { ...m, coverage: 'partial', coverage_note: f.note } : m;
}

const rate = (entity: Entity, dates: Dates, id: string, label: string, c: StatsCount, method: string, sampleUnit: Measurement['sample_unit'] = 'attempts'): Measurement =>
  figure(entity, dates, { id, label, unit: 'percent', value: round(pct(c), 1), n: c.of, sampleUnit, method, denominator: c.of });

// ---------------------------------------------------------------------------------------------------------------------
// Trend and bests
// ---------------------------------------------------------------------------------------------------------------------

const COMPARE_ID: Record<string, string> = { 'Scoring avg': 'scoring_average', 'Greens in regulation': 'gir_pct', 'Fairways hit': 'driving_accuracy_pct', 'Putts per round': 'putts_per_round' };
const SG_AREAS = [
  ['total', 'sg_total', 'strokes gained total'],
  ['tee', 'sg_tee', 'strokes gained off the tee'],
  ['approach', 'sg_approach', 'strokes gained approach'],
  ['around', 'sg_around_green', 'strokes gained around the green'],
  ['putting', 'sg_putting', 'strokes gained putting'],
] as const;

export interface Parts {
  lines: string[];
  measurements: Measurement[];
  series: MeasurementSeries[];
  detail: Record<string, unknown>;
}

/** This window against the previous one, strokes gained by area over both, and the personal bests. Nothing is printed for a part the page does not have. */
export function trendParts(page: PlayerStatsScreen, entity: Entity, dates: Dates, windowWords: string, against: string): Parts {
  const out: Parts = { lines: [], measurements: [], series: [], detail: {} };
  const name = entity.label;
  const c = page.extra.compare;
  if (c === null) out.lines.push(`${name}, against the window before: Stats has no earlier window to compare ${windowWords} with${/season$/.test(windowWords) ? ' (a season has none)' : /^last \d/.test(windowWords) ? ' (fewer than three earlier rounds)' : ''}.`);
  else if (c) {
    const rows = c.rows.filter((r) => r.last !== null && r.previous !== null);
    out.detail.trend = { last_rounds: c.lastRounds, previous_rounds: c.previousRounds, rows: rows.map((r) => ({ metric: r.label, last: r.last, previous: r.previous, change: round((r.last as number) - (r.previous as number), r.digits), clear_change: r.se === null ? null : Math.abs((r.last as number) - (r.previous as number)) > r.se })) };
    for (const r of rows) {
      const change = (r.last as number) - (r.previous as number);
      const hole = r.label !== 'Scoring avg';
      const n = hole ? c.lastHoleRounds : c.lastRounds;
      const m = hole ? c.previousHoleRounds : c.previousRounds;
      const clear = r.se === null ? 'spread not measurable, so no clear change is claimed' : Math.abs(change) > r.se ? 'a clear change' : 'within the normal round-to-round spread, so no clear change';
      out.lines.push(`${name}, ${r.label.toLowerCase().replace('avg', 'average')}, ${windowWords} against the ${m} rounds before: ${say(r.last, r.unit, r.digits)} against ${say(r.previous, r.unit, r.digits)}, a change of ${say(change, r.unit, Math.max(r.digits, 1), true)} (${n} and ${m} rounds; ${clear}).`);
      out.measurements.push(figure(entity, dates, { id: `${COMPARE_ID[r.label] ?? r.label}_change`, label: `${r.label}, change against the previous window`, unit: r.unit === '%' ? 'percent' : r.label === 'Scoring avg' ? 'score' : 'count', value: round(change, Math.max(r.digits, 1)), n, sampleUnit: 'rounds', method: 'stats_window_against_previous', lowerBetter: r.lowerIsBetter }));
      out.measurements.push(figure(entity, { start: null, end: null }, { id: `${COMPARE_ID[r.label] ?? r.label}_previous`, label: `${r.label}, previous window`, unit: r.unit === '%' ? 'percent' : r.label === 'Scoring avg' ? 'score' : 'count', value: r.previous as number, n: m, sampleUnit: 'rounds', method: 'stats_previous_window', lowerBetter: r.lowerIsBetter }));
    }
  }
  const sc = page.extra.sgCompare;
  if (sc) {
    const parts = SG_AREAS.flatMap(([k, id, words]) => {
      const a = sc.last[k];
      const b = sc.previous[k];
      return a === null || b === null ? [] : [{ id, words, last: a, previous: b, change: a - b }];
    });
    if (parts.length) {
      out.detail.sg_trend = { last_rounds: sc.last.rounds, previous_rounds: sc.previous.rounds, areas: parts.map((p) => ({ metric: p.id, last: round(p.last, 2), previous: round(p.previous, 2), change: round(p.change, 2) })) };
      out.lines.push(`${name}, strokes gained a round ${against}, ${windowWords} (${sc.last.rounds} rounds with it) against the window before (${sc.previous.rounds}): ${parts.map((p) => `${p.words} ${say(p.last, '', 2, true)} against ${say(p.previous, '', 2, true)}, ${say(p.change, '', 2, true)}`).join('; ')}.`);
      for (const p of parts) out.measurements.push(figure(entity, dates, { id: `${p.id}_change`, label: `${p.words}, change against the previous window`, unit: 'strokes', value: round(p.change, 2), n: sc.last.rounds, sampleUnit: 'rounds', method: 'stats_window_against_previous', lowerBetter: false }));
    }
  }
  const bests = page.extra.bests;
  if (bests) {
    const said = [
      bests.score ? `best score ${bests.score.value} (${bests.score.course}, ${bests.score.date})` : null,
      bests.toPar ? `best to par ${say(bests.toPar.value, '', 0, true)} (${bests.toPar.course}, ${bests.toPar.date})` : null,
      bests.gir ? `most greens ${round(bests.gir.value, 0)}% (${bests.gir.course}, ${bests.gir.date})` : null,
      bests.putts ? `fewest putts ${bests.putts.value} (${bests.putts.course}, ${bests.putts.date})` : null,
    ].filter(Boolean);
    if (said.length) {
      out.detail.bests = bests;
      out.lines.push(`${name}, personal bests over the 18-hole rounds of ${windowWords}: ${said.join('; ')}.`);
    }
    if (page.extra.bests9?.score) out.lines.push(`${name}, best 9-hole score in ${windowWords}: ${page.extra.bests9.score.value} (${page.extra.bests9.score.course}, ${page.extra.bests9.score.date}).`);
  }
  // The per-round lines a trend chart draws: score per 18, greens, fairways and putts per 18, oldest first.
  const series = page.extra.series;
  if (series) {
    const make = (id: string, label: string, unit: Measurement['unit'], points: Array<{ value: number; at?: string; label: string }>, lowerBetter: boolean): MeasurementSeries | null =>
      points.length
        ? { metric_id: id, metric_label: label, unit, entity, points: points.map((p) => ({ at: p.at ?? p.label, value: p.value, bucket: null, sample_size: 1 })), window_start: dates.start, window_end: dates.end, as_of: nowIso(), coverage: 'complete', coverage_note: null, source: SOURCE, method: 'stats_per_round', benchmark: null, direction: lowerBetter ? 'lower_better' : 'higher_better' }
        : null;
    out.series = [
      make('scoring_average', 'Score per round (per 18)', 'score', series.score, true),
      make('gir_pct', 'Greens in regulation per round', 'percent', series.gir, false),
      make('driving_accuracy_pct', 'Fairways hit per round', 'percent', series.fairway, false),
      make('putts_per_round', 'Putts per round (per 18)', 'count', series.putts, true),
    ].filter((s): s is MeasurementSeries => s !== null);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Splits
// ---------------------------------------------------------------------------------------------------------------------

/** Per 18 holes, a nine-hole round counting as half (the Stats rule). */
function per18Mean(rounds: readonly StatsRoundRow[], pick: (r: StatsRoundRow) => number | null): { value: number | null; n: number } {
  let sum = 0;
  let weight = 0;
  let n = 0;
  for (const r of rounds) {
    const v = pick(r);
    if (v === null) continue;
    const w = r.holes === 9 ? 0.5 : 1;
    sum += v * w;
    weight += w;
    n += 1;
  }
  return { value: weight > 0 ? sum / weight : null, n };
}
/** A round's score and to par per 18. */
const scorePer18 = (r: StatsRoundRow) => (r.holes === 9 ? r.score * 2 : r.score);
const toParPer18 = (r: StatsRoundRow) => (r.toPar === null ? null : r.holes === 9 ? r.toPar * 2 : r.toPar);
function pooled(rounds: readonly StatsRoundRow[], pick: 'gir' | 'fairways' | 'scrambling'): StatsCount | null {
  let made = 0;
  let of = 0;
  for (const r of rounds) {
    const c = r.counts?.[pick];
    if (!c) continue;
    made += c.made;
    of += c.of;
  }
  return of > 0 ? { made, of } : null;
}

export interface GroupSplit {
  key: string;
  label: string;
  rounds: number;
  avg: number | null;
  toPar: number | null;
  toParRounds: number;
  gir: StatsCount | null;
}

function group(label: string, key: string, rounds: readonly StatsRoundRow[]): GroupSplit {
  const tp = per18Mean(rounds, toParPer18);
  return { key, label, rounds: rounds.length, avg: per18Mean(rounds, scorePer18).value, toPar: tp.value, toParRounds: tp.n, gir: pooled(rounds, 'gir') };
}

/** The window's rounds by course, most rounds first. A course is the name the Rounds table shows. */
export function byCourse(rounds: readonly StatsRoundRow[]): GroupSplit[] {
  const by = new Map<string, StatsRoundRow[]>();
  for (const r of rounds) by.set(r.course, [...(by.get(r.course) ?? []), r]);
  return [...by].map(([course, rs]) => group(course, course, rs)).sort((a, b) => b.rounds - a.rounds || a.label.localeCompare(b.label));
}

/** The window's tournament rounds by their round of the event (round 1, 2, 3), from `numberOf` (round id to round number). */
export function byEventRound(rounds: readonly StatsRoundRow[], numberOf: ReadonlyMap<string, number>): GroupSplit[] {
  const by = new Map<number, StatsRoundRow[]>();
  for (const r of rounds) {
    const n = numberOf.get(r.id);
    if (n === undefined) continue;
    by.set(n, [...(by.get(n) ?? []), r]);
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([n, rs]) => group(`round ${n}`, String(n), rs));
}

/** Which round of its event each of these rounds was. Null when the read failed (said as unread, never as "none"). */
export async function eventRoundNumbers(sb: ToolContext['sb'], roundIds: readonly string[]): Promise<Map<string, number> | null> {
  const out = new Map<string, number>();
  if (!roundIds.length) return out;
  const links: Array<{ round_id: string | null; round_event_id: string }> = [];
  for (const ids of chunkIds([...roundIds])) {
    const { data, error } = await sb.from('golf_tournament_player_rounds').select('round_id, round_event_id').in('round_id', ids);
    if (error) return null;
    links.push(...((data ?? []) as typeof links));
  }
  const eventIds = [...new Set(links.map((l) => l.round_event_id))];
  const numbers = new Map<string, number>();
  for (const ids of chunkIds(eventIds)) {
    const { data, error } = await sb.from('golf_tournament_rounds').select('round_event_id, round_number').in('round_event_id', ids);
    if (error) return null;
    for (const r of (data ?? []) as Array<{ round_event_id: string; round_number: number }>) numbers.set(r.round_event_id, r.round_number);
  }
  for (const l of links) {
    const n = numbers.get(l.round_event_id);
    if (l.round_id && n !== undefined) out.set(l.round_id, n);
  }
  return out;
}

const TYPE_WORDS = { tournament: 'tournament rounds', qualifier: 'qualifier rounds', practice: 'practice rounds' } as const;
const BREAKS = [
  ['straight', 'straight putts'],
  ['left_to_right', 'left-to-right putts'],
  ['right_to_left', 'right-to-left putts'],
  ['multiple', 'putts with more than one break'],
] as const;
const groupWords = (g: GroupSplit): string =>
  `${g.label}: ${g.rounds} ${g.rounds === 1 ? 'round' : 'rounds'}${g.avg === null ? '' : `, scoring average ${say(g.avg, '', 1)}`}${g.toPar === null ? '' : `, ${say(g.toPar, '', 1, true)} to par`}${g.gir ? `, greens ${round(pct(g.gir), 0)}% (${countWords(g.gir, 'greens')})` : ''}`;

/** The splits section. `eventRounds` is the read above, made by the caller (null: it failed). `only`: the one kind of round the page was filtered to. */
export function splitParts(page: PlayerStatsScreen, entity: Entity, dates: Dates, windowWords: string, eventRounds: ReadonlyMap<string, number> | null, only?: StatsScope['round_type']): Parts {
  const out: Parts = { lines: [], measurements: [], series: [], detail: {} };
  const name = entity.label;
  // A split's figure is the same stat over part of the window, so its id says which part: two figures never share an id and a value.
  const groupFigures = (g: GroupSplit, method: string, what: string, part: string) => {
    if (g.avg !== null) out.measurements.push(figure(entity, dates, { id: `scoring_average_${part}`, label: `Scoring avg, ${what}`, unit: 'score', value: round(g.avg, 1), n: g.rounds, sampleUnit: 'rounds', method, lowerBetter: true }));
    if (g.gir) out.measurements.push(rate(entity, dates, `gir_pct_${part}`, `Greens in regulation, ${what}`, g.gir, method, 'holes'));
  };

  // By kind of round: practice beside tournament play, from the loader's own split of the uncut window.
  const types = page.extra.byType;
  if (types?.length) {
    out.detail.by_round_type = types;
    out.lines.push(`${name}, ${windowWords} by kind of round (${only ? `${only} rounds only, as asked` : 'practice included here, though the Stats figures above leave it out'}):`);
    for (const t of types) {
      const what = TYPE_WORDS[t.type];
      out.lines.push(
        `  ${what}: ${t.rounds}${t.avg === null ? '' : `, scoring average ${say(t.avg, '', 1)}`}${t.toPar === null ? '' : ` (${say(t.toPar, '', 1, true)} to par)`}${t.gir ? `, greens ${round(pct(t.gir), 0)}% (${countWords(t.gir, 'greens')})` : ''}${t.fairways ? `, fairways ${round(pct(t.fairways), 0)}% (${countWords(t.fairways, 'fairways')})` : ''}${t.scrambling ? `, scrambling ${round(pct(t.scrambling), 0)}% (${countWords(t.scrambling, 'scramble chances')})` : ''}${t.putts === null ? '' : `, ${say(t.putts, '', 1)} putts a round over ${t.puttRounds} rounds`}${t.sg === null ? '' : `, strokes gained ${say(t.sg, '', 2, true)} over ${t.sgRounds} rounds`}`,
      );
      const method = 'stats_split_round_type';
      if (t.avg !== null) out.measurements.push(figure(entity, dates, { id: `scoring_average_${t.type}`, label: `Scoring avg, ${what}`, unit: 'score', value: round(t.avg, 1), n: t.rounds, sampleUnit: 'rounds', method, lowerBetter: true }));
      if (t.gir) out.measurements.push(rate(entity, dates, `gir_pct_${t.type}`, `Greens in regulation, ${what}`, t.gir, method, 'holes'));
      if (t.fairways) out.measurements.push(rate(entity, dates, `driving_accuracy_pct_${t.type}`, `Fairways hit, ${what}`, t.fairways, method));
      if (t.scrambling) out.measurements.push(rate(entity, dates, `scrambling_pct_${t.type}`, `Scrambling, ${what}`, t.scrambling, method));
      if (t.putts !== null) out.measurements.push(figure(entity, dates, { id: `putts_per_round_${t.type}`, label: `Putts per round, ${what}`, unit: 'count', value: round(t.putts, 1), n: t.puttRounds, sampleUnit: 'rounds', method, lowerBetter: true }));
      if (t.sg !== null) out.measurements.push(figure(entity, dates, { id: `sg_total_${t.type}`, label: `SG total, ${what}`, unit: 'strokes', value: round(t.sg, 2), n: t.sgRounds, sampleUnit: 'rounds', method, lowerBetter: false }));
    }
  }

  // By round of an event: which tournament round each of the window's rounds was.
  if (eventRounds === null) out.lines.push(`${name}, by round of an event: could not be read.`);
  else {
    const days = byEventRound(page.rounds, eventRounds);
    out.detail.by_event_round = days;
    if (days.length) {
      out.lines.push(`${name}, ${windowWords} by round of an event: ${days.map(groupWords).join('; ')}.`);
      for (const g of days) groupFigures(g, 'stats_split_event_round', `${g.label} of events`, `event_round_${g.key}`);
    } else out.lines.push(`${name}, by round of an event: none of the rounds in ${windowWords} is linked to a tournament round.`);
  }

  // By course: the window's rounds at each course.
  const courses = byCourse(page.rounds);
  if (courses.length) {
    out.detail.by_course = courses.slice(0, 10);
    out.lines.push(`${name}, ${windowWords} by course, most played first: ${courses.slice(0, 10).map(groupWords).join('; ')}.`);
    courses.slice(0, 10).forEach((g, i) => groupFigures(g, 'stats_split_course', `at ${g.label}`, `course_${i + 1}`));
  }

  // The hole conversions, each with its holes.
  const h = page.extra.holeSplits;
  if (page.extra.holesError) out.lines.push(`${name}, hole conversions: could not be read.`);
  else if (h && h.parOrBetter.of > 0) {
    out.detail.hole_splits = h;
    const said = [
      h.birdieConversion.of ? `birdie conversion (birdie or better on greens hit) ${round(pct(h.birdieConversion), 0)}%, ${countWords(h.birdieConversion, 'greens hit')}` : 'birdie conversion: no green hit in regulation recorded',
      `bogey avoidance (par or better) ${round(pct(h.parOrBetter), 0)}%, ${countWords(h.parOrBetter, 'holes')}`,
      h.bounceBack.of ? `bounce-back (birdie or better after a bogey or worse) ${round(pct(h.bounceBack), 0)}%, ${countWords(h.bounceBack, 'chances')}` : 'bounce-back: no bogey followed by a scored hole',
    ];
    out.lines.push(`${name}, ${windowWords}, over ${h.rounds} rounds scored hole by hole: ${said.join('; ')}.`);
    if (h.birdieConversion.of) out.measurements.push(rate(entity, dates, 'birdie_conversion_pct', 'Birdie conversion (on greens hit)', h.birdieConversion, 'stats_hole_split', 'holes'));
    out.measurements.push(rate(entity, dates, 'par_or_better_pct', 'Bogey avoidance (par or better)', h.parOrBetter, 'stats_hole_split', 'holes'));
    if (h.bounceBack.of) out.measurements.push(rate(entity, dates, 'bounce_back_pct', 'Bounce-back after a bogey or worse', h.bounceBack, 'stats_hole_split'));
  }

  // Putting by break and driving distance, from the shot-level read.
  const s = page.stats;
  if (page.statsError || s === null) out.lines.push(`${name}, putting by break and driving distance: could not be read.`);
  else if (s) {
    const breaks = BREAKS.flatMap(([k, words]) => {
      const b = s.puttingByBreak[k];
      return b && b.totalPutts > 0 && b.overallMakePct !== null ? [{ k, words, b }] : [];
    });
    if (breaks.length) {
      out.detail.putts_by_break = breaks.map(({ k, b }) => ({ break: k, putts: b.totalPutts, make_pct: round(b.overallMakePct as number, 0), make_5_10_pct: b.makePct5_10 === null ? null : round(b.makePct5_10, 0), putts_5_10: b.count5_10 }));
      out.lines.push(
        `${name}, putts made by break, ${windowWords} (all distances together, so a break with more short putts reads higher): ${breaks.map(({ words, b }) => `${words} ${round(b.overallMakePct as number, 0)}% of ${b.totalPutts}${b.count5_10 > 0 && b.makePct5_10 !== null ? `, from 5 to 10 feet ${round(b.makePct5_10, 0)}% of ${b.count5_10}` : ''}`).join('; ')}.`,
      );
      for (const { k, words, b } of breaks) out.measurements.push(figure(entity, dates, { id: `putt_make_pct_${k}`, label: `Putts made, ${words}`, unit: 'percent', value: round(b.overallMakePct as number, 1), n: b.totalPutts, sampleUnit: 'attempts', method: 'stats_putting_by_break', denominator: b.totalPutts, lowerBetter: false }));
    } else out.lines.push(`${name}, putts by break: no putt with its break recorded in ${windowWords}.`);
    if (s.drivingDistanceAvg !== null) {
      const n = s.drivingDistanceShots;
      out.lines.push(`${name}, driving distance, ${windowWords}: ${round(s.drivingDistanceAvg, 0)} yards a tee shot${n ? ` over ${n} measured tee shots` : ''}.`);
      out.measurements.push(figure(entity, dates, { id: 'driving_distance_average', label: 'Driving distance', unit: 'yards', value: round(s.drivingDistanceAvg, 0), n: n ?? 0, sampleUnit: 'shots', method: 'stats_driving_distance', lowerBetter: false, note: n === undefined ? 'How many tee shots this averages is not stated.' : null }));
    } else out.lines.push(`${name}, driving distance: no tee shot with a distance recorded in ${windowWords}.`);
  }
  return out;
}
