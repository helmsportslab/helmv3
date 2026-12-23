import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { TEAM_MARKER_MIN_N } from '@/lib/coachhelm/v3/standing/bar/types';
import { METRIC_IDS as STANDING_METRIC_IDS } from '@/lib/coachhelm/v3/metrics/registry';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { isStandingTourComparable } from '@/lib/coachhelm/v3/standing/tour-basis';
import { logServerError } from '@/lib/server-error-logger';
import { ALL_METRIC_SPECS, getMetricSpec } from './metrics-catalog';
import { getTeamMetricRanking, type FigureWindow, type PlayerFiguresSource } from './read-tools';
import { requireRosterPlayer, type CoachChatContext } from './context';
import { nowIso, unavailableEnvelope, type Comparison, type ToolEnvelope } from './provenance';

type Sb = SupabaseClient<Database>;

/**
 * Benchmarks, metric definitions and where a player stands: `get_benchmarks` and `get_metric_definitions` (coach and player), plus
 * `applyComparisons`, which puts the three references on the measurements other reads return.
 *
 * A figure is read against two things (owner, 2026-11-08, narrowed 2026-12-11): the TEAM average and the TOUR (PGA or LPGA by the team's
 * gender). A missing one is listed with the reason, never dropped, and a team-level figure carries the Tour only (the team average is the
 * figure itself). A player sees the team average and their own place in the team, never a teammate. Owner rule, 11 Dec 2026: Ask never
 * compares a player or a team with a Division I, II or III average or any other college or high-school "level" average; this file reads
 * none (no division, no division cohort, no level column of the standing or the standards).
 *
 * The values are `golf_pga_standards` (the Tour value and its percentiles) and `golf_player_standing` (the player's value and the team
 * average). Both are read through the caller's own
 * session: `golf_pga_standards` and `golf_metrics` are readable by any signed-in user, `golf_player_standing` by the player and by
 * their team's coaches. Every figure sits in `detail` (or `measurements`), because the audit accepts nothing outside an envelope.
 */

export type Tour = 'pga' | 'lpga';

/** Ask's own metric ids (`metrics-catalog.ts`) that the standards table names differently. */
const CHAT_TO_STANDING: Record<string, string> = {
  sg_tee: 'sg_ott',
  sand_save_pct: 'scrambling_pct_sand',
  penalties_per_round: 'penalty_rate_per_round',
};
/** Ask's ids that equal a standards id are mapped by identity; these are the ones with no standards row at all. */
export const STANDING_ID_BY_CHAT_ID = (id: string): string | null => {
  const base = id.replace(/_(?:mean|avg|average)$/, '');
  const mapped = CHAT_TO_STANDING[base] ?? base;
  return (STANDING_METRIC_IDS as readonly string[]).includes(mapped) ? mapped : null;
};

const CHAT_ID_BY_STANDING: Record<string, string> = Object.fromEntries(Object.entries(CHAT_TO_STANDING).map(([chat, standing]) => [standing, chat]));
/** Ask's own name for a standards metric (the name its reads and the ranking use); the standards' name when they are the same. */
const chatIdOf = (standingId: string): string => CHAT_ID_BY_STANDING[standingId] ?? standingId;

/** What the model may ask for: every standards metric, plus the two Ask names that differ (`sg_tee`, `sand_save_pct`, `penalties_per_round`). */
export const BENCHMARK_METRIC_IDS = [...STANDING_METRIC_IDS, 'sg_tee', 'sand_save_pct', 'penalties_per_round'] as unknown as [string, ...string[]];

const tourLabel = (tour: Tour): string => (tour === 'lpga' ? 'LPGA Tour' : 'PGA Tour');

export function tourForGender(gender: string | null | undefined): Tour {
  return gender === 'womens' || gender === 'women' || gender === 'female' ? 'lpga' : 'pga';
}

