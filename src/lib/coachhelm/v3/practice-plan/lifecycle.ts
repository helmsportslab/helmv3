/**
 * Practice after publishing (RULES R12, R15, R18): what a published plan froze, what changed under it since, and the fixes a coach
 * can make. Pure functions: no React and no database, so the loaders, the plan page and the tests share them.
 */
import { evenTurns, extendedEnd, stationsLen, totalMinutes, type DrillRef, type PlanBlock, type PlanBodyV2, type PlanLayout } from './model';

/**
 * One drill as a publish froze it (`golf_practice_plan_publish`, migration 010600, writes the version body's `drills`, keyed
 * "src:id"). A team drill carries its whole card; a library drill its name, category, minutes and description as `setup`.
 */
export interface DrillCard {
  src: 'team' | 'lib';
  name: string;
  area?: string | null;
  category?: string | null;
  minutes?: number | null;
  setup?: string | null;
  goal?: string | null;
  scoring?: Array<{ label: string; points: number }> | null;
  levels?: { par?: string; birdie?: string; eagle?: string } | null;
  diagram?: string | null;
  /** How a team drill is scored (`score_format`), null when it isn't. Absent on a version published before scoring was frozen (PRAC-C16). */
  scoreFormat?: unknown;
}
/** "src:id" to its frozen card. */
export type DrillSnapshot = Record<string, DrillCard>;

export const drillKey = (r: DrillRef): string => `${r.src}:${r.id}`;

/**
 * The drills a version froze, or null when the version has no `drills` key at all: a body written before the freeze, whose
 * readers fall back to the drills as they are now (R12). An empty object is a plan that names no drills.
 */
export function versionDrills(json: unknown): DrillSnapshot | null {
  if (!json || typeof json !== 'object') return null;
  const raw = (json as { drills?: unknown }).drills;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: DrillSnapshot = {};
  for (const [key, card] of Object.entries(raw as Record<string, unknown>)) {
    if (!card || typeof card !== 'object') continue;
    const c = card as Partial<DrillCard>;
    if (typeof c.name !== 'string') continue;
    out[key] = { ...c, src: c.src === 'lib' ? 'lib' : 'team', name: c.name } as DrillCard;
  }
  return out;
}

