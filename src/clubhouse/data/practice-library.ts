import 'server-only';
import { LIBRARY_DRILL_KINDS } from '@/lib/coachhelm/v3/practice-plan/library-kinds';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { practiceTables } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { loadActiveRosterResult } from '@/lib/coachhelm/v3/chat/context';
import { parsePlanBody, type DrillKind, type PlanArea } from '@/lib/coachhelm/v3/practice-plan/model';
import { AREA_WORDS } from '../screens/practice/starters';
import { chLogServer } from '../lib/track-server';
import type { ChDrillDetail, ChDrillRow, ChLibraryLoad, ChPracticeGroup, ChPracticeTemplate, ChRosterRow } from './practice-library-shape';

/** N-00 4.7: what a library category becomes on a copy. A category with no match keeps its own word. */
const TEAM_COLUMNS = 'id, name, area, kind, minutes, players, levels, setup, goal, equipment, scoring, tags, media_url, archived_at';

interface TeamDrillFull {
  id: string;
  name: string;
  area: PlanArea;
  kind: DrillKind;
  minutes: number;
  players: string;
  levels: { par?: string; birdie?: string; eagle?: string } | null;
  setup: string;
  goal: string;
  equipment: Array<{ item: string; qty: number }> | null;
  scoring: Array<{ label: string; points: number }> | null;
  tags: string[] | null;
  media_url: string | null;
  archived_at: string | null;
}

function levelsLine(l: TeamDrillFull['levels']): string | null {
  const parts = [l?.par ? `Par ${l.par}` : null, l?.birdie ? `Birdie ${l.birdie}` : null, l?.eagle ? `Eagle ${l.eagle}` : null].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}
const teamRow = (d: TeamDrillFull): ChDrillRow => ({ id: d.id, source: 'team', name: d.name, area: d.area, areaLabel: AREA_WORDS[d.area] ?? d.area, kind: d.kind, minutes: d.minutes, players: d.players, levels: levelsLine(d.levels), archived: !!d.archived_at });
interface LibDrill {
  id: string;
  title: string;
  category: string | null;
  duration_min: number | null;
  description?: string | null;
}
const libRow = (d: LibDrill): ChDrillRow => {
  const m = d.category ? LIBRARY_DRILL_KINDS[d.category] : undefined;
  return { id: d.id, source: 'lib', name: d.title, area: m?.area ?? null, areaLabel: m ? AREA_WORDS[m.area] : (d.category ?? 'Drill').replace(/_/g, ' '), kind: m?.kind ?? null, minutes: d.duration_min, players: null, levels: null };
};
/** A team drill with every field: the drill page, and the desk's detail beside the list. `usedIn` is read only by the drill page. */
const teamDetail = (d: TeamDrillFull, usedIn: number | null = null): ChDrillDetail => ({ ...teamRow(d), setup: d.setup, goal: d.goal, equipment: d.equipment ?? [], scoring: d.scoring ?? [], tags: d.tags ?? [], mediaUrl: d.media_url, usedIn, archived: !!d.archived_at });
const libDetail = (d: LibDrill): ChDrillDetail => ({ ...libRow(d), setup: d.description ?? '', goal: '', equipment: [], scoring: [], tags: [], mediaUrl: null, usedIn: null, archived: false });

/**
 * The plans that name a team drill, by id, counted by the database: each place a drill can sit (a Team block, a station, in
 * the main or the rain layout) is one containment read of ids, and a plan that names it twice counts once. It read up to 500
 * plan bodies before and searched their text (audit 1 Dec 2026).
 */
async function plansUsing(db: ReturnType<typeof practiceTables>, teamId: string, drillId: string): Promise<number | null> {
  const drill = { drill: { src: 'team', id: drillId } };
  const shapes = (['main', 'rain'] as const).flatMap((layout) => [
    { variants: { [layout]: { blocks: [drill] } } },
    { variants: { [layout]: { blocks: [{ stations: [drill] }] } } },
  ]);
  const reads = await Promise.all(shapes.map((shape) => fetchAllRowsResult<{ id: string }>((from, to) => db.from('golf_practice_plans').select('id').eq('team_id', teamId).contains('body', shape).order('id').range(from, to))));
  const failed = reads.find((r) => r.error)?.error;
  if (failed) {
    log('drill usage', failed);
    return null;
  }
  return new Set(reads.flatMap((r) => (r.data ?? []).map((p) => p.id))).size;
}

function missing(code?: string | null) {
  return isPracticeMissing(code ?? null);
}

/** A library read that failed: every page draws its own "didn't load", and the failure is reported here. */
function log(read: string, error: unknown) {
  chLogServer('practice.library', read, error, 'practice_plans');
}