interface StandardRow {
  metric_id: string;
  season: string;
  display_label: string;
  pga_tour_value: number | null;
  pga_p25: number | null;
  pga_p50: number | null;
  pga_p75: number | null;
  source: string | null;
}
const STANDARD_COLUMNS = 'metric_id, season, display_label, pga_tour_value, pga_p25, pga_p50, pga_p75, source';

/** A `golf_player_standing` row, as the comparisons need it. */
export interface StandingLite {
  player_id: string;
  metric_id: string;
  player_value: number;
  team_avg: number | null;
  team_n: number;
  team_pct: number | null;
  /** Set when the stored team columns count a player who is left out: they are blanked, and the read says why. */
  team_unusable?: true;
  basis: string | null;
}
/**
 * The nightly standing averages every player on the team. When someone is left out of the AI's figures (`ai-left-out.ts`) that stored
 * average still holds them, so its team columns are not used; the player's own figure is.
 */
const withoutPooled = <T extends { team_avg: number | null; team_n: number; team_pct: number | null; team_unusable?: true }>(row: T, ctx: { ai_left_out?: readonly unknown[] } | null | undefined): T =>
  ctx?.ai_left_out?.length ? { ...row, team_avg: null, team_n: 0, team_pct: null, team_unusable: true } : row;

const STANDING_COLUMNS = 'player_id, metric_id, player_value, team_avg, team_n, team_pct, basis';

export interface BenchmarkSource {
  /**
   * These players' standing on these metrics (standards ids), keyed `player_id|metric_id`. Row-level security decides whose rows come back.
   * An empty map means the read worked and there is no standing; NULL means it could not be read, which is not the same thing: the caller
   * then says the place is not known, never that there is none.
   */
  standing(playerIds: readonly string[], metricIds: readonly string[]): Promise<Map<string, StandingLite> | null>;
  /** The team's tour, or null when its gender could not be read (no benchmark is claimed then: a women's team is never graded on the men's). */
  tour(): Promise<Tour | null>;
  /** The newest season's row per metric for that tour; null when the read failed. */
  standards(): Promise<Map<string, StandardRow> | null>;
  /**
   * Every roster player's value on one metric over one window, by the same computation as `get_team_metric_ranking` (so a comparison and the
   * ranking can never disagree); null when it could not be read or this source has no roster to read. The window it reports is the one the values
   * were read over: a metric a round does not hold is the stats cache's ('cache'), whatever window was asked for.
   */
  cohort(chatMetricId: string, window: CohortWindow): Promise<Cohort | null>;
  /** Whose comparison this is: a coach sees the whole roster's figures, a player only the team average over all recorded rounds. */
  role: 'coach' | 'player';
}

/** The window a figure was read over: a round count, the season, or the stats cache's own (all recorded rounds, nightly). */
export type CohortWindow = FigureWindow | 'cache';
export interface Cohort {
  window: CohortWindow;
  direction: 'higher_better' | 'lower_better' | null;
  values: Map<string, number>;
  /**
   * The team's own figure for the window: Team Stats' pooled one (every player's newest rounds pooled, practice cut as Stats cuts it) when the rounds
   * were read, else the mean of the players' stats-cache figures. Null when the read did not state one.
   */
  team: { value: number | null; method: 'pooled' | 'mean' } | null;
}

export const windowWords = (w: CohortWindow): string => (w === 'cache' ? 'over all recorded rounds' : w === 'season' ? 'this season' : w === 'last5' ? 'over the last 5 rounds' : w === 'last20' ? 'over the last 20 rounds' : 'over the last 10 rounds');

