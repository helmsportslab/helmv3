/**
 * What the comparison reads off a side's rounds (P016 Compare): the engine's metrics (`../metrics.ts`) over a side, the
 * sample state each figure is in, the difference between the sides with its standard error, and the evidence behind a figure.
 * Nothing here recounts a team round: the counting sets arrive on the rounds. Pure; client-safe.
 */
import { TERMS } from '../../../lib/glossary';
import { changeSe, type SampleState } from '../../../lib/stats-signal';
import { deltaState, type DeltaState } from '../../../ui/DeltaChip';
import { exclusionWords, metric, METRICS, tourSampleState, TOUR_FLOORS, type MetricDef, type MetricResult, type TourMetricKey, type TourMetricRound } from '../metrics';
import { formatPct as formatPercent } from '../../../lib/format';
import { formatFixed, formatSigned, formatToPar, plural, tourDay } from '../format';
import type { ChTourCompareRound, ChTourEvent, ChTourEvidenceRef, ChTourScope } from '../types';

/** The metric groups (the board's strip), each with the catalogue rows that can be read from the loaded rounds. */
export const GROUPS: ReadonlyArray<{ id: string; label: string; keys: readonly TourMetricKey[] }> = [
  { id: 'scoring', label: 'Scoring', keys: ['score_avg', 'to_par_avg', 'vs_field', 'sg_total', 'birdie_rate'] },
  { id: 'counting', label: 'Counting', keys: ['count_rate', 'gap_drop'] },
  { id: 'tee', label: 'Off the tee', keys: ['fir', 'sg_ott'] },
  { id: 'app', label: 'Approach', keys: ['gir', 'sg_app'] },
  { id: 'short', label: TERMS.sgArg.long, keys: ['sg_arg'] },
  { id: 'putt', label: 'Putting', keys: ['putts', 'sg_putt'] },
];

export const groupOf = (id: string | null | undefined) => GROUPS.find((g) => g.id === id) ?? GROUPS[0]!;

/** A loaded round as the metrics engine reads it. Holes are not loaded, so the hole figures read the round's own counts. */
export function toMetricRound(r: ChTourCompareRound, events: readonly ChTourEvent[], failed: { field?: boolean; holes?: boolean } = {}): TourMetricRound {
  const e = r.eventId ? events.find((x) => x.id === r.eventId) : undefined;
  return {
    id: r.id,
    playerId: r.playerId,
    date: r.date,
    context: r.context,
    eventId: r.eventId,
    roundEventId: r.roundEventId,
    roundNumber: r.roundNumber,
    roundsInEvent: e?.rounds.length ?? null,
    holes: r.holes,
    totalOnly: r.totalOnly,
    score: r.score,
    toPar: r.toPar,
    vsField: failed.field ? null : r.vsField,
    counting: r.counting ? { counted: r.counting.counted, tie: r.counting.tie, line: null, drop: r.counting.drop, lineupSize: r.counting.lineupSize } : null,
    sg: r.sg ? { total: r.sg.ott + r.sg.app + r.sg.arg + r.sg.putt, ott: r.sg.ott, app: r.sg.app, arg: r.sg.arg, putt: r.sg.putt } : null,
    cache: failed.holes ? null : { gir: r.stats.gir, girOf: r.stats.girOf, fw: r.stats.fw, fwOf: r.stats.fwOf, putts: r.stats.putts, birdiesPlus: r.stats.birdiesPlus },
    role: r.individual ? 'individual' : r.eventId ? 'lineup' : null,
    ...(r.status ? { status: r.status } : {}),
    squad: 'a',
  };
}

/** One figure on one side: the engine's result, the state of its sample, and the per-round values for the strip. */
export interface SideFigure {
  key: TourMetricKey;
  result: MetricResult;
  state: SampleState;
  values: number[];
}

export function sideFigure(key: TourMetricKey, rounds: readonly TourMetricRound[], subject: ChTourScope['subject']): SideFigure {
  const result = metric(key, rounds, { subject: subject.kind === 'player' ? 'player' : 'team' });
  const def = METRICS[key];
  // A share of holes counts its holes against the floor; everything else counts rounds (team rounds for the counting ones).
  const n = def.floor === 'holes' ? (result.of ?? 0) : result.n;
  return { key, result, state: result.value == null ? 'none' : tourSampleState(def.floor, n), values: result.perRound.map((p) => p.value) };
}

