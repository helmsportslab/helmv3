/** The plan body (N-00 §8.1) and its pure functions. No React and no database, so both the chat tools and the screens import it. */
import { groupLabel } from '@/lib/golf/group-label';
export type PlanArea = 'putting' | 'short_game' | 'bunker' | 'approach' | 'tee' | 'course' | 'fitness' | 'mental';
export type DrillKind = 'skill' | 'random' | 'pressure';
export type BlockKind = 'team' | 'stations' | 'course' | 'own' | 'break';
export interface DrillRef {
  src: 'team' | 'lib';
  id: string;
}
interface BlockBase {
  id: string;
  title: string;
  len: number;
  coach: string | null;
  note: string;
}
export interface TeamBlock extends BlockBase {
  kind: 'team';
  place: string;
  drill: DrillRef | null;
}
export interface BreakBlock extends BlockBase {
  kind: 'break';
  place: string;
}
export interface PlanStation {
  id: string;
  place: string;
  coach: string | null;
  drill: DrillRef | null;
  note: string;
}
export interface StationsBlock extends BlockBase {
  kind: 'stations';
  stations: PlanStation[];
  groupIds: string[];
  turnMin: number;
  /**
   * Each turn's own minutes, only once Running late has moved a rotation already under way (PRAC-C19). `turnMin` stays the length the coach
   * set. Read it through `turnLens`: a list that doesn't match `turns` is ignored, and the builder drops it when the turns are set again.
   */
  turnMins?: number[];
  moveMin: number;
  turns: number;
  grid: string[][] | null;
}
export interface CourseBlock extends BlockBase {
  kind: 'course';
  holeFrom: number;
  holeTo: number;
  format: 'stroke' | 'scramble' | 'best_ball' | 'worst_ball' | 'match';
  pairings: Array<{ teeMin: number; players: string[] }>;
  qualifierId: string | null;
}
export interface OwnBlock extends BlockBase {
  kind: 'own';
  place: string;
  lines: Record<string, string>;
}
export type PlanBlock = TeamBlock | BreakBlock | StationsBlock | CourseBlock | OwnBlock;
export interface PlanLayout {
  blocks: PlanBlock[];
}
export interface PlanGroup {
  id: string;
  name: string;
  players: string[];
  savedGroupId: string | null;
}
export interface PlanBodyV2 {
  v: 2;
  focus: string;
  notes: string;
  place: string;
  arrivalBufferMin: 0 | 5 | 10 | 15 | 20 | 25 | 30;
  bring: Array<{ item: string; qty: number }>;
  players: string[];
  groups: PlanGroup[];
  variants: { main: PlanLayout; rain: PlanLayout | null };
}

/** Why lines: beside the body, never in it, so a player copy can't carry them (Wiring gap 4). */
export interface PlanWhy {
  aim: string;
  because: string | null;
  sources: Array<{ ref: string; label: string }>;
  lean: boolean;
  routine: boolean;
  /**
   * CoachHelm's own reasoning for this block ("Runs to 2:30 so Ava and Jade, in class until 2:15, make every turn"), coach only. The
   * helper never writes it into the block's `note`, which players read (audit 1 Dec 2026, P0). Absent on blocks the helper didn't make.
   */
  note?: string;
}
export interface PlanDraft {
  body: PlanBodyV2;
  why: Record<string, PlanWhy>;
  version: number;
}

type TurnParts = Pick<StationsBlock, 'turns' | 'turnMin' | 'turnMins' | 'moveMin'>;

/** Every turn's minutes, in order: all `turnMin`, unless Running late gave them their own. */
export function turnLens(b: Omit<TurnParts, 'moveMin'>): number[] {
  const own = b.turnMins;
  if (Array.isArray(own) && own.length === b.turns && own.every((m) => Number.isInteger(m) && m > 0)) return own;
  return Array.from({ length: b.turns }, () => b.turnMin);
}
/** Minutes from the block's start to turn `t`, moves between turns included. */
export const turnStart = (b: TurnParts, t: number): number => turnLens(b).slice(0, t).reduce((n, m) => n + m, 0) + t * b.moveMin;
/** The one length every turn has, or null when they differ: nothing may then say "20 min turns". */
export function evenTurn(b: Omit<TurnParts, 'moveMin'>): number | null {
  const lens = turnLens(b);
  return lens.every((m) => m === lens[0]) ? (lens[0] ?? b.turnMin) : null;
}
/** The block with its turns back to one length: what every edit of its turns starts from. */
export function evenTurns(b: StationsBlock): StationsBlock {
  if (!b.turnMins) return b;
  const { turnMins: _own, ...rest } = b;
  return { ...rest, len: stationsLen(rest) };
}

export const stationsLen = (b: TurnParts): number => turnStart(b, b.turns) - b.moveMin;

