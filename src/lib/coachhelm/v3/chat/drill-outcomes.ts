/**
 * CoachHelm chat: drill results against outcomes, `get_practice` part `drill_outcomes`.
 *
 * For each player and scored drill: the drill's results (golf_practice_drill_results: how many sessions, the first and the latest
 * score with its attempts), the stat the drill targets, and that stat on the course before and after the player first scored the
 * drill. "Before" and "after" are the player's rounds this season on the Stats page (the `playerStats` loader, window `season`: the
 * same rounds and rules as Stats), split at the date of the first result. The stat is worked out from those rounds as Stats does:
 * strokes gained the mean of the rounds that have it, a rate pooled from each round's counts. Every figure is a Measurement with its
 * rounds and, for a rate, its attempts. It is a before and after, not a cause: other things change too, and the read says so.
 *
 * What a drill targets: its library drill's metric (`golf_drills.impacts_metric_id`) when the team drill was copied from one, else
 * the team drill's area. A drill whose area is not a part of the game (fitness, mental) has no stat, and is listed without one.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { freeWriting } from './ai-left-out';
import type { CoachChatContext } from './context';
import { nowIso, readFigure, unavailableEnvelope, type Measurement, type ToolEnvelope } from './provenance';
import { round, withText } from './reader-kit';
import type { PlayerStatsScreen, StatsRoundRow } from './screen-loaders';

type Sb = SupabaseClient<Database>;

/** The stats a drill can target that the Stats page's rounds hold, round by round. */
export type DrillStat = 'sg_tee' | 'sg_approach' | 'sg_around_green' | 'sg_putting' | 'scoring_average';
export type DrillRate = 'gir' | 'fairways' | 'scrambling';
const STAT_WORDS: Record<DrillStat, string> = { sg_tee: 'strokes gained off the tee', sg_approach: 'strokes gained approach', sg_around_green: 'strokes gained around the green', sg_putting: 'strokes gained putting', scoring_average: 'scoring average' };
const RATE_WORDS: Record<DrillRate, string> = { gir: 'greens in regulation', fairways: 'fairways hit', scrambling: 'scrambling' };
const RATE_ID: Record<DrillRate, string> = { gir: 'gir_pct', fairways: 'driving_accuracy_pct', scrambling: 'scrambling_pct' };
const RATE_NOUN: Record<DrillRate, string> = { gir: 'greens', fairways: 'fairways', scrambling: 'scramble chances' };

/** The stat (and a rate beside it, where one fits) a drill targets, from its library metric or else its area. Null: no stat. */
export function drillTarget(metric: string | null, area: string | null): { stat: DrillStat; rate: DrillRate | null } | null {
  const m = (metric ?? '').toLowerCase();
  if (m) {
    if (/^sg_(ott|tee)|fairway|driving/.test(m)) return { stat: 'sg_tee', rate: 'fairways' };
    if (/^sg_approach|approach|gir|proximity/.test(m)) return { stat: 'sg_approach', rate: 'gir' };
    if (/putt/.test(m)) return { stat: 'sg_putting', rate: null };
    if (/scrambl|sand|around/.test(m)) return { stat: 'sg_around_green', rate: 'scrambling' };
    if (/scor|sg_total|penalt|big_number/.test(m)) return { stat: 'scoring_average', rate: null };
  }
  switch (area) {
    case 'putting':
      return { stat: 'sg_putting', rate: null };
    case 'short_game':
    case 'bunker':
      return { stat: 'sg_around_green', rate: 'scrambling' };
    case 'approach':
      return { stat: 'sg_approach', rate: 'gir' };
    case 'tee':
      return { stat: 'sg_tee', rate: 'fairways' };
    case 'course':
      return { stat: 'scoring_average', rate: null };
    default:
      return null;
  }
}

const LEG: Record<Exclude<DrillStat, 'scoring_average'>, 0 | 1 | 2 | 3> = { sg_tee: 0, sg_approach: 1, sg_around_green: 2, sg_putting: 3 };