/** One team's tour and standards, each read at most once per turn. `teamId` comes from the session's context, never from the model. */
export function benchmarkSource(sb: Sb, teamId: string, opts: { ctx?: CoachChatContext; figures?: PlayerFiguresSource; role?: 'coach' | 'player' } = {}): BenchmarkSource {
  const cohorts = new Map<string, Promise<Cohort | null>>();
  let tourRead: Promise<Tour | null> | undefined;
  let standardsRead: Promise<Map<string, StandardRow> | null> | undefined;
  const tour = () =>
    (tourRead ??= (async () => {
      const { data, error } = await sb.from('golf_teams').select('gender').eq('id', teamId).maybeSingle();
      if (error || !data) return null;
      return tourForGender(data.gender);
    })());
  const standards = () =>
    (standardsRead ??= (async () => {
      const t = await tour();
      if (!t) return null;
      const { data, error } = await sb.from('golf_pga_standards').select(STANDARD_COLUMNS).eq('tour', t).order('season', { ascending: false });
      if (error) return null;
      const map = new Map<string, StandardRow>();
      // Newest season first: the first row per metric wins.
      for (const row of (data ?? []) as unknown as StandardRow[]) if (!map.has(row.metric_id)) map.set(row.metric_id, row);
      return map;
    })());
  const standing = async (playerIds: readonly string[], metricIds: readonly string[]) => {
    const out = new Map<string, StandingLite>();
    for (const chunk of chunkIds([...new Set(playerIds)])) {
      const { data, error } = await sb.from('golf_player_standing').select(STANDING_COLUMNS).in('player_id', chunk).in('metric_id', [...new Set(metricIds)]);
      // Not an empty map: "no standing" is an answer, and a failed read is not one. One failed chunk makes the whole read unknown.
      if (error) {
        void logServerError(`benchmarkSource standing failed: ${error.message}`, { action: 'coachhelm.ask.benchmarks', feature: 'coachhelm_chat', userId: opts.ctx?.user_id ?? null, errorCode: error.code, handled: true });
        return null;
      }
      for (const r of (data ?? []) as unknown as StandingLite[]) out.set(`${r.player_id}|${r.metric_id}`, withoutPooled(r, opts.ctx));
    }
    return out;
  };
  const cohort = (chatMetricId: string, window: CohortWindow): Promise<Cohort | null> => {
    const ctx = opts.ctx;
    if (!ctx) return Promise.resolve(null);
    const key = `${chatMetricId}|${window}`;
    let hit = cohorts.get(key);
    if (!hit) {
      hit = (async () => {
        try {
          const e = await getTeamMetricRanking(sb, ctx, { metric_id: chatMetricId, window }, opts.figures);
          if (e.coverage === 'unavailable') return null;
          const d = e.detail as { window?: CohortWindow; direction?: Cohort['direction']; team_figure?: { value: number | null; method: 'pooled' | 'mean' } } | undefined;
          const values = new Map<string, number>();
          for (const m of e.measurements) if (m.entity.kind === 'player' && typeof m.value === 'number') values.set(m.entity.id, m.value);
          return { window: d?.window ?? 'cache', direction: d?.direction ?? null, values, team: d?.team_figure ? { value: d.team_figure.value, method: d.team_figure.method } : null };
        } catch {
          return null;
        }
      })();
      cohorts.set(key, hit);
    }
    return hit;
  };
  return { tour, standards, standing, cohort, role: opts.role ?? 'coach' };
}