/** A layout whose blocks carry the keys the app reads: a Stations block saved without `grid` is on its automatic one (null), and an Own work block without `lines` has none. */
function withGrids(layout: PlanLayout): PlanLayout {
  const bare = (x: PlanBlock) => (x.kind === 'stations' && (x as Partial<StationsBlock>).grid === undefined) || (x.kind === 'own' && !(x as { lines?: unknown }).lines);
  if (!layout.blocks.some(bare)) return layout;
  return { ...layout, blocks: layout.blocks.map((x): PlanBlock => (!bare(x) ? x : x.kind === 'stations' ? { ...x, grid: null } : ({ ...x, lines: {} } as PlanBlock))) };
}

export function parsePlanBody(json: unknown): PlanBodyV2 | null {
  if (!json || typeof json !== 'object') return null;
  const b = json as Partial<PlanBodyV2>;
  if (b.v !== 2 || !b.variants || !Array.isArray(b.variants.main?.blocks)) return null;
  const rain = b.variants.rain ?? null;
  return { v: 2, focus: b.focus ?? '', notes: b.notes ?? '', place: b.place ?? '', arrivalBufferMin: b.arrivalBufferMin ?? 15, bring: b.bring ?? [], players: b.players ?? [], groups: b.groups ?? [], variants: { main: withGrids(b.variants.main), rain: rain && Array.isArray(rain.blocks) ? withGrids(rain) : rain } };
}

/**
 * The body golf_practice_plan_save is sent: a Stations block on its automatic grid (`grid: null`) goes without the key. The
 * save's group check walks `lax $.blocks[*].grid[*][*]`, which turns a null grid into one null "cell" naming no group, so every
 * automatic-grid Stations block was refused as practice_plan_block_group (coach audit 13 Nov); a missing grid yields no cells
 * and is allowed. parsePlanBody reads a missing grid back as null. Everything else is passed through untouched.
 */
export function toSaveBody(body: PlanBodyV2): unknown {
  const strip = (layout: PlanLayout): PlanLayout =>
    layout.blocks.some((x) => x.kind === 'stations' && x.grid === null)
      ? { ...layout, blocks: layout.blocks.map((x) => (x.kind === 'stations' && x.grid === null ? (({ grid: _auto, ...rest }) => rest)(x) : x) as PlanBlock) }
      : layout;
  return { ...body, variants: { main: strip(body.variants.main), rain: body.variants.rain ? strip(body.variants.rain) : null } };
}

/**
 * A frozen version's body. `golf_practice_plan_public_body` (migration 010600) writes it flat: the active layout's blocks at
 * the top level, no `variants`, and every Own work block's `lines` removed (they live in `golf_practice_plan_lines`). The result
 * reads as a draft does, with the published layout as `main`. Lines always come back empty, whatever the row holds: a reader
 * adds the one player's own with `withOwnLines`, so nobody else's can pass through.
 */
export function parseVersionBody(json: unknown): PlanBodyV2 | null {
  if (!json || typeof json !== 'object') return null;
  const flat = json as Partial<PlanBodyV2> & { blocks?: unknown };
  if (flat.v !== 2) return null;
  const blocks = Array.isArray(flat.blocks) ? (flat.blocks as PlanBlock[]) : flat.variants?.main?.blocks;
  if (!Array.isArray(blocks)) return null;
  const clean = blocks.map((b): PlanBlock => (b.kind === 'own' ? { ...b, lines: {} } : b));
  return parsePlanBody({ v: 2, focus: flat.focus, notes: flat.notes, place: flat.place, arrivalBufferMin: flat.arrivalBufferMin, bring: flat.bring, players: flat.players, groups: flat.groups, variants: { main: { blocks: clean }, rain: null } });
}

/** One player's Own work lines, from `golf_practice_plan_lines`, back on a parsed version body. */
export function withOwnLines(body: PlanBodyV2, playerId: string, rows: ReadonlyArray<{ block_id: string; line: string }>): PlanBodyV2 {
  const lineOf = new Map(rows.map((r) => [r.block_id, r.line]));
  const blocks = body.variants.main.blocks.map((b): PlanBlock => {
    const line = b.kind === 'own' ? lineOf.get(b.id) : undefined;
    return b.kind === 'own' && line ? { ...b, lines: { [playerId]: line } } : b;
  });
  return { ...body, variants: { ...body.variants, main: { blocks } } };
}

/**
 * A draft saved before the helper's reasoning moved to `why` (audit 1 Dec 2026, P0) has it in a routine block's `note`, where a
 * player's copy reads it. Moved here on load: the coach's copy still draws it as the Why, and the next save leaves the body without
 * it. A block whose `why` already carries a note keeps its `note`: that one is the coach's own. `moved` counts the blocks changed.
 */
