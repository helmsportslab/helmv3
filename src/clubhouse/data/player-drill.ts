import type { DrillCard } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { diagramFor, type DrillDiagramKind } from '../screens/practice/PrintDiagram';
import { AREA_WORDS } from '../screens/practice/starters';
import { LIBRARY_DRILL_KINDS } from '@/lib/coachhelm/v3/practice-plan/library-kinds';

/** What a drill says beyond its name and goal, for the player who has to do it (PRAC-C4). */
export interface PlayerDrillMore {
  /** "Putting · 20 min". */
  line: string;
  setup: string;
  levels: string | null;
  equipment: Array<{ item: string; qty: number }>;
  scoring: Array<{ label: string; points: number }>;
  diagram: Exclude<DrillDiagramKind, 'auto'>;
  mediaUrl: string | null;
}
export interface PlayerDrill {
  name: string;
  goal: string | null;
  /** Absent when the coach wrote nothing past the name and the goal: there is nothing to open. */
  more?: PlayerDrillMore;
}

const DIAGRAMS: readonly DrillDiagramKind[] = ['auto', 'none', 'rings', 'gate', 'ladder', 'landing', 'targets'];
const words = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const rows = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object') : []);

/** Only an https address: this one is drawn as a link. */
function link(v: unknown): string | null {
  const raw = words(v);
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  return url.protocol === 'https:' ? url.href : null;
}

/** The drill's levels in one line, or null. */
export function levelsLine(l: unknown): string | null {
  if (!l || typeof l !== 'object') return null;
  const { par, birdie, eagle } = l as Record<string, unknown>;
  const said = (label: string, v: unknown) => (words(v) || typeof v === 'number' ? `${label} ${words(v) || v}` : null);
  const parts = [said('Par', par), said('Birdie', birdie), said('Eagle', eagle)].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** A published plan's own copy of a drill, as its player reads it. The copy is stored JSON: a part that doesn't read is left out. */
export function playerDrill(card: DrillCard): PlayerDrill {
  const raw = card as DrillCard & { equipment?: unknown; mediaUrl?: unknown };
  const goal = words(raw.goal) || null;
  const setup = words(raw.setup);
  const levels = levelsLine(raw.levels);
  const equipment = rows(raw.equipment).flatMap((e) => (words(e.item) && typeof e.qty === 'number' ? [{ item: words(e.item), qty: e.qty }] : []));
  const scoring = rows(raw.scoring).flatMap((s) => (words(s.label) && typeof s.points === 'number' ? [{ label: words(s.label), points: s.points }] : []));
  const mediaUrl = link(raw.mediaUrl);
  const kind = DIAGRAMS.find((d) => d === (raw.diagram ?? 'auto')) ?? 'none';
  const chosen = kind !== 'auto' && kind !== 'none';
  if (!setup && !levels && !equipment.length && !scoring.length && !mediaUrl && !chosen) return { name: card.name, goal };
  const library = LIBRARY_DRILL_KINDS[words(raw.category)];
  const area = words(raw.area) || library?.area || null;
  const areaWord = area ? ((AREA_WORDS as Record<string, string | undefined>)[area] ?? null) : null;
  const line = [areaWord, typeof raw.minutes === 'number' && raw.minutes > 0 ? `${raw.minutes} min` : null].filter(Boolean).join(' · ');
  return { name: card.name, goal, more: { line, setup, levels, equipment, scoring, diagram: diagramFor(kind, area), mediaUrl } };
}
