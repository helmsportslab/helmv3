/**
 * Keep a hole's shot ledger chained after an edit or a delete.
 *
 * Live entry chains by construction: each shot starts where the one before it
 * ended (a water / unplayable penalty row copies that spot; an OB / lost-ball
 * row replays from where the offending shot was hit). Editing or deleting a
 * shot afterwards used to keep only part of that: the old cascade moved the
 * next shot's start DISTANCE but never its lie, walked straight into penalty
 * rows, and changing a shot's own start never moved the previous shot's end.
 * Every such edit left a gap that per-shot strokes gained reads as a stroke
 * gained or lost from nowhere (see shot-ledger-continuity.ts).
 *
 * These helpers rewrite the neighbouring rows to what live entry would have
 * written had the corrected values been entered at the time:
 * - forward: the next real shot starts where the edited shot now ends, through
 *   a drop penalty (which mirrors that spot) and, after a stroke-and-distance
 *   penalty, from the edited shot's start;
 * - backward: when the edit moved a shot's start, the previous real shot now
 *   ends there. A penalty row stops the walk back: it restarts the chain by
 *   rule, so only the row itself is moved.
 *
 * A shot that starts somewhere new also takes its type from there, so strokes
 * gained files it in the right group (typedByStart).
 *
 * The edited shot is the player's latest word, so a relink never changes it;
 * typeAfterEdit gives it the type its own new start calls for.
 */
import type { ShotRecord } from '@/lib/types/golf';
import { liesChain } from '@/lib/golf/shot-ledger-continuity';
import { calculateShotDistanceWithDirection, deriveLieAfter, lieFromShotResult } from '@/lib/utils/shot-helpers';
import { AROUND_GREEN_THRESHOLD_YARDS } from '@/lib/utils/golf-stats-calculator-shots';

export interface RelinkResult {
  history: ShotRecord[];
  /** Indexes (into `history`) of rows other than the edited one that changed. */
  changed: number[];
}

interface Spot {
  lie: ShotRecord['lieBefore'];
  distance: number;
  unit: ShotRecord['distanceUnitBefore'];
}

const STROKE_AND_DISTANCE: ReadonlySet<NonNullable<ShotRecord['penaltyType']>> = new Set(['ob', 'lost']);

function isPenaltyRow(shot: ShotRecord): boolean {
  return shot.isPenalty || shot.shotType === 'penalty' || shot.result === 'penalty';
}

function isStrokeAndDistance(shot: ShotRecord): boolean {
  return isPenaltyRow(shot) && shot.penaltyType !== undefined && STROKE_AND_DISTANCE.has(shot.penaltyType);
}

function startOf(shot: ShotRecord): Spot {
  return { lie: shot.lieBefore, distance: shot.distanceToHoleBefore, unit: shot.distanceUnitBefore };
}

function endOf(shot: ShotRecord): Spot {
  return { lie: lieFromShotResult(shot), distance: shot.distanceToHoleAfter, unit: shot.distanceUnitAfter };
}

function sameSpot(a: Spot, b: Spot): boolean {
  return a.lie === b.lie && a.distance === b.distance && a.unit === b.unit;
}

function toYards(distance: number, unit: ShotRecord['distanceUnitBefore']): number {
  return unit === 'feet' ? distance / 3 : distance;
}

function withShotDistance(shot: ShotRecord): ShotRecord {
  if (isPenaltyRow(shot)) return shot;
  const yards = calculateShotDistanceWithDirection(
    toYards(shot.distanceToHoleBefore, shot.distanceUnitBefore),
    toYards(shot.distanceToHoleAfter, shot.distanceUnitAfter),
    shot.missDirection,
  );
  return { ...shot, shotDistance: Math.round(yards) };
}

/** A penalty row sits at one spot: where the ball is played from next. */
function placePenalty(row: ShotRecord, spot: Spot): ShotRecord {
  return {
    ...row,
    lieBefore: spot.lie,
    distanceToHoleBefore: spot.distance,
    distanceUnitBefore: spot.unit,
    distanceToHoleAfter: spot.distance,
    distanceUnitAfter: spot.unit,
  };
}

function typeFromDistance(spot: Spot): 'around_green' | 'approach' {
  return toYards(spot.distance, spot.unit) < AROUND_GREEN_THRESHOLD_YARDS ? 'around_green' : 'approach';
}