export function liftHelperNotes(body: PlanBodyV2, why: Record<string, PlanWhy>): { body: PlanBodyV2; why: Record<string, PlanWhy>; moved: number } {
  let moved = 0;
  const nextWhy = { ...why };
  const lift = (layout: PlanLayout): PlanLayout => ({
    blocks: layout.blocks.map((b): PlanBlock => {
      const w = nextWhy[b.id];
      if (!w?.routine || w.note !== undefined || !b.note.trim()) return b;
      moved += 1;
      nextWhy[b.id] = { ...w, note: b.note };
      return { ...b, note: '' };
    }),
  });
  const main = lift(body.variants.main);
  const rain = body.variants.rain ? lift(body.variants.rain) : null;
  if (!moved) return { body, why, moved };
  return { body: { ...body, variants: { main, rain } }, why: nextWhy, moved };
}

/**
 * The plan with only active team members on it (audit 1 Dec 2026, P1): the save refuses any `players` id that isn't an active
 * member (practice_plan_player_not_on_team), so one player leaving the team locked every save and publish. Drops them from the
 * plan's players, its groups, Course pairings and Own work lines. `dropped` is how many distinct players went.
 */
export function keepActivePlayers(body: PlanBodyV2, active: ReadonlySet<string>): { body: PlanBodyV2; dropped: number } {
  const gone = new Set([...body.players, ...body.groups.flatMap((g) => g.players)].filter((p) => !active.has(p)));
  if (!gone.size) return { body, dropped: 0 };
  const keep = (ids: string[]) => ids.filter((p) => !gone.has(p));
  const prune = (layout: PlanLayout): PlanLayout => ({
    blocks: layout.blocks.map((b): PlanBlock => {
      if (b.kind === 'course') return { ...b, pairings: b.pairings.map((p) => ({ ...p, players: keep(p.players) })).filter((p) => p.players.length > 0) };
      if (b.kind === 'own') return { ...b, lines: Object.fromEntries(Object.entries(b.lines).filter(([p]) => !gone.has(p))) };
      return b;
    }),
  });
  return {
    body: { ...body, players: keep(body.players), groups: body.groups.map((g) => ({ ...g, players: keep(g.players) })), variants: { main: prune(body.variants.main), rain: body.variants.rain ? prune(body.variants.rain) : null } },
    dropped: gone.size,
  };
}

/**
 * RULES R10: the practice's end that would hold the whole plan, rounded up to 5 minutes, for "Extend the practice to 5:10". null
 * when the plan ends in time, or the practice has no end.
 */
export function extendedEnd(body: PlanBodyV2, eventStart: Date, eventEnd: Date | null): Date | null {
  if (!eventEnd) return null;
  const at = eventStart.getTime() + totalMinutes(body.variants.main) * 60_000;
  if (at <= eventEnd.getTime()) return null;
  const step = 5 * 60_000;
  return new Date(Math.ceil(at / step) * step);
}

export interface OwnLineRow {
  block_id: string;
  player_id: string;
  line: string;
}

/** A frozen body with its Own work lines back on their blocks. They are stored apart (`golf_practice_plan_lines`), one row a player. */
export function fillOwnLines(live: PlanBodyV2, lines: readonly OwnLineRow[]): PlanBodyV2 {
  const byBlock = new Map<string, Record<string, string>>();
  // In the order the draft's jsonb keeps its keys, so an unchanged plan is equal as text too (the builder's Edited line).
  for (const l of [...lines].sort((a, b) => (a.player_id < b.player_id ? -1 : 1))) byBlock.set(l.block_id, { ...(byBlock.get(l.block_id) ?? {}), [l.player_id]: l.line });
  return { ...live, variants: { ...live.variants, main: { blocks: live.variants.main.blocks.map((b): PlanBlock => (b.kind === 'own' ? { ...b, lines: byBlock.get(b.id) ?? {} } : b)) } } };
}

/**
 * RULES R13, Discard edits: the draft set back to the live version. `live` is the version body as `parseVersionBody` reads it (Own
 * work lines empty), `lines` the version's lines for every player, put back on their blocks. The live layout goes where it was
 * published from (`activeVariant`); the other layout is the draft's, since a version holds only the one.
 */
export function restoreLiveBody(draft: PlanBodyV2, live: PlanBodyV2, lines: readonly OwnLineRow[], activeVariant: 'main' | 'rain' = 'main'): PlanBodyV2 {
  const layout = fillOwnLines(live, lines).variants.main;
  const variants = activeVariant === 'rain' ? { main: draft.variants.main, rain: layout } : { main: layout, rain: draft.variants.rain };
  return { ...live, variants };
}

/**
 * A draft as the plan runs now (PRAC-C12): with the rain plan on, its rain layout stands where every reader looks (`main`). For the
 * plan row's own body only. A version body holds the one layout it was published from, already in `main`.
 */