/** The practice's end as it was when the version was published (the body's `eventEnd`), or null when it wasn't written. */
export function versionEventEnd(json: unknown): Date | null {
  const raw = json && typeof json === 'object' ? (json as { eventEnd?: unknown }).eventEnd : null;
  if (typeof raw !== 'string') return null;
  const at = new Date(raw);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** Every drill a layout names, once each, in the order the plan reaches them. */
export function layoutDrillRefs(layout: PlanLayout): DrillRef[] {
  const seen = new Set<string>();
  const out: DrillRef[] = [];
  const take = (d: DrillRef | null | undefined) => {
    if (!d || seen.has(drillKey(d))) return;
    seen.add(drillKey(d));
    out.push(d);
  };
  for (const b of layout.blocks) {
    if (b.kind === 'team') take(b.drill);
    if (b.kind === 'stations') b.stations.forEach((s) => take(s.drill));
  }
  return out;
}

/** A value as JSON with its keys in order, so two cards that say the same thing compare equal however they were written. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/**
 * What a player reads of a drill: its name, goal, set-up, scoring, levels and diagram (R12). Minutes, tags and the rest are left
 * out, so a retag never reads as "updated". A library drill has only its name and description to compare.
 */
export function drillFace(card: DrillCard): string {
  const text = (s: string | null | undefined) => (s ?? '').trim();
  if (card.src === 'lib') return stable({ name: text(card.name), setup: text(card.setup) });
  const levels = card.levels ? Object.fromEntries(Object.entries(card.levels).filter(([, v]) => !!v)) : {};
  return stable({ name: text(card.name), goal: text(card.goal), setup: text(card.setup), scoring: card.scoring ?? [], levels, diagram: card.diagram ?? 'auto' });
}

export interface DrillDrift {
  key: string;
  /** The name players have (the frozen one). */
  name: string;
  /** `changed`: edited since publish. `archived`: archived or deleted since, so the bank no longer has what players read. */
  why: 'changed' | 'archived';
}

/**
 * R12, "Drill updated since publish": each frozen drill whose live card now reads differently, or is gone. `live` holds every drill
 * that was asked for: a key with null is archived or deleted. A key the caller couldn't read is left out, and makes no claim.
 */
export function drillDrift(frozen: DrillSnapshot, live: ReadonlyMap<string, DrillCard | null>): DrillDrift[] {
  const out: DrillDrift[] = [];
  for (const [key, card] of Object.entries(frozen)) {
    if (!live.has(key)) continue;
    const now = live.get(key);
    if (!now) out.push({ key, name: card.name, why: 'archived' });
    // Scoring counts only where the version froze it: a version from before that is still scored by the bank.
    else if (drillFace(now) !== drillFace(card) || ('scoreFormat' in card && stable(now.scoreFormat) !== stable(card.scoreFormat))) out.push({ key, name: card.name, why: 'changed' });
  }
  return out;
}

/** A team drill's bank row: the columns `golf_practice_plan_publish` (migration 010600) freezes. */
export interface TeamDrillFreezeRow {
  id: string;
  name: string;
  area: unknown;
  kind: unknown;
  minutes: unknown;
  players: unknown;
  equipment: unknown;
  setup: unknown;
  goal: unknown;
  scoring: unknown;
  levels: unknown;
  tags: unknown;
  media_url: unknown;
  diagram: unknown;
  /** Read only for a card that froze its scoring (migration 20261223070200). */
  score_format?: unknown;
}
/** A library drill's row: the columns the same publish freezes. */
export interface LibDrillFreezeRow {
  id: string;
  title: string;
  category: unknown;
  duration_min: unknown;
  description: unknown;
  tags: unknown;
  video_url: unknown;
}

/**
 * R13: the `drills` a publish would freeze now, from the bank rows the layout names. The cards are built key for key as migration
 * 010600 builds them (null kept), so they compare equal to a frozen snapshot when the bank hasn't changed. A drill gone from the
 * bank has no row, and is left out as it is there.
 */
export function freezeDrills(team: readonly TeamDrillFreezeRow[], lib: readonly LibDrillFreezeRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const t of team) {
    out[`team:${t.id}`] = { src: 'team', name: t.name, area: t.area, kind: t.kind, minutes: t.minutes, players: t.players, equipment: t.equipment, setup: t.setup, goal: t.goal, scoring: t.scoring, levels: t.levels, tags: t.tags, mediaUrl: t.media_url, diagram: t.diagram, ...('score_format' in t ? { scoreFormat: t.score_format } : {}) };
  }
  for (const g of lib) out[`lib:${g.id}`] = { src: 'lib', name: g.title, category: g.category, minutes: g.duration_min, setup: g.description, tags: g.tags, mediaUrl: g.video_url, diagram: 'auto' };
  return out;
}