/**
 * Start a real shot at `spot`, keeping a recovery lie the player chose ('other'
 * after rough). The shot type follows the new start the way live entry types a
 * shot (getShotTypeFromState):
 * - a putt whose start is now off the green becomes around the green inside
 *   50 yd or an approach from farther, hit with a non-driver, without its
 *   putt-only fields;
 * - any other shot whose start is now on the green becomes a putt with the
 *   putter, without its approach-only fields, so the hole's putt count follows.
 */
function startShotAt(shot: ShotRecord, spot: Spot, previousLieAfter: string | null): ShotRecord {
  const keepLie = previousLieAfter !== null && liesChain(previousLieAfter, shot.lieBefore);
  let moved: ShotRecord = {
    ...shot,
    lieBefore: keepLie ? shot.lieBefore : spot.lie,
    distanceToHoleBefore: spot.distance,
    distanceUnitBefore: spot.unit,
  };
  if (moved.shotType === 'putting' && moved.lieBefore !== 'green') {
    const {
      puttDistanceFeet: _feet,
      puttMissTags: _tags,
      puttBreak: _break,
      puttSlope: _slope,
      ...rest
    } = moved;
    moved = {
      ...rest,
      shotType: typeFromDistance(spot),
      clubType: 'non_driver',
    };
  } else if (moved.shotType !== 'putting' && moved.lieBefore === 'green') {
    const {
      approachMissDirection: _direction,
      approachMissLieType: _missLie,
      distanceFromGreenYards: _fromGreen,
      missDirection: _miss,
      ...rest
    } = moved;
    moved = { ...rest, shotType: 'putting', clubType: 'putter' };
  }
  if (moved.shotType === 'putting') {
    const feet = spot.unit === 'yards' ? spot.distance * 3 : spot.distance;
    moved.puttDistanceFeet = Math.min(500, Math.max(0, feet));
  }
  return withShotDistance(moved);
}

const RESULT_FOR_LIE: Record<ShotRecord['lieBefore'], ShotRecord['result'] | null> = {
  tee: null,
  fairway: 'fairway',
  rough: 'rough',
  sand: 'sand',
  green: 'green',
  other: 'other',
};

const MISS_LIE_FOR_LIE: Partial<Record<ShotRecord['lieBefore'], NonNullable<ShotRecord['approachMissLieType']>>> = {
  fairway: 'fairway',
  rough: 'rough',
  sand: 'bunker',
  // Live entry files an approach that finished in 'other' under the rough miss (editResultUpdates).
  other: 'rough',
};

/** End a real shot at `spot`. The result follows only when the stored lie would not chain. */
function endShotAt(shot: ShotRecord, spot: Spot): ShotRecord {
  let moved: ShotRecord = { ...shot, distanceToHoleAfter: spot.distance, distanceUnitAfter: spot.unit };
  const lieAfter = deriveLieAfter(moved);
  const result = RESULT_FOR_LIE[spot.lie];
  if ((lieAfter === null || !liesChain(lieAfter, spot.lie)) && result !== null) {
    moved = { ...moved, result };
    if (moved.approachMissLieType !== undefined) {
      moved.approachMissLieType = MISS_LIE_FOR_LIE[spot.lie];
    }
  }
  return withShotDistance(moved);
}

/**
 * A shot that now starts somewhere new, typed the way live entry would have typed it there (getShotTypeFromState), so its
 * strokes gained count in the right group: around the green inside 50 yards, an approach from farther. Back on the tee it is
 * the same kind of shot as the hole's first (`teeType`: a par 3 tee shot is an approach at any length). A shot whose start
 * did not move keeps the type it was recorded with.
 */
function typedByStart(row: ShotRecord, before: ShotRecord, teeType: ShotRecord['shotType']): ShotRecord {
  if (isPenaltyRow(row) || row.shotType === 'putting' || sameSpot(startOf(row), startOf(before))) return row;
  const shotType = row.lieBefore === 'tee' ? teeType : typeFromDistance(startOf(row));
  return shotType === row.shotType ? row : { ...row, shotType };
}

