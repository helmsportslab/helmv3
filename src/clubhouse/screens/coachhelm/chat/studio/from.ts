import type { Measurement, ToolEnvelope } from '@/lib/coachhelm/v3/chat/provenance';
import type { ResolvedBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import {
  bucketBlock,
  comparisonWords,
  detailTable,
  drawnBenchmark,
  fmtDay,
  formatValue,
  headingOf,
  humanCell,
  rankRows,
  sampleWords,
  teamTable,
  trendBlock,
  type AskEvidence,
  type AskTable,
} from '../../../../data/coachhelm-chat-thread';
import { statInWords } from './ask-words';
import { chartLayout } from './chart-layout';
import { formatClock, isoDay } from '../../../../lib/dates';
import { fewOf } from '../../../../lib/few-sample';
import { changeTone, formatFixed, formatToPar } from '../../../../lib/format';
import { plural } from '../../../../lib/plural';
import { rebuiltHref } from '../../../../shell/nav';
import type { StudioMatrixCell, StudioBoardRow, StudioDay, StudioEvent, StudioFigure, StudioHole, StudioLeg, StudioMatrix, StudioPart, StudioTone } from './types';

/** A player's Stats, once that screen is rebuilt: the address the answer's own words link a roster name to (Prose.tsx, a client module this one cannot read a value from). */
const playerStatsHref = (id: string) => rebuiltHref(`/golf/dashboard/stats?player=${id}`);

/**
 * From what the engine emits to what a studio component draws. A figure is copied as the read printed it and its
 * sample is put in words here, once, so no component ever shows a count in brackets or a letter standing for one.
 */

/** "over 4 rounds", "from 126 attempts": the sample as a person would say it. Null when the read carried none. */
export function sampleSaid(m: Pick<Measurement, 'sample_size' | 'sample_unit'>): string | null {
  if (m.sample_size <= 0) return null;
  return `${m.sample_unit === 'rounds' || m.sample_unit === 'events' ? 'over' : 'from'} ${sampleWords(m.sample_size, m.sample_unit)}`;
}

function toneOf(m: Measurement): StudioTone {
  if (m.unit !== 'strokes') return 'plain';
  const t = changeTone(m.value, false, 1);
  return t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : 'plain';
}

const hrefOf = (m: Measurement): string | null => (m.entity.kind === 'player' ? playerStatsHref(m.entity.id) : null);

/** A figure's verdict, by the measure's own direction: strokes gained against the baseline, anything else against its benchmark. Null when it has neither, or sits level. */
export function verdictOf(m: Measurement): { tone: 'gain' | 'loss'; words: string } | null {
  if (m.value === null) return null;
  if (m.unit === 'strokes') {
    const t = changeTone(m.value, false, 1);
    return t === 'is-gain' ? { tone: 'gain', words: 'Gains on the baseline' } : t === 'is-loss' ? { tone: 'loss', words: 'Loses to the baseline' } : null;
  }
  const b = drawnBenchmark(m.benchmark);
  if (!b || !m.direction || m.value === b.value) return null;
  const better = m.direction === 'higher_better' ? m.value > b.value : m.value < b.value;
  return better ? { tone: 'gain', words: `Better than ${b.source}` } : { tone: 'loss', words: `Behind ${b.source}` };
}

function figureOf(m: Measurement, label?: string | null): StudioFigure {
  return {
    key: `${m.metric_id}:${m.entity.id}`,
    label: label ?? m.metric_label,
    said: label ?? statInWords(m.metric_label),
    value: formatValue(m.value, m.unit, m),
    sub: sampleSaid(m),
    tone: toneOf(m),
    refs: m.comparisons?.length ? comparisonWords(m.comparisons, m.unit) : undefined,
    href: hrefOf(m),
  };
}

/**
 * The answer's one large figure: its name beside it, and on the line under it the measure (when the model gave the figure
 * a name of its own) and the sample in words, a rate as its count ("6 of 9"). Its tone is its verdict, said by colour.
 */
function headlineOf(m: Measurement, label: string | null): StudioFigure {
  const made = m.denominator !== null && m.unit === 'percent' && m.value !== null ? `${Math.round((m.value / 100) * m.denominator)} of ${m.denominator}` : null;
  const verdict = verdictOf(m);
  const rest = made ?? sampleSaid(m);
  return { ...figureOf(m, label), sub: [label ? m.metric_label : null, rest].filter(Boolean).join(', ') || null, saidSub: label ? [statInWords(m.metric_label), rest].filter(Boolean).join(', ') : undefined, tone: verdict?.tone ?? 'plain', verdict: verdict?.words ?? null };
}

const sgPart = (label: string): string => {
  const part = label.replace(/^strokes gained[:\s-]*/i, '').trim() || label;
  return part.charAt(0).toUpperCase() + part.slice(1);
};

/** Each player's Stats address, where there is one: a player with none is left out, and the reader (`hrefs?.[id]`) draws no key for them. */
function statsHrefs(ids: readonly string[]): Record<string, string> {
  return Object.fromEntries(ids.flatMap((id) => {
    const href = playerStatsHref(id);
    return href ? [[id, href] as const] : [];
  }));
}

function playerHrefs(ms: readonly Measurement[]): Record<string, string> {
  return statsHrefs(ms.filter((m) => m.entity.kind === 'player').map((m) => m.entity.id));
}

/**
 * A block of a `show_visual` composition, as the component that draws it takes it. Every block type has a case: the registry test holds this to `STUDIO_KINDS`.
 * `several`: the composition is about more than one player or team, so a block that is one of theirs is named for them (the leaf's head cannot be).
 */
export function fromBlock(block: ResolvedBlock, several = false): StudioPart {
  switch (block.type) {
    case 'headline':
      return { kind: 'figure', data: { title: null, figures: [headlineOf(block.measurement, block.label)] } };
    case 'kpis':
      return { kind: 'figure', data: { title: block.measurements[0]?.entity.label ?? null, figures: block.measurements.map((m) => figureOf(m)) } };
    case 'trend': {
      const trend = trendBlock(block.series);
      const rounds = block.series.points.length;
      // One player's answer names the measure and its window; who it is about is the leaf's head.
      const title = !several && rounds > 1 && block.series.points.every((p) => p.bucket === null) ? `${block.series.metric_label}, last ${rounds} rounds` : trend.title;
      return { kind: 'trend', data: { form: 'rounds', trend: { ...trend, title, reference: block.reference === 'none' ? null : trend.reference } } };
    }
    case 'season_compare':
      return { kind: 'trend', data: { form: 'seasons', seasons: block } };
    case 'bands':
      return { kind: 'distance_profile', data: { form: 'bands', bands: bucketBlock(block.series, block.highlight) } };
    case 'putt_profile':
      return { kind: 'distance_profile', data: { form: 'putts', putts: block } };
    case 'miss_pattern':
      return { kind: 'distance_profile', data: { form: 'misses', misses: block } };
    case 'ranking': {
      const { rows, signed } = rankRows(block.measurements, block.order, block.highlight);
      return { kind: 'ranking', data: { label: block.measurements[0]!.metric_label, rows, signed, highlight: block.highlight, hrefs: playerHrefs(block.measurements), rate: isRate(block.measurements) } };
    }
    case 'split': {
      const legs: StudioLeg[] = block.measurements.filter((m): m is Measurement & { value: number } => m.value !== null).map((m) => ({ key: m.metric_id, label: sgPart(m.metric_label), value: m.value, display: formatValue(m.value, m.unit), sample: sampleSaid(m), few: fewOf(m.sample_size, m.sample_unit) }));
      return { kind: 'strokes_gained', data: { title: several ? (block.measurements[0]?.entity.label ?? null) : null, legs, takeaway: null } };
    }
    case 'compare': {
      const team = teamTable(block.measurements);
      return { kind: 'comparison', data: { label: `${team.players.length} players`, team, hrefs: playerHrefs(block.measurements) } };
    }
    case 'hole_strip':
      return { kind: 'round', data: { title: null, strip: block } };
    case 'note':
      return { kind: 'note', data: { form: 'visual', claim: block.kind, text: block.text } };
    case 'chart':
      return { kind: 'chart', data: { chart: chartLayout(block) } };
  }
}

/**
 * Whether a set of measures is a rate: a share of something counted (unit percent over a denominator: putts made of attempts,
 * greens hit of holes), every value inside 0 to 100. A percent change has no denominator and can pass 100 or fall below 0; it
 * is drawn on a fitted axis like any other figure.
 */
export function isRate(ms: readonly Measurement[]): boolean {
  return ms.length > 0 && ms.every((m) => m.unit === 'percent' && m.denominator != null && m.value != null && m.value >= 0 && m.value <= 100);
}

/** A read's evidence block, as the thread's data layer built it. `unavailable` and `empty` are the shell's own states, not a component. */
export function fromEvidence(ev: AskEvidence): StudioPart | null {
  switch (ev.kind) {
    case 'unavailable':
    case 'empty':
      return null;
    case 'trend':
      return { kind: 'trend', data: { form: 'rounds', trend: ev } };
    case 'bars':
      return { kind: 'distance_profile', data: { form: 'bands', bands: ev } };
    case 'ranking':
      // The data layer says whether its ranking is a rate (`rate`, from the measure's unit and denominator); until it does, a read's
      // ranking draws on a fitted axis from zero, which is right for every measure and only looser for a rate.
      return { kind: 'ranking', data: { label: ev.title, rows: ev.rows, signed: ev.signed, highlight: null, hrefs: statsHrefs(ev.rows.map((r) => r.id)), rate: (ev as { rate?: boolean }).rate === true } };
    case 'compare':
      return { kind: 'comparison', data: { label: ev.title, team: ev.team, hrefs: statsHrefs(ev.team.players.map((pl) => pl.id)) } };
    case 'legs':
      return { kind: 'strokes_gained', data: { title: ev.title, legs: ev.rows.map((r) => ({ key: r.label, label: sgPart(r.label), value: r.value, display: r.display, sample: r.sample, few: r.few })), /* The drawing already marks and names the largest loss: the line under it only repeated it. */ takeaway: null } };
    case 'tiles':
      return { kind: 'figure', data: { title: ev.title, figures: ev.tiles.map((t) => ({ key: t.label, label: t.label, said: t.said, value: t.value, sub: t.sub, tone: t.tone })) } };
    case 'reads':
    case 'table':
      return { kind: 'table', data: { table: ev.table, title: ev.title } };
  }
}

/* ---------------------------------------------------------------- a read that is a thing the app has a screen for */

type Rec = Record<string, unknown>;
const recOf = (v: unknown): Rec | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : null);
const strOf = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const numOf = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const linkOf = (v: unknown): string | null => {
  const href = strOf(v);
  return href && href.startsWith('/') ? rebuiltHref(href) : null;
};

