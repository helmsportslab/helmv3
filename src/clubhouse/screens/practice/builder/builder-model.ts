import { formatWith } from '../../../lib/dates';
import { autoGrid, evenTurn, evenTurns, stationsLen, splitEvenly, type CourseBlock, type DrillRef, type PlanBlock, type PlanBodyV2, type PlanDraft, type PlanGroup, type StationsBlock, type PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';

/** The builder's edits as pure functions over the plan body: no React and no server, so they are tested on their own. Every result stays inside what the save checks. */
export type BuilderStep = 'blocks' | 'groups' | 'drills' | 'review';
export const STEPS: ReadonlyArray<{ value: BuilderStep; label: string }> = [
  { value: 'blocks', label: 'Blocks' },
  { value: 'groups', label: 'Groups' },
  { value: 'drills', label: 'Drills' },
  { value: 'review', label: 'Review' },
];

export const BLOCK_KINDS: ReadonlyArray<{ kind: PlanBlock['kind']; label: string; line: string }> = [
  { kind: 'team', label: 'Team', line: 'Everyone together: warm-up, talk, lift, film.' },
  { kind: 'stations', label: 'Stations', line: 'Groups rotate between stations.' },
  { kind: 'course', label: 'Course', line: 'Holes on the course.' },
  { kind: 'own', label: 'Own work', line: 'Each player works on their own list.' },
  { kind: 'break', label: 'Break', line: 'Travel, water, moving between places.' },
];
export const PLACES = ['Putting green', 'Short game area', 'Range', 'Bunker', 'Course', 'Indoor bay', 'Gym', 'Film room'];
const LETTERS = 'ABCDEF';

export const MAX_MIN = 360;

let seq = 0;
/** A block or station id, unique within a plan: the save refuses a repeat. */
export function newId(prefix = 'b'): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

/** Which of the plan's two layouts an edit reads and writes: the dry plan (`main`, the default) or the rain plan. */
export type LayoutKey = 'main' | 'rain';
export const blocksOf = (body: PlanBodyV2, key: LayoutKey = 'main'): PlanBlock[] => body.variants[key]?.blocks ?? [];
const withBlocks = (body: PlanBodyV2, blocks: PlanBlock[], key: LayoutKey = 'main'): PlanBodyV2 => ({ ...body, variants: { ...body.variants, [key]: { blocks } } });
export const totalOf = (body: PlanBodyV2, key: LayoutKey = 'main'): number => blocksOf(body, key).reduce((s, b) => s + b.len, 0);

/** What each kind of block is called when the coach adds it, before they name it: a word a player would understand, never "Team block". */
export const KIND_TITLE: Record<PlanBlock['kind'], string> = { team: 'Warm-up', stations: 'Stations', course: 'On the course', own: 'Own work', break: 'Break' };

/**
 * A new block's starting values (owner, 1 Dec 2026: "sensible defaults"). Only the first Team block is a Warm-up; a later one starts unnamed,
 * because "Team block" told a player nothing and the coach has to say which it is (a talk, a lift, film). Its place is the plan's, and its
 * length is the kind's usual one, cut to what is left of the practice when that is shorter (never under 5). A Course block names its holes.
 */
export function makeBlock(kind: PlanBlock['kind'], body: PlanBodyV2, id: string = newId(), openMin: number | null = null, key: LayoutKey = 'main'): PlanBlock {
  const fit = (usual: number) => (openMin != null && openMin >= 5 && openMin < usual ? Math.floor(openMin / 5) * 5 : usual);
  const place = body.place.slice(0, 40);
  const base = { id, coach: null, note: '' };
  const first = blocksOf(body, key).length === 0;
  if (kind === 'team') return { ...base, kind, len: fit(first ? 15 : 20), title: first ? KIND_TITLE.team : '', place, drill: null };
  if (kind === 'break') return { ...base, kind, len: fit(10), title: KIND_TITLE.break, place: '' };
  if (kind === 'own') return { ...base, kind, len: fit(30), title: KIND_TITLE.own, place, lines: {} };
  if (kind === 'course') return { ...base, kind, len: fit(60), title: 'Holes 1 to 6', holeFrom: 1, holeTo: 6, format: 'stroke', pairings: [], qualifierId: null };
  // A station for every group, so none is left out of the rotation, and shorter turns so more than three still fit about an hour (PRAC-C36).
  const count = Math.max(3, Math.min(8, body.groups.length));
  const stations = PLACES.slice(0, count).map((p) => ({ id: newId('s'), place: p, coach: null, drill: null, note: '' }));
  const block: StationsBlock = { ...base, kind, len: 0, title: KIND_TITLE.stations, stations, groupIds: body.groups.map((g) => g.id).slice(0, stations.length), turnMin: Math.max(10, Math.floor(60 / count / 5) * 5), moveMin: 0, turns: stations.length, grid: null };
  return { ...block, len: stationsLen(block) };
}

/** A Course block's name follows its holes until the coach writes their own. */
export const holesTitle = (b: CourseBlock) => `Holes ${b.holeFrom} to ${b.holeTo}`;

/** A plan with nothing in it yet, or N-00's Blank when there's no helper to fill it: one Warm-up at the practice's place. */
export function emptyBody(place: string, roster: readonly string[], withWarmup: boolean): PlanBodyV2 {
  const body: PlanBodyV2 = { v: 2, focus: '', notes: '', place: place.slice(0, 80), arrivalBufferMin: 15, bring: [], players: roster.slice(0, 60), groups: [], variants: { main: { blocks: [] }, rain: null } };
  if (!withWarmup) return body;
  return withBlocks(body, [{ id: newId(), kind: 'team', title: 'Warm-up', len: 15, coach: null, note: '', place: place.slice(0, 40), drill: null }]);
}

/**
 * A source (a past plan, a template, a starter) put on today's roster (RULES R6): the plan starts with the active roster, and a player who
 * has left is dropped from every group, every own-work line and every pairing. Blocks, stations and their drill references are kept as
 * they are, archived drills included (R8: the builder flags those, nothing drops them). The rain variant stays behind.
 */
export function onRoster(source: PlanBodyV2, roster: readonly string[]): PlanBodyV2 {
  const active = new Set(roster);
  const groups = source.groups.map((g) => ({ ...g, players: g.players.filter((p) => active.has(p)) }));
  const blocks = blocksOf(source).map((b): PlanBlock => {
    if (b.kind === 'own') return { ...b, lines: Object.fromEntries(Object.entries(b.lines).filter(([p]) => active.has(p))) };
    // Turns that ran long belong to the day they ran on (PRAC-C19).
    if (b.kind === 'stations') return evenTurns(b);
    if (b.kind === 'course') return { ...b, pairings: b.pairings.map((pr) => ({ ...pr, players: pr.players.filter((p) => active.has(p)) })).filter((pr) => pr.players.length > 0) };
    return b;
  });
  return { ...source, players: roster.slice(0, 60), groups, variants: { main: { blocks }, rain: null } };
}

/**
 * Copying a past practice (N-00 4.3): blocks, stations, drills, groups and the own-work lines of players still on the team, on today's
 * roster (R6). Pairings stay behind: tee times belong to the day they were set for.
 */
export function copyBody(source: PlanBodyV2, roster: readonly string[]): PlanBodyV2 {
  const body = onRoster(source, roster);
  return { ...body, variants: { main: { blocks: blocksOf(body).map((b): PlanBlock => (b.kind === 'course' ? { ...b, pairings: [] } : b)) }, rain: null } };
}

/** A saved group from the library (Groups), as New plan reads it. */
export interface SavedGroup {
  id: string;
  name: string;
  playerIds: string[];
}

/**
 * Groups that cover the stations (RULES R7), filled when a plan is made. Nothing changes for a plan with no groups and no Stations block.
 * When the plan's groups hold nobody (a template or starter), or a group came out empty after the roster changed, they are filled again:
 *   from the team's saved groups, when there are two or more and they share no player (they are then the team's default split), in their
 *   saved order, with anyone in none of them dealt to the smallest group;
 *   else the roster dealt evenly into the source's number of groups, in the roster's order (the loader's, by last name).
 * When the groups still hold players, anyone in no group joins the smallest one. Every Stations block then rotates every group it can.
 */
export function fillGroups(body: PlanBodyV2, saved: readonly SavedGroup[] = []): PlanBodyV2 {
  const stationsBlocks = blocksOf(body).filter((b): b is StationsBlock => b.kind === 'stations');
  if (body.groups.length === 0 && stationsBlocks.length === 0) return body;
  const players = body.players;
  const widest = mostStations(body);
  const stale = body.groups.length === 0 || body.groups.some((g) => g.players.length === 0) || (widest > 0 && body.groups.length > widest);
  let groups: PlanGroup[];
  if (stale) {
    const split = savedSplit(body, saved);
    if (split) {
      groups = split;
    } else {
      const n = Math.min(6, Math.max(2, widest || body.groups.length));
      groups = splitEvenly(players, n).map((p, i) => ({ id: body.groups[i]?.id ?? `g${i + 1}`, name: body.groups[i]?.name ?? letterOf(i), players: p, savedGroupId: null }));
    }
  } else {
    groups = body.groups.map((g) => ({ ...g, players: [...g.players] }));
  }
  const placed = new Set(groups.flatMap((g) => g.players));
  for (const p of players) {
    if (placed.has(p)) continue;
    const smallest = groups.reduce((a, g) => (g.players.length < a.players.length ? g : a), groups[0]!);
    smallest.players.push(p);
    placed.add(p);
  }
  return syncStations({ ...body, groups });
}

// A rotation has one turn per station, so it can rotate at most as many groups as it has stations.
const mostStations = (body: PlanBodyV2) => Math.max(0, ...blocksOf(body).map((b) => (b.kind === 'stations' ? b.stations.length : 0)));

/** The team's saved groups as this plan's split: their players who are in the practice. Null when they can't be one (fewer than two, more than the stations rotate, or a player in two). */
export function savedSplit(body: PlanBodyV2, saved: readonly SavedGroup[]): PlanGroup[] | null {
  const playing = new Set(body.players);
  const mapped = saved.map((s) => ({ ...s, playerIds: s.playerIds.filter((p) => playing.has(p)) })).filter((s) => s.playerIds.length > 0);
  const all = mapped.flatMap((s) => s.playerIds);
  if (mapped.length < 2 || mapped.length > Math.min(6, mostStations(body) || 6) || new Set(all).size !== all.length) return null;
  return mapped.map((s, i) => ({ id: `g${i + 1}`, name: letterOf(i), players: [...s.playerIds], savedGroupId: s.id }));
}

/** "Use saved groups" (PRAC-C40): the split a new plan gets from them, on a plan that already has groups. Nothing changes when they can't be one. */
export function applySavedGroups(body: PlanBodyV2, saved: readonly SavedGroup[]): PlanBodyV2 {
  const groups = savedSplit(body, saved);
  return groups ? fillGroups({ ...body, groups }, saved) : body;
}

export const addBlock = (body: PlanBodyV2, block: PlanBlock, at?: number, key: LayoutKey = 'main'): PlanBodyV2 => {
  const blocks = [...blocksOf(body, key)];
  blocks.splice(at ?? blocks.length, 0, block);
  return withBlocks(body, blocks, key);
};
export const removeBlock = (body: PlanBodyV2, id: string, key: LayoutKey = 'main'): PlanBodyV2 => withBlocks(body, blocksOf(body, key).filter((b) => b.id !== id), key);
export const patchBlock = (body: PlanBodyV2, id: string, next: (b: PlanBlock) => PlanBlock, key: LayoutKey = 'main'): PlanBodyV2 => withBlocks(body, blocksOf(body, key).map((b) => (b.id === id ? next(b) : b)), key);

export function moveBlock(body: PlanBodyV2, id: string, by: -1 | 1, key: LayoutKey = 'main'): PlanBodyV2 {
  const at = blocksOf(body, key).findIndex((b) => b.id === id);
  return moveBlockTo(body, id, at + by, key);
}
/** A block to another place in the order (a drag, or a step of one); a place outside the list changes nothing. */
export function moveBlockTo(body: PlanBodyV2, id: string, to: number, key: LayoutKey = 'main'): PlanBodyV2 {
  const blocks = [...blocksOf(body, key)];
  const at = blocks.findIndex((b) => b.id === id);
  if (at < 0 || to < 0 || to >= blocks.length || to === at) return body;
  const [b] = blocks.splice(at, 1);
  blocks.splice(to, 0, b!);
  return withBlocks(body, blocks, key);
}

/** Length in 5s, 5 to 360. A Stations block's length is its turns, so the step changes its turn minutes instead (N-00 4.5). */
export function stepLength(b: PlanBlock, by: -5 | 5): PlanBlock {
  if (b.kind === 'stations') {
    const turnMin = Math.min(60, Math.max(5, b.turnMin + by));
    const next = { ...evenTurns(b), turnMin };
    return { ...next, len: stationsLen(next) };
  }
  return { ...b, len: Math.min(MAX_MIN, Math.max(5, b.len + by)) };
}

/**
 * A Stations block's length, set by the coach (RD-001 call sheet: the Length chips). The length decides the turns: as many turns of the block's
 * turn minutes (and its move between them) as fit in it, at least one. The length is then exactly those turns, so it always matches them
 * (CH-17109) and a length the turns can't fill comes back shorter; `turnsGap` says so. A coach's own grid stays while the turns don't change.
 */
export function setStationsLen(b: StationsBlock, len: number): StationsBlock {
  const turns = Math.max(1, Math.floor((Math.max(5, len) + b.moveMin) / (b.turnMin + b.moveMin)));
  const next: StationsBlock = { ...evenTurns(b), turns, grid: turns === b.turns ? b.grid : null };
  return { ...next, len: stationsLen(next) };
}

/** A new turn length keeps the block's length: the turns that fit in it follow (3 turns of 20 min fill the hour; 30 min turns make it 2). */
export const setTurnMin = (b: StationsBlock, turnMin: number): StationsBlock => setStationsLen({ ...b, turnMin: Math.max(5, turnMin) }, b.len);

/** "3 turns fill the hour", "2 turns fill 45 min": what the length holds, at the right of Turns. */
export function turnsWords(b: Pick<StationsBlock, 'turns' | 'len'>): string {
  const what = b.len === 60 ? 'the hour' : fmtMinutes(b.len);
  return `${b.turns} ${b.turns === 1 ? 'turn fills' : 'turns fill'} ${what}`;
}

/** A length the coach picked that the turns can't fill: "20 min turns don't fill 45 min. 2 turns make 40 min." Null when it fits. */
export function turnsGap(b: Pick<StationsBlock, 'turns' | 'turnMin' | 'len'>, asked: number | null): string | null {
  if (asked === null || asked === b.len) return null;
  return `${fmtMinutes(b.turnMin)} turns don’t fill ${fmtMinutes(asked)}. ${b.turns} ${b.turns === 1 ? 'turn makes' : 'turns make'} ${fmtMinutes(b.len)}.`;
}

export function setStationCount(b: StationsBlock, n: number, body: PlanBodyV2): StationsBlock {
  const count = Math.min(8, Math.max(1, n));
  const stations = [...b.stations];
  while (stations.length < count) stations.push({ id: newId('s'), place: PLACES[stations.length % PLACES.length] ?? 'Range', coach: null, drill: null, note: '' });
  stations.length = count;
  const next: StationsBlock = { ...evenTurns(b), stations, turns: count, groupIds: body.groups.map((g) => g.id).slice(0, count), grid: null };
  return { ...next, len: stationsLen(next) };
}

/**
 * A station to another place in the rotation's list (the inspector's drag). Each group keeps the station it is at in every turn: a grid the
 * coach set moves its columns with the stations; the automatic grid (null) is drawn again from the new order. Outside the list: no change.
 */
export function moveStationTo(b: StationsBlock, id: string, to: number): StationsBlock {
  const at = b.stations.findIndex((s) => s.id === id);
  if (at < 0 || to < 0 || to >= b.stations.length || to === at) return b;
  const order = b.stations.map((_, i) => i);
  order.splice(to, 0, order.splice(at, 1)[0]!);
  const grid = b.grid ? b.grid.map((row) => order.map((i) => row[i] ?? '')) : null;
  return { ...b, stations: order.map((i) => b.stations[i]!), grid };
}

export function setHoles(b: CourseBlock, from: number, to: number): CourseBlock {
  return { ...b, holeFrom: Math.min(18, Math.max(1, from)), holeTo: Math.min(18, Math.max(1, to)) };
}

/** Which stations rotate who follows the plan's groups, and a coach's grid gives way to the automatic one when they change. */
export function syncStations(body: PlanBodyV2): PlanBodyV2 {
  const ids = body.groups.map((g) => g.id);
  const sync = (blocks: PlanBlock[]) => blocks.map((b) => (b.kind === 'stations' ? { ...b, groupIds: ids.slice(0, b.stations.length), grid: null } : b));
  const next = withBlocks(body, sync(blocksOf(body)));
  // Groups belong to the plan, so the rain plan's rotations follow them too.
  return body.variants.rain ? withBlocks(next, sync(blocksOf(body, 'rain')), 'rain') : next;
}

const letterOf = (i: number) => LETTERS[i] ?? String(i + 1);
const nextGroupId = (body: PlanBodyV2) => {
  let n = body.groups.length + 1;
  while (body.groups.some((g) => g.id === `g${n}`)) n += 1;
  return `g${n}`;
};

/** Deal the plan's players into `n` groups, A onward. */
export function splitGroups(body: PlanBodyV2, n: number): PlanBodyV2 {
  const count = Math.min(6, Math.max(2, n));
  const dealt = splitEvenly(body.players, count);
  const groups: PlanGroup[] = dealt.map((players, i) => ({ id: `g${i + 1}`, name: letterOf(i), players, savedGroupId: null }));
  return syncStations({ ...body, groups });
}
export function addGroup(body: PlanBodyV2): PlanBodyV2 {
  if (body.groups.length >= 6) return body;
  return syncStations({ ...body, groups: [...body.groups, { id: nextGroupId(body), name: letterOf(body.groups.length), players: [], savedGroupId: null }] });
}
export function removeGroup(body: PlanBodyV2, id: string): PlanBodyV2 {
  const groups = body.groups.filter((g) => g.id !== id).map((g, i) => ({ ...g, name: letterOf(i) }));
  return syncStations({ ...body, groups });
}
/**
 * Undo for `removeGroup` (owner, 2 Dec 2026): the group goes back at its place with its id, name and players, and
 * those players leave whatever group they were moved to meanwhile. `before` is the groups as they were just before the
 * remove. When nothing else changed since, every group gets its old name back; otherwise they are lettered again in
 * order, so two Undos out of turn never leave a gap or a repeat. A player taken out of the practice since stays out,
 * and with six groups already there is no room, so nothing changes. A coach's own stations grid is not brought back.
 */
export function restoreGroup(body: PlanBodyV2, before: PlanGroup[], id: string): PlanBodyV2 {
  const at = before.findIndex((g) => g.id === id);
  const gone = before[at];
  if (!gone || body.groups.length >= 6) return body;
  const players = gone.players.filter((p) => body.players.includes(p));
  const back: PlanGroup = { ...gone, id: body.groups.some((g) => g.id === id) ? nextGroupId(body) : id, players };
  const others = body.groups.map((g) => ({ ...g, players: g.players.filter((p) => !players.includes(p)) }));
  const groups = [...others.slice(0, at), back, ...others.slice(at)];
  const untouched = before.filter((g) => g.id !== id).map((g) => g.id).join() === body.groups.map((g) => g.id).join();
  return syncStations({ ...body, groups: untouched ? groups.map((g, i) => ({ ...g, name: before[i]!.name })) : groups.map((g, i) => ({ ...g, name: letterOf(i) })) });
}
/** Undo for "Use saved groups": the groups as they were, without anyone taken out of the practice since. */
export const restoreGroups = (body: PlanBodyV2, before: PlanGroup[]): PlanBodyV2 => syncStations({ ...body, groups: before.map((g) => ({ ...g, players: g.players.filter((p) => body.players.includes(p)) })) });
/** One player, to one group or to none. `out` also takes them out of this practice. */
export function movePlayer(body: PlanBodyV2, player: string, to: string | null, out = false): PlanBodyV2 {
  const groups = body.groups.map((g) => ({ ...g, players: g.id === to ? [...g.players.filter((p) => p !== player), player] : g.players.filter((p) => p !== player) }));
  const players = out ? body.players.filter((p) => p !== player) : body.players.includes(player) ? body.players : [...body.players, player];
  return { ...body, players, groups };
}

export interface DrillSlot {
  id: string;
  blockId: string;
  head: string;
  sub: string;
  drill: DrillRef | null;
  /** The minutes this slot has, for "Drill runs 25 min; turn is 20" (CH-13180). */
  minutes: number;
}
export function drillSlots(body: PlanBodyV2, key: LayoutKey = 'main'): DrillSlot[] {
  return blocksOf(body, key).flatMap((b): DrillSlot[] => {
    if (b.kind === 'team') return [{ id: b.id, blockId: b.id, head: b.title, sub: b.place || 'Everyone', drill: b.drill, minutes: b.len }];
    if (b.kind === 'stations') return b.stations.map((s, i) => ({ id: s.id, blockId: b.id, head: `${b.title} · station ${i + 1}`, sub: s.place, drill: s.drill, minutes: b.turnMin }));
    return [];
  });
}
export function setSlotDrill(body: PlanBodyV2, slotId: string, drill: DrillRef | null, key: LayoutKey = 'main'): PlanBodyV2 {
  return withBlocks(body, blocksOf(body, key).map((b) => {
    if (b.kind === 'team' && b.id === slotId) return { ...b, drill };
    if (b.kind === 'stations' && b.stations.some((s) => s.id === slotId)) return { ...b, stations: b.stations.map((s) => (s.id === slotId ? { ...s, drill } : s)) };
    return b;
  }), key);
}
export const refOf = (ref: string): DrillRef | null => {
  const [src, id] = ref.split(':');
  return (src === 'team' || src === 'lib') && id ? { src, id } : null;
};
export const keyOfDrill = (d: DrillRef | null | undefined) => (d ? `${d.src}:${d.id}` : '');

/** What kind of work a stretch of the day is: its drill's kind, or plain where no drill says. */
export type DayKind = 'skill' | 'random' | 'pressure' | 'plain';
/**
 * A block on the day's strip, wherever the strip is drawn (the builder, Up next on Practice): as wide as its minutes and in its drill's kind.
 * A rotation's time is shared between its stations, so three stations in an hour are three 20 minute stretches.
 */
export function blockDaySegs(b: PlanBlock, kindOf: (d: DrillRef | null | undefined) => DayKind): Array<{ id: string; min: number; tone: DayKind }> {
  if (b.kind === 'team') return [{ id: b.id, min: b.len, tone: kindOf(b.drill) }];
  if (b.kind === 'stations' && b.stations.length > 0) return b.stations.map((st) => ({ id: `${b.id}:${st.id}`, min: b.len / b.stations.length, tone: kindOf(st.drill) }));
  return [{ id: b.id, min: b.len, tone: 'plain' }];
}

/** "45 min", "3 h", "2 h 45", "1 h 05". */
export function fmtMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`) : `${m} min`;
}

/* New plan › Ask CoachHelm: what the coach picked in the sheet, said to the helper in its first message. */
export interface AskPicks {
  /** How long the plan should run, in minutes; null leaves it to the calendar's window. */
  minutes: number | null;
  /** What to work on, in the coach's words ("Putting"); none leaves it to the team's numbers. */
  areas: string[];
}
/** The lengths "How long" offers: the calendar's window and the two half-hours under it, or three usual lengths when the practice has no end. */
export function lengthChoices(window: number | null | undefined): number[] {
  if (!window || window < 60) return [60, 90, 120];
  const top = Math.min(MAX_MIN, Math.floor(window / 5) * 5);
  return [top - 60, top - 30, top].filter((m) => m >= 30);
}
const listWords = (items: readonly string[]) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
/** The picks as one plain line for the helper; empty when nothing was picked, so it goes by its best guesses. */
export function askWords(picks: AskPicks | null): string {
  if (!picks) return '';
  const areas = picks.areas.map((a) => a.trim()).filter(Boolean).slice(0, 8);
  return [picks.minutes ? `Make it ${fmtMinutes(picks.minutes)} long` : '', areas.length ? `Work on ${listWords(areas.map((a) => a.toLowerCase()))}` : ''].filter(Boolean).join('. ');
}
const askKey = (planId: string) => `ch-prc-ask:${planId}`;
/** The sheet leaves the picks for the builder it opens; the builder takes them once. A browser that refuses storage just asks with best guesses. */
export function leaveAskPicks(planId: string, picks: AskPicks): void {
  try {
    window.sessionStorage.setItem(askKey(planId), JSON.stringify(picks));
  } catch {
    /* nothing to keep them in */
  }
}
export function takeAskPicks(planId: string): AskPicks | null {
  try {
    const raw = window.sessionStorage.getItem(askKey(planId));
    if (!raw) return null;
    window.sessionStorage.removeItem(askKey(planId));
    const v = JSON.parse(raw) as Partial<AskPicks>;
    const minutes = typeof v.minutes === 'number' && v.minutes >= 5 && v.minutes <= MAX_MIN ? v.minutes : null;
    const areas = Array.isArray(v.areas) ? v.areas.filter((a): a is string => typeof a === 'string').map((a) => a.slice(0, 40)) : [];
    return { minutes, areas };
  } catch {
    // No storage, or picks that don't parse: the builder asks with its best guesses.
    return null;
  }
}

/** The ribbon's words (S-PRC.bld-ribbon): "2 h 45 of 3 h" and "15 min left", "On time" or "15 min over"; nothing planned yet is "3 h open" (RD-001 Fit wording). */
export function ribbon(total: number, window: number | null): { used: string; rest: string; over: boolean } {
  if (window == null) return { used: fmtMinutes(total), rest: '', over: false };
  const used = total === 0 ? `0 of ${fmtMinutes(window)}` : `${fmtMinutes(total)} of ${fmtMinutes(window)}`;
  if (total > window) return { used, rest: `${fmtMinutes(total - window)} over`, over: true };
  if (total === window) return { used, rest: 'On time', over: false };
  return { used, rest: total === 0 ? `${fmtMinutes(window)} open` : `${fmtMinutes(window - total)} left`, over: false };
}

/** The clock at each block, from the practice's start. Times are never stored: reordering moves them. */
export function clockFor(start: string, zone: string, minutes: number): string {
  return formatWith(new Date(Date.parse(start) + minutes * 60_000), { hour: 'numeric', minute: '2-digit', timeZone: zone }).replace(/\s?[AP]M$/, '');
}

export function blockSub(b: PlanBlock): string {
  if (b.kind === 'stations') return `${b.stations.length} stations · ${b.groupIds.length} groups · ${evenTurn(b) === null ? b.turns : fmtMinutes(evenTurn(b)!)} turns`;
  if (b.kind === 'course') return `Holes ${b.holeFrom} to ${b.holeTo}`;
  if (b.kind === 'own') return b.place || 'Each player’s own list';
  return b.place || (b.kind === 'team' ? 'Everyone' : '');
}

/* Suggestions: a draft from CoachHelm, held beside the plan. Nothing joins it until kept, and a suggestion never overwrites a block the coach made. */
export interface Ghost {
  id: string;
  block: PlanBlock;
  why: PlanWhy | null;
}

/** A draft's blocks as suggestions, each with an id of its own so keeping one can't collide with a block already in the plan. */
export function ghostsFrom(draft: PlanDraft): Ghost[] {
  return blocksOf(draft.body).map((block) => ({ id: `g-${block.id}`, block: { ...block, id: `g-${block.id}` }, why: draft.why[block.id] ?? null }));
}

/** Keeping a suggestion: the block joins the plan's end, with the draft's groups if the plan has none yet, and its Why travels beside the body. */
export function keepGhost(body: PlanBodyV2, why: Record<string, PlanWhy>, ghost: Ghost, draftBody: PlanBodyV2): { body: PlanBodyV2; why: Record<string, PlanWhy> } {
  const withGroups = body.groups.length === 0 && draftBody.groups.length > 0 && ghost.block.kind === 'stations' ? { ...body, groups: draftBody.groups, players: [...new Set([...body.players, ...draftBody.players])] } : body;
  const known = new Set(withGroups.groups.map((g) => g.id));
  const block: PlanBlock = ghost.block.kind === 'stations' ? (() => {
    const b = ghost.block as StationsBlock;
    const groupIds = b.groupIds.filter((g) => known.has(g));
    return { ...b, groupIds, grid: autoGrid({ stations: b.stations, groupIds, turns: b.turns }) };
  })() : ghost.block;
  return { body: addBlock(withGroups, block), why: ghost.why ? { ...why, [block.id]: ghost.why } : why };
}