/**
 * The kind a shot from this hole's tee is recorded as: what a stroke already recorded there is, else what the par calls
 * for. Never read off a penalty: once an out of bounds tee shot is deleted, its penalty row is the hole's first.
 */
export function teeShotType(recorded: ReadonlyArray<ShotRecord | undefined>, par: number | undefined): ShotRecord['shotType'] {
  const stroke = recorded.find((s) => s !== undefined && !isPenaltyRow(s) && s.lieBefore === 'tee');
  return stroke?.shotType ?? (par === 3 ? 'approach' : 'tee');
}

/** Types every relinked row that moved. `beforeAt` finds the row as it was before the relink. */
function retypeMoved(history: ShotRecord[], changed: ReadonlySet<number>, par: number | undefined, beforeAt: (index: number) => ShotRecord | undefined): void {
  const teeType = teeShotType(history.map((_, i) => beforeAt(i)), par);
  for (const i of changed) {
    // The hole's first shot is its tee shot, whatever its distance.
    if (i > 0) history[i] = typedByStart(history[i]!, beforeAt(i)!, teeType);
  }
}

/**
 * The edited shot itself, typed by its own new start. On or off the green it also turns into a putt or stops being one.
 * Unchanged when its start did not move, and for a penalty or the hole's first shot.
 */
export function typeAfterEdit(edited: ShotRecord, original: ShotRecord, teeType: ShotRecord['shotType'] = 'tee'): ShotRecord {
  if (edited.shotNumber <= 1 || isPenaltyRow(edited) || sameSpot(startOf(edited), startOf(original))) return edited;
  return typedByStart(startShotAt(edited, startOf(edited), null), original, teeType);
}

/** A stroke whose recorded end is its own start: the errant stroke of an OB / lost pair. */
function endsWhereItBegan(shot: ShotRecord): boolean {
  return shot.distanceToHoleAfter === shot.distanceToHoleBefore && shot.distanceUnitAfter === shot.distanceUnitBefore;
}

/**
 * @param keepDropLie The edited shot was and still is an 'other' (a ball in trouble), so the lie its drop penalty names is
 *   the lie the player said they dropped in, not a copy of the shot's own result.
 */
function relinkForward(history: ShotRecord[], from: number, changed: Set<number>, keepDropLie = false): void {
  const origin = history[from]!;
  let spot = endOf(origin);
  let lieAfter = deriveLieAfter(origin);
  for (let i = from + 1; i < history.length; i++) {
    const row = history[i]!;
    if (isPenaltyRow(row)) {
      // Stroke and distance replays from where the offending shot was hit.
      const keepsLie = keepDropLie && i === from + 1 && row.distanceUnitBefore === spot.unit;
      const drop = keepsLie ? { ...spot, lie: row.lieBefore } : spot;
      const replay = isStrokeAndDistance(row) ? startOf(history[i - 1]!) : drop;
      const placed = placePenalty(row, replay);
      if (!sameSpot(startOf(placed), startOf(row)) || placed.distanceToHoleAfter !== row.distanceToHoleAfter) {
        history[i] = placed;
        changed.add(i);
      }
      spot = replay;
      lieAfter = null;
      continue;
    }
    let started = startShotAt(row, spot, lieAfter);
    const offendsStrokeAndDistance = i + 1 < history.length && isStrokeAndDistance(history[i + 1]!);
    if (offendsStrokeAndDistance && endsWhereItBegan(row)) {
      // An errant stroke stays where it began, wherever that now is.
      started = withShotDistance({
        ...started,
        distanceToHoleAfter: started.distanceToHoleBefore,
        distanceUnitAfter: started.distanceUnitBefore,
      });
    }
    const moved = !sameSpot(startOf(started), startOf(row));
    if (
      moved ||
      started.puttDistanceFeet !== row.puttDistanceFeet ||
      started.shotType !== row.shotType ||
      started.distanceToHoleAfter !== row.distanceToHoleAfter
    ) {
      history[i] = started;
      changed.add(i);
    }
    // The shot that went OB / was lost moved: its penalty row and the replay
    // after it are played from its new start, so keep walking.
    if (!offendsStrokeAndDistance || !moved) return;
    spot = endOf(started);
    lieAfter = deriveLieAfter(started);
  }
}