export function activeBody(body: PlanBodyV2, variant: string | null | undefined): PlanBodyV2 {
  return variant === 'rain' && body.variants.rain ? { ...body, variants: { main: body.variants.rain, rain: null } } : body;
}

/** An edit made on `activeBody` back in the draft, in the layout it came from: a change on a rain day never overwrites the dry plan. */
export function withActiveLayout(draft: PlanBodyV2, variant: string | null | undefined, edited: PlanBodyV2): PlanBodyV2 {
  if (variant !== 'rain' || !draft.variants.rain) return edited;
  return { ...edited, variants: { main: draft.variants.main, rain: edited.variants.main } };
}

/** The automatic rotation: [turn][station] = group id or ''. Each group moves one station a turn. */
export function autoGrid(b: Pick<StationsBlock, 'stations' | 'groupIds' | 'turns'>): string[][] {
  const n = b.stations.length;
  return Array.from({ length: b.turns }, (_, t) => {
    const row = Array.from({ length: n }, () => '');
    b.groupIds.forEach((g, i) => {
      if (n) row[(i + t) % n] = g;
    });
    return row;
  });
}
export const gridOf = (b: StationsBlock): string[][] => b.grid ?? autoGrid(b);

export interface PathStop {
  blockId: string;
  title: string;
  start: Date;
  end: Date;
  place: string;
  group: string | null;
  note: string;
  /** A Stations block's stop: the station the rotation puts the group at. Its place and note need not be unique, so this says which. */
  stationId?: string;
  /** PRAC-C47: a Stations block for a player in no group: there is no station to send them to, and their copy says so. */
  unassigned?: true;
}

/** What a player in no group reads where their station would be (PRAC-C47). */
export const NO_GROUP_STOP = 'You’re not in a group yet. Ask your coach.';

/** What a player left out of a course block's pairings reads, where their tee would be. */
export const NO_PAIRING = 'No pairing yet';
/** On a course block that has pairings, a player in none of them. A player's own copy keeps every pairing (the others empty), so this reads the same there. */
export const leftOutOfPairings = (b: PlanBlock | undefined, playerId: string): boolean => b?.kind === 'course' && b.pairings.length > 0 && !b.pairings.some((p) => p.players.includes(playerId));

/**
 * A player's stops: the only thing a player's copy is built from. `gaps` keeps a Stations block for a player in no group, as a stop
 * marked unassigned (PRAC-C47); the publish notices and Run, which name where someone starts, leave it out.
 */
export function pathFor(body: PlanBodyV2, playerId: string, eventStart: Date, layout: PlanLayout = body.variants.main, gaps = false): PathStop[] {
  const group = body.groups.find((g) => g.players.includes(playerId)) ?? null;
  const out: PathStop[] = [];
  let at = eventStart.getTime();
  for (const b of layout.blocks) {
    const start = at;
    const end = start + b.len * 60_000;
    at = end;
    const stop = (place: string, s = start, e = end, note = b.note): PathStop => ({ blockId: b.id, title: b.title, start: new Date(s), end: new Date(e), place, group: group?.name ?? null, note });
    if (b.kind === 'team' || b.kind === 'break') out.push(stop(b.place || body.place));
    else if (b.kind === 'own') out.push(stop(b.place || body.place, start, end, b.lines[playerId] ?? ''));
    else if (b.kind === 'course') {
      // PRAC-C21: a player no pairing names still goes to the holes with the team. Before, the block vanished from their practice.
      out.push(stop(`Holes ${b.holeFrom} to ${b.holeTo}`, start, end, leftOutOfPairings(b, playerId) ? [NO_PAIRING, b.note].filter(Boolean).join(' · ') : b.note));
    } else if (group) {
      gridOf(b).forEach((row, t) => {
        const i = row.indexOf(group.id);
        const station = i >= 0 ? b.stations[i] : undefined;
        if (!station) return;
        const s = start + turnStart(b, t) * 60_000;
        out.push({ ...stop(station.place, s, s + (turnLens(b)[t] ?? b.turnMin) * 60_000, station.note), stationId: station.id });
      });
    } else if (gaps) out.push({ ...stop(NO_GROUP_STOP), unassigned: true });
  }
  return out;
}

export function splitEvenly(players: readonly string[], n: number): string[][] {
  const out: string[][] = Array.from({ length: Math.max(1, n) }, () => []);
  players.forEach((p, i) => out[i % out.length]!.push(p));
  return out;
}

export const totalMinutes = (l: PlanLayout): number => l.blocks.reduce((s, b) => s + b.len, 0);

export function bringList(body: PlanBodyV2): Array<{ item: string; qty: number }> {
  return body.bring;
}

export interface PlanProblem {
  code: string;
  message: string;
  blockId?: string;
}

const clock = (d: Date, zone: string): string => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(d);

