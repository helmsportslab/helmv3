/**
 * CoachHelm chat: the readers whose figures a Clubhouse screen draws.
 *
 * Each calls the screen's own loader (handed in on `ctx.loaders`, see screen-loaders.ts) for the window asked, and
 * turns what the screen shows into labelled, already-computed figures with their window, sample and source. Nothing
 * here recomputes a figure the screen computes; where a list is returned the counts and averages over it are worked
 * out here, so the model never adds rows up.
 */
import { z } from 'zod';
import type { ReadTool, ToolContext, ToolResult } from './engine/tool';
import { compareSeasons } from './engine-reads';
import { nowIso, type Measurement, type ToolEnvelope } from './provenance';
import { boardOrder } from '../qualifying/ranking';
import { TEAM_FIGURES_KEY } from './read-tools';
import { coachWords, empty, failed, nameOf, ownOr, ownOrOne, part, playerOf, round, sampleWords, say, sgAgainst, shotTracked, spoken, teamOf, toParWords, together, withText, wordsFor } from './reader-kit';
import { screenLoaders, STATS_WINDOWS, type PlayerStatsScreen, type StatsComparisonRow, type StatsWindow, type TeamRoundRow } from './screen-loaders';
import { eventRoundNumbers, splitParts, trendParts } from './stats-splits';
import { distanceMeasurements, distanceReportOf } from './distance-report';
import { distanceInfluenceOf, influenceLines, influenceMeasurements, priorCellsOf, type DistanceInfluence } from './distance-influence';
import { experimentFor, experimentLine } from './practice-experiment';
import { cellHolesLines, cellHolesOf } from './distance-cell';
import type { MetricId } from '../metrics/registry';

const PlayerId = z.string().uuid();
const Window = z.enum(STATS_WINDOWS).default('last10').describe('last10 unless the question names another.');

export const WINDOW_WORDS: Record<StatsWindow, string> = { last5: 'last 5 rounds', last10: 'last 10 rounds', last20: 'last 20 rounds', season: 'this season' };
const SOURCE_STATS = 'Stats page';

/**
 * One metric id per Stats row. Ask's own catalogue id (`metrics-catalog.ts`) where it names the row: goals, visuals and get_reference key
 * on these, and three of them spell a registry metric differently (`CHAT_TO_STANDING` in benchmark-reads.ts: sg_tee is sg_ott,
 * sand_save_pct is scrambling_pct_sand, penalties_per_round is penalty_rate_per_round).
 */
export const CATALOGUE_ID: Readonly<Record<string, string>> = {
  'SG total': 'sg_total',
  'SG off the tee': 'sg_tee',
  'SG approach': 'sg_approach',
  'SG around green': 'sg_around_green',
  'SG putting': 'sg_putting',
  'Scoring avg': 'scoring_average',
  'Fairways hit': 'driving_accuracy_pct',
  'Greens in regulation': 'gir_pct',
  Scrambling: 'scrambling_pct',
  'Sand saves': 'sand_save_pct',
  'Putts per round': 'putts_per_round',
  'Penalty strokes': 'penalties_per_round',
};
/** Every other Stats row: its canonical id in `metrics/registry.ts`, the same id the Stats loader stamps on the row (`STATS_ROW_METRIC`). */
export const REGISTRY_ID: Readonly<Record<string, MetricId>> = {
  'Par 3 scoring': 'scoring_par_3',
  'Par 4 scoring': 'scoring_par_4',
  'Par 5 scoring': 'scoring_par_5',
  'Big numbers': 'big_number_rate',
  'Proximity 50–125 yd': 'approach_proximity_50_125ft',
  'Proximity 125–175 yd': 'approach_proximity_125_175ft',
  'Proximity 175+ yd': 'approach_proximity_175_plus_ft',
  'Scrambling from the fairway': 'scrambling_pct_fairway',
  'Scrambling from the rough': 'scrambling_pct_rough',
  'Make 3–5 ft': 'putts_made_3_5ft_pct',
  'Make 5–10 ft': 'putts_made_5_10ft_pct',
  'Make 10–15 ft': 'putts_made_10_15ft_pct',
  'Make 15–25 ft': 'putts_made_15_25ft_pct',
  'Make 25+ ft': 'putts_made_25_plus_ft_pct',
  'Pressure gap': 'practice_tournament_delta',
  'Opening hole': 'opening_hole_delta',
};
/** Stats rows with neither: named by an explicit slug, on purpose (no registry metric counts three-putts a round). */
export const STATS_SLUG_ID: Readonly<Record<string, string>> = { '3-putts per round': 'three_putts_per_round' };
const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
export const metricIdOf = (label: string): string => CATALOGUE_ID[label] ?? REGISTRY_ID[label] ?? STATS_SLUG_ID[label] ?? slug(label);

/** A strokes figure: a label that starts "SG ", names a gap, or ends in "hole" (strokes per hole). Three tests, so no anchor reads across the others. */
const inStrokes = (label: string): boolean => /^SG /i.test(label) || /gap/i.test(label) || /hole$/i.test(label);
export const unitOf = (row: Pick<StatsComparisonRow, 'unit' | 'label'>): Measurement['unit'] => (row.unit === '%' ? 'percent' : row.unit === ' ft' ? 'feet' : inStrokes(row.label) ? 'strokes' : /scoring/i.test(row.label) ? 'score' : 'count');

/** The dates the window's rounds run between, from the rounds the page lists. */
function windowDates(page: PlayerStatsScreen): { start: string | null; end: string | null } {
  const days = page.rounds.map((r) => r.iso?.slice(0, 10)).filter((d): d is string => !!d).sort();
  return { start: days[0] ?? null, end: days[days.length - 1] ?? page.win.lastRoundDate?.slice(0, 10) ?? null };
}

type SgMix = { measured: number; estimated: number; estimatedCounted: boolean; unknown?: true } | null | undefined;

/**
 * How many of a strokes gained figure's rounds were shot-tracked, always said. `line` follows the figure in prose; `note` goes on its
 * measurement. `known: false` when the page cannot say (the split's read failed or was not made): the figure is then `partial`, since
 * a scorecard estimate and a shot-tracked figure read the same and are not.
 */
export function sgBasis(explicit: number | undefined, mix: SgMix, of: number): { known: boolean; line: string; note: string | null } {
  if (of <= 0) return { known: true, line: '', note: null };
  const tracked = explicit ?? (mix && !mix.unknown ? (mix.estimatedCounted ? mix.measured : of) : undefined);
  if (tracked === undefined) {
    const note = 'Not known how many of these rounds were shot-tracked and how many estimated from the scorecard.';
    return { known: false, line: ', shot-tracked or estimated from the scorecard not known', note };
  }
  const left = mix && !mix.estimatedCounted && mix.estimated > 0 ? `; ${mix.estimated} estimated ${mix.estimated === 1 ? 'round' : 'rounds'} left out` : '';
  const line = `${shotTracked(tracked, of)}${left}`;
  return { known: true, line, note: tracked >= of && !left ? null : line.replace(/^, /, '').replace(/^./, (c) => c.toUpperCase()) + '.' };
}

type RowSample = NonNullable<StatsComparisonRow['sample']>;
/** The count beside a figure: "3 of 8 bunker chances" for a rate, "over 41 par 4 holes" for an average. */
export function sampleText(row: Pick<StatsComparisonRow, 'unit' | 'sample'>, fallback: number): string {
  const s = row.sample;
  if (!s) return sampleWords(fallback);
  if (row.unit === '%' && typeof s.made === 'number') return `${s.made.toLocaleString('en-US')} of ${s.n.toLocaleString('en-US')} ${s.noun}`;
  return `over ${s.n.toLocaleString('en-US')} ${s.n === 1 ? s.noun.replace(/s$/, '') : s.noun}`;
}
const EARLY_NOTE = (early: string) => `${early}: under the Stats page's floor for a steady figure, so an early read.`;

