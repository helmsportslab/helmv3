import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { APPROACH_BANDS, readApproach } from '@/lib/golf/leak-map-buckets';
import { requireRosterPlayer, type CoachChatContext } from './context';
import { nowIso, readFigure, unavailableEnvelope, type Measurement, type ToolEnvelope } from './provenance';
import { MISS_DIRECTIONS, type MissDirection } from './miss-directions';
import { UI_ONLY_KEY } from './ui-only';
import { newestRoundsFloor } from './season-rule';
import { loadPlay, loadRounds } from './work-out/load';
import { areaOf, drewPenalty, isPenaltyRow, type RoundInfo, type ShotDb } from './work-out/rows';

type Sb = SupabaseClient<Database>;

export { MISS_DIRECTIONS, type MissDirection };

export interface ShotRow {
  /** The shot, its round and its hole: kept so the shots behind a miss pattern can be listed and opened (Miss Compass). */
  id?: string;
  round_id?: string;
  hole_id?: string | null;
  miss_direction: string | null;
  distance_to_hole_before: number | null;
  distance_unit_before: string | null;
  distance_to_hole_after: number | null;
  distance_unit_after: string | null;
  lie_before: string | null;
  lie_after: string | null;
  club_type: string | null;
  is_penalty: boolean | null;
  /** tee, approach, around_green, putting or penalty, as logged. */
  shot_type?: string | null;
  /** Where it finished, as logged, and the hole's par: what tells a lay-up from a go at the green. */
  result?: string | null;
  par?: number | null;
  putt_distance_feet?: number | null;
  putt_made: boolean | null;
}

const toFeet = (v: number | null, unit: string | null): number | null => {
  if (v == null || !Number.isFinite(v)) return null;
  const u = (unit ?? 'yards').toLowerCase();
  if (u.startsWith('f')) return v;
  if (u.startsWith('m')) return v * 3.28084;
  return v * 3;
};

export interface MissPattern {
  total: number;
  /** Shots with no miss logged: counted apart, never guessed. */
  no_direction: number;
  wedges: Array<{ direction: MissDirection; count: number; avg_left_ft: number | null }>;
  inside_15: number;
  inside_25: number;
  penalties: number;
  lies: Record<string, number>;
}

/** Pure, so the counting is tested without a database. A null direction is counted separately; distances convert by unit. */
export function missPatternOf(shots: readonly ShotRow[]): MissPattern {
  const by = new Map<MissDirection, { n: number; left: number; withLeft: number }>();
  let none = 0;
  let in15 = 0;
  let in25 = 0;
  let pen = 0;
  const lies: Record<string, number> = {};
  for (const s of shots) {
    const left = toFeet(s.distance_to_hole_after, s.distance_unit_after);
    if (left != null && left <= 15) in15++;
    if (left != null && left <= 25) in25++;
    if (s.is_penalty) pen++;
    if (s.lie_after) lies[s.lie_after] = (lies[s.lie_after] ?? 0) + 1;
    const d = s.miss_direction as MissDirection | null;
    if (!d || !MISS_DIRECTIONS.includes(d)) {
      none++;
      continue;
    }
    const e = by.get(d) ?? { n: 0, left: 0, withLeft: 0 };
    e.n++;
    if (left != null) {
      e.left += left;
      e.withLeft++;
    }
    by.set(d, e);
  }
  return {
    total: shots.length,
    no_direction: none,
    wedges: MISS_DIRECTIONS.map((direction) => {
      const e = by.get(direction);
      return { direction, count: e?.n ?? 0, avg_left_ft: e?.withLeft ? Math.round((e.left / e.withLeft) * 10) / 10 : null };
    }),
    inside_15: in15,
    inside_25: in25,
    penalties: pen,
    lies,
  };
}

/** How many shots each direction lists for the coach to open; the true count is always beside the list. */
export const MISS_SHOTS_CAP = 40;

/** One shot behind a miss pattern, as the drawer lists it and opens its round. Distances in feet, as the shot stored them. */
export interface MissShot {
  id: string;
  round_id: string;
  hole_id: string | null;
  round_date: string | null;
  course: string | null;
  from_ft: number | null;
  left_ft: number | null;
  lie_before: string | null;
  /**
   * Who played the round, on a team-wide read only (a read of one player has none: it is theirs). The roster's name; null for
   * a round whose player is no longer on the active roster.
   */
  player?: string | null;
}