/** A side's figures for a group. */
export function sideFigures(keys: readonly TourMetricKey[], rounds: readonly TourMetricRound[], subject: ChTourScope['subject']): Record<string, SideFigure> {
  return Object.fromEntries(keys.map((k) => [k, sideFigure(k, rounds, subject)]));
}

const SIGNED: ReadonlySet<TourMetricKey> = new Set(['to_par_avg', 'vs_field']);

/** A figure the way the row writes it: true minus where it is signed, whole percents, one decimal on strokes and on strokes gained,
 * as every other Clubhouse page writes strokes gained (owner-approved recommendation, 18 Nov 2026; it was two here alone). */
export function figureText(def: MetricDef, v: number | null): string {
  if (def.unit === '%') return formatPercent(v);
  if (def.unit === 'sg') return formatSigned(v, 1);
  return SIGNED.has(def.key) ? formatSigned(v, 1) : formatFixed(v, 1);
}

/** The sample under a figure, in words: "11 rounds", "46 holes", "Only 2 rounds". */
export function sampleWords(def: MetricDef, f: SideFigure): string {
  const unit = def.floor === 'holes' ? 'hole' : def.floor === 'counting' ? 'team round' : 'round';
  const n = def.floor === 'holes' ? (f.result.of ?? 0) : f.result.n;
  const count = plural(n, unit);
  if (f.state === 'none') return f.result.value == null && def.needs === 'shot data' ? 'No shot data' : 'No data';
  return f.state === 'early' ? `Early read · ${count}` : count;
}

export type Verdict = { kind: 'diff'; diff: number; se: number | null } | { kind: 'none'; why: string };

/**
 * The standard error between two shares of rounds. Nine of nine has no spread of its own, so each side is read with one more
 * round that counted and one that didn't (Agresti and Caffo); otherwise always against never reads as no gap at all.
 */
function shareSe(a: SideFigure, b: SideFigure): number {
  const part = (f: SideFigure) => {
    const n = f.result.n + 2;
    const p = (((f.result.value ?? 0) / 100) * f.result.n + 1) / n;
    return (p * (1 - p)) / n;
  };
  return 100 * Math.sqrt(part(a) + part(b));
}

/** A minus B for a metric, with the standard error of that difference, or why there is none. */
export function verdict(def: MetricDef, a: SideFigure, b: SideFigure): Verdict {
  if (a.result.value == null || b.result.value == null || a.state === 'none' || b.state === 'none') {
    const f = TOUR_FLOORS[def.floor];
    if (a.result.value == null && b.result.value == null && def.needs === 'shot data') return { kind: 'none', why: 'Needs shot data on both sides' };
    if (a.result.value != null && b.result.value != null) return { kind: 'none', why: `Needs ${plural(f.show, f.unit)} on both sides` };
    return { kind: 'none', why: def.needs === 'shot data' ? 'Needs shot data on both sides' : 'No rounds on one side' };
  }
  const kind = def.unit === 'sg' ? 'sg' : def.key === 'score_avg' || def.key === 'to_par_avg' || def.key === 'vs_field' ? 'score' : null;
  return { kind: 'diff', diff: a.result.value - b.result.value, se: def.key === 'count_rate' ? shareSe(a, b) : changeSe(a.values, b.values, kind, a.result.n, b.result.n) };
}

export interface CompareGap {
  key: TourMetricKey;
  diff: number;
  /** A against B: really better, really worse, or level. */
  state: DeltaState;
}

/**
 * What the comparison says in one line: scoring to par first (it holds across courses), else the first measure both sides
 * can answer, then the clearest gap among every other measure in any group, by how far it stands over its own noise.
 */