function statMeasurements(page: PlayerStatsScreen, player: { id: string; name: string }, basis: { known: boolean; note: string | null }): Measurement[] {
  const { start, end } = windowDates(page);
  return page.comparisons
    .filter((row) => row.you !== null)
    .map((row) => {
      const sg = row.label.startsWith('SG ');
      // Strokes gained keeps the page's own round count (the one the line above every figure states).
      const s: RowSample | undefined = sg ? undefined : row.sample;
      const notes = [row.early ? EARLY_NOTE(row.early) : null, sg ? basis.note : null].filter((x): x is string => !!x);
      return {
        metric_id: metricIdOf(row.label),
        metric_label: row.label,
        unit: unitOf(row),
        value: round(row.you as number, Math.max(row.digits, sg ? 2 : 0)),
        entity: { kind: 'player' as const, id: player.id, label: player.name },
        window_start: start,
        window_end: end,
        sample_size: s ? s.n : sg ? page.win.sgRounds : page.win.rounds,
        sample_unit: s ? s.unit : ('rounds' as const),
        as_of: nowIso(),
        coverage: row.early || (sg && !basis.known) ? ('partial' as const) : ('complete' as const),
        coverage_note: notes.length ? notes.join(' ') : null,
        source: SOURCE_STATS,
        method: 'stats_page_window',
        // A rate's attempts, so a chart and a sentence can say "25 of 43" and never a bare percentage.
        denominator: s && row.unit === '%' ? s.n : null,
        benchmark: row.bench === null ? null : { source: 'Tour average, as Stats shows it', version: 'stats page', value: row.bench, omitted_for_cohort: false },
        comparisons: [
          { kind: 'team' as const, label: 'Team average, same window', value: row.team, place_percent: null, place: null, place_of: null, note: null, missing_reason: row.team === null ? 'no team figure on Stats' : null },
          { kind: 'tour' as const, label: 'Tour', value: row.bench, place_percent: null, place: null, place_of: null, note: null, missing_reason: row.bench === null ? 'no Tour figure on Stats' : null },
        ],
        direction: row.lowerIsBetter ? ('lower_better' as const) : ('higher_better' as const),
      };
    });
}

/** Where the player trails the team, worst first, by the size of the gap relative to the team's figure (the rows have different units). */
export function gapsToTeam(rows: readonly StatsComparisonRow[]): Array<{ label: string; you: number; team: number; gap: number; unit: string }> {
  return rows
    .filter((r): r is StatsComparisonRow & { you: number; team: number } => r.you !== null && r.team !== null)
    .map((r) => ({ r, gap: r.you - r.team }))
    .filter(({ r, gap }) => (r.lowerIsBetter ? gap > 0 : gap < 0))
    .map(({ r, gap }) => ({ label: r.label, you: round(r.you, r.digits), team: round(r.team, r.digits), gap: round(gap, Math.max(r.digits, 1)), unit: r.unit.trim(), weight: Math.abs(gap) / (Math.abs(r.team) > 1 ? Math.abs(r.team) : 1) }))
    .sort((a, b) => b.weight - a.weight)
    .map(({ weight: _weight, ...rest }) => rest);
}

/**
 * One distance band in words. A band nobody putted from is "no attempts": it has no make rate, and is never written as 0 of 0 or 0%, which
 * reads as a player who missed everything from there.
 */
const bandWords = (b: { label: string; made: number; attempts: number; bench: number | null }): string =>
  b.attempts > 0 ? `${coachWords(b.label)}, ${b.made} of ${b.attempts} made, ${round((b.made / b.attempts) * 100, 0)}%${b.bench === null ? '' : ` against the Tour\u2019s ${round(b.bench, 0)}%`}` : `${coachWords(b.label)}, no attempts`;

const SECTIONS = ['rounds', 'putting', 'approach', 'holes', 'splits'] as const;
type Section = (typeof SECTIONS)[number];
const ROUNDS_LISTED = 20;

