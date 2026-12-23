/**
 * The holes and shots of a set of rounds as the rows `work_out_stat` counts over. Pure: no database, no model.
 *
 * Nothing a screen also shows is worked out a second way here. A hole's approach, first putt, chip and scramble come from the
 * Stats page's own per-hole function (`calculateHoleStatsFromShots`), its scramble rule from `holeScramble`, and a shot's strokes
 * gained from the port of the database's `calculate_round_strokes_gained` (`shot-sg.ts`, the endpoint rule production runs).
 */
import { calculateHoleStatsFromShots, getApproachDistanceBucket, isGreenHit, normalizeShotType, type RawShot } from '@/lib/utils/golf-stats-calculator-shots';
import { normalizePuttFeet, puttMakeStartFeet, isPuttMade } from '@/lib/golf/putt-make';
import { readApproach } from '@/lib/golf/leak-map-buckets';
import { holeScramble } from '@/lib/golf/stat-formulas';
import { shotSgForRound, type RawShotRow } from '@/lib/coachhelm/v3/generators/insight-angles/shot-sg';
import { AREAS, RESULTS, type Cell, type Row } from './fields';

export interface RoundInfo {
  id: string;
  player_id: string;
  player: string;
  /** YYYY-MM-DD. */
  date: string;
  round_type: 'practice' | 'qualifier' | 'tournament' | null;
  course: string | null;
}

export interface HoleDb {
  id: string;
  round_id: string;
  hole_number: number;
  par: number;
  yardage: number | null;
  score: number | null;
  putts: number | null;
  fairway_hit: boolean | null;
  gir: boolean | null;
  sand_save: boolean | null;
  penalty_strokes: number | null;
}

export interface ShotDb {
  id: string;
  round_id: string;
  hole_id: string | null;
  hole_number: number;
  shot_number: number;
  shot_type: string | null;
  club_type: string | null;
  lie_before: string | null;
  lie_after: string | null;
  distance_to_hole_before: number | null;
  distance_unit_before: string | null;
  distance_to_hole_after: number | null;
  distance_unit_after: string | null;
  shot_distance: number | null;
  result: string | null;
  miss_direction: string | null;
  is_penalty: boolean | null;
  putt_made: boolean | null;
  putt_break: string | null;
  putt_slope: string | null;
  lie_after_recovery: boolean | null;
}

export type Area = (typeof AREAS)[number];

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const tenth = (v: number | null): number | null => (v === null ? null : Math.round(v * 10) / 10);
const yardsOf = (d: number | null, unit: string | null): number | null => (d === null ? null : unit === 'feet' ? d / 3 : d);
const feetOf = (d: number | null, unit: string | null): number | null => (d === null ? null : unit === 'feet' ? d : d * 3);

export function resultOf(toPar: number | null): (typeof RESULTS)[number] | null {
  if (toPar === null) return null;
  return toPar <= -2 ? 'eagle_or_better' : toPar === -1 ? 'birdie' : toPar === 0 ? 'par' : toPar === 1 ? 'bogey' : 'double_or_worse';
}

export const isPenaltyRow = (s: Pick<ShotDb, 'is_penalty' | 'shot_type'>): boolean => s.is_penalty === true || s.shot_type === 'penalty';

/** The swings of one hole, in order, that drew a penalty: the last swing before each penalty row. */
export function drewPenalty(hole: readonly Pick<ShotDb, 'id' | 'is_penalty' | 'shot_type'>[]): Set<string> {
  const drew = new Set<string>();
  let last: string | null = null;
  for (const s of hole) {
    if (!isPenaltyRow(s)) last = s.id;
    else if (last) drew.add(last);
  }
  return drew;
}

/** The part of the game a shot is counted in: the rule of `calculate_round_strokes_gained` (a par 3 tee shot is an approach). */
export function areaOf(s: Pick<ShotDb, 'shot_type'>, par: number): Area {
  const type = normalizeShotType(s.shot_type);
  if (type === 'putting') return 'putting';
  if (type === 'tee') return par === 3 ? 'approach' : 'off_the_tee';
  return type === 'around_green' ? 'around_the_green' : 'approach';
}

/**
 * Strokes gained for each shot that was a swing, by shot id. A penalty stroke is charged to the shot that earned it (the shot
 * before it, else the next one), as the stored round figures charge it, so a round's shots still add up to the round.
 */
export function strokesGainedByShot(shots: readonly ShotDb[], parByHoleId: ReadonlyMap<string, number>, scale: number): Map<string, number> {
  const own = new Map<string, number>();
  for (const s of shotSgForRound(shots as readonly unknown[] as readonly RawShotRow[], parByHoleId, scale, { endpoint: 'next_shot_start' })) own.set(s.shotId, s.sg);
  const byHole = new Map<string, ShotDb[]>();
  for (const s of shots) if (s.hole_id) byHole.set(s.hole_id, [...(byHole.get(s.hole_id) ?? []), s]);
  const out = new Map<string, number>();
  for (const list of byHole.values()) {
    const sorted = [...list].sort((a, b) => a.shot_number - b.shot_number || (a.id < b.id ? -1 : 1));
    for (const s of sorted) if (!isPenaltyRow(s) && own.has(s.id)) out.set(s.id, own.get(s.id)!);
    sorted.forEach((s, i) => {
      if (!isPenaltyRow(s)) return;
      const cause = sorted.slice(0, i).reverse().find((x) => !isPenaltyRow(x)) ?? sorted.slice(i + 1).find((x) => !isPenaltyRow(x));
      // One stroke, whether or not the logger wrote a distance on the penalty's own row.
      if (cause && out.has(cause.id)) out.set(cause.id, out.get(cause.id)! - 1);
    });
  }
  return out;
}