/** The standing read failed: what rests on it is not known. Never worded as "none". */
const STANDING_UNREAD_REASON = 'could not be read';
const STANDING_UNREAD_NOTE = 'The player’s standing could not be read just now, so this comparison is not known.';
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * The team average and where a player sits in the team, over ONE window. Never a mix: the average, the place and the player's own value all
 * come from the same per-player values.
 *  - `cohort`: every player's value over the window (the ranking's own computation): the average is their mean, the place is 1 plus the players
 *    strictly better (direction applied), among the players who have a figure.
 *  - `standing`: the nightly standing's team average and percentile over all recorded rounds. A player's only source (a player cannot read the
 *    team's windowed figures), and only ever paired with a figure over all recorded rounds.
 *  - `missing`: no team figure, and why.
 */
export type TeamRef =
  | { kind: 'cohort'; avg: number | null; rank: number | null; n: number; window: CohortWindow; method: 'pooled' | 'mean' }
  | { kind: 'standing'; avg: number; n: number; percent: number | null }
  | { kind: 'missing'; reason: string; note: string };

/**
 * The team reference for one player from a cohort of per-player values over a window. Pure. The average is the team's own figure for the window
 * (Team Stats' pooled one when the rounds were read, else the mean of the players' cache figures); the place is a rank among the players' own
 * values, a separate thing.
 */
export function teamRefFromCohort(cohort: Cohort | null, playerId: string | null, window: CohortWindow): TeamRef {
  if (!cohort) return { kind: 'missing', reason: 'not available', note: `The team’s figures ${windowWords(window)} could not be read.` };
  const values = [...cohort.values.values()];
  const n = values.length;
  if (n < TEAM_MARKER_MIN_N) return { kind: 'missing', reason: `fewer than ${TEAM_MARKER_MIN_N} players`, note: `Fewer than ${TEAM_MARKER_MIN_N} players have this figure ${windowWords(cohort.window)}, so there is no team average.` };
  const own = playerId ? cohort.values.get(playerId) : undefined;
  const better = (v: number) => (cohort.direction === 'lower_better' ? v < (own as number) : v > (own as number));
  const rank = typeof own === 'number' && cohort.direction ? 1 + values.filter(better).length : null;
  const method = cohort.team?.method ?? 'mean';
  const avg = cohort.team ? cohort.team.value : round2(values.reduce((a, b) => a + b, 0) / n);
  return { kind: 'cohort', avg: avg === null ? null : round2(avg), rank, n, window: cohort.window, method };
}

/** The team figure in plain words: what was averaged, over what. */
export const teamLabel = (window: CohortWindow, method: 'pooled' | 'mean'): string => {
  if (window === 'cache') return 'Team average of the players’ figures, all rounds on record';
  const rounds = window === 'season' ? 'rounds this season' : `last ${window.replace('last', '')} rounds`;
  return method === 'pooled' ? `Team, all players’ ${rounds} pooled` : `Team average of the players’ figures, ${windowWords(window).replace(/^over /, '')}`;
};

/** The team reference from the nightly standing, over all recorded rounds. */
export function teamRefFromStanding(standing: StandingLite | null): TeamRef {
  if (standing?.team_unusable) return { kind: 'missing', reason: 'the stored average counts players who are left out', note: 'The stored team average counts players whose rounds aren’t read here, so it isn’t used.' };
  if (standing && standing.team_avg != null && standing.team_n >= TEAM_MARKER_MIN_N) return { kind: 'standing', avg: round2(standing.team_avg), n: standing.team_n, percent: standing.team_pct == null ? null : Math.round(standing.team_pct) };
  return { kind: 'missing', reason: standing ? `fewer than ${TEAM_MARKER_MIN_N} teammates` : 'no team average yet', note: standing ? `Fewer than ${TEAM_MARKER_MIN_N} teammates have this stat, so there is no team average.` : 'There is no team average for this metric yet.' };
}

const rankWords = (rank: number, n: number): string => `Rank ${rank} of ${n} players with a figure; 1 is best.`;

/**
 * The references for one figure: the team, then the Tour. `team` is the team average and place over the SAME window as the figure; `standing`
 * is the player's row when one exists (it says how the figure is measured, for the Tour). The Tour is withheld where it is not measured the way
 * the player's figure is. `teamFigure`: the figure is the team's own, so it carries the Tour only. `standingUnread`: the player's standing could
 * not be read, so whether the Tour is measured the same way is listed as not read, never as absent. No level or division average, ever (owner, 11 Dec).
 */
export function comparisonsFor(a: { metricId: string; std: StandardRow | undefined; tour: Tour; standing: StandingLite | null; team: TeamRef; teamFigure: boolean; standingUnread?: boolean }): Comparison[] {
  const { std, tour, standing } = a;
  const unread = !!a.standingUnread && !a.teamFigure;
  const out: Comparison[] = [];

  // 1. The team average and the place in the team, over the figure's own window (the standing's, over all recorded rounds, for a player).
  if (!a.teamFigure) {
    const t = a.team;
    if (t.kind === 'cohort') {
      const lab = teamLabel(t.window, t.method);
      if (t.avg === null) out.push({ kind: 'team', label: lab, value: null, place_percent: null, place: t.rank, place_of: t.n, note: 'The team figure needs at least three whole rounds with their holes in the window.', missing_reason: 'under the 3-round floor' });
      else out.push({ kind: 'team', label: lab, value: t.avg, place_percent: null, place: t.rank, place_of: t.n, note: t.rank === null ? null : rankWords(t.rank, t.n), missing_reason: null });
    }
    else if (t.kind === 'standing') out.push({ kind: 'team', label: 'Team average over all recorded rounds', value: t.avg, place_percent: t.percent, place: null, place_of: t.n, note: 'The nightly standing: over all recorded rounds, as a share of the team the player is ahead of.', missing_reason: null });
    else out.push({ kind: 'team', label: 'Team average', value: null, place_percent: null, place: null, place_of: null, note: t.note, missing_reason: t.reason });
  }

  // 2. The Tour, where it is measured the way the player's figure is.
  const tourValue = std?.pga_tour_value;
  if (typeof tourValue !== 'number') out.push({ kind: 'tour', label: tourLabel(tour), value: null, place_percent: null, place: null, place_of: null, note: `The ${tourLabel(tour)} publishes no value for this metric.`, missing_reason: 'no Tour figure' });
  // The standing row says how the figure is measured. Unread, that is not known for the metrics where it matters: not compared, and not blamed on the measure.
  else if (unread && !isStandingTourComparable(a.metricId, null)) out.push({ kind: 'tour', label: tourLabel(tour), value: null, place_percent: null, place: null, place_of: null, note: STANDING_UNREAD_NOTE, missing_reason: STANDING_UNREAD_REASON });
  else if (!isStandingTourComparable(a.metricId, (standing?.basis ?? null) as 'on_green' | 'all_shot' | null)) out.push({ kind: 'tour', label: tourLabel(tour), value: null, place_percent: null, place: null, place_of: null, note: `The ${tourLabel(tour)} value is not measured the way this figure is, so it is not compared.`, missing_reason: 'not compared' });
  else out.push({ kind: 'tour', label: tourLabel(tour), value: tourValue, place_percent: null, place: null, place_of: null, note: null, missing_reason: null });
  return out;
}

const NO_WINDOW: TeamRef = { kind: 'missing', reason: 'window not stated', note: 'The window this figure was read over is not stated, so no team comparison is made.' };

/**
 * The team reference for one figure over its own window. A coach's comes from the roster's values over that window (`local` is the read's own
 * when the read is the team ranking, so the comparison uses the very values the ranking printed). A player cannot read teammates' windowed
 * figures, so theirs is the standing's, and only beside a figure over all recorded rounds.
 */
async function teamRefFor(source: BenchmarkSource, chatId: string, window: CohortWindow | null, playerId: string | null, standing: StandingLite | null, local: Cohort | null, standingUnread = false): Promise<TeamRef> {
  if (!window) return NO_WINDOW;
  if (source.role === 'player') {
    if (window !== 'cache') return { kind: 'missing', reason: 'all rounds only', note: `A team average ${windowWords(window)} is not available to a player: the team’s figure covers all recorded rounds only.` };
    // A player's team average IS the standing row: unread, it is not known, which is not "no team average yet".
    return standingUnread ? { kind: 'missing', reason: STANDING_UNREAD_REASON, note: STANDING_UNREAD_NOTE } : teamRefFromStanding(standing);
  }
  return teamRefFromCohort(local ?? (await source.cohort(chatId, window)), playerId, window);
}

/**
 * The metric a benchmark's numbers are about, in the words the audit reads (`metric_scope`): a Tour GIR of 66 then supports "66% of greens" and
 * not "66" in a putting sentence. The audit tells metrics apart by name, so the two standards ids whose names it would read as another family
 * (the sand-save rate is a `scrambling_pct_` id; off the tee is `sg_ott`) carry Ask's own name for the same metric.
 */
const SCOPE_KEY: Record<string, string> = { scrambling_pct_sand: 'sand_save_pct', sg_ott: 'sg_tee' };
const scopeKey = (standingId: string): string => SCOPE_KEY[standingId] ?? standingId;


interface MetricMeta {
  label: string;
  unit: string;
  direction: 'higher_better' | 'lower_better';
}
/** Label, unit and direction of a standards metric, from `golf_metrics` (the table the standards are keyed to). */
async function readMetricMeta(sb: Sb, ids: string[]): Promise<Map<string, MetricMeta> | null> {
  const { data, error } = await sb.from('golf_metrics').select('metric_id, display_label, unit, direction').in('metric_id', ids);
  if (error) return null;
  return new Map((data ?? []).map((r) => [r.metric_id, { label: r.display_label, unit: r.unit, direction: r.direction as MetricMeta['direction'] }]));
}

interface StandingRow {
  metric_id: string;
  player_value: number;
  team_avg: number | null;
  team_n: number;
  team_pct: number | null;
  /** Set when the stored team columns count a player who is left out: they are blanked, and the read says why. */
  team_unusable?: true;
  basis: string | null;
  computed_at: string;
}

export interface BenchmarkInput {
  metric_ids: string[];
  /** Coach only: a roster player whose standing is read as well. A player's own read ignores it. */
  player_id?: string;
  /** The window the player's figure and the team's are read over (default: the last 10 rounds). */
  window?: CohortWindow;
}

/**
 * `get_benchmarks`. `who` is the session's: a coach (any roster player may be named) or a player (only themself, and only the team average beside them).
 */
export async function getBenchmarks(sb: Sb, ctx: CoachChatContext, source: BenchmarkSource, input: BenchmarkInput, who: { role: 'coach' } | { role: 'player'; playerId: string }): Promise<ToolEnvelope> {
  const wanted = [...new Set(input.metric_ids.map((m) => STANDING_ID_BY_CHAT_ID(m)).filter((m): m is string => !!m))];
  if (wanted.length === 0) return { summary: 'None of those metrics has a benchmark.', measurements: [], series: [], detail: { benchmarks: [] }, coverage: 'empty', coverage_note: 'Benchmarks exist for strokes gained, putting by distance, approach proximity, scrambling, penalties, scoring by par, GIR and the pressure gaps.', as_of: nowIso() };
  const playerId = who.role === 'player' ? who.playerId : input.player_id ? requireRosterPlayer(ctx, input.player_id).id : null;

  const [tour, standards, meta] = await Promise.all([source.tour(), source.standards(), readMetricMeta(sb, wanted)]);
  if (!tour) return unavailableEnvelope('Could not tell which Tour applies to this team.', 'The team read failed, so no benchmark is claimed.');
  if (!standards) return unavailableEnvelope('Could not read the benchmarks.', 'The benchmarks query failed.');

  const benchmarks = wanted.flatMap((id) => {
    const std = standards.get(id);
    const m = meta?.get(id);
    if (!std) return [];
    // The Tour only: no college or high-school level is ever listed (owner, 11 Dec).
    const byLevel: Record<string, { label: string; value: number }> = typeof std.pga_tour_value === 'number' ? { pga: { label: tourLabel(tour), value: std.pga_tour_value } } : {};
    return [
      {
        kind: 'benchmark' as const,
        metric_id: id,
        metric_scope: scopeKey(id),
        metric_label: m?.label ?? std.display_label,
        unit: m?.unit ?? null,
        direction: m?.direction ?? null,
        season: std.season,
        source_label: `${std.season} reference table`,
        source: `${tourLabel(tour)} ${std.season}`,
        levels: byLevel,
        ...(typeof std.pga_p25 === 'number' && typeof std.pga_p50 === 'number' && typeof std.pga_p75 === 'number' ? { tour_percentiles: { p25: std.pga_p25, p50: std.pga_p50, p75: std.pga_p75 } } : {}),
      },
    ];
  });
  const withoutValue = wanted.filter((id) => !benchmarks.some((b) => b.metric_id === id && Object.keys(b.levels).length > 0));

  // The player's figure is read over the window asked for, by the same computation as the ranking; the standing (all recorded rounds, nightly)
  // is the fallback for a metric the rounds do not hold. Every row says which window its figure is over.
  const askedWindow: CohortWindow = input.window ?? 'last10';
  let standing: Record<string, unknown> | null = null;
  let standingFailed = false;
  if (playerId) {
    const { data, error } = await sb
      .from('golf_player_standing')
      .select('metric_id, player_value, team_avg, team_n, team_pct, basis, computed_at')
      .eq('player_id', playerId)
      .in('metric_id', wanted);
    if (error) {
      standingFailed = true;
      void logServerError(`getBenchmarks standing failed: ${error.message}`, { action: 'coachhelm.ask.benchmarks', feature: 'coachhelm_chat', userId: ctx.coach_id || ctx.user_id, handled: true });
    } else {
      const name = who.role === 'player' ? 'You' : (ctx.roster.find((p) => p.id === playerId)?.name ?? 'The player');
      const byMetric = new Map(((data ?? []) as unknown as StandingRow[]).map((r) => [r.metric_id, withoutPooled(r, ctx)]));
      const rows = (
        await Promise.all(
          wanted.map(async (id) => {
            const r = byMetric.get(id);
            const std = standards.get(id);
            const chatId = chatIdOf(id);
            const cohort = getMetricSpec(chatId) ? await source.cohort(chatId, askedWindow) : null;
            const windowed = cohort?.values.get(playerId) ?? null;
            if (windowed === null && !r) return null;
            // The window figure when the rounds hold it; otherwise the standing's own, which is over all recorded rounds.
            const useCohort = windowed !== null && cohort !== null;
            const value = useCohort ? (windowed as number) : (r as StandingRow).player_value;
            const window: CohortWindow = useCohort ? (cohort as Cohort).window : 'cache';
            const lite = r ? ({ ...r, player_id: playerId } as StandingLite) : null;
            const team = await teamRefFor(source, chatId, window, playerId, lite, useCohort ? cohort : null);
            const comparisons = comparisonsFor({ metricId: id, std, tour, standing: lite, team, teamFigure: false });
            const gap = (kind: Comparison['kind']) => {
              const c = comparisons.find((x) => x.kind === kind);
              return typeof c?.value === 'number' ? round2((typeof c.your_value === 'number' ? c.your_value : value) - c.value) : null;
            };
            return {
              metric_id: id,
              metric_scope: scopeKey(id),
              metric_label: meta?.get(id)?.label ?? std?.display_label ?? id,
              ...(meta?.get(id) ? { direction: meta.get(id)!.direction } : {}),
              player_value: round2(value),
              // The window every figure on this row is over: the player's, the team's and the gaps. The Tour is not windowed.
              window,
              window_label: windowWords(window).replace(/^over /, ''),
              ...(r && useCohort && round2(r.player_value) !== round2(value) ? { standing_value: round2(r.player_value) } : {}),
              // Team, then Tour; one with no value is still here, with the reason.
              comparisons,
              // How far the player is from each, signed (their value minus the reference), so the answer never subtracts the rounded figures itself.
              gaps: { vs_team: gap('team'), vs_tour: gap('tour') },
              computed_at: r?.computed_at ?? nowIso(),
            };
          }),
        )
      ).filter((row): row is NonNullable<typeof row> => row !== null);
      standing = { player_id: playerId, player: name, window: `${windowWords(askedWindow)}; refreshed nightly`, rows };
    }
  }

  const standingRows = (standing?.rows as unknown[] | undefined)?.length ?? 0;
  const noteParts: string[] = [];
  if (withoutValue.length) noteParts.push(`No published Tour value for ${withoutValue.length} of ${wanted.length} metrics.`);
  if (standingFailed) noteParts.push('The player’s standing could not be read.');
  if (playerId && !standingFailed && standingRows === 0) noteParts.push('No standing rows yet for this player on these metrics.');
  const coverage: ToolEnvelope['coverage'] = benchmarks.length === 0 ? 'empty' : withoutValue.length || standingFailed ? 'partial' : 'complete';
  return {
    summary: `${tourLabel(tour)} for ${benchmarks.length} metric${benchmarks.length === 1 ? '' : 's'}${playerId ? `, with ${standingRows === 0 ? 'no standing rows' : `${standingRows} standing row${standingRows === 1 ? '' : 's'}`}` : ''}.`,
    measurements: [],
    series: [],
    detail: {
      // Not 'benchmark': that tag marks a benchmark's own entries (reference figures); the standing beside them is the player's.
      kind: 'benchmark_read',
      note: 'Benchmarks are published Tour averages, never this team’s results. Name the Tour when you use one.',
      benchmarks,
      ...(standing ? { standing } : {}),
    },
    coverage,
    coverage_note: noteParts.length ? noteParts.join(' ') : null,
    as_of: nowIso(),
  };
}

// ---------------------------------------------------------------------------
// Metric definitions
// ---------------------------------------------------------------------------

/** A definition without the numbers it once quoted: the Tour values the table's text names are `get_benchmarks`' to give, and an internal "Part V" reference means nothing to a coach. */
function cleanDescription(text: string | null): string | null {
  if (!text) return null;
  const cleaned = text
    .replace(/\s*\([^)]*\b(?:Tour|college)\b[^)]*\)/gi, '')
    .replace(/\s*\(Part [^)]*\)/gi, '')
    .replace(/\s*;\s*(?=\))/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || null;
}