/** Players named in more than one group, with those groups' names as the coach reads them. The database refuses such a plan (PRAC-C36). */
export function playersInTwoGroups(body: Pick<PlanBodyV2, 'groups'>): Array<{ player: string; groups: string[] }> {
  const at = new Map<string, string[]>();
  for (const g of body.groups) for (const p of new Set(g.players)) at.set(p, [...(at.get(p) ?? []), groupLabel(g.name)]);
  return [...at].filter(([, groups]) => groups.length > 1).map(([player, groups]) => ({ player, groups }));
}
/** "Sam is in two groups: Group A and Group B. Keep them in one." */
export const twoGroupsWords = (name: string, groups: readonly string[]): string => `${name} is in ${groups.length === 2 ? 'two' : groups.length} groups: ${groups.slice(0, -1).join(', ')} and ${groups[groups.length - 1]}. Keep them in one.`;

/** N-00's rules, plus the lane's three (02 §2.2). Errors refuse a publish; warnings pass. */
export function validatePlan(body: PlanBodyV2, ctx: { eventStart?: Date; eventEnd?: Date; zone?: string; drillIds?: ReadonlySet<string>; names?: ReadonlyMap<string, string> } = {}): { errors: PlanProblem[]; warnings: PlanProblem[] } {
  const errors: PlanProblem[] = [];
  const warnings: PlanProblem[] = [];
  const zone = ctx.zone ?? 'UTC';
  const blocks = body.variants.main.blocks;
  if (!blocks.length) errors.push({ code: 'CH-17116', message: 'Add a block to publish.' });
  if (blocks.length > 40) errors.push({ code: 'CH-17109', message: 'A plan can have up to 40 blocks.' });
  if (body.groups.length > 6) errors.push({ code: 'CH-17109', message: 'A plan can have up to 6 groups.' });
  if (totalMinutes(body.variants.main) > 360) errors.push({ code: 'CH-17109', message: 'A plan can be up to 6 hours.' });
  const groupName = (id: string) => body.groups.find((g) => g.id === id)?.name ?? 'A group';
  let at = ctx.eventStart?.getTime() ?? 0;
  const coachAt = new Map<string, Array<[number, number]>>();
  // One line per coach per block: a coach on two stations clashes every turn, and three lines for one fix read as three problems.
  const clashed = new Set<string>();
  const mark = (coach: string | null, s: number, e: number, blockId: string) => {
    if (!coach) return;
    const spans = coachAt.get(coach) ?? [];
    const key = `${coach}\u0000${blockId}`;
    if (!clashed.has(key) && spans.some(([a, b]) => s < b && a < e)) {
      clashed.add(key);
      errors.push({ code: 'CH-17102', message: `${ctx.names?.get(coach) ?? 'A coach'} is at two places at ${ctx.eventStart ? clock(new Date(s), zone) : 'that time'}.`, blockId });
    }
    coachAt.set(coach, [...spans, [s, e]]);
  };
  for (const b of blocks) {
    const start = at;
    if (b.kind === 'stations') {
      if (b.stations.length > 8) errors.push({ code: 'CH-17109', message: 'A block can have up to 8 stations.', blockId: b.id });
      if (b.len !== stationsLen(b)) errors.push({ code: 'CH-17109', message: `${b.title}: the length doesn’t match its turns.`, blockId: b.id });
      // RULES R7: groups always cover stations. No groups means nobody rotates, and a player's copy has no stop for the block at all.
      if (!body.groups.length) errors.push({ code: 'CH-17104', message: `${b.title}: Stations need groups. Add groups or make it a Team block.`, blockId: b.id });
      if (b.groupIds.length > b.stations.length) errors.push({ code: 'CH-17103', message: `${b.groupIds.length} groups but ${b.stations.length} stations. Add a station or take a group out of this block.`, blockId: b.id });
      else {
        // Every group rotates through the block: a group left out of the rotation has no stop for it (R7).
        const rotating = new Set(gridOf(b).flat().filter(Boolean));
        for (const g of body.groups) if (!rotating.has(g.id)) errors.push({ code: 'CH-17103', message: `${groupLabel(g.name)} isn’t in ${b.title}. Add a station or take the group out.`, blockId: b.id });
      }
      for (const id of b.groupIds) if (!body.groups.some((g) => g.id === id)) errors.push({ code: 'CH-17104', message: `${groupName(id)} has no players.`, blockId: b.id });
      // A block with fewer turns than stations runs (30 min turns in an hour), but each group misses the rest: said, never refused (PRAC-C36).
      const missed = b.stations.length - b.turns;
      if (b.grid == null && b.groupIds.length > 0 && missed > 0) warnings.push({ code: 'CH-17121', message: `${b.title}: ${b.turns} ${b.turns === 1 ? 'turn' : 'turns'} for ${b.stations.length} stations. Each group misses ${missed}.`, blockId: b.id });
      gridOf(b).forEach((row, t) => {
        const seen = new Set<string>();
        const s = start + turnStart(b, t) * 60_000;
        row.forEach((g, i) => {
          if (g && seen.has(g)) errors.push({ code: 'CH-17101', message: `${groupName(g)} is at two stations at ${ctx.eventStart ? clock(new Date(s), zone) : `turn ${t + 1}`}.`, blockId: b.id });
          if (g) seen.add(g);
          const coach = b.stations[i]?.coach ?? null;
          mark(coach, s, s + (turnLens(b)[t] ?? b.turnMin) * 60_000, b.id);
        });
      });
    } else {
      if (b.kind === 'course' && (!b.holeFrom || !b.holeTo || b.holeFrom > b.holeTo)) errors.push({ code: 'CH-17114', message: 'Pick the holes for Course.', blockId: b.id });
      mark(b.coach, start, start + b.len * 60_000, b.id);
      const left = b.kind === 'course' ? body.players.filter((p) => leftOutOfPairings(b, p)) : [];
      if (left.length) {
        const first = ctx.names?.get(left[0]!) ?? 'A player';
        warnings.push({ code: 'CH-17118', message: left.length === 1 ? `${first} isn’t in a pairing.` : `${first} and ${left.length === 2 ? (ctx.names?.get(left[1]!) ?? '1 other') : `${left.length - 1} others`} aren’t in a pairing.`, blockId: b.id });
      }
    }
    at += b.len * 60_000;
    // Each block that ends after practice does is named, so the row can say so (audit 1 Dec 2026, C). The plan's total line follows the loop.
    if (ctx.eventEnd && at > ctx.eventEnd.getTime()) warnings.push({ code: 'CH-17106', message: `${b.title} runs past ${clock(ctx.eventEnd, zone)}.`, blockId: b.id });
    const drills = b.kind === 'team' ? [b.drill] : b.kind === 'stations' ? b.stations.map((s) => s.drill) : [];
    if (ctx.drillIds) for (const d of drills) if (d && !ctx.drillIds.has(`${d.src}:${d.id}`)) errors.push({ code: 'CH-17001', message: `${b.title}: that drill isn’t in the bank.`, blockId: b.id });
  }
  // R7: with a Stations block, every group has players and every plan player is in a group, or someone has no stops: errors.
  // Without one, a player outside the groups still follows every Team block, so it stays a warning.
  const firstStations = blocks.find((b) => b.kind === 'stations');
  if (firstStations) for (const g of body.groups) if (!g.players.length) errors.push({ code: 'CH-17104', message: `${groupLabel(g.name)} has no players.`, blockId: firstStations.id });
  for (const { player, groups } of playersInTwoGroups(body)) errors.push({ code: 'CH-17120', message: twoGroupsWords(ctx.names?.get(player) ?? 'A player', groups) });
  if (body.groups.length || firstStations) {
    for (const p of body.players)
      if (!body.groups.some((g) => g.players.includes(p))) (firstStations ? errors : warnings).push({ code: 'CH-17105', message: `${ctx.names?.get(p) ?? 'A player'} isn’t in a group.`, ...(firstStations ? { blockId: firstStations.id } : {}) });
  }
  if (ctx.eventEnd && at > ctx.eventEnd.getTime()) warnings.push({ code: 'CH-17106', message: `${Math.round((at - ctx.eventEnd.getTime()) / 60000)} min past the end of practice (${clock(ctx.eventEnd, zone)}).` });
  return { errors, warnings };
}