/** True when two `drills` snapshots hold the same cards, key order aside. */
export function sameDrills(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

/** "Drill updated since publish: Ladder putting." / "2 drills updated since publish: Ladder putting and Clock drill." */
export function driftLine(drift: readonly DrillDrift[]): string | null {
  if (!drift.length) return null;
  const names = drift.map((d) => d.name);
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return drift.length === 1 ? `Drill updated since publish: ${list}` : `${drift.length} drills updated since publish: ${list}`;
}

/* ------------------------------------------------------------------ R15 */

export interface Overrun {
  /** Whole minutes the plan runs past the practice's end. */
  over: number;
  /** The end that would hold the whole plan, rounded up to 5 minutes (R10's "Extend the practice to 5:10"). */
  extendTo: Date;
}

/**
 * R15: the practice was shortened under a published plan, so the plan now runs past it. Only when the end moved earlier than it
 * was at publish: a coach who published over time on purpose (R10, a warning they saw) is not asked again. A version that didn't
 * record its end can't tell the two apart, and says so whenever the plan runs over.
 */
export function shortenedOverrun(body: PlanBodyV2, eventStart: Date, eventEnd: Date | null, publishedEnd: Date | null): Overrun | null {
  if (!eventEnd) return null;
  const extendTo = extendedEnd(body, eventStart, eventEnd);
  if (!extendTo) return null;
  if (publishedEnd && eventEnd.getTime() >= publishedEnd.getTime()) return null;
  const planEnd = eventStart.getTime() + totalMinutes(body.variants.main) * 60_000;
  return { over: Math.ceil((planEnd - eventEnd.getTime()) / 60_000), extendTo };
}

/** How short a block may be trimmed: the builder's own floor (`stepLength`). */
const FLOOR = 5;

/**
 * R15's Trim: the last blocks shortened, latest first, until the plan fits `minutes` sooner (rounded up to 5). A Stations block
 * shortens its turns 5 minutes at a time; nothing goes under 5 minutes and no block is removed. `left` is what trimming couldn't
 * take (the practice must be extended for the rest); `trimmed` names each block it changed.
 */
export function trimToFit(body: PlanBodyV2, minutes: number): { body: PlanBodyV2; left: number; trimmed: Array<{ id: string; title: string; from: number; to: number }> } {
  let need = Math.ceil(Math.max(0, minutes) / 5) * 5;
  const blocks = [...body.variants.main.blocks];
  const trimmed: Array<{ id: string; title: string; from: number; to: number }> = [];
  for (let i = blocks.length - 1; i >= 0 && need > 0; i--) {
    const b = blocks[i]!;
    let next: PlanBlock = b;
    if (b.kind === 'stations') {
      let turnMin = b.turnMin;
      while (need > 0 && turnMin - 5 >= FLOOR) {
        turnMin -= 5;
        need -= 5 * b.turns;
      }
      if (turnMin !== b.turnMin) next = { ...evenTurns(b), turnMin, len: stationsLen({ ...evenTurns(b), turnMin }) };
    } else {
      const cut = Math.min(need, Math.max(0, b.len - FLOOR));
      if (cut > 0) {
        next = { ...b, len: b.len - cut };
        need -= cut;
      }
    }
    if (next !== b) {
      blocks[i] = next;
      trimmed.unshift({ id: b.id, title: b.title, from: b.len, to: next.len });
    }
  }
  return { body: { ...body, variants: { ...body.variants, main: { blocks } } }, left: Math.max(0, need), trimmed };
}

/* ------------------------------------------------------------------ R18 */

export interface RosterGaps {
  /** Active team members the plan doesn't have, in roster order. */
  missing: string[];
  /** Plan players in no group, while the plan has Stations (they'd have no stops there). */
  ungrouped: string[];
}

/**
 * R18: who the plan leaves out. `active` is the team's active members. A player who left is not here: the next save prunes them
 * (R6). With no Stations block, a player outside the groups still follows every Team block, so only joiners count.
 */
export function rosterGaps(body: PlanBodyV2, active: readonly string[]): RosterGaps {
  const inPlan = new Set(body.players);
  const grouped = new Set(body.groups.flatMap((g) => g.players));
  const stations = [body.variants.main, body.variants.rain].some((l) => l?.blocks.some((b) => b.kind === 'stations'));
  const isActive = new Set(active);
  return {
    missing: active.filter((p) => !inPlan.has(p)),
    ungrouped: stations && body.groups.length ? body.players.filter((p) => isActive.has(p) && !grouped.has(p)) : [],
  };
}

/** Everyone R18's banner counts, once each. */
export const rosterOut = (g: RosterGaps): string[] => [...new Set([...g.missing, ...g.ungrouped])];

/** "Ava Ruiz" sorts as Ruiz, Ava; a name the roster can't give sorts last, by id, so the order never shifts between reads. */
function byLastName(names: ReadonlyMap<string, string>) {
  const key = (id: string) => {
    const parts = (names.get(id) ?? '').trim().split(/\s+/).filter(Boolean);
    return parts.length ? `0${parts[parts.length - 1]!.toLowerCase()} ${parts.slice(0, -1).join(' ').toLowerCase()}` : `1${id}`;
  };
  return (a: string, b: string) => key(a).localeCompare(key(b)) || a.localeCompare(b);
}

/**
 * R18's Add, with R7's balancing: each player joins the plan and, when it has groups, the group with the fewest members (the
 * earlier group on a tie). Newcomers go in by last name, so the same roster always lands the same way. Nothing else changes; the
 * coach republishes.
 */
export function addToPlan(body: PlanBodyV2, ids: readonly string[], names: ReadonlyMap<string, string>): PlanBodyV2 {
  const grouped = new Set(body.groups.flatMap((g) => g.players));
  const order = [...new Set(ids)].sort(byLastName(names));
  const players = [...body.players, ...order.filter((p) => !body.players.includes(p))];
  const groups = body.groups.map((g) => ({ ...g, players: [...g.players] }));
  if (groups.length) {
    for (const p of order) {
      if (grouped.has(p)) continue;
      let at = 0;
      groups.forEach((g, i) => {
        if (g.players.length < groups[at]!.players.length) at = i;
      });
      groups[at]!.players.push(p);
    }
  }
  return { ...body, players, groups };
}
