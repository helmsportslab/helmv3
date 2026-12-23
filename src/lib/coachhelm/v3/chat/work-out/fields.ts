/**
 * What `work_out_stat` can count, filter, average and split by: one entry per field of a hole and of a shot.
 *
 * The app keeps a few dozen stats. A coach asks for others ("how often does she bounce back after a bogey", "how do we score on
 * long par 4s", "what do we make for birdie from inside 10 feet"), and every one of them is a count or an average over holes or
 * shots the players already logged. So the model brings the golf (which holes are the chances, what counts as done) and the
 * server does the counting, over every row, with these fields as the words the two share.
 *
 * The tool's description is written from this list, so what the model is told and what the calculator accepts cannot part. A field
 * that a screen also shows is taken from the calculator's own per-hole function (`calculateHoleStatsFromShots`, `holeScramble`,
 * `shotSgForRound`), never defined a second time here.
 */
import type { Measurement } from '../provenance';

export type Cell = string | number | boolean | null;
/**
 * One hole or one shot. `round_id` and `player_id` are always there, and a hole says whether a shot was logged on it (`has_shots`; null
 * when shots were not read). Every other key is a field below.
 */
export type Row = Record<string, Cell> & { round_id: string; player_id: string };

export type Source = 'holes' | 'shots';
export type FieldKind = 'number' | 'text' | 'yes_no';

export interface Field {
  id: string;
  /** What it is, as a coach says it, inside a sentence. */
  label: string;
  kind: FieldKind;
  /** The unit a number is in. Null for a plain count or a place on the card. */
  unit: Measurement['unit'] | null;
  /** True when it can only be known for a hole with shots logged. */
  shots: boolean;
  /** True when it is the same for the whole round, so a rate per 18 holes is over that group's own rounds. */
  round?: boolean;
  /** The values a text field takes, in the order they are read out. */
  values?: readonly string[];
  /** A few words for the model where the name does not say it. */
  note?: string;
  /** For yes or no: what each means, as it reads after "holes where" or "shots where". */
  says?: { yes: string; no: string };
  /**
   * True for a row that never has this field: a par 3 has no fairway to hit, a chip has no break. Such a row is simply not one of
   * the holes or shots asked about. Without it, an empty field is a gap in the record, which is left out and said.
   */
  absent?: (row: Row) => boolean;
}

const n = (id: string, label: string, unit: Field['unit'], shots: boolean, note?: string): Field => ({ id, label, kind: 'number', unit, shots, ...(note ? { note } : {}) });
const t = (id: string, label: string, shots: boolean, values?: readonly string[], note?: string): Field => ({ id, label, kind: 'text', unit: null, shots, ...(values ? { values } : {}), ...(note ? { note } : {}) });
const y = (id: string, label: string, shots: boolean, yes: string, no: string, note?: string): Field => ({ id, label, kind: 'yes_no', unit: null, shots, says: { yes, no }, ...(note ? { note } : {}) });

export const RESULTS = ['eagle_or_better', 'birdie', 'par', 'bogey', 'double_or_worse'] as const;
const LIES = ['tee', 'fairway', 'rough', 'sand', 'green', 'other'] as const;
export const AREAS = ['off_the_tee', 'approach', 'around_the_green', 'putting'] as const;

const always = () => true;
const onPar3 = (r: Row) => r.par === 3;
const notPutt = (r: Row) => r.type !== 'putt';
const isPutt = (r: Row) => r.type === 'putt';
const notOn = (f: Field, absent: (row: Row) => boolean): Field => ({ ...f, absent });

const ROUND_FIELDS: readonly Field[] = [
  { ...t('player', 'player', false), round: true },
  { ...t('round_type', 'kind of round', false, ['tournament', 'qualifier', 'practice']), round: true },
  { ...t('course', 'course', false), round: true },
  { ...t('month', 'month', false, undefined, 'as YYYY-MM'), round: true },
  { ...t('round', 'round', false, undefined, 'split only: one figure a round, for a trend'), round: true },
];

const PLACE_FIELDS: readonly Field[] = [
  n('hole', 'hole number', null, false),
  t('nine', 'nine', false, ['front', 'back']),
  n('par', 'par', null, false),
  n('hole_yards', 'hole length', 'yards', false),
];

/** What a hole is before it is played: where on the card, its par, its length. */
export const PLACE_IDS: ReadonlySet<string> = new Set(PLACE_FIELDS.map((f) => f.id));