export interface PlanDiff {
  wordingOnly: boolean;
  /** Players of the new plan whose own plan changed: the ones a republish tells. */
  affected: string[];
  /** In reading order for each player. A player taken off the plan has a line here and is not in `affected`: the publish has nobody to tell. */
  changes: Array<{ player: string; line: string }>;
}

const drillKey = (d: DrillRef | null | undefined): string => (d ? `${d.src}:${d.id}` : '');

/** What a player does at a stop, for the diff: the drill on the block, or on the station they are at. */
function stopDrill(blocks: ReadonlyMap<string, PlanBlock>, s: PathStop): string {
  const b = blocks.get(s.blockId);
  if (b?.kind === 'team') return drillKey(b.drill);
  if (b?.kind === 'stations') return drillKey(b.stations.find((x) => x.id === s.stationId)?.drill);
  return '';
}

/**
 * A stop's name across two versions. The station id says which stop of a rotation it is, since places repeat ("Green" three
 * times); the count is for a rotation that comes back to the same station.
 */
function keyedStops(stops: readonly PathStop[]): Map<string, PathStop> {
  const seen = new Map<string, number>();
  return new Map(
    stops.map((s) => {
      const id = `${s.blockId}|${s.stationId ?? ''}`;
      const n = seen.get(id) ?? 0;
      seen.set(id, n + 1);
      return [`${id}|${n}`, s];
    }),
  );
}