/**
 * Drills: the team's bank with the drills it archived (`archived`, each can be restored, RULES R8) and GolfHelm's library, each read whole a
 * page at a time (audit 1 Dec 2026: the library stopped at 200 and the bank at PostgREST's 1,000, unsaid). Every row carries
 * its fields, so the desk can show a drill beside the list without a second read.
 */
export async function loadDrills(teamId: string): Promise<ChLibraryLoad<{ team: ChDrillDetail[]; library: ChDrillDetail[] }>> {
  const sb = await createClient();
  const [team, lib] = await Promise.all([
    fetchAllRowsResult<TeamDrillFull>((from, to) => practiceTables(sb).from('golf_team_drills').select(TEAM_COLUMNS).eq('team_id', teamId).order('name').order('id').range(from, to) as unknown as PromiseLike<{ data: TeamDrillFull[] | null; error: { message: string; code?: string | null } | null }>),
    fetchAllRowsResult<LibDrill>((from, to) => sb.from('golf_drills').select('id, title, category, duration_min, description').order('title').order('id').range(from, to)),
  ]);
  if (team.error) {
    if (missing(team.error.code)) return { status: 'unavailable' };
    log('team drills', team.error);
    return { status: 'failed' };
  }
  if (lib.error) {
    log('library drills', lib.error);
    return { status: 'failed' };
  }
  const all = team.data ?? [];
  // The archived ride in `team`, marked: the page lists them apart, under Archived.
  return { status: 'ready', data: { team: all.map((d) => teamDetail(d)), library: (lib.data ?? []).map(libDetail) } };
}

export async function loadDrill(teamId: string, drillId: string): Promise<ChLibraryLoad<ChDrillDetail | null>> {
  const sb = await createClient();
  const db = practiceTables(sb);
  const team = await db.from('golf_team_drills').select(TEAM_COLUMNS).eq('team_id', teamId).eq('id', drillId).maybeSingle();
  if (team.error && missing(team.error.code)) return { status: 'unavailable' };
  if (team.error) {
    log('team drill', team.error);
    return { status: 'failed' };
  }
  if (team.data) {
    const d = team.data as unknown as TeamDrillFull;
    // "Used in" is left off (null, never zero) when the plans don't read.
    return { status: 'ready', data: teamDetail(d, await plansUsing(db, teamId, d.id)) };
  }
  const lib = await sb.from('golf_drills').select('id, title, category, duration_min, description').eq('id', drillId).maybeSingle();
  if (lib.error) {
    log('library drill', lib.error);
    return { status: 'failed' };
  }
  if (!lib.data) return { status: 'ready', data: null };
  return { status: 'ready', data: libDetail(lib.data) };
}

export async function loadGroups(teamId: string): Promise<ChLibraryLoad<{ groups: ChPracticeGroup[]; roster: ChRosterRow[] }>> {
  const sb = await createClient();
  const [groups, roster] = await Promise.all([
    practiceTables(sb).from('golf_practice_groups').select('id, name, player_ids').eq('team_id', teamId).order('name'),
    // The result form: a failed membership read is the page's "didn't load", never a roster of nobody to put in a group.
    loadActiveRosterResult(sb, teamId).catch((err: unknown) => {
      log('roster', err);
      return null;
    }),
  ]);
  if (groups.error) {
    if (missing(groups.error.code)) return { status: 'unavailable' };
    log('groups', groups.error);
    return { status: 'failed' };
  }
  if (!roster) return { status: 'failed' };
  if (roster.failed) {
    log('roster', new Error('the active roster did not read'));
    return { status: 'failed' };
  }
  return {
    status: 'ready',
    data: {
      groups: ((groups.data ?? []) as Array<{ id: string; name: string; player_ids: string[] }>).map((g) => ({ id: g.id, name: g.name, playerIds: g.player_ids ?? [], usedIn: null })),
      roster: roster.roster.map((p) => ({ id: p.id, name: p.name })),
    },
  };
}

export async function loadTemplates(teamId: string): Promise<ChLibraryLoad<ChPracticeTemplate[]>> {
  const sb = await createClient();
  const { data, error } = await practiceTables(sb).from('golf_practice_templates').select('id, name, kind, minutes, body').eq('team_id', teamId).order('name');
  if (error) {
    if (missing(error.code)) return { status: 'unavailable' };
    log('templates', error);
    return { status: 'failed' };
  }
  const rows = (data ?? []) as Array<{ id: string; name: string; kind: ChPracticeTemplate['kind']; minutes: number | null; body: unknown }>;
  return { status: 'ready', data: rows.map((r) => {
    const body = parsePlanBody(r.body);
    if (!body) log('templates.unreadable', new Error(`Template ${r.id} can’t be opened`));
    return { id: r.id, name: r.name, kind: r.kind, minutes: r.minutes, body };
  }) };
}