export const HOLE_FIELDS: readonly Field[] = [
  ...ROUND_FIELDS,
  ...PLACE_FIELDS,
  n('score', 'score', 'score', false),
  n('to_par', 'score to par', 'score', false),
  t('result', 'result', false, RESULTS),
  notOn(n('previous_to_par', 'score to par on the hole before', 'score', false, 'card order'), (r) => r.hole === 1),
  notOn(n('next_to_par', 'score to par on the hole after', 'score', false), (r) => r.hole === 18),
  n('to_par_before', 'round to par standing on the tee', 'score', false),
  n('putts', 'putts', 'count', false),
  y('three_putt', 'three-putt or worse', false, 'there was a three-putt or worse', 'there was no three-putt'),
  y('green_hit', 'green hit in regulation', false, 'the green was hit in regulation', 'the green was missed in regulation'),
  notOn(y('fairway_hit', 'fairway hit', false, 'the fairway was hit', 'the fairway was missed', 'none on a par 3'), onPar3),
  n('penalties', 'penalty strokes', 'count', false),
  y('scramble_chance', 'scrambling chance', false, 'there was a scrambling chance', 'there was no scrambling chance'),
  notOn(y('scramble_made', 'scramble made', false, 'the scramble was made', 'the scramble was not made'), always),
  notOn(y('sand_made', 'sand save made', false, 'the sand save was made', 'the sand save was not made', 'none with no greenside bunker'), always),
  notOn(n('drive_yards', 'tee shot distance', 'yards', true, 'par 4s and 5s'), onPar3),
  notOn(y('driver', 'driver off the tee', true, 'driver was hit off the tee', 'driver was not hit off the tee'), onPar3),
  notOn(t('drive_finish', 'where the tee shot finished', true, ['fairway', 'rough', 'sand', 'penalty', 'other'], 'par 4s and 5s'), onPar3),
  notOn(n('approach_yards', 'approach distance', 'yards', true), always),
  notOn(t('approach_lie', 'approach lie', true, ['tee', 'fairway', 'rough', 'sand'], 'tee on a par 3'), always),
  notOn(y('approach_on_green', 'approach hit the green', true, 'the approach finished on the green or in the hole', 'the approach did not finish on the green'), always),
  n('approach_left_feet', 'feet left after the approach', 'feet', true),
  notOn(n('chip_yards', 'chip or pitch distance', 'yards', true), always),
  notOn(t('chip_lie', 'chip or pitch lie', true, ['fairway', 'rough', 'sand']), always),
  notOn(n('first_putt_feet', 'first putt distance', 'feet', true), always),
  notOn(n('first_putt_left_feet', 'feet left after the first putt', 'feet', true), always),
  n('sg', 'strokes gained on the hole', 'strokes', true),
];

export const SHOT_FIELDS: readonly Field[] = [
  ...ROUND_FIELDS,
  ...PLACE_FIELDS,
  t('type', 'type of shot', true, ['tee', 'approach', 'around_green', 'putt']),
  y('at_green', 'played at the green', true, 'the green was the target', 'the green was not the target', 'approaches, no layup'),
  n('shot', 'shot number on the hole', null, true),
  notOn(n('putt', 'putt number on the hole', null, true), notPutt),
  t('lie', 'lie', true, LIES),
  notOn(n('from_yards', 'distance to the hole', 'yards', true, 'not putts'), isPutt),
  notOn(n('from_feet', 'putt length', 'feet', true, 'putts'), notPutt),
  t('finish', 'where it finished', true, ['holed', 'green', 'fairway', 'rough', 'sand', 'penalty', 'other']),
  y('on_green', 'finished on the green or in the hole', true, 'the ball finished on the green or in the hole', 'the ball did not finish on the green'),
  y('holed', 'holed', true, 'the ball was holed', 'the ball was not holed'),
  n('left_feet', 'feet left', 'feet', true, 'holed is 0'),
  notOn(n('shot_yards', 'shot distance', 'yards', true, 'not putts'), isPutt),
  t('miss', 'side of the miss', true, undefined, 'none|short|long|left|right, low|high for putts; "short_left" has both, so use has'),
  y('driver', 'driver', true, 'the club was driver', 'the club was not driver'),
  notOn(t('break', 'break of the putt', true, ['straight', 'left_to_right', 'right_to_left', 'multiple']), notPutt),
  notOn(t('slope', 'slope of the putt', true, ['level', 'uphill', 'downhill', 'severe']), notPutt),
  y('drew_penalty', 'cost a penalty', true, 'it cost a penalty', 'it did not cost a penalty'),
  t('area', 'part of the game', true, AREAS),
  n('sg', 'strokes gained', 'strokes', true),
  n('strokes_to_finish', 'strokes to finish the hole', 'score', true, 'this shot included'),
  t('hole_result', 'result of the hole', true, RESULTS),
  n('hole_to_par', 'score to par on the hole', 'score', true),
];

const byId = (fields: readonly Field[]): ReadonlyMap<string, Field> => new Map(fields.map((f) => [f.id, f]));
const INDEX: Record<Source, ReadonlyMap<string, Field>> = { holes: byId(HOLE_FIELDS), shots: byId(SHOT_FIELDS) };

export const fieldsOf = (source: Source): readonly Field[] => (source === 'holes' ? HOLE_FIELDS : SHOT_FIELDS);
export const fieldOf = (source: Source, id: string): Field | null => INDEX[source].get(id) ?? null;

/** A stored value as a coach says it: "double_or_worse" is "double or worse", "left_to_right" is "left to right". */
export const valueWords = (v: string): string => v.replace(/_/g, ' ');

/** The list for the tool's description. `player`: a player has no teammates to split by. */
export function fieldList(source: Source, player: boolean): string {
  const seen = source === 'shots' ? new Set([...ROUND_FIELDS, ...PLACE_FIELDS].map((f) => f.id)) : null;
  const words = (f: Field): string => {
    const inside = [f.values ? f.values.join('|') : null, f.kind === 'yes_no' ? 'yes/no' : null, f.note ?? null].filter(Boolean).join('; ');
    return inside ? `${f.id} (${inside})` : f.id;
  };
  return fieldsOf(source)
    .filter((f) => !seen?.has(f.id) && !(player && f.id === 'player'))
    .map(words)
    .join(', ');
}