/** A round as the lists need it: when, where, and on a team-wide read whose (`player`, a name). */
export type MissRound = { round_date: string | null; course: string | null; player?: string | null };

/** The shots behind each wedge: the true count, and up to `cap` of them, newest round first. */
export interface MissShots {
  cap: number;
  directions: Record<MissDirection, { count: number; shots: MissShot[] }>;
}

const oneDecimal = (v: number | null): number | null => (v == null ? null : Math.round(v * 10) / 10);

/**
 * Pure, beside `missPatternOf` and counted the same way (a direction outside the eight is no direction), so each wedge's
 * `count` is its count there. The list is the newest rounds' shots first, then by shot id, so the same `cap` shots come back
 * on every read.
 */
export function missShotsOf(shots: readonly ShotRow[], rounds: ReadonlyMap<string, MissRound>, cap = MISS_SHOTS_CAP): MissShots {
  const by = new Map<MissDirection, ShotRow[]>();
  for (const s of shots) {
    const d = s.miss_direction as MissDirection | null;
    if (!d || !MISS_DIRECTIONS.includes(d)) continue;
    (by.get(d) ?? by.set(d, []).get(d)!).push(s);
  }
  const dateOf = (s: ShotRow) => (s.round_id ? (rounds.get(s.round_id)?.round_date ?? '') : '');
  const directions = {} as MissShots['directions'];
  for (const d of MISS_DIRECTIONS) {
    const all = by.get(d) ?? [];
    const listed = all
      .filter((s): s is ShotRow & { id: string; round_id: string } => typeof s.id === 'string' && typeof s.round_id === 'string')
      .sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.id.localeCompare(b.id))
      .slice(0, cap)
      .map((s) => {
        const round = rounds.get(s.round_id);
        return {
          id: s.id,
          round_id: s.round_id,
          hole_id: s.hole_id ?? null,
          round_date: round?.round_date ?? null,
          course: round?.course ?? null,
          from_ft: oneDecimal(toFeet(s.distance_to_hole_before, s.distance_unit_before)),
          left_ft: oneDecimal(toFeet(s.distance_to_hole_after, s.distance_unit_after)),
          lie_before: s.lie_before,
          ...(round && 'player' in round ? { player: round.player ?? null } : {}),
        };
      });
    directions[d] = { count: all.length, shots: listed };
  }
  return { cap, directions };
}

/** A swing as logged, with the par of its hole and whether a penalty came of it. */
type Swing = ShotDb & { par: number | null; drew: boolean };

/**
 * The shots of a question, over the rounds Stats counts: chosen and read by the two functions `work_out_stat` uses, so the two tools
 * cannot be asked one thing and count another. Reads only: never a write to `golf_shots`, `golf_rounds` or the round RPCs (SHARED-10).
 */