/** A stat over some rounds: strokes gained the mean of the rounds that have it; the scoring average per 18 (a nine counts half). */
export function statOver(rounds: readonly StatsRoundRow[], stat: DrillStat): { value: number | null; rounds: number } {
  if (stat === 'scoring_average') {
    let sum = 0;
    let w = 0;
    for (const r of rounds) {
      const weight = r.holes === 9 ? 0.5 : 1;
      sum += (r.holes === 9 ? r.score * 2 : r.score) * weight;
      w += weight;
    }
    return { value: w > 0 ? sum / w : null, rounds: rounds.length };
  }
  const vals = rounds.map((r) => r.sgLegs[LEG[stat]]).filter((v): v is number => v !== null);
  return { value: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, rounds: vals.length };
}
export function rateOver(rounds: readonly StatsRoundRow[], rate: DrillRate): { made: number; of: number } | null {
  let made = 0;
  let of = 0;
  for (const r of rounds) {
    const c = r.counts?.[rate];
    if (c) {
      made += c.made;
      of += c.of;
    }
  }
  return of > 0 ? { made, of } : null;
}

type ResultRow = { player_id: string; drill_id: string; format: string; value: number; attempts: number | null; entered_at: string };
const scoreWords = (r: ResultRow) => (r.format === 'makes' && r.attempts ? `${r.value} of ${r.attempts}` : `${r.value} points`);
/** How many players' before-and-after the read works out at most (each is a Stats page read). */
const MAX_PLAYERS = 6;
/** The most drill results one read takes (PostgREST's own row cap). */
const RESULT_CAP = 1000;