export function compareAnswer(a: Record<string, SideFigure>, b: Record<string, SideFigure>): { lead: CompareGap; biggest: (CompareGap & { group: (typeof GROUPS)[number] }) | null } | null {
  const gap = (key: TourMetricKey): (CompareGap & { clear: number }) | null => {
    const fa = a[key];
    const fb = b[key];
    if (!fa || !fb) return null;
    const def = METRICS[key];
    const v = verdict(def, fa, fb);
    const state = v.kind === 'diff' ? deltaState(v.diff, v.se, def.better, def.mmd) : null;
    return v.kind === 'diff' && state ? { key, diff: v.diff, state, clear: v.se ? Math.abs(v.diff) / v.se : 0 } : null;
  };
  const keys = GROUPS.flatMap((g) => g.keys);
  const lead = (['to_par_avg', 'score_avg', ...keys] as TourMetricKey[]).map(gap).find((x) => x != null);
  if (!lead) return null;
  // The scoring average says the same thing as scoring to par, so it is never the second finding.
  const same: readonly TourMetricKey[] = ['to_par_avg', 'score_avg'];
  const others = keys.filter((k) => k !== lead.key && !(same.includes(lead.key) && same.includes(k))).flatMap((k) => gap(k) ?? []);
  const biggest = others.filter((x) => x.state !== 'level').sort((x, y) => y.clear - x.clear)[0];
  return { lead, biggest: biggest ? { ...biggest, group: GROUPS.find((g) => g.keys.includes(biggest.key))! } : null };
}

/** "0.5 strokes", "12 points": a difference's size in the words it is read in. */
export function gapSize(def: MetricDef, diff: number): { n: string; unit: string } {
  return def.diffUnit === 'pts' ? { n: formatFixed(Math.abs(diff), 0), unit: 'points' } : { n: formatFixed(Math.abs(diff), def.diffUnit === 'sg' ? 2 : 1), unit: def.diffUnit === 'putts' ? 'putts' : 'strokes' };
}

/** The unit `DeltaChip` writes a difference in. */
export const deltaUnit = (def: MetricDef) => (def.diffUnit === 'pts' ? 'pts' : def.diffUnit === 'sg' ? 'sg' : 'strokes');

/** "Oakmont R3", "Qualifier round", "Practice round", "Practice · 9 holes". */
export function roundLabel(r: ChTourCompareRound, events: readonly ChTourEvent[]): string {
  if (r.eventId) return `${events.find((e) => e.id === r.eventId)?.short ?? 'Event'} R${r.roundNumber ?? ''}`.trim();
  if (r.context === 'qualifier') return 'Qualifier round';
  return r.holes === 9 ? 'Practice · 9 holes' : 'Practice round';
}

/** What a figure rests on, for the evidence drawer: the formula, the sample, every round in the side and why it was left out. */
export function figureEvidence(args: {
  def: MetricDef;
  figure: SideFigure;
  side: 'a' | 'b';
  title: string;
  rounds: readonly ChTourCompareRound[];
  events: readonly ChTourEvent[];
  firstName: (playerId: string) => string;
  courseName: (courseId: string) => string;
}): ChTourEvidenceRef {
  const { def, figure, rounds, events } = args;
  const used = new Map(figure.result.perRound.map((p) => [p.roundId, p.value]));
  const out = new Map(figure.result.excluded.map((x) => [x.roundId, x]));
  const per = (v: number) => (def.unit === '%' ? `${Math.round(v)}%` : def.unit === 'sg' ? formatSigned(v, 1) : formatFixed(v, 1));
  const n = def.floor === 'holes' ? (figure.result.of ?? 0) : figure.result.n;
  return {
    title: `${def.label} · ${args.side.toUpperCase()}`,
    figure: figureText(def, figure.result.value),
    formula: `${def.formula}. ${args.title}.`,
    denominator: def.floor === 'holes' ? `${n} holes` : plural(n, 'round'),
    rounds: [...rounds]
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
      .map((r) => {
        const value = used.get(r.id);
        const ex = out.get(r.id);
        return {
          key: r.id,
          label: `${roundLabel(r, events)} · ${args.firstName(r.playerId)} · ${args.courseName(r.courseId)} · ${r.score} (${formatToPar(r.toPar)})`,
          date: r.date,
          value: value == null ? null : per(value),
          included: value != null,
          reason: null,
          reasonWords: ex ? exclusionWords(ex) : value == null ? 'Not part of this figure' : 'Used',
        };
      }),
  };
}

/** Dates as the timeline writes them. */
export const dayWords = (iso: string) => tourDay(iso, { month: 'short', day: 'numeric' });
