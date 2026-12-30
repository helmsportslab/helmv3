import type { Measurement, MeasurementSeries } from '@/lib/coachhelm/v3/chat/provenance';
import type { ChartBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import { fmtDay, formatValue, isToPar, type AskTable } from '../../../../data/coachhelm-chat-thread';
import { statInWords } from './ask-words';
import type { StudioTone } from './types';
import { fewCount, fewOf, type Few } from '../../../../lib/few-sample';
import { changeTone } from '../../../../lib/format';
import { plural } from '../../../../lib/plural';
import { rebuiltHref } from '../../../../shell/nav';

/** A player's Stats: the same link the other answer cards open (`from.ts`). */
const playerStatsHref = (id: string) => rebuiltHref(`/golf/dashboard/stats?player=${id}`);

/**
 * A model-designed chart (`ChartBlock`, visuals/composition.ts), laid out for drawing: its panels, each panel's rows or lines,
 * the scale every panel of one measure shares, the reference line, what is set in ink and where each note is pinned. Pure:
 * every figure is the read's, as printed by `formatValue`; the only arithmetic is placing them (a scale's ends, an order).
 *
 * The grammar, in one paragraph: `by` says what runs along the axis (players or measures, from figures; rounds or distance
 * bands, from series), `split` cuts it into small panels (one a player or one a measure), `mark` draws each value (a bar
 * from zero, a bar either side of zero, a dot on a fitted scale, a line), `sort` orders the rows by the measure's own
 * direction, `reference` is a line the reads carried, `highlight` sets up to three things in ink and the rest quiet, and a
 * note is a few words pinned to one of them.
 */

export interface ChartValue {
  /** The series this value belongs to when a row holds several (a player, a measure); the row's own key otherwise. */
  key: string;
  label: string;
  /** The label as a question says it, where it names a stat (ask-words.ts). */
  said?: string;
  value: number;
  display: string;
  sample: string | null;
  /** It rests on too few to read (lib/few-sample.ts): its mark is hollow and its sample is always said beside it. */
  few: Few | null;
  tone: StudioTone;
}
export interface ChartRow {
  key: string;
  label: string;
  said?: string;
  /** Where a tap on the row's arrow goes, without asking the model again: a player's Stats. Null for a row that is a measure. */
  href: string | null;
  values: ChartValue[];
  on: boolean;
  note: string | null;
}
export interface ChartPoint {
  key: string;
  label: string;
  value: number;
  display: string;
  /** Milliseconds, for a line over dates; null over bands. */
  t: number | null;
  /** The count beside a point that rests on too few to read ("0 of 2"); null when the point can be read. */
  few: string | null;
  note: string | null;
}
export interface ChartLine {
  key: string;
  label: string;
  on: boolean;
  points: ChartPoint[];
  note: string | null;
}
export interface ChartRefLine {
  label: string;
  value: number;
  display: string;
}
export interface ChartPanel {
  key: string;
  title: string | null;
  said?: string;
  /** A panel that is one player's (small multiples split by player) opens that player's Stats. */
  href: string | null;
  note: string | null;
  unit: Measurement['unit'];
  toPar: boolean;
  /** Lower is better (a score, putts): a line is drawn with lower values higher, so better is always up. */
  lowerBetter: boolean;
  /** The scale's ends, shared by every panel of the same measure (small multiples are read against each other). */
  domain: [number, number];
  /** Where zero sits, when bars grow from it. */
  zero: number | null;
  reference: ChartRefLine | null;
  rows: ChartRow[] | null;
  lines: ChartLine[] | null;
}
export interface ChartLayout {
  title: string | null;
  mark: ChartBlock['mark'];
  /** The series a row holds more than one of (two players on each measure), for the legend. Empty when a row holds one value. */
  groups: Array<{ key: string; label: string }>;
  panels: ChartPanel[];
  /** A row or a line is set in ink: the rest are quiet. */
  quiet: boolean;
  /** The series (a player, a measure) set in ink where a row holds several: the others' marks step back. */
  lit: string[];
  lowerBetter: boolean;
  /** Notes that are about the chart as a whole, or name something the layout could not place. */
  notes: string[];
  /** Every value, for a screen reader (and the "Table" key). */
  table: AskTable;
}

const sgPart = (label: string): string => {
  const part = label.replace(/^strokes gained[:\s-]*/i, '').trim() || label;
  return part.charAt(0).toUpperCase() + part.slice(1);
};

function sampleOf(m: Pick<Measurement, 'sample_size' | 'sample_unit'>): string | null {
  if (m.sample_size <= 0) return null;
  const unit = m.sample_size === 1 ? m.sample_unit.replace(/s$/, '') : m.sample_unit;
  return `${m.sample_size} ${unit}`;
}

/** Strokes gained is gain or loss by the shared rule (`changeTone`): a value that prints as 0.0 is plain, like every other figure's. */
function toneOf(unit: Measurement['unit'], v: number): StudioTone {
  if (unit !== 'strokes') return 'plain';
  const t = changeTone(v, false, 1);
  return t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : 'plain';
}

const isRate = (unit: Measurement['unit'], values: readonly number[]) => unit === 'percent' && values.every((v) => v >= 0 && v <= 100);

/** The scale's ends for one measure's values and its reference: bars include zero, a rate runs 0 to 100, dots and lines fit. */
export function domainOf(mark: ChartBlock['mark'], unit: Measurement['unit'], values: readonly number[], ref: number | null): [number, number] {
  const all = ref === null ? [...values] : [...values, ref];
  if (all.length === 0) return [0, 1];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  if (mark === 'bar' || mark === 'diverging') {
    if (mark === 'diverging' || lo < 0) {
      const most = Math.max(1e-9, ...all.map((v) => Math.abs(v)));
      return [-most, most];
    }
    return [0, isRate(unit, all) ? Math.max(100, hi) : Math.max(hi, 1e-9)];
  }
  if (isRate(unit, all) && mark === 'dot' && hi - lo > 40) return [0, 100];
  const pad = Math.max((hi - lo) * 0.12, unit === 'percent' ? 2 : unit === 'strokes' ? 0.1 : 0.5);
  return [lo - pad, hi + pad];
}

const higherBetter = (dir: Measurement['direction'] | undefined, unit: Measurement['unit']): boolean | null => (dir === 'higher_better' ? true : dir === 'lower_better' ? false : unit === 'strokes' ? true : null);

function sortRows(rows: ChartRow[], sort: ChartBlock['sort'], better: boolean | null, lead: string | null): ChartRow[] {
  if (sort === 'as_read' || better === null) return rows;
  const at = (r: ChartRow) => (lead ? (r.values.find((v) => v.key === lead) ?? r.values[0]) : r.values[0])?.value ?? 0;
  const sign = (better ? -1 : 1) * (sort === 'worst_first' ? -1 : 1);
  return [...rows].sort((a, b) => sign * (at(a) - at(b)));
}

interface Pins {
  take: (key: string) => string | null;
  rest: () => string[];
}
function pinsOf(notes: ChartBlock['notes']): Pins {
  const left = new Map(notes.map((n) => [n.key, n.text]));
  return {
    take: (key) => {
      const text = left.get(key) ?? null;
      if (text !== null) left.delete(key);
      return text;
    },
    rest: () => [...left.values()],
  };
}

const metricLabel = (m: Pick<Measurement, 'metric_label' | 'unit'>) => (m.unit === 'strokes' ? sgPart(m.metric_label) : m.metric_label);

/** A chart from figures: rows are players or measures; a row holds one value, or one per player when dots set a few side by side. */
function figurePanels(block: ChartBlock, on: Set<string>, pins: Pins): { panels: ChartPanel[]; groups: ChartLayout['groups'] } {
  const ms = block.measurements.filter((m): m is Measurement & { value: number } => m.value !== null);
  const panelKey = (m: Measurement) => (block.split === 'player' ? m.entity.id : block.split === 'metric' ? m.metric_id : 'all');
  const rowKey = (m: Measurement) => (block.by === 'player' ? m.entity.id : m.metric_id);
  const groupKey = (m: Measurement) => (block.by === 'player' ? m.metric_id : m.entity.id);
  const groupIds = [...new Set(ms.map(groupKey))];
  const several = groupIds.length > 1 && block.split === 'none';
  const groups = several ? groupIds.map((g) => ({ key: g, label: block.by === 'player' ? metricLabel(ms.find((m) => m.metric_id === g)!) : ms.find((m) => m.entity.id === g)!.entity.label })) : [];

  // One scale per measure, shared by its panels.
  const byMetric = new Map<string, number[]>();
  for (const m of ms) byMetric.set(m.metric_id, [...(byMetric.get(m.metric_id) ?? []), m.value]);

  const panelIds = [...new Set(ms.map(panelKey))];
  const panels = panelIds.map((pid): ChartPanel => {
    const mine = ms.filter((m) => panelKey(m) === pid);
    const first = mine[0]!;
    const metrics = [...new Set(mine.map((m) => m.metric_id))];
    // Panels a player each are read against each other, so they share one scale; a panel a measure has its own.
    const values = block.split === 'player' ? ms.map((m) => m.value) : metrics.length === 1 ? byMetric.get(metrics[0]!)! : mine.map((m) => m.value);
    const refEntry = metrics.length === 1 ? block.references[metrics[0]!] : undefined;
    const toPar = metrics.length === 1 && isToPar(first);
    const reference = refEntry ? { label: refEntry.label, value: refEntry.value, display: formatValue(refEntry.value, first.unit, first) } : null;
    const domain = domainOf(block.mark, first.unit, values, reference?.value ?? null);
    const rowIds = [...new Set(mine.map(rowKey))];
    const rows = rowIds.map((rid): ChartRow => {
      const cells = mine.filter((m) => rowKey(m) === rid);
      const head = cells[0]!;
      return {
        key: rid,
        label: block.by === 'player' ? head.entity.label : metricLabel(head),
        said: block.by === 'player' ? head.entity.label : statInWords(head.metric_label),
        href: block.by === 'player' && head.entity.kind === 'player' ? playerStatsHref(head.entity.id) : null,
        values: cells.map((m) => ({ key: several ? groupKey(m) : rid, label: block.by === 'player' ? metricLabel(m) : m.entity.label, said: block.by === 'player' ? statInWords(m.metric_label) : m.entity.label, value: m.value, display: formatValue(m.value, m.unit, m), sample: sampleOf(m), few: fewOf(m.sample_size, m.sample_unit), tone: toneOf(m.unit, m.value) })),
        on: on.has(rid),
        note: pins.take(rid),
      };
    });
    const better = higherBetter(first.direction, first.unit);
    const lead = several ? (groupIds.find((g) => on.has(g)) ?? null) : null;
    const title = block.split === 'player' ? first.entity.label : block.split === 'metric' ? metricLabel(first) : null;
    return {
      key: pid,
      title,
      // A chart of one measure the model left untitled still names it in a row's question.
      said: block.split === 'metric' || (block.by === 'player' && block.split === 'none' && metrics.length === 1 && !block.title) ? statInWords(first.metric_label) : undefined,
      href: block.split === 'player' && first.entity.kind === 'player' ? playerStatsHref(first.entity.id) : null,
      note: pid === 'all' ? null : pins.take(pid),
      unit: first.unit,
      toPar,
      lowerBetter: better === false,
      domain,
      zero: block.mark === 'bar' || block.mark === 'diverging' ? 0 : null,
      reference,
      rows: sortRows(rows, block.sort, better, lead),
      lines: null,
    };
  });
  return { panels, groups };
}

/** A chart from series: lines over rounds or bands, or (any other mark) one row a round or a band. */
function seriesPanels(block: ChartBlock, on: Set<string>, pins: Pins): { panels: ChartPanel[]; groups: ChartLayout['groups'] } {
  const series = block.series;
  const entities = new Set(series.map((s) => s.entity.id));
  const lineKey = (s: MeasurementSeries) => (entities.size > 1 ? s.entity.id : s.metric_id);
  const lineLabel = (s: MeasurementSeries) => (entities.size > 1 ? s.entity.label : metricLabel(s));
  const panelKey = (s: MeasurementSeries) => (block.split === 'player' ? s.entity.id : block.split === 'metric' ? s.metric_id : 'all');
  const pointKey = (p: MeasurementSeries['points'][number]) => p.bucket ?? p.at.slice(0, 10);
  const pointLabel = (p: MeasurementSeries['points'][number]) => p.bucket ?? fmtDay(p.at) ?? p.at.slice(0, 10);
  const byMetric = new Map<string, number[]>();
  for (const s of series) byMetric.set(s.metric_id, [...(byMetric.get(s.metric_id) ?? []), ...s.points.map((p) => p.value)]);

  const asLines = block.mark === 'line';
  const panelIds = [...new Set(series.map(panelKey))];
  const several = !asLines && series.length > 1 && block.split === 'none';
  const groups = (asLines ? false : several) ? series.map((s) => ({ key: lineKey(s), label: lineLabel(s) })) : [];
  const panels = panelIds.map((pid): ChartPanel => {
    const mine = series.filter((s) => panelKey(s) === pid);
    const first = mine[0]!;
    const metrics = [...new Set(mine.map((s) => s.metric_id))];
    const values = block.split === 'player' ? series.flatMap((x) => x.points.map((p) => p.value)) : metrics.length === 1 ? byMetric.get(metrics[0]!)! : mine.flatMap((x) => x.points.map((p) => p.value));
    const refEntry = metrics.length === 1 ? block.references[metrics[0]!] : undefined;
    const reference = refEntry ? { label: refEntry.label, value: refEntry.value, display: formatValue(refEntry.value, first.unit, first) } : null;
    const better = higherBetter(first.direction, first.unit);
    const base = {
      key: pid,
      title: block.split === 'player' ? first.entity.label : block.split === 'metric' ? metricLabel(first) : null,
      said: block.split === 'metric' ? statInWords(first.metric_label) : undefined,
      href: block.split === 'player' && first.entity.kind === 'player' ? playerStatsHref(first.entity.id) : null,
      note: pid === 'all' ? null : pins.take(pid),
      unit: first.unit,
      toPar: isToPar(first),
      lowerBetter: better === false,
      domain: domainOf(block.mark, first.unit, values, reference?.value ?? null),
      zero: block.mark === 'bar' || block.mark === 'diverging' ? 0 : null,
      reference,
    };
    if (asLines) {
      const lines = mine.map((s): ChartLine => ({
        key: lineKey(s),
        label: lineLabel(s),
        on: on.has(s.entity.id) || on.has(s.metric_id),
        note: null,
        points: s.points.map((p) => ({ key: pointKey(p), label: pointLabel(p), value: p.value, display: formatValue(p.value, s.unit, s), t: p.bucket === null ? Date.parse(p.at) : null, few: s.unit === 'percent' && fewOf(p.sample_size, 'attempts') ? fewCount(p.value, p.sample_size, true) : null, note: null })),
      }));
      // A note is pinned to a round or a band (on the first line that has it), else to a whole line.
      for (const l of lines) for (const p of l.points) p.note = pins.take(p.key);
      for (const l of lines) l.note = pins.take(l.key);
      return { ...base, rows: null, lines };
    }
    // Any other mark: one row a round or a band, in the read's order, a value per series.
    const order: string[] = [];
    const labels = new Map<string, string>();
    for (const s of mine) for (const p of s.points) {
      const k = pointKey(p);
      if (!labels.has(k)) {
        order.push(k);
        labels.set(k, pointLabel(p));
      }
    }
    const rows = order.map((k): ChartRow => ({
      key: k,
      label: labels.get(k)!,
      href: null,
      values: mine.flatMap((s) => s.points.filter((p) => pointKey(p) === k).map((p) => ({ key: several ? lineKey(s) : k, label: lineLabel(s), said: entities.size > 1 ? s.entity.label : statInWords(s.metric_label), value: p.value, display: formatValue(p.value, s.unit, s), sample: p.sample_size > 0 && s.unit === 'percent' ? plural(p.sample_size, (s.sample_unit ?? 'attempts').replace(/s$/, '')) : null, few: s.unit === 'percent' ? fewOf(p.sample_size, 'attempts') : null, tone: toneOf(s.unit, p.value) }))),
      on: on.has(k),
      note: pins.take(k),
    }));
    return { ...base, rows: sortRows(rows, block.sort, better, null), lines: null };
  });
  return { panels, groups };
}

export function chartLayout(block: ChartBlock): ChartLayout {
  const on = new Set(block.highlight);
  const pins = pinsOf(block.notes);
  const { panels, groups } = block.by === 'player' || block.by === 'metric' ? figurePanels(block, on, pins) : seriesPanels(block, on, pins);
  const quiet = panels.some((p) => p.rows?.some((r) => r.on) || p.lines?.some((l) => l.on));
  const lit = groups.filter((g) => on.has(g.key)).map((g) => g.key);
  // The table: every value the chart draws, one row each.
  const rows: Array<Array<string | number>> = [];
  for (const p of panels) {
    for (const r of p.rows ?? []) for (const v of r.values) rows.push([p.title ?? '', r.label, v.key === r.key ? '' : v.label, v.display, v.few ? (v.sample ?? '') : '']);
    for (const l of p.lines ?? []) for (const pt of l.points) rows.push([p.title ?? '', l.label, pt.label, pt.display, pt.few ?? '']);
  }
  const columns = ['Panel', 'Row', 'Series', 'Value', 'Small sample'];
  const keep = columns.map((_, i) => i === 3 || rows.some((r) => r[i] !== ''));
  return {
    title: block.title,
    mark: block.mark,
    groups,
    panels,
    quiet,
    lit,
    lowerBetter: panels.length > 0 && panels.every((p) => p.lowerBetter),
    notes: pins.rest(),
    table: { caption: block.title ?? 'The chart’s figures', columns: columns.filter((_, i) => keep[i]), rows: rows.map((r) => r.filter((_, i) => keep[i]).map(String)) },
  };
}