async function shotsOf(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; since_days: number; round_ids?: readonly string[]; last_rounds?: number }) {
  const player = input.player_id ? requireRosterPlayer(ctx, input.player_id) : null;
  const days = new Date(Date.now() - input.since_days * 86_400_000).toISOString().slice(0, 10);
  // One scope for every read of a question: the rounds a caller names, else each player's newest N, else the calendar window.
  const named = input.round_ids?.length ? new Set(input.round_ids) : null;
  const newest = named ? null : (input.last_rounds ?? null);
  const found = await loadRounds(sb, { players: player ? [player] : ctx.roster, from: named ? null : newest ? newestRoundsFloor(new Date(), ctx.timezone) : days, to: null, newest, round_type: null, every_kind: named !== null });
  if (!found) return null;
  const [rounds, totals] = [found.rounds, found.totals].map((list) => (named ? list.filter((r) => named.has(r.id)) : list)) as [RoundInfo[], RoundInfo[]];
  const play = rounds.length ? await loadPlay(sb, rounds, true) : { holes: [], shots: [] };
  if (!play?.shots) return null;
  // A shot logged without its hole's id still says which hole it was, as `work-out/rows.ts` reads it.
  const holeKey = (h: { round_id: string; hole_number: number }) => `${h.round_id}|${h.hole_number}`;
  const parOf = new Map(play.holes.flatMap((h) => [[h.id, h.par], [holeKey(h), h.par]] as const));
  const byHole = new Map<string, ShotDb[]>();
  for (const s of play.shots) byHole.set(holeKey(s), [...(byHole.get(holeKey(s)) ?? []), s]);
  const drew = new Set([...byHole.values()].flatMap((list) => [...drewPenalty([...list].sort((a, b) => a.shot_number - b.shot_number || (a.id < b.id ? -1 : 1)))]));
  const shots: Swing[] = play.shots.map((s) => ({ ...s, par: (s.hole_id && parOf.get(s.hole_id)) || (parOf.get(holeKey(s)) ?? null), drew: drew.has(s.id) }));
  const dates = [...rounds, ...totals].map((r) => r.date).sort();
  const window = rounds.length + totals.length;
  const byNumber = newest !== null || named !== null;
  return {
    shots,
    rounds: window,
    // The date, course and player of each round, so a listed shot says where it was played and whose it was (no second query).
    roundsById: new Map(rounds.map((r) => [r.id, { round_date: r.date, course: r.course, player_id: r.player_id }] as const)),
    // Rounds chosen by number or by id are not bounded by the calendar: their window runs from the oldest of them to the newest.
    since: byNumber ? (dates[0] ?? days) : days,
    until: byNumber ? (dates[dates.length - 1] ?? today()) : today(),
    note: [
      totals.length ? `${totals.length} of these ${window} rounds ${totals.length === 1 ? 'was' : 'were'} posted as a total only and ${totals.length === 1 ? 'has' : 'have'} no shots.` : null,
      found.more ? `Only the newest ${rounds.length} rounds were read; ${found.more} older ones were not.` : null,
    ].filter(Boolean).join(' ') || null,
    left_out: [found.practice ? `${found.practice} practice` : null, found.nine ? `${found.nine} nine-hole` : null].filter(Boolean).join(' and '),
    playerName: player?.name ?? null,
    entity: (player ? { kind: 'player', id: player.id, label: player.name } : { kind: 'team', id: ctx.team_id, label: ctx.team_name }) as Measurement['entity'],
    // Every figure in `detail` belongs to this one player or to the team, so the claim audit can't let it stand for anyone else.
    scope: player ? { player_id: player.id } : { team_scope: true },
  };
}
type Read = NonNullable<Awaited<ReturnType<typeof shotsOf>>>;

/** Up to here a shot is short game; an approach starts beyond it (the Stats page's first proximity band). */
const CHIP_YARDS = 50;
const whose = (name: string | null, team: string) => name ?? team;
/** The window as said: "last 10 rounds" for a player; for the team it is each player's own, with how many that came to. */
const windowWords = (input: { since_days: number; last_rounds?: number }, read: { rounds: number; playerName: string | null }) =>
  !input.last_rounds ? `last ${input.since_days} days` : read.playerName ? `last ${read.rounds} rounds` : `each player's last ${input.last_rounds} rounds, ${read.rounds} in all`;

/**
 * A swing at the green from out where approaches start. A chip from beside the green is not one: mixed in, sixty short shots made a
 * player look three times as close from "150 and in" (22 Dec 2026). A drive is not one either: its miss is a fairway missed. Chips
 * count when the yardage asked for ends where chipping does, tee shots only when the driver is the club asked about. A penalty row
 * and a putt are never one.
 */
const isAsked = (s: Swing, asked: { chipping: boolean; driver: boolean }): boolean => {
  if (isPenaltyRow(s)) return false;
  const area = areaOf(s, s.par ?? 0);
  return area === 'approach' || (area === 'around_the_green' && asked.chipping) || (area === 'off_the_tee' && asked.driver);
};

/** The asked swings by the Stats page's rule (`readApproach`): the ones that count, and how many were lay-ups or entries that cannot be right. */
function sorted(list: readonly Swing[]): { counted: Swing[]; layups: number; slips: number } {
  const kinds = list.map((s) => (areaOf(s, s.par ?? 0) === 'approach' ? readApproach(s).kind : 'counts'));
  return { counted: list.filter((_s, i) => kinds[i] === 'counts' || kinds[i] === 'no_distance'), layups: kinds.filter((k) => k === 'layup').length, slips: kinds.filter((k) => k === 'slip').length };
}