export interface BuiltRows {
  holes: Row[];
  shots: Row[];
  /** The rounds with at least one shot logged. */
  tracked: Set<string>;
}

const TEE_FINISH: Record<string, string> = { green: 'other', hole: 'other', gir: 'other' };

/**
 * Every hole and every swing of these rounds. `shots: null` when nothing asked needs a shot (they are the expensive read): the
 * fields that rest on one are then null, and the caller must not have asked for them. `scaleOf` is a player's strokes gained
 * scale; null leaves strokes gained out rather than guessing the yardstick.
 */
export function buildRows(rounds: readonly RoundInfo[], holes: readonly HoleDb[], shots: readonly ShotDb[] | null, scaleOf: (playerId: string) => number | null): BuiltRows {
  const holesByRound = new Map<string, HoleDb[]>();
  for (const h of holes) holesByRound.set(h.round_id, [...(holesByRound.get(h.round_id) ?? []), h]);
  const shotsByRound = new Map<string, ShotDb[]>();
  for (const s of shots ?? []) {
    const list = shotsByRound.get(s.round_id);
    if (list) list.push(s);
    else shotsByRound.set(s.round_id, [s]);
  }
  const out: BuiltRows = { holes: [], shots: [], tracked: new Set(shotsByRound.keys()) };
  const dayOf = (r: RoundInfo) => `${r.player_id}|${r.date}|${r.course ?? ''}`;
  const days = new Map<string, number>();
  for (const r of rounds) days.set(dayOf(r), (days.get(dayOf(r)) ?? 0) + 1);

  for (const round of rounds) {
    const card = [...(holesByRound.get(round.id) ?? [])].sort((a, b) => a.hole_number - b.hole_number);
    if (card.length === 0) continue;
    const idOfHole = new Map(card.map((h) => [h.hole_number, h.id] as const));
    // A shot saved without its hole's id still says which hole it was.
    const logged = (shotsByRound.get(round.id) ?? []).map((s) => (s.hole_id ? s : { ...s, hole_id: idOfHole.get(s.hole_number) ?? null }));
    const scale = scaleOf(round.player_id);
    const sg = scale === null || logged.length === 0 ? new Map<string, number>() : strokesGainedByShot(logged, new Map(card.map((h) => [h.id, h.par] as const)), scale);
    const shotsOfHole = new Map<string, ShotDb[]>();
    for (const s of logged) if (s.hole_id) shotsOfHole.set(s.hole_id, [...(shotsOfHole.get(s.hole_id) ?? []), s]);
    const toParOf = new Map(card.map((h) => [h.hole_number, h.score === null ? null : h.score - h.par] as const));

    const about: Record<string, Cell> & { round_id: string; player_id: string } = {
      round_id: round.id,
      player_id: round.player_id,
      player: round.player,
      round_type: round.round_type,
      course: round.course,
      month: round.date.slice(0, 7),
      round: round.date,
      // Two rounds of one player on one day at one course read as the same round, so each then carries its score.
      twin_score: (days.get(dayOf(round)) ?? 0) > 1 && card.every((h) => h.score !== null) ? card.reduce((sum, h) => sum + h.score!, 0) : null,
    };

    let standing: number | null = 0;
    for (const h of card) {
      const toPar = toParOf.get(h.hole_number) ?? null;
      const place: Record<string, Cell> = { hole: h.hole_number, nine: h.hole_number <= 9 ? 'front' : 'back', par: h.par, hole_yards: num(h.yardage) };
      const list = [...(shotsOfHole.get(h.id) ?? [])].sort((a, b) => a.shot_number - b.shot_number || (a.id < b.id ? -1 : 1));
      const played = list.length > 0 ? calculateHoleStatsFromShots(list as unknown as RawShot[], { hole_number: h.hole_number, par: h.par, score: h.score, putts: h.putts, fairway_hit: h.fairway_hit, gir: h.gir, sand_save: h.sand_save, penalty_strokes: h.penalty_strokes }) : null;
      const swings = list.filter((s) => !isPenaltyRow(s));
      const tee = h.par > 3 ? swings.find((s) => normalizeShotType(s.shot_type) === 'tee') : undefined;
      const scramble = h.gir === null || h.score === null ? null : holeScramble({ missedGreen: !h.gir, score: h.score, par: h.par, sandSave: h.sand_save });
      const firstPutt = swings.find((s) => normalizeShotType(s.shot_type) === 'putting');
      const gained = swings.flatMap((s) => (sg.has(s.id) ? [sg.get(s.id)!] : []));
      const approachLeft = played ? (played.approachProximity ?? played.approachProximityMiss) : null;
      const drew = drewPenalty(list);

      out.holes.push({
        ...about,
        ...place,
        has_shots: shots === null ? null : list.length > 0,
        score: h.score,
        to_par: toPar,
        result: resultOf(toPar),
        previous_to_par: toParOf.get(h.hole_number - 1) ?? null,
        next_to_par: toParOf.get(h.hole_number + 1) ?? null,
        to_par_before: standing,
        putts: h.putts,
        three_putt: h.putts === null ? null : h.putts >= 3,
        green_hit: h.gir,
        fairway_hit: h.par > 3 ? h.fairway_hit : null,
        // An empty penalty column is none, as the database's own caches read it.
        penalties: h.penalty_strokes ?? 0,
        scramble_chance: scramble ? scramble.attempt : null,
        scramble_made: scramble?.attempt ? scramble.made : null,
        sand_made: h.sand_save,
        drive_yards: tee ? tenth(num(tee.shot_distance)) : null,
        driver: tee?.club_type ? tee.club_type === 'driver' : null,
        drive_finish: tee?.result ? (drew.has(tee.id) ? 'penalty' : (TEE_FINISH[tee.result] ?? tee.result)) : null,
        approach_yards: tenth(played?.approachDistance ?? null),
        // The lie as it was, so a par 3 tee shot is never an approach from the fairway: greens hit by lie are then the Stats page's.
        approach_lie: played?.approachRawLie ?? null,
        // Where that shot finished, not `green_hit`: a full shot onto the green after a punch out is a green hit. None inside 50 yards, as Stats counts it.
        approach_on_green: played && played.approachDistance !== null && getApproachDistanceBucket(played.approachDistance) ? played.approachHitGreen : null,
        approach_left_feet: tenth(approachLeft),
        chip_yards: tenth(played?.chipDistance ?? null),
        chip_lie: played?.chipLie ?? null,
        first_putt_feet: played?.firstPuttDistance ?? null,
        first_putt_left_feet: firstPutt ? (isPuttMade(firstPutt) ? 0 : (played?.firstPuttLeave ?? null)) : null,
        sg: gained.length > 0 ? gained.reduce((a, b) => a + b, 0) : null,
      });
      standing = standing === null || toPar === null ? null : standing + toPar;

      const last = swings[swings.length - 1];
      const finished = last ? last.result === 'hole' || last.putt_made === true : false;
      let putt = 0;
      list.forEach((s, i) => {
        if (isPenaltyRow(s)) return;
        const type = normalizeShotType(s.shot_type);
        const isPutt = type === 'putting';
        if (isPutt) putt += 1;
        const holed = s.result === 'hole' || s.result === 'holed' || s.putt_made === true;
        const before = num(s.distance_to_hole_before);
        const after = num(s.distance_to_hole_after);
        const fromYards = isPutt ? null : yardsOf(before, s.distance_unit_before);
        const approach = areaOf(s, h.par) === 'approach' ? readApproach({ ...s, distance_to_hole_before: before, distance_to_hole_after: after, par: h.par }) : null;
        out.shots.push({
          ...about,
          ...place,
          type: isPutt ? 'putt' : type,
          // Not logged well enough to tell a lay-up from a miss is not known, as Stats leaves it out.
          at_green: approach === null ? false : approach.kind === 'no_distance' ? null : approach.kind !== 'layup',
          shot: swings.indexOf(s) + 1,
          putt: isPutt ? putt : null,
          lie: isPutt ? 'green' : s.lie_before,
          from_yards: tenth(fromYards),
          from_feet: isPutt ? puttMakeStartFeet(s) : null,
          finish: holed ? 'holed' : drew.has(s.id) ? 'penalty' : s.result === 'gir' ? 'green' : s.result,
          on_green: holed || isGreenHit(s.result),
          holed,
          left_feet: holed ? 0 : after === null || approach?.kind === 'slip' ? null : isPutt ? normalizePuttFeet(after) : tenth(feetOf(after, s.distance_unit_after)),
          shot_yards: isPutt ? null : tenth(num(s.shot_distance)),
          // The app asks for a side only when a shot missed: one that hit the green, was holed, or a drive in the fairway has none. A missed putt with no side was not logged.
          miss: s.miss_direction ?? (holed || (type !== 'putting' && s.result === 'green') || (type === 'tee' && s.result === 'fairway') ? 'none' : null),
          driver: s.club_type ? s.club_type === 'driver' : null,
          break: isPutt ? s.putt_break : null,
          slope: isPutt ? s.putt_slope : null,
          drew_penalty: drew.has(s.id),
          area: areaOf(s, h.par),
          sg: sg.get(s.id) ?? null,
          strokes_to_finish: finished ? list.length - i : null,
          hole_result: resultOf(toPar),
          hole_to_par: toPar,
        });
      });
    }
  }
  return out;
}