/** Where a stop is, in the words a line uses for it. */
const stopName = (s: PathStop): string => s.place || s.title;

/**
 * The two versions are different layouts (the dry plan and its rain plan): no block is in both. Every block of a rain plan has an
 * id of its own, so ids say nothing about which stop is which.
 */
function otherLayout(prev: PlanBodyV2, next: PlanBodyV2): boolean {
  const ids = new Set(prev.variants.main.blocks.map((b) => b.id));
  return ids.size > 0 && next.variants.main.blocks.length > 0 && !next.variants.main.blocks.some((b) => ids.has(b.id));
}

/**
 * Each new stop with the stop it was before. Within one layout the ids say so. Between two layouts a player only knows what they
 * see, so stops pair by that, the closest first: the same stop at the same time, then the same work in the same place at another
 * time (a block was added or left out before it), then the place, then whatever they had at that time. PRAC-C12: by id, a switch
 * to an exact copy told every player that every stop was new.
 */
function pairStops(before: readonly PathStop[], after: readonly PathStop[], swapped: boolean, drills: { prev: ReadonlyMap<string, PlanBlock>; next: ReadonlyMap<string, PlanBlock> }): Map<PathStop, PathStop> {
  const pairs = new Map<PathStop, PathStop>();
  if (!swapped) {
    const old = keyedStops(before);
    for (const [key, s] of keyedStops(after)) if (old.has(key)) pairs.set(s, old.get(key)!);
    return pairs;
  }
  const what = (from: ReadonlyMap<string, PlanBlock>, s: PathStop): string => stopDrill(from, s) || s.title;
  const time = (o: PathStop, s: PathStop) => o.start.getTime() === s.start.getTime();
  const name = (o: PathStop, s: PathStop) => stopName(o) === stopName(s);
  const work = (o: PathStop, s: PathStop) => what(drills.prev, o) === what(drills.next, s);
  const taken = new Set<PathStop>();
  const closest: Array<(o: PathStop, s: PathStop) => boolean> = [(o, s) => time(o, s) && name(o, s) && work(o, s), (o, s) => name(o, s) && work(o, s), (o, s) => time(o, s) && name(o, s), name, time];
  for (const same of closest) {
    for (const s of after) {
      const old = pairs.has(s) ? undefined : before.find((o) => !taken.has(o) && same(o, s));
      if (!old) continue;
      pairs.set(s, old);
      taken.add(old);
    }
  }
  return pairs;
}

const bringWords = (bring: PlanBodyV2['bring']): string => bring.map((b) => (b.qty > 1 ? `${b.qty} ${b.item}` : b.item)).join(', ');
const bringKey = (bring: PlanBodyV2['bring']): string => bring.map((b) => `${b.item.trim().toLowerCase()}|${b.qty}`).sort().join('\n');

/** When a player has to be there (PRAC-C5): the start less the minutes the coach asked for. Null when that is the start itself. */
export function arriveAt(body: Pick<PlanBodyV2, 'arrivalBufferMin'>, eventStart: Date): Date | null {
  return body.arrivalBufferMin > 0 ? new Date(eventStart.getTime() - body.arrivalBufferMin * 60_000) : null;
}