export const DEFINITION_CATEGORIES = ['sg', 'putting', 'approach', 'short_game', 'course_mgmt', 'scoring', 'pressure'] as const;

export interface DefinitionInput {
  metric_ids?: string[];
  category?: (typeof DEFINITION_CATEGORIES)[number];
}

export async function getMetricDefinitions(sb: Sb, input: DefinitionInput): Promise<ToolEnvelope> {
  let q = sb.from('golf_metrics').select('metric_id, display_label, category, unit, direction, description, active').eq('active', true);
  if (input.category) q = q.eq('category', input.category);
  const { data, error } = await q.order('category').order('metric_id').limit(60);
  if (error) return unavailableEnvelope('Could not read the metric definitions.', 'The definitions query failed.');
  const ids = input.metric_ids?.length ? new Set(input.metric_ids.map((m) => STANDING_ID_BY_CHAT_ID(m) ?? m)) : null;
  const rows = (data ?? []).filter((r) => !ids || ids.has(r.metric_id));
  // The metrics Ask reads from the stats cache that the standards table does not carry (scoring average, putts per round, ...).
  const catalog = ALL_METRIC_SPECS.filter((s) => !input.category && (!ids || ids.has(s.id)) && !STANDING_ID_BY_CHAT_ID(s.id)).map((s) => ({ metric_id: s.id, label: s.label, unit: s.unit, direction: s.direction, description: s.blurb, category: 'stats' }));
  const withText = ids !== null || rows.length <= 12;
  const defs = [
    ...rows.map((r) => ({ kind: 'definition' as const, metric_id: r.metric_id, label: r.display_label, category: r.category, unit: r.unit, direction: r.direction, ...(withText ? { description: cleanDescription(r.description) } : {}) })),
    ...catalog.map((c) => ({ kind: 'definition' as const, ...c })),
  ];
  if (defs.length === 0) return { summary: 'No metric matches that.', measurements: [], series: [], detail: { definitions: [] }, coverage: 'empty', coverage_note: null, as_of: nowIso() };
  return {
    summary: `${defs.length} metric definition${defs.length === 1 ? '' : 's'}.`,
    measurements: [],
    series: [],
    detail: { kind: 'definition', definitions: defs, ...(withText ? {} : { note: 'Ask for specific metrics to get their descriptions.' }) },
    coverage: 'complete',
    coverage_note: null,
    as_of: nowIso(),
  };
}