const EVENT_KIND: ReadonlyArray<readonly [RegExp, StudioEvent['kind']]> = [
  [/practice/, 'practice'],
  [/qualif/, 'qualifier'],
  [/tournament/, 'tournament'],
  [/travel|trip/, 'travel'],
  [/class/, 'class'],
];

/** "3:00 to 5:30 PM" in the team's zone: the meridiem once when both ends share it, the start alone when there is no end. */
function clockSpan(start: string, end: string | null, zone: string | undefined): string {
  const a = formatClock(start, zone);
  const b = end && end !== start ? formatClock(end, zone) : null;
  if (!b) return a;
  const [at, am] = a.split(' ');
  const [, bm] = b.split(' ');
  return am && am === bm ? `${at} to ${b}` : `${a} to ${b}`;
}

/**
 * `get_schedule`'s calendar (engine-reads.ts `getCalendar`: `{ zone, events: [{ id, title, event_type, start_time, end_time,
 * location, href, replies?, in_class? }] }`), as days with their events. Replies are the calendar's own four counts; a
 * class conflict is how many players the read named. Null when the detail is not that shape, or lists nothing.
 */
function scheduleOf(d: Rec | null): StudioPart | null {
  if (!d || !Array.isArray(d.events)) return null;
  const zone = strOf(d.zone) ?? undefined;
  const days = new Map<string, StudioEvent[]>();
  for (const raw of d.events as unknown[]) {
    const e = recOf(raw);
    const id = strOf(e?.id);
    const title = strOf(e?.title);
    const start = strOf(e?.start_time);
    if (!e || !id || !title || !start || Number.isNaN(Date.parse(start))) continue;
    const type = (strOf(e.event_type) ?? 'other').toLowerCase();
    const kind = EVENT_KIND.find(([re]) => re.test(type))?.[1] ?? 'other';
    const replies = recOf(e.replies);
    const event: StudioEvent = {
      id,
      title,
      time: clockSpan(start, strOf(e.end_time), zone),
      kind,
      kindLabel: kind === 'other' && type !== 'other' ? headingOf(type) : null,
      place: strOf(e.location),
      replies: replies ? { going: numOf(replies.accepted) ?? 0, maybe: numOf(replies.maybe) ?? 0, out: numOf(replies.declined) ?? 0, waiting: numOf(replies.pending) ?? 0 } : null,
      conflicts: Array.isArray(e.in_class) ? e.in_class.length : 0,
      href: linkOf(e.href),
    };
    const day = isoDay(start, zone);
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  if (days.size === 0) return null;
  const list: StudioDay[] = [...days.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([date, events]) => ({ date, events }));
  return { kind: 'schedule', data: { title: 'The team calendar', days: list, href: rebuiltHref('/golf/dashboard/calendar') } };
}

/**
 * `get_qualifiers` with an id (readers.ts `runQualifiers`: `{ qualifier_id, href, name, status, rounds_planned, squad,
 * coach_picks, standings: [{ player_id, player, rounds, total, to_par }] }`), as the board in its own order. The cut is the
 * board's top-score line: the squad less the coach's picks qualify on score (screens/qualifiers). The read carries each
 * card's total, not each round, so the board draws no round columns.
 */
function boardOf(d: Rec | null): StudioPart | null {
  const name = strOf(d?.name);
  if (!d || !strOf(d.qualifier_id) || !name || !Array.isArray(d.standings)) return null;
  const rows: StudioBoardRow[] = [];
  for (const raw of d.standings as unknown[]) {
    const r = recOf(raw);
    const id = strOf(r?.player_id);
    const player = strOf(r?.player);
    if (!r || !id || !player) continue;
    const total = numOf(r.total);
    const toPar = numOf(r.to_par);
    rows.push({ id, name: player, rounds: [], total: total === null ? null : String(total), toPar: toPar === null ? null : formatToPar(toPar, 0) });
  }
  if (rows.length === 0) return null;
  const squad = numOf(d.squad);
  const onScore = squad === null ? null : Math.max(0, squad - (numOf(d.coach_picks) ?? 0));
  const planned = numOf(d.rounds_planned);
  const status = [strOf(d.status) ? headingOf(strOf(d.status)!) : null, planned ? plural(planned, 'round') : null].filter(Boolean).join(' · ');
  return { kind: 'qualifier_board', data: { title: name, rows, cut: onScore && onScore < rows.length ? onScore : null, roundLabels: [], status: status || null, href: linkOf(d.href) } };
}

const overUnder = (n: number): string => (n === 0 ? 'level par' : n > 0 ? `${n} over` : `${Math.abs(n)} under`);

/**
 * `get_round` (readers-direct.ts: `{ kind: 'hole_strip', round: { href?, date, course, total, to_par }, holes: [{ hole_number,
 * par, score }] }`), as its scorecard. A round posted as a total has no holes to draw, so it stays the read's own figures.
 */
/**
 * `get_distance_report`: the Stats page's strokes-to-hole-out table, drawn as a matrix (a table is the answer here, and the one
 * drawing that cannot fail): a row per starting distance, a column per lie and one for the finish on green hits, every cell the
 * page's average with the shots behind it, "–" where nothing was logged. The limits sit under it.
 */
function distanceOf(d: Rec | null, envelope: ToolEnvelope): StudioPart | null {
  if (!d || d.kind !== 'distance_report') return null;
  type Cell = { value: number | null; n: number | null };
  type Lies = Record<'fairway' | 'rough' | 'sand', Cell>;
  const report = d.report as { rows?: Array<{ band: string; strokes: Lies; proximity_green_hit: Cell }>; short_game?: Array<{ band: string; strokes: Lies }>; limitations?: string[] } | undefined;
  if (!report?.rows?.length) return null;
  const sample = (c: Cell, one: string, other?: string) => (c.n == null ? '' : c.n === 0 ? `No ${other ?? `${one}s`}` : plural(c.n, one, other));
  // Fewer than this many shots behind a figure and it is set quieter (the same five as a rate's "too few to read", components.tsx).
  const FEW_SHOTS = 5;
  const cell = (c: Cell, digits: number, unit = '', one = 'shot', other?: string): StudioMatrixCell => ({
    value: c.value == null ? null : `${formatFixed(c.value, digits)}${unit}`,
    sample: sample(c, one, other),
    ...(c.value != null && c.n != null && c.n < FEW_SHOTS ? { few: true as const } : {}),
  });
  // The heat is one scale for every strokes figure in the table (the shortest to the longest finish), so two cells compare
  // across rows, lies and the short game; a table of one value has nothing to compare and carries no heat.
  const everyStroke = [...report.rows.map((r) => r.strokes), ...(report.short_game ?? []).map((r) => r.strokes)].flatMap((s) => [s.fairway, s.rough, s.sand]).flatMap((c) => (c.value == null ? [] : [c.value]));
  const fewest = Math.min(...everyStroke);
  const most = Math.max(...everyStroke);
  const heatOf = (v: number | null) => (v == null || most <= fewest ? null : (v - fewest) / (most - fewest));
  const lie = (c: Cell): StudioMatrixCell => ({ ...cell(c, 2), heat: heatOf(c.value) });
  const lies = (s: Lies): [StudioMatrixCell, StudioMatrixCell, StudioMatrixCell] => [lie(s.fairway), lie(s.rough), lie(s.sand)];
  const words = envelope.window_label ? `, ${envelope.window_label}` : '';
  // The whole team's table says so, here and in a tapped cell's question: it reads the same as one player's otherwise.
  const team = strOf(d.team_id) !== null && !strOf(d.player_id);
  const withShots = Array.isArray(d.players) ? (d.players as unknown[]).map(recOf).filter((p) => (numOf(p?.approaches) ?? 0) + (numOf(p?.short_game) ?? 0) > 0).length : 0;
  const changes = changesOf(recOf(d.last_season));
  const longest = Math.max(0, ...report.rows.map((r) => r.proximity_green_hit.value ?? 0));
  return {
    kind: 'distance_profile',
    data: {
      form: 'matrix',
      matrix: {
        title: 'Strokes to finish by distance and lie',
        aside: `${team ? `Whole team${withShots ? `, ${plural(withShots, 'player')}` : ''}\u00a0· ` : ''}Fewer is better${words}`,
        rows: report.rows.map((r) => ({ id: r.band, label: r.band, lies: lies(r.strokes), finish: { ...cell(r.proximity_green_hit, 1, ' ft', 'finish', 'finishes'), bar: r.proximity_green_hit.value == null || longest <= 0 ? null : r.proximity_green_hit.value / longest, heat: r.proximity_green_hit.value == null || longest <= 0 ? null : r.proximity_green_hit.value / longest } })),
        short: (report.short_game ?? []).filter((r) => Object.values(r.strokes).some((c) => c.value != null)).map((r) => ({ id: `short ${r.band}`, label: r.band, lies: lies(r.strokes) })),
        ...(changes.length ? { changes } : {}),
        scope: [team ? 'the whole team' : null, envelope.window_label].filter(Boolean).join(', '),
        notes: [...(report.limitations ?? []), 'Warmer cells took more strokes, or finished farther from the hole. Paler cells have fewer than five shots behind them.'],
      },
    },
  };
}

/** Last season beside this one (`detail.last_season.changes`, distance-seasons.ts): a thin cell is left out there and here, and a tentative one says it is early. */
function changesOf(last: Rec | null): NonNullable<StudioMatrix['changes']> {
  if (!last || !Array.isArray(last.changes)) return [];
  const rows = (last.changes as unknown[]).map(recOf).flatMap((c) => {
    const now = numOf(c?.this_season);
    const was = numOf(c?.last_season);
    const change = numOf(c?.change);
    const band = strOf(c?.band);
    if (!c || now === null || was === null || change === null || !band || (c.verdict !== 'steady' && c.verdict !== 'tentative')) return [];
    const feet = c.unit === 'feet';
    const digits = feet ? 1 : 2;
    const size = formatFixed(Math.abs(change), digits);
    const flat = Number(size) === 0;
    const where = `${band} yards${c.area === 'green_hit' ? ', finish on green hits' : `, ${strOf(c.lie) ?? 'any lie'}${c.area === 'around_green' ? ', around the green' : ''}`}`;
    return [{
      steady: c.verdict === 'steady',
      size: Math.abs(change) / (feet ? 10 : 1),
      row: {
        id: `${c.area}:${band}:${strOf(c.lie) ?? ''}`,
        where,
        // Lower is better in every cell of this table: fewer strokes, or a shorter first putt.
        change: flat ? 'No change' : `${size} ${feet ? (change < 0 ? 'ft closer' : 'ft farther') : change < 0 ? 'fewer' : 'more'}`,
        detail: `${formatFixed(now, digits)}, was ${formatFixed(was, digits)}\u00a0· ${numOf(c.n_this) ?? 0} and ${numOf(c.n_last) ?? 0} shots${c.verdict === 'tentative' ? '\u00a0· early sign' : ''}`,
      },
    }];
  });
  return rows.sort((a, b) => Number(b.steady) - Number(a.steady) || b.size - a.size).slice(0, 6).map((r) => r.row);
}

/** `get_practice` with a plan (plan-contents.ts): the saved plan as its run sheet, read only. The builder is one tap away. */
function savedPlanOf(d: Rec | null): StudioPart | null {
  if (!d || d.kind !== 'practice_plan' || !Array.isArray(d.blocks)) return null;
  const blocks = (d.blocks as unknown[]).map(recOf).flatMap((b, i) => {
    const title = strOf(b?.title);
    const minutes = numOf(b?.minutes);
    if (!b || !title || minutes === null) return [];
    const stations = Array.isArray(b.stations) ? b.stations.length : 0;
    const detail = [strOf(b.drill), stations ? plural(stations, 'station') : null, strOf(b.place), strOf(b.coach), strOf(b.who)].filter(Boolean).join('\u00a0· ');
    return [{ id: String(numOf(b.n) ?? i + 1), starts: strOf(b.starts), minutes, title, detail }];
  });
  if (blocks.length === 0) return null;
  const total = numOf(d.total_minutes);
  const status = [d.status === 'published' ? (d.edited_after_publish === true ? 'Published, edits not sent' : 'Published') : 'Draft', d.variant === 'rain' ? 'Rain plan' : null, total === null ? null : plural(total, 'minute')].filter(Boolean).join('\u00a0· ');
  return { kind: 'practice_plan', data: { form: 'saved', sheet: { title: strOf(d.title) ?? 'Practice plan', status, blocks, href: linkOf(d.href) } } };
}

function roundOf(d: Rec | null, envelope: ToolEnvelope): StudioPart | null {
  const round = recOf(d?.round);
  if (!d || !round || !Array.isArray(d.holes)) return null;
  const holes: StudioHole[] = [];
  for (const raw of d.holes as unknown[]) {
    const h = recOf(raw);
    const n = numOf(h?.hole_number);
    if (!h || n === null) continue;
    holes.push({ n, par: numOf(h.par), score: numOf(h.score) });
  }
  if (!holes.some((h) => h.score !== null)) return null;
  const total = numOf(round.total);
  const toPar = numOf(round.to_par);
  const who = envelope.measurements.find((m) => m.entity.kind === 'player')?.entity.label ?? null;
  const title = [who, strOf(round.course), fmtDay(strOf(round.date)), total === null ? null : `${total}${toPar === null ? '' : `, ${overUnder(toPar)}`}`].filter(Boolean).join(' · ');
  return { kind: 'round', data: { title: title || null, holes, href: linkOf(round.href) } };
}

/**
 * A read whose detail is a thing the app has a screen for, as the component that draws that thing: the calendar's days, a
 * qualifier's board, a round's scorecard. A schedule read with other parts beside it keeps its calendar under `events`
 * (reader-kit.ts `together`). Null for every other read, which is drawn from its evidence (`fromEvidence`).
 */
export function fromRead(envelope: ToolEnvelope): StudioPart | null {
  if (envelope.coverage === 'unavailable' || envelope.coverage === 'empty') return null;
  const d = recOf(envelope.detail);
  if (!d) return null;
  return scheduleOf(d) ?? scheduleOf(recOf(d.events)) ?? boardOf(d) ?? roundOf(d, envelope) ?? distanceOf(d, envelope) ?? savedPlanOf(d);
}

const isTable = (v: unknown): v is AskTable => !!v && typeof v === 'object' && Array.isArray((v as AskTable).columns) && Array.isArray((v as AskTable).rows) && typeof (v as AskTable).caption === 'string';

/**
 * Anything, as a table. This is what an unknown kind, or a part whose data its component cannot draw, falls back to:
 * its own table when it carries one, the first list of rows in it, else its plain fields. Never nothing.
 */
export function tableOf(data: unknown, caption = 'What was found'): AskTable {
  if (isTable(data)) return data;
  const held = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (held && isTable(held.table)) return held.table;
  const listed = detailTable(data, caption);
  if (listed) return listed;
  const rows = held ? Object.entries(held).filter(([, v]) => v !== null && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')).map(([k, v]) => [headingOf(k), humanCell(v as string | number | boolean)]) : [];
  return { caption, columns: ['What', 'Value'], rows: rows.length > 0 ? rows : [['This part', 'There is nothing in it to show.']] };
}