function playerLines(page: PlayerStatsScreen, name: string, window: StatsWindow, sections: readonly Section[], against: string): { lines: string[]; detail: Record<string, unknown> } {
  const { start, end } = windowDates(page);
  // Every line with a strokes-gained figure names its yardstick itself, and how many of its rounds were shot-tracked, or that this is not known.
  const tracked = sgBasis(page.win.sgShotRounds, page.sgMix, page.win.sgRounds).line;
  const lines = [`${name}, ${WINDOW_WORDS[window]}: ${page.win.rounds} rounds${start && end ? `, from ${start} to ${end}` : ''}; strokes gained is measured ${against} on ${page.win.sgRounds} of them${tracked}. Source: ${SOURCE_STATS}.`];
  // Each line stands on its own (who, what, which rounds, how many): it is what gets quoted, and a small model copies a labelled figure more reliably than it reads a table.
  for (const row of page.comparisons) {
    const signed = row.signed || row.label.startsWith('SG ');
    const what = `${name}, ${spoken(row.label)}, ${WINDOW_WORDS[window]}`;
    if (row.you === null) {
      if (row.floor) lines.push(`${what}: no figure yet, ${row.floor.charAt(0).toLowerCase()}${row.floor.slice(1).replace(/\.$/, '')}.`);
      continue;
    }
    const digits = Math.max(row.digits, signed ? 2 : 0);
    const n = row.label.startsWith('SG ') ? page.win.sgRounds : page.win.rounds;
    const sg = row.label.startsWith('SG ');
    // A rate says its attempts ("3 of 8 bunker chances"), an average what it is over ("over 41 par 4 holes"); strokes gained its rounds.
    const over = sg ? sampleWords(n) : sampleText(row, n);
    lines.push(`${what}: ${say(row.you, row.unit, digits, signed)}${sg ? ` ${against}` : ''}, ${over}${sg ? tracked : ''}${row.early ? `, ${row.early}, an early read under the Stats page's floor` : ''}${row.team === null ? '' : ` | team average ${say(row.team, row.unit, digits, signed)}`}${row.bench === null ? '' : ` | Tour ${say(row.bench, row.unit, row.digits, signed)}`}`);
  }
  const gaps = gapsToTeam(page.comparisons);
  const detail: Record<string, unknown> = { window: WINDOW_WORDS[window], rounds: page.win.rounds, gaps_to_team: gaps };
  const unitWord = (u: string) => (u === '%' ? '%' : u === 'ft' ? ' feet' : '');
  const figure = (v: number, u: string, signed = false) => `${signed && v > 0 ? '+' : ''}${v}`.replace(/^-/, '\u2212') + unitWord(u);
  if (gaps.length) lines.push(`${name}, furthest behind the team average, largest gap first: ${gaps.slice(0, 5).map((g) => `${spoken(g.label)}${g.label.startsWith('SG ') ? `, measured ${against},` : ','} ${figure(g.you, g.unit)} to the team\u2019s ${figure(g.team, g.unit)}, a gap of ${figure(g.gap, g.unit, true)}`).join('; ')}.`);
  if (sections.includes('putting')) {
    if (page.extra.puttsError || !page.puttBands) lines.push('Putting by distance: could not be read.');
    else {
      detail.kind = 'putt_profile';
      // The shape the putting block of a visual draws (visuals/compile-composition.ts).
      detail.profile = { buckets: page.puttBands.map((b) => ({ id: slug(b.label), label: b.label, attempts: b.attempts, made: b.made, rate: b.attempts ? round((b.made / b.attempts) * 100, 1) : null })) };
      detail.putt_bands = page.puttBands.map((b) => ({ band: b.label, made: b.made, attempts: b.attempts, make_pct: b.attempts ? round((b.made / b.attempts) * 100, 0) : null, tour_pct: b.bench }));
      lines.push(`Putting by distance, putts made of putts tried: ${page.puttBands.map(bandWords).join('; ')}.`);
    }
  }
  if (sections.includes('approach')) {
    if (page.extra.approachError || !page.extra.approach) lines.push('Approach by distance: could not be read.');
    else {
      detail.approach_bands = page.extra.approach.map((b) => ({ band: b.label, avg_feet_left: b.belowFloor ? null : b.value, shots: b.shots, tour_feet: b.bench, green_hit_pct: b.greenHitPct }));
      lines.push(`Approach by distance, average feet left to the hole: ${page.extra.approach.map((b) => `${coachWords(b.label)}, ${b.belowFloor || b.value === null ? `too few shots to say, ${b.shots} so far` : `${round(b.value, 0)} feet ${sampleWords(b.shots, 'shot')}${b.bench === null ? '' : `, against the Tour\u2019s ${round(b.bench, 0)} feet`}`}`).join('; ')}.`);
    }
  }
  if (sections.includes('holes')) {
    const t = page.extra.toughest;
    if (page.extra.holesError) lines.push('Hole-level figures: could not be read.');
    else {
      detail.toughest_holes = t?.holes ?? [];
      detail.pressure = page.extra.pressure;
      detail.opening_hole = page.extra.opening;
      if (t?.holes.length) lines.push(`Toughest holes (average to par, plays): ${t.holes.map((h) => `hole ${h.hole} par ${h.par} ${say(h.avgToPar, '', 2, true)} over ${h.plays}`).join('; ')}.`);
      else if (t?.belowFloor) lines.push(`Toughest holes: no hole has ${t.minPlays} plays yet.`);
      if (page.extra.pressure.gap !== null) lines.push(`Pressure gap (tournament and qualifier scoring minus practice): ${say(page.extra.pressure.gap, '', 1, true)} over ${page.extra.pressure.pressureRounds} and ${page.extra.pressure.practiceRounds} rounds.`);
    }
  }
  if (sections.includes('rounds')) {
    const listed = page.rounds.slice(0, ROUNDS_LISTED);
    detail.rounds = listed.map((r) => ({ round_id: r.id, date: r.iso?.slice(0, 10) ?? r.date, course: r.course, type: r.type, holes: r.holes, score: r.score, to_par: r.toPar, putts: r.putts, gir_pct: r.girPct === null ? null : round(r.girPct, 0), fairways_pct: r.fairwaysPct === null ? null : round(r.fairwaysPct, 0), sg_total: r.sg === null ? null : round(r.sg, 2) }));
    lines.push(`Rounds, newest first${page.rounds.length > listed.length ? ` (${listed.length} of ${page.rounds.length})` : ''}:`);
    for (const r of listed) lines.push(`  ${r.iso?.slice(0, 10) ?? r.date} ${r.course}${r.holes === 9 ? ' (9 holes)' : ''}: ${r.score}${r.toPar === null ? '' : `, ${toParWords(r.toPar)}`}${r.putts === null ? '' : `, ${r.putts} putts`}${r.girPct === null ? '' : `, greens ${round(r.girPct, 0)}%`}${r.sg === null ? '' : `, strokes gained ${say(r.sg, '', 2, true)} ${against}`}${r.type ? `, ${r.type}` : ''} [round ${r.id}]`);
  }
  return { lines, detail };
}

/** Players set side by side on every Stats row at least two of them have, best first, with the gap from first to last. The model sorts nothing. */
export function sideBySide(players: ReadonlyArray<{ name: string; page: PlayerStatsScreen }>): Array<{ metric: string; unit: string; best_first: Array<{ player: string; value: number }>; gap: number }> {
  const labels = [...new Set(players.flatMap((p) => p.page.comparisons.map((r) => r.label)))];
  return labels.flatMap((label) => {
    const rows = players.flatMap((p) => {
      const row = p.page.comparisons.find((r) => r.label === label);
      return row && row.you !== null ? [{ player: p.name, row, value: row.you }] : [];
    });
    if (rows.length < 2) return [];
    const first = rows[0]!.row;
    const digits = Math.max(first.digits, first.label.startsWith('SG ') ? 2 : 0);
    const ordered = [...rows].sort((a, b) => (first.lowerIsBetter ? a.value - b.value : b.value - a.value)).map((r) => ({ player: r.player, value: round(r.value, digits) }));
    return [{ metric: label, unit: first.unit.trim(), best_first: ordered, gap: round(Math.abs(ordered[0]!.value - ordered[ordered.length - 1]!.value), Math.max(digits, 1)) }];
  });
}

type PlayerStatsInput = { player_ids?: string[]; window: StatsWindow; sections: Section[] };

async function runPlayerStats(ctx: ToolContext, input: PlayerStatsInput): Promise<ToolResult> {
  const ids = ownOr(ctx, input.player_ids);
  if (ids.length === 0) return failed('the Stats page', 'No player was named.');
  const load = screenLoaders(ctx).playerStats;
  if (!load) return failed('the Stats page', 'The Stats page is not connected to this chat.');
  const pages = await Promise.all(ids.map((id) => load(id, input.window).catch(() => null)));
  const read = ids.flatMap((id, i) => (pages[i] ? [{ id, name: nameOf(ctx, id), page: pages[i] as PlayerStatsScreen }] : []));
  const missing = ids.filter((_, i) => !pages[i]).map((id) => nameOf(ctx, id));
  if (read.length === 0) return failed(`the Stats page for ${missing.join(', ')}`, 'The Stats page could not be read.');
  const built = await Promise.all(
    read.map(async (p) => {
      const against = sgAgainst(ctx, p.page.sgBaseline);
      const base = playerLines(p.page, p.name, input.window, input.sections, against);
      const entity = { kind: 'player' as const, id: p.id, label: p.name };
      const dates = windowDates(p.page);
      // The trend and the bests travel with every read: they are the page's own, and cost no read.
      const trend = trendParts(p.page, entity, dates, WINDOW_WORDS[input.window], against);
      const split = input.sections.includes('splits') ? splitParts(p.page, entity, dates, WINDOW_WORDS[input.window], await eventRoundNumbers(ctx.sb, p.page.rounds.filter((r) => r.type === 'tournament').map((r) => r.id)).catch(() => null)) : null;
      const basis = sgBasis(p.page.win.sgShotRounds, p.page.sgMix, p.page.win.sgRounds);
      return {
        ...p,
        lines: [...base.lines, ...trend.lines, ...(split?.lines ?? [])],
        detail: { ...base.detail, ...trend.detail, ...(split?.detail ?? {}) },
        measurements: [...statMeasurements(p.page, p, basis), ...trend.measurements, ...(split?.measurements ?? [])],
        series: trend.series,
      };
    }),
  );
  const compared = read.length > 1 ? sideBySide(read) : [];
  const comparedLines = compared.length ? [`Side by side, ${WINDOW_WORDS[input.window]}, best first on each measure:`, ...compared.map((c) => `  ${c.metric}: ${c.best_first.map((x) => `${x.player} ${x.value}${c.unit}`).join('; ')}. Gap first to last: ${c.gap}${c.unit}.`)] : [];
  const broken = read.filter((p) => p.page.roundsError || p.page.statsError || p.page.cacheError).map((p) => p.name);
  const noRounds = read.every((p) => p.page.win.rounds === 0);
  const notes = [missing.length ? `Could not read: ${missing.join(', ')}.` : null, broken.length ? `Some of the page failed to load for ${broken.join(', ')}; a missing figure there is unread, not zero.` : null].filter(Boolean);
  const envelope: ToolEnvelope = {
    summary: `${read.map((p) => p.name).join(', ')}: Stats, ${WINDOW_WORDS[input.window]}.`,
    measurements: built.flatMap((b) => b.measurements),
    series: built.flatMap((b) => b.series),
    detail: read.length === 1 ? { player_id: read[0]!.id, ...built[0]!.detail } : { players: built.map((b) => ({ player_id: b.id, player: b.name, ...b.detail })), side_by_side: compared },
    coverage: notes.length ? 'partial' : noRounds ? 'empty' : 'complete',
    coverage_note: notes.length ? notes.join(' ') : noRounds ? `No rounds that count in ${WINDOW_WORDS[input.window]}.` : null,
    as_of: nowIso(),
    window_label: WINDOW_WORDS[input.window],
  };
  return withText(envelope, [...built.flatMap((b) => [...b.lines, '']), ...comparedLines]);
}

const sectionsField = z.array(z.enum(SECTIONS)).max(5).default([]).describe('Only when needed: rounds (each with its figures and id), putting (make rate by distance), approach (feet left by distance), holes (toughest holes, pressure gap), splits (by round type, event round, course; birdie conversion, bounce-back; putts by break; driving distance).');

export const getPlayerStats: ReadTool<PlayerStatsInput> = {
  kind: 'read',
  name: 'get_player_stats',
  description:
    'The Stats page for one to six players over one window: scoring, strokes gained by area, greens, fairways, scrambling, sand saves, putts, three-putts, putt makes and penalties, each beside the team average for the same window and the Tour, with the areas where the player trails the team. Use it for how a player is playing, for comparing players (all in one call) and for recent rounds (section rounds).',
  input: z.object({ player_ids: z.array(PlayerId).min(1).max(6), window: Window, sections: sectionsField }),
  progress: (i) => (i.sections?.includes('rounds') ? 'Reading the rounds and statistics' : 'Reading the statistics'),
  run: runPlayerStats,
};

/** A player's own Stats page. There is no player id to give: it is always the caller's. */
export const getMyStats: ReadTool<PlayerStatsInput> = {
  ...getPlayerStats,
  description: 'Your Stats page over one window: scoring, strokes gained by area, greens, fairways, scrambling, putts, putt makes and penalties, each beside the Tour where Stats shows one. Use it for any question about how you are playing, and for your recent rounds (section rounds).',
  input: z.object({ window: Window, sections: sectionsField }),
  progress: () => 'Reading your statistics',
};

// ---------------------------------------------------------------------------------------------------------------------
// Strokes to finish by lie and distance
// ---------------------------------------------------------------------------------------------------------------------

type DistanceReportInput = { player_id?: string; window: StatsWindow; cell?: string };

/**
 * "Efficiency scores and proximity inside 150": the Stats page's own "Strokes to hole out" table for one player, from the same
 * profile load and calculator run the page makes, so the rounds are the page's window and every cell is the page's average with its
 * count. Never strokes gained, never a calendar lookback.
 */
async function runDistanceReport(ctx: ToolContext, input: DistanceReportInput): Promise<ToolResult> {
  const [id] = ownOr(ctx, input.player_id ? [input.player_id] : undefined);
  if (!id) return failed('the Stats page', 'No player was named.');
  // `ask_metric_scope_v1` is a kill switch: off, this read gives no figure and points at the page that has the same table.
  if (screenLoaders(ctx).askMetricScope === false) return failed('strokes to finish by distance', 'This read is switched off for now. The same table is on the Stats page under "Strokes to hole out"; do not estimate it.');
  const load = screenLoaders(ctx).playerStats;
  if (!load) return failed('the Stats page', 'The Stats page is not connected to this chat.');
  const page = await load(id, input.window).catch(() => null);
  if (!page) return failed(`the Stats page for ${nameOf(ctx, id)}`, 'The Stats page could not be read.');
  const name = nameOf(ctx, id);
  const entity = { kind: 'player' as const, id, label: name };
  const { start, end } = windowDates(page);
  const words = WINDOW_WORDS[input.window];
  const stats = page.stats;
  if (!stats || page.statsError) {
    return withText({ summary: `${name}: strokes to finish by lie and distance, ${words}.`, measurements: [], series: [], detail: { player_id: id, kind: 'distance_report' }, coverage: 'partial', coverage_note: 'The shot-level Stats could not be loaded, so none of this table is read. A missing figure here is unread, not zero.', as_of: nowIso(), window_label: words }, []);
  }
  const report = distanceReportOf(stats);
  const scope = { entity, window_start: start, window_end: end };
  const measurements = distanceMeasurements(report, scope);
  const empty = measurements.length === 0;
  // "Which shots were they?": the holes behind one cell, from the same calculator run, only when the coach asked about a cell.
  const asked = input.cell ? /^\s*(\d+)\s*(?:-|–|to)\s*(\d+)\s+(fairway|rough|sand)\s*$/i.exec(input.cell) : null;
  const cell = input.cell ? (asked ? cellHolesOf(stats, { from_yards: Number(asked[1]), to_yards: Number(asked[2]), lie: asked[3]!.toLowerCase() as 'fairway' | 'rough' | 'sand' }) : { error: `"${input.cell.slice(0, 30)}" is not a cell: give a row and a lie, like "125-150 rough".` }) : null;
  // `ask_influence_v1`: how well each lie comparison holds up. Off: the report above, unchanged. The window before this one is the next
  // wider Stats window minus this one, so it costs one more read of the same page and no new data path.
  const influence = screenLoaders(ctx).askInfluence && !empty ? await influenceFor(load, id, input.window, stats, page.win.rounds) : null;
  if (influence) measurements.push(...influenceMeasurements(influence, scope));
  // A steady finding says what a practice experiment would be; a tentative one says what would settle it. No tool, no write: the existing draft and publish path does the rest.
  const experiments = (influence?.contrasts ?? []).filter((c) => c.verdict === 'steady' || c.verdict === 'tentative').map((c) => ({ band: c.band, lie: c.lie, brief: experimentFor(c, words) }));
  const envelope: ToolEnvelope = {
    summary: `${name}: strokes to finish by lie and distance through 150 yards, and the finish on green hits, ${words}.`,
    measurements,
    series: [],
    detail: { player_id: id, kind: 'distance_report', ...(cell && !('error' in cell) ? { cell } : {}), render: screenLoaders(ctx).askDistanceReport === false ? 'table' : 'matrix', report, ...(influence ? { influence, experiments } : {}), rounds: page.win.rounds, window_start: start, window_end: end },
    coverage: empty && report.counts_available ? 'empty' : report.counts_available ? 'complete' : 'partial',
    coverage_note: empty && report.counts_available ? `No approaches of 50 to 150 yards are logged in ${words}.` : report.counts_available ? null : 'The shot counts behind these averages were not part of this read.',
    as_of: nowIso(),
    window_label: words,
  };
  return withText(envelope, [
    `${name}, ${words} (${page.win.rounds} rounds), strokes to finish by starting distance and lie, with the number of shots behind each average:`,
    ...report.rows.map((r) => `  ${r.band} yd: ${(['fairway', 'rough', 'sand'] as const).map((l) => `${l} ${r.strokes[l].value ?? '–'} (${r.strokes[l].n ?? 'count not read'})`).join('; ')}; feet left on green hits ${r.proximity_green_hit.value ?? '–'} (${r.proximity_green_hit.n ?? 'count not read'})`),
    ...report.limitations.map((l) => `Note: ${l}`),
    ...(cell ? ('error' in cell ? [`Note: ${cell.error}`] : cellHolesLines(cell)) : []),
    ...(influence ? influenceLines(influence) : []),
    ...(influence ? influence.contrasts.flatMap((c) => { const e = experiments.find((x) => x.band === c.band && x.lie === c.lie); const l = e ? experimentLine(c, e.brief) : null; return l ? [l] : []; }) : []),
  ]);
}

const WIDER_WINDOW: Partial<Record<StatsWindow, StatsWindow>> = { last5: 'last10', last10: 'last20' };

async function influenceFor(
  load: NonNullable<ReturnType<typeof screenLoaders>['playerStats']>,
  id: string,
  window: StatsWindow,
  stats: NonNullable<PlayerStatsScreen['stats']>,
  rounds: number,
): Promise<DistanceInfluence | null> {
  const wider = WIDER_WINDOW[window];
  if (!wider) return distanceInfluenceOf(stats, { cells: null, rounds: null, whyNot: 'There is no wider Stats window to take this one from.' });
  const wide = await load(id, wider).catch(() => null);
  const before = wide ? wide.win.rounds - rounds : 0;
  const cells = wide?.stats && before > 0 ? priorCellsOf(wide.stats, stats) : null;
  return distanceInfluenceOf(stats, { cells, rounds: cells ? before : null, whyNot: wide ? 'The wider window held no earlier rounds.' : 'The wider window could not be read.' });
}

const CellField = z.string().max(30).optional().describe('Holes behind one cell, like "125-150 rough".');

const DISTANCE_DESCRIPTION =
  'The Stats page\'s "Strokes to hole out" table: strokes to finish by start distance (50 to 150 yards, and around the green) and lie, plus feet left on green hits, each with its shots, for the page\'s window (last10 unless named). For efficiency and proximity inside 150 yards. Not strokes gained. cell (row and lie): also the holes behind that cell.';
export const getDistanceReport: ReadTool<DistanceReportInput> = {
  kind: 'read',
  name: 'get_distance_report',
  description: DISTANCE_DESCRIPTION,
  input: z.object({ player_id: PlayerId, window: Window, cell: CellField }),
  progress: () => 'Reading strokes to finish by distance',
  run: runDistanceReport,
};

/** A player's own table. There is no player id to give: it is always the caller's. */
export const getMyDistanceReport: ReadTool<DistanceReportInput> = {
  ...getDistanceReport,
  description: DISTANCE_DESCRIPTION.replace('for one player', 'for you'),
  input: z.object({ window: Window, cell: CellField }),
};

// ---------------------------------------------------------------------------------------------------------------------
// Team Stats
// ---------------------------------------------------------------------------------------------------------------------

const GRID_COLUMNS = ['scoring_average', 'sg_total', 'sg_tee', 'sg_approach', 'sg_around_green', 'sg_putting'] as const;
const FIGURE_COLUMNS = ['putts_per_round', 'gir_pct', 'driving_accuracy_pct'] as const;
const RANK_BY = [...GRID_COLUMNS, ...FIGURE_COLUMNS] as const;
type RankBy = (typeof RANK_BY)[number];
const RANK_LABEL: Record<RankBy, string> = { scoring_average: 'Scoring avg', sg_total: 'SG total', sg_tee: 'SG off the tee', sg_approach: 'SG approach', sg_around_green: 'SG around green', sg_putting: 'SG putting', putts_per_round: 'Putts per round', gir_pct: 'Greens in regulation', driving_accuracy_pct: 'Fairways hit' };
const LOWER_BETTER: ReadonlySet<RankBy> = new Set(['scoring_average', 'putts_per_round']);
const LEG_LABELS = ['SG off the tee', 'SG approach', 'SG around green', 'SG putting'] as const;

type TeamStatsInput = { window: StatsWindow; rank_by?: RankBy; putting: boolean };

/** Players ordered best first on one column, ties sharing a place; players with no figure listed after, unranked. */
export function ranked<T extends { value: number | null }>(rows: readonly T[], lowerBetter: boolean): Array<T & { place: number | null }> {
  const have = rows.filter((r): r is T & { value: number } => r.value !== null).sort((a, b) => (lowerBetter ? a.value - b.value : b.value - a.value));
  const placed = have.map((r, i) => ({ ...r, place: i }));
  for (let i = 0; i < placed.length; i += 1) placed[i]!.place = i > 0 && placed[i - 1]!.value === placed[i]!.value ? placed[i - 1]!.place : i + 1;
  return [...placed, ...rows.filter((r) => r.value === null).map((r) => ({ ...r, place: null }))];
}

async function runTeamStats(ctx: ToolContext, input: TeamStatsInput): Promise<ToolResult> {
  const who = teamOf(ctx);
  const loaders = screenLoaders(ctx);
  if (!loaders.teamStats) return failed('Team Stats', 'The Team Stats page is not connected to this chat.');
  const page = await loaders.teamStats(input.window).catch(() => null);
  if (!page) return failed('Team Stats', 'The Team Stats page could not be read.');
  const words = WINDOW_WORDS[input.window];
  const team = { kind: 'team' as const, id: who.team_id, label: who.team_name };
  const base = { window_start: null, window_end: null, as_of: nowIso(), coverage: 'complete' as const, coverage_note: null, source: 'Team Stats page', method: 'team_stats_window', denominator: null, benchmark: null };
  const measurements: Measurement[] = [];
  const against = sgAgainst(ctx, page.sgBaseline);
  const sgB = sgBasis(page.sgShotRounds, page.sgMix, page.sgRounds);
  const tracked = sgB.line;
  // Strokes gained whose split into shot-tracked and estimated rounds is not known is partial, and says so.
  const sgCoverage = sgB.known ? { coverage: 'complete' as const, coverage_note: sgB.note } : { coverage: 'partial' as const, coverage_note: sgB.note };
  const lines = [`${who.team_name}, ${words}: ${page.activeCount} active players, ${page.roundCount} rounds in the window; strokes gained is measured ${against} on ${page.sgRounds} of them${tracked}. Source: Team Stats page.`];
  const teamFigureIds: Record<string, string> = { sg: 'sg_total', score: 'scoring_average', gir: 'gir_pct', putts: 'putts_per_round', scramble: 'scrambling_pct', birdies: 'birdies_per_round' };
  for (const f of page.figures) {
    if (f.value === null) continue;
    const signed = f.key === 'sg';
    // A rate carries its attempts (greens, scramble chances) as Team Stats pooled them; strokes gained its rounds and its basis.
    const fs = f.unit === '%' ? f.sample : undefined;
    // A rate under Team Stats' steady floor is an early read: partial, with the floor said.
    const early = f.early ? { coverage: 'partial' as const, coverage_note: EARLY_NOTE(f.early).replace('Stats page', 'Team Stats page') } : {};
    measurements.push({ ...base, ...(signed ? sgCoverage : {}), ...early, metric_id: teamFigureIds[f.key] ?? slug(f.label), metric_label: f.label, unit: f.unit === '%' ? 'percent' : f.key === 'sg' ? 'strokes' : f.key === 'score' ? 'score' : 'count', value: round(f.value, Math.max(f.digits, signed ? 2 : 0)), entity: team, sample_size: fs ? fs.n : signed ? page.sgRounds : page.roundCount, sample_unit: fs ? fs.unit : 'rounds', denominator: fs ? fs.n : null, direction: f.lowerIsBetter ? 'lower_better' : 'higher_better' });
    lines.push(`${who.team_name} team average, ${spoken(f.label)}, ${words}: ${say(f.value, f.unit, Math.max(f.digits, signed ? 2 : 0), signed)}${signed ? ` ${against}, ${sampleWords(page.sgRounds)}${tracked}` : fs ? `, ${fs.made} of ${fs.n} ${fs.noun}` : `, ${sampleWords(page.roundCount)}`}${f.early ? `, ${f.early}, an early read under the Team Stats page's floor` : ''}${f.delta === null ? '' : `, ${say(f.delta, f.unit, Math.max(f.digits, 1), true)} ${f.context}`}`);
  }
  page.legTotals.forEach((v, i) => {
    const label = LEG_LABELS[i];
    if (v === null || !label) return;
    measurements.push({ ...base, ...sgCoverage, metric_id: metricIdOf(label), metric_label: label, unit: 'strokes', value: round(v, 2), entity: team, sample_size: page.sgRounds, sample_unit: 'rounds', direction: 'higher_better' });
    lines.push(`${who.team_name} team average, ${spoken(label)}, ${words}: ${say(v, '', 2, true)} ${against}, ${sampleWords(page.sgRounds)}${tracked}`);
  });

  const detail: Record<string, unknown> = { window: words, active_players: page.activeCount, rounds: page.roundCount };
  const rankBy = input.rank_by ?? 'sg_total';
  let rows: Array<{ id: string; name: string; rounds: number; value: number | null }>;
  let rankNote: string | null = null;
  if ((GRID_COLUMNS as readonly string[]).includes(rankBy)) {
    const leg = ['sg_tee', 'sg_approach', 'sg_around_green', 'sg_putting'].indexOf(rankBy);
    rows = page.grid.map((g) => ({ id: g.id, name: g.name, rounds: g.rounds, value: rankBy === 'scoring_average' ? g.avg : rankBy === 'sg_total' ? g.total : (g.legs[leg] ?? null) }));
  } else {
    // No column for these on the Team Stats grid: Stats' own per-player calculation, for the same window.
    const figures = loaders.playerFigures ? await loaders.playerFigures(who.roster.map((p) => p.id), input.window).catch(() => null) : null;
    if (!figures) {
      rows = [];
      rankNote = `Could not read each player's ${RANK_LABEL[rankBy].toLowerCase()}.`;
    } else {
      rows = who.roster.map((p) => {
        const f = figures.get(p.id);
        return { id: p.id, name: p.name, rounds: f?.rounds ?? 0, value: !f ? null : rankBy === 'putts_per_round' ? f.putts_per_round : rankBy === 'gir_pct' ? f.gir_pct : f.fairway_pct };
      });
      const pooled = figures.get(TEAM_FIGURES_KEY);
      const teamValue = !pooled ? null : rankBy === 'putts_per_round' ? pooled.putts_per_round : rankBy === 'gir_pct' ? pooled.gir_pct : pooled.fairway_pct;
      if (teamValue !== null && !page.figures.some((f) => teamFigureIds[f.key] === rankBy && f.value !== null)) lines.push(`${who.team_name} team average, ${RANK_LABEL[rankBy]}, ${words}: ${say(teamValue, rankBy === 'putts_per_round' ? '' : '%', 1)}`);
    }
  }
  const isPct = rankBy === 'gir_pct' || rankBy === 'driving_accuracy_pct';
  const digits = rankBy.startsWith('sg_') ? 2 : 1;
  const order = ranked(rows, LOWER_BETTER.has(rankBy));
  detail.ranked_by = RANK_LABEL[rankBy];
  detail.ranking = order.map((r) => ({ place: r.place, player_id: r.id, player: r.name, value: r.value === null ? null : round(r.value, digits), rounds: r.rounds }));
  for (const r of order) {
    if (r.value === null) continue;
    measurements.push({ ...base, metric_id: rankBy, metric_label: RANK_LABEL[rankBy], unit: isPct ? 'percent' : rankBy.startsWith('sg_') ? 'strokes' : rankBy === 'scoring_average' ? 'score' : 'count', value: round(r.value, digits), entity: { kind: 'player', id: r.id, label: r.name }, sample_size: r.rounds, sample_unit: 'rounds', direction: LOWER_BETTER.has(rankBy) ? 'lower_better' : 'higher_better' });
  }
  if (order.length) {
    const placed = order.filter((r) => r.place !== null).length;
    lines.push(`Players ranked on ${RANK_LABEL[rankBy]}, ${words}, best first (${LOWER_BETTER.has(rankBy) ? 'lower' : 'higher'} is better), ${placed} with a figure:`);
    for (const r of order) lines.push(`  ${r.place === null ? 'no place' : `place ${r.place} of ${placed}`}: ${r.name}, ${spoken(RANK_LABEL[rankBy])} ${r.value === null ? `no figure, ${r.rounds} ${r.rounds === 1 ? 'round' : 'rounds'} played` : `${say(r.value, isPct ? '%' : '', digits, rankBy.startsWith('sg_'))}${rankBy.startsWith('sg_') ? ` ${against}` : ''}, ${sampleWords(r.rounds)}`} [player ${r.id}]`);
  }
  if (input.putting) {
    if (page.puttsError || !page.putting) lines.push('Team putting by distance: could not be read.');
    else {
      detail.kind = 'putt_profile';
      detail.profile = { buckets: page.putting.bands.map((b) => ({ id: slug(b.label), label: b.label, attempts: b.attempts, made: b.made, rate: b.attempts ? round((b.made / b.attempts) * 100, 1) : null })) };
      detail.putt_bands = page.putting.bands.map((b) => ({ band: b.label, made: b.made, attempts: b.attempts, make_pct: b.attempts ? round((b.made / b.attempts) * 100, 0) : null, tour_pct: b.bench }));
      lines.push(`Team putting by distance (made of attempts, ${page.putting.putts} putts): ${page.putting.bands.map(bandWords).join('; ')}.`);
    }
  }
  if (page.bests.length) {
    detail.bests = page.bests.map((b) => ({ what: b.label, player: b.name, value: b.value, when: b.meta }));
    lines.push(`Bests in the window: ${page.bests.map((b) => `${b.label} ${b.value}, ${b.name} (${b.meta})`).join('; ')}.`);
  }
  const notes = [page.roundsError ? 'The rounds could not all be read; the figures may be short.' : null, page.cacheError ? 'Hole-level figures (greens, putts, scrambling) could not be read.' : null, rankNote].filter(Boolean);
  const envelope: ToolEnvelope = { summary: `${who.team_name}: Team Stats, ${words}.`, measurements, series: [], detail, coverage: notes.length ? 'partial' : page.roundCount === 0 ? 'empty' : 'complete', coverage_note: notes.length ? notes.join(' ') : page.roundCount === 0 ? `No rounds that count in ${words}.` : null, as_of: nowIso(), window_label: words };
  return withText(envelope, lines);
}

export const getTeamStats: ReadTool<TeamStatsInput> = {
  kind: 'read',
  name: 'get_team_stats',
  description:
    'The Team Stats page over one window: the team\'s scoring, strokes gained by area, greens, putts and scrambling, the players and rounds behind them, every player ranked on the column you choose, team putting by distance, and the best rounds. This team average is the only one. Use it for the team as a whole and for who leads or trails on a measure.',
  input: z.object({ window: Window, rank_by: z.enum(RANK_BY).optional().describe('The column to rank players on. Default sg_total.'), putting: z.boolean().default(false).describe('Also return the team\'s make rate by putt distance.') }),
  progress: (i) => (i.rank_by ? 'Ranking the team' : 'Reading Team Stats'),
  run: runTeamStats,
};

// ---------------------------------------------------------------------------------------------------------------------
// Rounds
// ---------------------------------------------------------------------------------------------------------------------

const ROUND_TYPES = ['practice', 'qualifier', 'tournament'] as const;
const ROUND_LIST_MAX = 30;
type RoundsInput = { player_ids?: string[]; round_type?: (typeof ROUND_TYPES)[number]; from?: string; to?: string; list: number };
const mean = (xs: readonly number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Counts and averages over a list of the Rounds page's rows. Averages use full rounds the page marks as counting; the list keeps every round. */
export function roundsSummary(list: readonly TeamRoundRow[]): Array<{ player_id: string; player: string; rounds: number; counted: number; avg_score: number | null; avg_to_par: number | null; avg_putts: number | null; best: number | null }> {
  const by = new Map<string, TeamRoundRow[]>();
  for (const r of list) by.set(r.playerId, [...(by.get(r.playerId) ?? []), r]);
  return [...by.entries()]
    .map(([id, rounds]) => {
      const counted = rounds.filter((r) => r.countable && r.holes === 18);
      const scores = counted.map((r) => r.score);
      const avg = mean(scores);
      const toPar = mean(counted.flatMap((r) => (r.toPar === null ? [] : [r.toPar])));
      const putts = mean(counted.flatMap((r) => (r.putts === null ? [] : [r.putts])));
      return { player_id: id, player: rounds[0]!.player, rounds: rounds.length, counted: counted.length, avg_score: avg === null ? null : round(avg, 1), avg_to_par: toPar === null ? null : round(toPar, 1), avg_putts: putts === null ? null : round(putts, 1), best: scores.length ? Math.min(...scores) : null };
    })
    .sort((a, b) => (a.avg_score ?? Infinity) - (b.avg_score ?? Infinity));
}

async function runRounds(ctx: ToolContext, input: RoundsInput): Promise<ToolResult> {
  const who = teamOf(ctx);
  const load = screenLoaders(ctx).teamRounds;
  if (!load) return failed('the rounds', 'The Rounds page is not connected to this chat.');
  const page = await load().catch(() => null);
  if (!page || page.rounds.error) return failed('the rounds', 'The Rounds page could not be read.');
  const me = playerOf(ctx);
  const only = me ? [me] : input.player_ids?.length ? ownOr(ctx, input.player_ids) : null;
  const roster = new Set(who.roster.map((p) => p.id));
  const list = page.rounds.list.filter((r) => roster.has(r.playerId) && (!only || only.includes(r.playerId)) && (!input.round_type || r.type === input.round_type) && (!input.from || r.date.slice(0, 10) >= input.from) && (!input.to || r.date.slice(0, 10) <= input.to));
  const scope = [only ? only.map((id) => nameOf(ctx, id)).join(', ') : who.team_name, input.round_type ? `${input.round_type} rounds` : 'all rounds', input.from || input.to ? `${input.from ?? 'the start'} to ${input.to ?? 'today'}` : 'every date on the Rounds page'].join(', ');
  if (list.length === 0) return empty(`No rounds: ${scope}.`, { rounds: [] });
  const per = roundsSummary(list);
  const counted = list.filter((r) => r.countable && r.holes === 18);
  const pooled = mean(counted.map((r) => r.score));
  const days = list.map((r) => r.date.slice(0, 10)).sort();
  const shown = list.slice(0, Math.min(Math.max(input.list, 0), ROUND_LIST_MAX));
  const measurements: Measurement[] = per.flatMap((p) =>
    p.avg_score === null
      ? []
      : [{ metric_id: 'scoring_average', metric_label: 'Scoring avg', unit: 'score' as const, value: p.avg_score, entity: { kind: 'player' as const, id: p.player_id, label: p.player }, window_start: days[0] ?? null, window_end: days[days.length - 1] ?? null, sample_size: p.counted, sample_unit: 'rounds' as const, as_of: nowIso(), coverage: 'complete' as const, coverage_note: null, source: 'Rounds page', method: 'mean_of_full_counting_rounds', denominator: null, benchmark: null, direction: 'lower_better' as const }],
  );
  const whole = !only && !input.round_type && !input.from && !input.to;
  // Counted here, by kind, so the model neither asks three times nor adds the answers up.
  const byKind = ROUND_TYPES.map((type) => ({ type, rounds: list.filter((r) => r.type === type).length })).filter((k) => k.rounds > 0);
  const lines = [
    `${scope}: ${list.length} finished rounds (${days[0]} to ${days[days.length - 1]}), ${counted.length} of them full rounds that count in an average. Source: Rounds page.`,
    input.round_type || byKind.length === 0 ? null : `By kind of round, of those ${list.length}: ${byKind.map((k) => `${k.rounds} ${k.type}`).join(', ')}.`,
    'These are finished rounds only: a round still in progress is not on the Rounds page and is not counted here.',
    pooled === null ? null : `Average of those ${counted.length} rounds: ${say(pooled, '', 1)}.`,
    whole && page.season.avg !== null ? `This season (since ${page.seasonStart}), as the Rounds page shows it, every round type with practice rounds included: ${page.season.rounds} full rounds by ${page.season.players} ${page.season.players === 1 ? 'player' : 'players'}, average ${say(page.season.avg, '', 1)}, ${page.season.underPar} under par${page.season.best ? `, best ${page.season.best.score} by ${page.season.best.player} at ${page.season.best.course}` : ''}. The season scoring average that leaves practice rounds out comes from the season read.` : null,
    'Per player, lowest average first:',
    ...per.map((p) => `  ${p.player}: ${p.rounds} rounds, ${p.counted} full rounds counted${p.avg_score === null ? ', no average' : `, average score ${p.avg_score}`}${p.avg_to_par === null ? '' : `, average to par ${say(p.avg_to_par, '', 1, true)}`}${p.avg_putts === null ? '' : `, average putts ${p.avg_putts}`}${p.best === null ? '' : `, best ${p.best}`} [player ${p.player_id}]`),
    shown.length ? `Newest ${shown.length} of ${list.length}:` : null,
    ...shown.map((r) => `  ${r.date.slice(0, 10)} ${r.player}, ${r.course}${r.holes === 9 ? ' (9 holes)' : ''}: ${r.score}${r.toPar === null ? '' : `, ${toParWords(r.toPar)}`}${r.type ? `, ${r.type}` : ''} [round ${r.id}]`),
  ];
  const envelope: ToolEnvelope = {
    summary: `${list.length} rounds: ${scope}.`,
    measurements,
    series: [],
    detail: { scope, rounds_total: list.length, ...(input.round_type ? {} : { rounds_by_kind: byKind }), counted_rounds: counted.length, average_of_counted: pooled === null ? null : round(pooled, 1), per_player: per, rounds: shown.map((r) => ({ round_id: r.id, href: `/golf/dashboard/rounds/${r.id}`, date: r.date.slice(0, 10), player: r.player, player_id: r.playerId, course: r.course, type: r.type, holes: r.holes, score: r.score, to_par: r.toPar, putts: r.putts })) },
    coverage: page.rosterError ? 'partial' : 'complete',
    coverage_note: page.rosterError ? 'The roster could not be read in full, so some names may be missing.' : (page.rounds.unscored ?? 0) > 0 ? `${page.rounds.unscored} rounds have no score yet and are left out.` : null,
    as_of: nowIso(),
  };
  return withText(envelope, lines);
}

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const getRounds: ReadTool<RoundsInput> = {
  kind: 'read',
  name: 'get_rounds',
  description:
    'The team\'s rounds from the Rounds page, narrowed by players, type and dates: how many, each player\'s count, average score, to par and putts, the season line, and the newest rounds with their ids. Use it for which rounds were played, for qualifier, tournament or practice scoring, and to find a round for get_round.',
  input: z.object({ player_ids: z.array(PlayerId).max(12).optional(), round_type: z.enum(ROUND_TYPES).optional(), from: Day.optional(), to: Day.optional(), list: z.number().int().min(0).max(ROUND_LIST_MAX).default(10).describe('How many of the newest rounds to list.') }),
  progress: () => 'Reading the rounds',
  run: runRounds,
};

// ---------------------------------------------------------------------------------------------------------------------
// Season
// ---------------------------------------------------------------------------------------------------------------------

type SeasonInput = { player_id?: string; compare_last_season: boolean };

async function seasonNow(ctx: ToolContext, playerId: string | undefined): Promise<ToolEnvelope> {
  const who = teamOf(ctx);
  const loaders = screenLoaders(ctx);
  const figure = (entity: Measurement['entity'], value: number, rounds: number, source: string): Measurement => ({ metric_id: 'scoring_average', metric_label: 'Scoring avg, this season', unit: 'score', value: round(value, 1), entity, window_start: null, window_end: null, sample_size: rounds, sample_unit: 'rounds', as_of: nowIso(), coverage: 'complete', coverage_note: null, source, method: 'season_full_counting_rounds', denominator: null, benchmark: null, direction: 'lower_better' });
  if (playerOf(ctx)) {
    // A player's own season is on their own Stats page; the Roster page is the coach's.
    const page = loaders.playerStats ? await loaders.playerStats(playerId as string, 'season').catch(() => null) : null;
    if (!page) return failed('your season', 'The Stats page could not be read.');
    if (page.season.rounds === 0 || page.season.avg === null) return empty('No full rounds that count this season yet.');
    const me = { kind: 'player' as const, id: playerId as string, label: nameOf(ctx, playerId as string) };
    return withText({ summary: `${me.label}: this season.`, measurements: [figure(me, page.season.avg, page.season.rounds, SOURCE_STATS)], series: [], detail: { rounds: page.season.rounds, scoring_average: round(page.season.avg, 1), to_par: page.season.toPar === null ? null : round(page.season.toPar, 1) }, coverage: 'complete', coverage_note: null, as_of: nowIso(), window_label: 'this season' }, [
      `Scoring average ${say(page.season.avg, '', 1)}${page.season.toPar === null ? '' : ` (${say(page.season.toPar, '', 1, true)} to par)`} over ${page.season.rounds} full rounds that count, since 1 August. Source: ${SOURCE_STATS}.`,
    ]);
  }
  if (!loaders.roster) return failed('the season', 'The Roster page is not connected to this chat.');
  const page = await loaders.roster().catch(() => null);
  if (!page || page.playersError || page.statsError) return failed('the season', 'The Roster page could not be read.');
  const active = page.players.filter((p) => p.status === 'active' && (!playerId || p.id === playerId));
  const order = ranked(active.map((p) => ({ ...p, value: p.avg })), true);
  const measurements = [...(page.teamAvg === null || playerId ? [] : [figure({ kind: 'team', id: who.team_id, label: who.team_name }, page.teamAvg, active.reduce((n, p) => n + p.rounds, 0), 'Roster page')]), ...order.flatMap((p) => (p.value === null ? [] : [figure({ kind: 'player', id: p.id, label: p.name }, p.value, p.rounds, 'Roster page')]))];
  if (measurements.length === 0) return empty('No full rounds that count this season yet.');
  return withText(
    { summary: `${playerId ? nameOf(ctx, playerId) : who.team_name}: this season${page.season ? ` (${page.season})` : ''}.`, measurements, series: [], detail: { season: page.season, team_average: playerId ? undefined : page.teamAvg === null ? null : round(page.teamAvg, 1), players: order.map((p) => ({ place: p.place, player_id: p.id, player: p.name, rounds: p.rounds, scoring_average: p.value === null ? null : round(p.value, 1), sg_per_round: p.sgPerRound === null ? null : round(p.sgPerRound, 2), form: p.form })) }, coverage: 'complete', coverage_note: null, as_of: nowIso(), window_label: 'this season' },
    [
      `This season${page.season ? ` (${page.season})` : ''}: full rounds that count since 1 August, practice left out. Source: Roster page.`,
      page.teamAvg === null || playerId ? null : `${who.team_name} team scoring average this season: ${say(page.teamAvg, '', 1)}.`,
      ...order.map((p) => `  ${p.place === null ? 'no place' : `place ${p.place}`}: ${p.name}, scoring average this season ${p.value === null ? 'none yet (no rounds)' : `${say(p.value, '', 1)} ${sampleWords(p.rounds)}`}${p.sgPerRound === null ? '' : `, strokes gained ${say(p.sgPerRound, '', 2, true)} a round ${sgAgainst(ctx)}`}, form ${p.form} [player ${p.id}]`),
    ],
  );
}

export const getSeason: ReadTool<SeasonInput> = {
  kind: 'read',
  name: 'get_season',
  description: 'Scoring this season as the Roster page shows it (full rounds that count since 1 August, practice left out): the team average and every player, or one player. With compare_last_season, also this season against last.',
  input: z.object({ player_id: PlayerId.optional(), compare_last_season: z.boolean().default(false) }),
  progress: (i) => (i.compare_last_season ? 'Comparing the seasons' : 'Reading the season'),
  run: async (ctx, input) => {
    const id = ownOrOne(ctx, input.player_id);
    const now = await part('this season', () => seasonNow(ctx, id));
    if (!input.compare_last_season) return now[1];
    // No screen draws last season beside this one; this is the chat library's own read and says so in its source.
    const last = await part('against last season', () => compareSeasons(ctx.sb, teamOf(ctx), { player_id: id }));
    const both = together('', [now, last], wordsFor(ctx));
    // The season block of a visual draws from the comparison's own detail, so it stays at the top level, bands and all: its
    // `this_season` is a band ({ mean, lo, hi, n }) like `last_season`. The season's table (team average, every player) rides
    // beside it as `season_table`; it once replaced `this_season`, and the visual built on it was dropped whole (preview, 12 Nov).
    return last[1].coverage === 'unavailable' || !last[1].detail || typeof last[1].detail !== 'object' ? both : { ...both, detail: { ...(last[1].detail as Record<string, unknown>), season_table: now[1].detail ?? null } };
  },
};
export const getMySeason: ReadTool<SeasonInput> = { ...getSeason, description: 'Your scoring this season (full rounds that count since 1 August, practice left out). With compare_last_season, also this season against last.', input: z.object({ compare_last_season: z.boolean().default(false) }), progress: () => 'Reading your season' };

// ---------------------------------------------------------------------------------------------------------------------
// Qualifiers
// ---------------------------------------------------------------------------------------------------------------------

type QualifiersInput = { qualifier_id?: string; limit: number };

async function runQualifiers(ctx: ToolContext, input: QualifiersInput): Promise<ToolResult> {
  const loaders = screenLoaders(ctx);
  if (input.qualifier_id) {
    if (!loaders.qualifierBoard) return failed('the qualifier', 'The Qualifiers page is not connected to this chat.');
    const q = await loaders.qualifierBoard(input.qualifier_id).catch(() => null);
    if (!q) return failed('that qualifier', 'It could not be read, or it is not one of this team\'s.');
    if (q.entriesError || q.roundsError || !q.board) return failed(`the board for ${q.name}`, 'The entries or rounds could not be read.');
    const rows = q.board.rows;
    // The board's own rule (`qualifying/ranking.ts`): a card with fewer rounds than the most anyone has played ranks below every complete
    // card. The row's `shortRounds` is something else: how many of the player's counted rounds were not 18 holes.
    const behind = boardOrder(rows).short;
    const cardNote = (r: (typeof rows)[number]) => [behind(r) ? 'fewer rounds than the leaders, so ranked below every complete card' : null, r.shortRounds > 0 ? `${r.shortRounds} of the rounds not 18 holes` : null].filter(Boolean).join('; ') || null;
    const picked = new Map((q.selections ?? []).map((s) => [s.playerId, s]));
    return withText(
      {
        summary: `${q.name}: the board, ${rows.length} with a score.`,
        measurements: rows.flatMap((r) => (r.toPar === null ? [] : [{ metric_id: 'qualifier_to_par', metric_label: 'Qualifier total to par', unit: 'score' as const, value: r.toPar, entity: { kind: 'player' as const, id: r.playerId, label: r.name }, window_start: q.startDate, window_end: q.endDate, sample_size: r.played, sample_unit: 'rounds' as const, as_of: nowIso(), coverage: 'complete' as const, coverage_note: cardNote(r), source: 'Qualifiers board', method: 'board_order', denominator: null, benchmark: null, direction: 'lower_better' as const }])),
        series: [],
        detail: { qualifier_id: q.id, href: `/golf/dashboard/qualifiers/${q.id}`, name: q.name, status: q.status, selection: q.selectionState, rounds_planned: q.numRounds, squad: q.squad, coach_picks: q.picks, entrants: q.entrants, tie_rule: q.board.tieRule === 'last_round' ? 'level players separated by the lower last round, then the round before' : 'level players share a place', standings: rows.map((r) => ({ position: r.position === null ? null : `${r.tied ? 'T' : ''}${r.position}`, player_id: r.playerId, player: r.name, rounds: r.played, total: r.total, to_par: r.toPar, avg_score: r.avg === null ? null : round(r.avg, 1), fewer_rounds_than_leaders: behind(r), rounds_not_18_holes: r.shortRounds, state: r.state, selected: picked.get(r.playerId)?.type ?? null, reason: picked.get(r.playerId)?.reasoning ?? null })), no_score_yet: q.board.unscored.map((u) => u.name) },
        coverage: 'complete',
        coverage_note: null,
        as_of: nowIso(),
      },
      [
        `${q.name}, ${q.status.replace(/_/g, ' ')}, ${q.startDate}${q.endDate ? ` to ${q.endDate}` : ''}: ${q.numRounds} rounds, squad of ${q.squad} with ${q.picks} coach picks, ${q.entrants} entered. In the board's own order${q.board.tieRule === 'last_round' ? '; players level on to par and strokes are separated by the lower last round, then the round before' : '; players level on to par and strokes share a place'}. Source: Qualifiers board.`,
        ...rows.map((r) => `  ${r.position === null ? '-' : `${r.tied ? 'T' : ''}${r.position}`} ${r.name}: ${r.toPar === null ? 'no total' : `${say(r.toPar, '', 0, true)} to par, ${r.total} strokes`} over ${r.played} ${r.played === 1 ? 'round' : 'rounds'}${cardNote(r) ? ` (${cardNote(r)})` : ''}${r.state ? `, ${r.state}` : ''}${picked.has(r.playerId) ? `, selected (${picked.get(r.playerId)!.type === 'coach_pick' ? 'coach pick' : 'on score'}${picked.get(r.playerId)!.reasoning ? `: ${picked.get(r.playerId)!.reasoning}` : ''})` : ''} [player ${r.playerId}]`),
        q.board.unscored.length ? `No score yet: ${q.board.unscored.map((u) => u.name).join(', ')}.` : null,
      ],
    );
  }
  if (!loaders.qualifierList) return failed('the qualifiers', 'The Qualifiers page is not connected to this chat.');
  const page = await loaders.qualifierList().catch(() => null);
  if (!page || page.listError) return failed('the qualifiers', 'The Qualifiers page could not be read.');
  const items = page.items.slice(0, Math.min(Math.max(input.limit, 1), 8));
  if (items.length === 0) return empty('No qualifiers on record.', { qualifiers: [] });
  return withText(
    {
      summary: `${items.length} qualifier${items.length === 1 ? '' : 's'}, in the Qualifiers page's order.`,
      measurements: [],
      series: [],
      detail: { qualifiers: items.map((q) => ({ qualifier_id: q.id, href: `/golf/dashboard/qualifiers/${q.id}`, name: q.name, status: q.status, start_date: q.startDate, end_date: q.endDate, course: q.course, rounds_planned: q.numRounds, squad: q.squad, coach_picks: q.picks, entrants: q.entrants, cards_in: q.submitted, leaders: q.leaders.map((l) => ({ position: l.position, player_id: l.playerId, player: l.name, rounds: l.played, to_par: l.toPar })) })) },
      coverage: page.standingsError ? 'partial' : 'complete',
      coverage_note: page.standingsError ? 'The standings could not be read; the leaders are missing.' : null,
      as_of: nowIso(),
    },
    items.flatMap((q) => [`${q.name}, ${q.status.replace(/_/g, ' ')}, ${q.startDate}: ${q.numRounds} rounds, squad of ${q.squad} with ${q.picks} coach picks, ${q.entrants} entered, ${q.submitted} cards in [qualifier ${q.id}]`, q.leaders.length ? `  Leaders: ${q.leaders.map((l) => `${l.position} ${l.name} ${l.toPar === null ? '' : say(l.toPar, '', 0, true)} (${l.played} rounds)`).join('; ')}` : null]),
  );
}

export const getQualifiers: ReadTool<QualifiersInput> = {
  kind: 'read',
  name: 'get_qualifiers',
  description: 'Qualifiers from the Qualifiers page. Without an id: the list with dates, status, squad size and leaders. With qualifier_id: the full board in its own order (position, to par, rounds, who is a round short, who was selected and why).',
  input: z.object({ qualifier_id: z.string().uuid().optional(), limit: z.number().int().min(1).max(8).default(5) }),
  progress: (i) => (i.qualifier_id ? 'Reading the qualifier board' : 'Reading the qualifiers'),
  run: runQualifiers,
};