/** What was counted and what was not, said with every read: a figure whose rule cannot be seen cannot be checked against another. */
const howCounted = (read: Read, what: string, out: { layups: number; slips: number }): string => {
  const withShots = new Set(read.shots.map((s) => s.round_id)).size;
  const left = [out.layups ? `${out.layups} lay-up${out.layups === 1 ? '' : 's'}` : null, out.slips ? `${out.slips} mis-entered` : null].filter(Boolean).join(' and ');
  return `${what}, by the Stats page's rule, from the ${withShots} round${withShots === 1 ? '' : 's'} with shots logged, misses included${left ? `; left out: ${left}` : ''}.${read.left_out ? ` Not in the window: ${read.left_out} round(s).` : ''}`;
};
const today = () => nowIso().slice(0, 10);

/**
 * The rounds for the Miss Compass's lists. A team-wide read mixes every player's rounds, so each says whose it was, by the
 * roster's name (Studio WebKit pass, 12 Nov: eight "Wed, Nov 4, Hilltop" rows could be eight players). A read of one player
 * (`roster` null) names no one.
 */
function missRounds(rounds: ReadonlyMap<string, { round_date: string | null; course: string | null; player_id: string | null }>, roster: CoachChatContext['roster'] | null): Map<string, MissRound> {
  const names = roster ? new Map(roster.map((p) => [p.id, p.name] as const)) : null;
  return new Map([...rounds].map(([id, r]) => [id, { round_date: r.round_date, course: r.course, ...(names ? { player: (r.player_id && names.get(r.player_id)) || null } : {}) }] as const));
}

/**
 * `drawer`: also keep, per direction, the shots behind each wedge (`detail.ui_only.miss_shots`, capped with the true count), for
 * the Miss Compass to list and open. They are the app's alone: never in `measurements`, never read out to the model, never a
 * figure an answer is checked against (ui-only.ts). Without it the envelope is exactly what it was.
 */
export async function getShotPattern(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; club_type?: string; from_yards?: number; to_yards?: number; since_days: number; drawer?: boolean; last_rounds?: number }): Promise<ToolEnvelope> {
  const read = await shotsOf(sb, ctx, input);
  if (!read) return unavailableEnvelope('Could not read those shots.', 'The shots query failed. This is not the same as having none.');
  const who = whose(read.playerName, ctx.team_name);
  const chipping = input.to_yards != null && input.to_yards <= CHIP_YARDS;
  const driver = input.club_type === 'driver';
  const { counted: list, ...out } = sorted(read.shots.filter((s) => {
    if (!isAsked(s, { chipping, driver })) return false;
    if (input.club_type && s.club_type !== input.club_type) return false;
    const from = toFeet(s.distance_to_hole_before, s.distance_unit_before);
    if (input.from_yards != null && (from == null || from < input.from_yards * 3)) return false;
    if (input.to_yards != null && (from == null || from >= input.to_yards * 3)) return false;
    return true;
  }));
  // The penalty itself is a row of its own, never one of these swings: counted here as the swings that drew one.
  const pattern = { ...missPatternOf(list), penalties: list.filter((s) => s.drew).length };
  const shotCount = (metric_id: string, metric_label: string, value: number) => readFigure({ metric_id, metric_label, unit: 'count', value, entity: read.entity, window_start: read.since, window_end: read.until, sample_size: pattern.total, sample_unit: 'shots', source: 'shots', method: 'count_of_logged_shots' });
  const measurements = pattern.total ? [shotCount('shots_logged', 'Shots logged', pattern.total), shotCount('shots_inside_15ft', 'Left inside 15 ft', pattern.inside_15), shotCount('shots_inside_25ft', 'Left inside 25 ft', pattern.inside_25)] : [];
  const drawer = input.drawer && pattern.total > 0 ? { [UI_ONLY_KEY]: { miss_shots: missShotsOf(list, missRounds(read.roundsById, 'team_scope' in read.scope ? ctx.roster : null)) } } : {};
  return { summary: `${who}: ${pattern.total} ${driver ? 'tee shot' : chipping ? 'shot' : 'approach shot'}${pattern.total === 1 ? '' : 's'}, ${windowWords(input, read)}.`, measurements, series: [], detail: { ...read.scope, kind: 'miss_pattern', pattern, how_counted: howCounted(read, driver ? 'Tee shots' : chipping ? 'Short shots' : 'Approach shots', out), rounds: read.rounds, since: read.since, ...(input.last_rounds ? { last_rounds: input.last_rounds } : { since_days: input.since_days }), ...drawer }, coverage: !pattern.total ? 'empty' : read.note ? 'partial' : 'complete', coverage_note: [pattern.total ? null : 'No shots logged in this window.', read.note].filter(Boolean).join(' ') || null, as_of: nowIso() };
}