export async function getDrillOutcomes(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; since_days: number }, loadStats: ((playerId: string) => Promise<PlayerStatsScreen | null>) | undefined): Promise<ToolEnvelope & { model_text: string }> {
  const since = new Date(Date.now() - input.since_days * 86_400_000).toISOString();
  // Newest first and capped, so a cap drops the OLDEST results in the window, never the newest, and says so.
  let q = practiceTables(sb).from('golf_practice_drill_results').select('player_id, drill_id, format, value, attempts, entered_at').eq('team_id', ctx.team_id).gte('entered_at', since).order('entered_at', { ascending: false }).limit(RESULT_CAP);
  if (input.player_id) q = q.eq('player_id', input.player_id);
  const res = await q;
  if (res.error) {
    const e = isPracticeMissing(res.error.code) ? unavailableEnvelope('Drill scores are not set up on this database.', 'No drill results table.') : unavailableEnvelope('Could not read the drill results.', 'The drill results read failed.');
    return { ...e, model_text: `${e.summary} ${e.coverage_note}` };
  }
  const fetched = (res.data ?? []) as ResultRow[];
  // PostgREST answers at most 1,000 rows whatever the limit, so a full page means there may be more.
  const capped = fetched.length >= RESULT_CAP;
  const results = [...fetched].reverse();
  if (!results.length) {
    const summary = `No drill scored in the last ${input.since_days} days${input.player_id ? ' by this player' : ''}.`;
    return { summary, measurements: [], series: [], coverage: 'empty', coverage_note: null, as_of: nowIso(), model_text: summary };
  }
  const drillIds = [...new Set(results.map((r) => r.drill_id))];
  const drills = await practiceTables(sb).from('golf_team_drills').select('id, name, area, copied_from_drill_id').eq('team_id', ctx.team_id).in('id', drillIds);
  const drillRows = (drills.error ? [] : (drills.data ?? [])) as Array<{ id: string; name: string; area: string | null; copied_from_drill_id: string | null }>;
  const libIds = [...new Set(drillRows.map((d) => d.copied_from_drill_id).filter((x): x is string => !!x))];
  const lib = libIds.length ? await sb.from('golf_drills').select('id, impacts_metric_id').in('id', libIds) : { data: [], error: null };
  const metricOf = new Map(((lib.data ?? []) as Array<{ id: string; impacts_metric_id: string | null }>).map((d) => [d.id, d.impacts_metric_id]));
  const drillOf = new Map(drillRows.map((d) => [d.id, d]));

  // One entry per player and drill, players in the order they first scored.
  const pairs = new Map<string, ResultRow[]>();
  for (const r of results) pairs.set(`${r.player_id}|${r.drill_id}`, [...(pairs.get(`${r.player_id}|${r.drill_id}`) ?? []), r]);
  const players = [...new Set(results.map((r) => r.player_id))].filter((id) => ctx.roster.some((p) => p.id === id));
  const read = players.slice(0, MAX_PLAYERS);
  const pages = new Map(await Promise.all(read.map(async (id) => [id, loadStats ? await loadStats(id).catch(() => null) : null] as const)));
  // The day each player first scored each drill, ever: the split point. Results before the window are read for that alone (oldest first,
  // so a cap still finds each pair's first). A pair with no earlier result started inside the window.
  const firstEver = new Map<string, string>();
  let firstUnread = false;
  if (read.length) {
    const early = await practiceTables(sb).from('golf_practice_drill_results').select('player_id, drill_id, entered_at').eq('team_id', ctx.team_id).lt('entered_at', since).in('player_id', read).in('drill_id', drillIds).order('entered_at', { ascending: true }).limit(RESULT_CAP);
    if (early.error) firstUnread = true;
    else {
      const rows = (early.data ?? []) as Array<{ player_id: string; drill_id: string; entered_at: string }>;
      for (const r of rows) if (!firstEver.has(`${r.player_id}|${r.drill_id}`)) firstEver.set(`${r.player_id}|${r.drill_id}`, r.entered_at);
      // At the cap, a pair whose earlier results all lie past it would look as if it started in the window.
      if (rows.length >= RESULT_CAP) firstUnread = true;
    }
  }

  const lines: string[] = [];
  const measurements: Measurement[] = [];
  const outcomes: unknown[] = [];
  const nameOf = (id: string) => ctx.roster.find((p) => p.id === id)?.name ?? 'A player';
  // A coach names a drill, and the name can hold a player’s. One drill is one piece of writing, however many players scored it.
  const writing = freeWriting(ctx);
  const titles = new Map<string, string>();
  let nth = 0;
  for (const [key, rows] of pairs) {
    const [playerId, drillId] = key.split('|') as [string, string];
    if (!players.includes(playerId)) continue;
    const drill = drillOf.get(drillId);
    // Each player and drill gets its own ids: two drills started on different days split the rounds differently.
    const tag = ++nth;
    const name = nameOf(playerId);
    const title = titles.get(drillId) ?? writing.title(drill?.name) ?? 'A drill no longer in the bank';
    titles.set(drillId, title);
    const started = (firstEver.get(key) ?? rows[0]!.entered_at).slice(0, 10);
    const first = rows[0]!;
    const latest = rows[rows.length - 1]!;
    const target = drillTarget(drill?.copied_from_drill_id ? (metricOf.get(drill.copied_from_drill_id) ?? null) : null, drill?.area ?? null);
    let line = `${name}, ${title}: first scored ${started}; ${rows.length} scored ${rows.length === 1 ? 'session' : 'sessions'} in the last ${input.since_days} days, the earliest of them ${scoreWords(first)}, the latest ${scoreWords(latest)}`;
    const entry: Record<string, unknown> = { player_id: playerId, drill_id: drillId, drill: title, started, sessions: rows.length, first: { value: first.value, attempts: first.attempts }, latest: { value: latest.value, attempts: latest.attempts } };
    if (!target) line += '. It targets no stat the rounds measure.';
    else if (!read.includes(playerId)) line += `. Its stat before and after was not worked out (at most ${MAX_PLAYERS} players a read: ask for this player).`;
    else {
      const page = pages.get(playerId);
      if (!page) line += '. The Stats page could not be read, so the stat before and after is unknown.';
      else {
        const day = (r: StatsRoundRow) => r.iso?.slice(0, 10) ?? '';
        const before = page.rounds.filter((r) => day(r) && day(r) < started);
        const after = page.rounds.filter((r) => day(r) >= started);
        const a = statOver(before, target.stat);
        const b = statOver(after, target.stat);
        const signed = target.stat !== 'scoring_average';
        const said = (v: number | null) => (v === null ? 'no figure' : signed ? `${v > 0 ? '+' : ''}${round(v, 2).toFixed(2)}`.replace(/^-/, '−') : round(v, 1).toFixed(1));
        line += `. It targets ${STAT_WORDS[target.stat]}: this season ${said(a.value)} over ${a.rounds} ${a.rounds === 1 ? 'round' : 'rounds'} before ${started}, ${said(b.value)} over ${b.rounds} ${b.rounds === 1 ? 'round' : 'rounds'} from ${started} on (a round that day counts as after)`;
        const entity = { kind: 'player' as const, id: playerId, label: name };
        const fig = (side: 'before' | 'after', v: number | null, n: number, list: readonly StatsRoundRow[]) =>
          v === null ? [] : [readFigure({ metric_id: `${target.stat}_${side}_drill_${tag}`, metric_label: `${STAT_WORDS[target.stat]}, ${side} starting ${title}`, unit: signed ? 'strokes' : 'score', value: round(v, signed ? 2 : 1), entity, window_start: list.length ? day(list[list.length - 1]!) || null : null, window_end: list.length ? day(list[0]!) || null : null, sample_size: n, sample_unit: 'rounds', source: 'Stats page', method: 'drill_before_after', direction: target.stat === 'scoring_average' ? 'lower_better' : 'higher_better' })];
        measurements.push(...fig('before', a.value, a.rounds, before), ...fig('after', b.value, b.rounds, after));
        entry.stat = { metric: target.stat, before: a, after: b };
        if (target.rate) {
          const ra = rateOver(before, target.rate);
          const rb = rateOver(after, target.rate);
          const pct = (c: { made: number; of: number } | null) => (c ? `${round((c.made / c.of) * 100, 0)}% (${c.made} of ${c.of} ${RATE_NOUN[target.rate!]})` : 'no figure');
          line += `; ${RATE_WORDS[target.rate]} ${pct(ra)} before, ${pct(rb)} since`;
          entry.rate = { metric: RATE_ID[target.rate], before: ra, after: rb };
          for (const [side, c] of [['before', ra], ['after', rb]] as const) {
            if (c) measurements.push(readFigure({ metric_id: `${RATE_ID[target.rate]}_${side}_drill_${tag}`, metric_label: `${RATE_WORDS[target.rate]}, ${side} starting ${title}`, unit: 'percent', value: round((c.made / c.of) * 100, 1), entity, window_start: null, window_end: null, sample_size: c.of, sample_unit: target.rate === 'gir' ? 'holes' : 'attempts', denominator: c.of, source: 'Stats page', method: 'drill_before_after', direction: 'higher_better' }));
          }
        }
        line += '.';
      }
    }
    lines.push(line);
    outcomes.push(entry);
  }
  const left = players.length - read.length;
  const note = [
    capped ? `The read holds at most ${RESULT_CAP} drill results, the newest: older ones in the window may be left out; ask for fewer days or one player.` : null,
    firstUnread ? 'When some players first scored a drill could not all be read, so a split may start late.' : null,
    drills.error ? 'The drill names could not be read.' : null,
    left > 0 ? `${left} more players scored drills; name one to see theirs.` : null,
    writing.note()].filter(Boolean).join(' ') || null;
  const summary = `Drill results and the stat each targets, before and after the player started it (last ${input.since_days} days of results).`;
  const envelope: ToolEnvelope = { summary, measurements, series: [], detail: { kind: 'drill_outcomes', outcomes }, coverage: note ? 'partial' : 'complete', coverage_note: note, as_of: nowIso() };
  return withText(envelope, [...lines, 'A before and after is not a cause: rounds, courses and other practice change too. Rounds are this season only, as Stats counts them.'], { timeZone: ctx.timezone });
}