/** One player's lines between two versions. One line per stop: where to be comes before when, and when before what. */
function playerLines(prev: PlanBodyV2, next: PlanBodyV2, player: string, eventStart: Date, zone: string, drills: { prev: ReadonlyMap<string, PlanBlock>; next: ReadonlyMap<string, PlanBlock> }): string[] {
  const lines: string[] = [];
  if (prev.arrivalBufferMin !== next.arrivalBufferMin) lines.push(`Be there at ${clock(arriveAt(next, eventStart) ?? eventStart, zone)}`);
  const was = prev.groups.find((g) => g.players.includes(player));
  const now = next.groups.find((g) => g.players.includes(player));
  // A group remade with the same name, or renamed with the same players, is the same group to a player.
  if (now && was && now.id !== was.id && now.name !== was.name) lines.push(`You’re in ${groupLabel(now.name)} now`);
  const before = pathFor(prev, player, eventStart);
  const after = pathFor(next, player, eventStart);
  const swapped = otherLayout(prev, next);
  const pairs = pairStops(before, after, swapped, drills);
  for (const s of after) {
    const old = pairs.get(s);
    const at = stopName(s);
    const start = clock(s.start, zone);
    const own = drills.next.get(s.blockId)?.kind === 'own';
    if (!old) lines.push(`${at} is new at ${start}`);
    // A block's own title is wording, but two layouts' blocks with no place are only told apart by it.
    else if (old.place !== s.place || (swapped && stopName(old) !== at)) lines.push(`Go to ${at} at ${start}, not ${stopName(old)}`);
    else if (old.start.getTime() !== s.start.getTime()) lines.push(`${at} moved to ${start}`);
    else if (old.end.getTime() !== s.end.getTime()) lines.push(`${at} now ends at ${clock(s.end, zone)}`);
    else if (stopDrill(drills.prev, old) !== stopDrill(drills.next, s)) lines.push(`New drill at ${at}, ${start}`);
    else if (swapped && old.title !== s.title && !stopDrill(drills.next, s)) lines.push(`${s.title} at ${at}, ${start}`);
    // Being paired, or no longer being, changes who a player tees off with: it is told, though the holes are the same.
    const alone = { was: !!old && leftOutOfPairings(drills.prev.get(old.blockId), player), now: leftOutOfPairings(drills.next.get(s.blockId), player) };
    const block = drills.next.get(s.blockId);
    if (old && alone.now && !alone.was) lines.push(`You have no pairing for ${at} yet`);
    else if (old && alone.was && !alone.now && block?.kind === 'course' && block.pairings.length) lines.push(`You’re in a pairing for ${at} now`);
    // Never the words of the line: `p_changes` is kept with the version for the whole team, and own work is one player's.
    // Paired across layouts, the stop before may be a team block: its note was never this player's own work.
    const ownWas = old && drills.prev.get(old.blockId)?.kind === 'own' ? old.note : '';
    if (own && ownWas !== s.note) {
      if (s.note) lines.push('You have new own work');
      else if (ownWas) lines.push('Your own work was taken off the plan');
    }
  }
  const kept = new Set(pairs.values());
  for (const s of before) if (!kept.has(s)) lines.push(`${stopName(s)} is off the plan`);
  if (bringKey(prev.bring) !== bringKey(next.bring)) lines.push(next.bring.length ? `Bring ${bringWords(next.bring)}` : 'Nothing to bring now');
  return [...new Set(lines)];
}

/**
 * What changed for each player, between two versions. Titles, focus and notes are wording: nobody is told. Both sides are read from
 * the same start, so moving the whole practice is not a change here; players are told of that when the time is moved. `prev` needs
 * its Own work lines (`fillOwnLines`): a frozen body has none.
 */
export function diffVersions(prev: PlanBodyV2, next: PlanBodyV2, eventStart: Date, zone: string): PlanDiff {
  const drills = { prev: new Map(prev.variants.main.blocks.map((b) => [b.id, b])), next: new Map(next.variants.main.blocks.map((b) => [b.id, b])) };
  const had = new Set(prev.players);
  const has = new Set(next.players);
  const changes: PlanDiff['changes'] = [];
  for (const p of next.players) {
    if (had.has(p)) for (const line of playerLines(prev, next, p, eventStart, zone, drills)) changes.push({ player: p, line });
    else {
      const first = pathFor(next, p, eventStart)[0];
      changes.push({ player: p, line: first ? `You’re on the plan now. You start at ${first.place || first.title} at ${clock(first.start, zone)}` : 'You’re on the plan now' });
    }
  }
  const affected = [...new Set(changes.map((c) => c.player))];
  for (const p of prev.players) if (!has.has(p)) changes.push({ player: p, line: 'You’re off this plan' });
  return { wordingOnly: changes.length === 0, affected, changes };
}

/**
 * The line a republish sends one person: a player's own first change and how many more they have. null when their plan is the same,
 * so they are not told. `player` is null for a coach, who gets how many players it changed for.
 */
export function republishLine(diff: PlanDiff, player: string | null): string | null {
  if (player === null) return diff.affected.length ? `The plan changed for ${diff.affected.length} ${diff.affected.length === 1 ? 'player' : 'players'}` : null;
  if (!diff.affected.includes(player)) return null;
  const mine = diff.changes.filter((c) => c.player === player);
  const more = mine.length - 1;
  return more > 0 ? `${mine[0]!.line} · ${more} more ${more === 1 ? 'change' : 'changes'}` : (mine[0]?.line ?? null);
}

/** What `golf_practice_plan_publish` stores in `p_changes`: at most 30 distinct strings of 1 to 140 characters. Anything else is refused. */
export function changeLines(diff: Pick<PlanDiff, 'changes'>): string[] {
  const lines = diff.changes.map((c) => c.line.trim().slice(0, 140).trim()).filter(Boolean);
  return [...new Set(lines)].slice(0, 30);
}

/** A player's copy: no Why, no Aim, and no other group's assignments (02 §2.2). */
export function toPlayerPlan(body: PlanBodyV2, playerId: string, eventStart: Date): { focus: string; group: string | null; stops: PathStop[] } {
  return { focus: body.focus, group: body.groups.find((g) => g.players.includes(playerId))?.name ?? null, stops: pathFor(body, playerId, eventStart, body.variants.main, true) };
}