/** The Stats page's own band for a pair of yardages, or null. Its longest is open: 175 to 300 or further asks for it. */
const statsBandOf = ([lo, hi]: readonly [number, number]) => APPROACH_BANDS.find((b) => b.min === lo && (b.max === null ? hi >= 300 : b.max === hi)) ?? null;

/**
 * Average distance left by approach band, from where the approach was played.
 * A band the Stats page has is the Stats page's figure, whatever is asked beside it: the same edges (125 yards is in 125 to 175) and the
 * same id, so two reads of one figure can be told to be one. Any other band owns its top yardage and not its bottom (">75 to 100"),
 * except where no band below it owns that yardage, so a swing at exactly 100 yards is counted once and one at exactly 150 is not dropped.
 * `shots` is the sample behind `avg_left_ft`: swings with a logged finish. Swings without one are `missing_finish`, never averaged.
 */
export async function getProximityByBand(sb: Sb, ctx: CoachChatContext, input: { player_id?: string; bands: Array<[number, number]>; since_days: number; round_ids?: readonly string[]; last_rounds?: number }): Promise<ToolEnvelope> {
  const read = await shotsOf(sb, ctx, input);
  if (!read) return unavailableEnvelope('Could not read those shots.', 'The shots query failed.');
  const pages = input.bands.map(statsBandOf);
  const all = { layups: 0, slips: 0 };
  const rows = input.bands.map(([lo, hi], i) => {
    const page = pages[i];
    const ownsBottom = page || !input.bands.some(([, otherHi], j) => otherHi === lo && !pages[j]);
    const top = page ? (page.max ?? Infinity) : hi;
    const ownsTop = !page && !input.bands.some(([otherLo], j) => otherLo === hi && pages[j]);
    const { counted, layups, slips } = sorted(read.shots.filter((s) => {
      if (!isAsked(s, { chipping: hi <= CHIP_YARDS, driver: false })) return false;
      const from = toFeet(s.distance_to_hole_before, s.distance_unit_before);
      return from != null && (ownsBottom ? from >= lo * 3 : from > lo * 3) && (ownsTop ? from <= top * 3 : from < top * 3);
    }));
    all.layups += layups;
    all.slips += slips;
    const lefts = counted.map((s) => toFeet(s.distance_to_hole_after, s.distance_unit_after)).filter((v): v is number => v != null);
    return { from_yards: lo, to_yards: hi, shots: lefts.length, missing_finish: counted.length - lefts.length, ...(layups ? { layups_left_out: layups } : {}), avg_left_ft: lefts.length ? Math.round((lefts.reduce((a, b) => a + b, 0) / lefts.length) * 10) / 10 : null };
  });
  const measurements = rows.flatMap((r, i) => (r.avg_left_ft == null ? [] : [readFigure({ metric_id: pages[i] ? pages[i]!.metric_id : `proximity_${r.from_yards}_${r.to_yards}_yards`, metric_label: pages[i] ? `Proximity ${pages[i]!.label}` : `Average left from ${r.from_yards} to ${r.to_yards} yards, misses included`, unit: 'feet', value: r.avg_left_ft, entity: read.entity, window_start: read.since, window_end: read.until, sample_size: r.shots, sample_unit: 'shots', direction: 'lower_better', source: 'shots', method: 'mean_distance_to_hole_after_by_approach_band' })]));
  const any = rows.some((r) => r.shots);
  return {
    summary: `${whose(read.playerName, ctx.team_name)}: proximity by band, ${input.round_ids?.length ? `${read.rounds} chosen rounds` : windowWords(input, read)}.`,
    measurements,
    series: [],
    detail: { ...read.scope, bands: rows, how_counted: howCounted(read, 'Approach shots with a logged finish', all), rounds: read.rounds, ...(input.last_rounds && !input.round_ids?.length ? { last_rounds: input.last_rounds } : {}) },
    coverage: !any ? 'empty' : read.note ? 'partial' : 'complete',
    coverage_note: [any ? null : rows.some((r) => r.missing_finish) ? 'Approach shots were logged, but none has a finish distance.' : 'No approach shots in this window.', read.note].filter(Boolean).join(' ') || null,
    as_of: nowIso(),
  };
}