function relinkBackward(history: ShotRecord[], from: number, changed: Set<number>): void {
  const spot = startOf(history[from]!);
  const prevIndex = from - 1;
  if (prevIndex < 0) return;
  const prev = history[prevIndex]!;
  if (isPenaltyRow(prev)) {
    const placed = placePenalty(prev, spot);
    if (!sameSpot(startOf(placed), startOf(prev)) || placed.distanceToHoleAfter !== prev.distanceToHoleAfter) {
      history[prevIndex] = placed;
      changed.add(prevIndex);
    }
    return;
  }
  const ended = endShotAt(prev, spot);
  if (
    ended.distanceToHoleAfter !== prev.distanceToHoleAfter ||
    ended.distanceUnitAfter !== prev.distanceUnitAfter ||
    ended.result !== prev.result ||
    ended.approachMissLieType !== prev.approachMissLieType
  ) {
    history[prevIndex] = ended;
    changed.add(prevIndex);
  }
}

/**
 * Relink the rows around `history[editedIndex]` after the player edited it.
 * `original` is the shot as it was before the edit, so a start the player did
 * not touch is not pushed back onto the previous shot.
 */
export function relinkAfterEdit(history: readonly ShotRecord[], editedIndex: number, original: ShotRecord, par?: number): RelinkResult {
  const next = [...history];
  const changed = new Set<number>();
  const edited = next[editedIndex];
  if (!edited) return { history: next, changed: [] };
  if (!sameSpot(startOf(edited), startOf(original))) relinkBackward(next, editedIndex, changed);
  if (edited.result !== 'hole') relinkForward(next, editedIndex, changed, original.result === 'other' && edited.result === 'other');
  retypeMoved(next, changed, par, (i) => history[i]);
  return { history: next, changed: [...changed].sort((a, b) => a - b) };
}

/**
 * Relink a hole after the row at `removedIndex` was deleted (`history` no
 * longer contains it): the shot that followed now starts where the shot
 * before it ended. Deleting the first shot leaves the new first shot as it is.
 * Deleting the stroke that went OB / was lost leaves its penalty row and the
 * replay where they are: they sit where that stroke was hit, which is where
 * the shot before it ended, and replaying them from an earlier shot's start
 * is not what removing the stroke means.
 *
 * A penalty row that lost the row above it is marked: whatever stands there now
 * was not written with it, so Undo lifts that penalty alone (`strokeAdded`).
 */
export function relinkAfterDelete(remaining: readonly ShotRecord[], removedIndex: number, par?: number): RelinkResult {
  const history = remaining.map((s, i) => (i === removedIndex && isPenaltyRow(s) ? { ...s, strokeAdded: false } : s));
  const next = [...history];
  const changed = new Set<number>();
  const after = next[removedIndex];
  if (after && isStrokeAndDistance(after)) return { history: next, changed: [] };
  const before = removedIndex - 1;
  if (before >= 0 && before < next.length - 1 && next[before]!.result !== 'hole') {
    relinkForward(next, before, changed);
  }
  retypeMoved(next, changed, par, (i) => history[i]);
  return { history: next, changed: [...changed].sort((a, b) => a - b) };
}

/**
 * Whether a forgotten shot can go in before this one. Not before a shot from the tee (nothing was played before it), and
 * not before a penalty row, which belongs to the stroke above it.
 */
export function canInsertBefore(shot: ShotRecord): boolean {
  return shot.shotNumber > 1 && !isPenaltyRow(shot) && shot.lieBefore !== 'tee';
}

/**
 * Put a forgotten shot in at `index` (RND-C13): every later shot's number goes up by one, and the shot that follows now
 * starts where the new one ended. The new shot starts where the one before it ended, so nothing before it moves.
 */
export function relinkAfterInsert(history: readonly ShotRecord[], index: number, inserted: ShotRecord, par?: number): RelinkResult {
  const next = [...history.slice(0, index), inserted, ...history.slice(index)].map((s, i) => ({ ...s, shotNumber: i + 1 }));
  const changed = new Set<number>();
  if (inserted.result !== 'hole') relinkForward(next, index, changed);
  retypeMoved(next, changed, par, (i) => history[i < index ? i : i - 1]);
  return { history: next, changed: [...changed].sort((a, b) => a - b) };
}
