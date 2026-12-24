import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { practiceRpc, practiceTables } from './practice-db';

/**
 * A player's live practice plans, read through `golf_practice_plan_player_live` / `_view` (20261201090000), with a fallback for
 * the window in which the app is deployed before that migration is applied (staging walkthrough, 2 Dec 2026).
 *
 * Without the fallback a missing function reads as "Practice isn't on yet", so every player loses Practice, the plan page and the
 * make-up card until the migration lands. The fallback is today's read on `main`: the live rows straight from
 * `golf_practice_plan_versions`, which players can still select until 20261201090100 is applied (that migration is applied only
 * after both 090000 and the deploy). Each body is then cut here exactly as `golf_practice_plan_player_body` cuts it in SQL, so the
 * rest of the app, and anything that reaches a browser, sees the same projection on either path.
 *
 * Only a missing function falls back (PGRST202, 42883). Any other error, including a missing table, is returned as is.
 */

type Json = Record<string, unknown>;
type Sb = SupabaseClient<Database>;
type ReadResult = { data: unknown; error: { code?: string; message: string } | null };

const FUNCTION_MISSING = new Set(['PGRST202', '42883']);
export const isFunctionMissing = (code: string | null | undefined): boolean => !!code && FUNCTION_MISSING.has(code);

const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const hasId = (list: unknown, id: string): boolean => Array.isArray(list) && list.includes(id);

/** model.ts autoGrid over raw JSON: [turn][station]; group i starts at station i and moves one a turn; a later group overwrites. */
function autoGridRaw(stations: unknown[], groupIds: unknown[], turns: unknown): unknown[][] {
  const n = stations.length;
  const t = typeof turns === 'number' && Number.isFinite(turns) ? Math.max(0, Math.round(turns)) : 0;
  return Array.from({ length: t }, (_, turn) => {
    const row: unknown[] = Array.from({ length: n }, () => '');
    groupIds.forEach((g, i) => {
      if (n) row[(i + turn) % n] = typeof g === 'string' ? g : JSON.stringify(g);
    });
    return row;
  });
}

/**
 * `golf_practice_plan_player_body(body, player)` in TypeScript: every block stays; groups keep their order but all but the
 * caller's are stubs; a Stations block keeps only the caller's stations and cells; a Course block keeps the pairings that include
 * the caller and empties the rest; Own work lines, why and coach_why go; top-level players is the caller alone.
 */
export function playerVersionBody(body: unknown, playerId: string): unknown {
  if (!isObj(body)) return null;
  const groups = arr(body.groups);
  const mine = groups.find((g) => isObj(g) && hasId(g.players, playerId));
  const gid = isObj(mine) && typeof mine.id === 'string' ? mine.id : null;
  const cutGroups = groups.map((g, i) => (gid !== null && isObj(g) && g.id === gid ? g : { id: `_${i + 1}`, name: '', players: [], savedGroupId: null }));

  const blocks: Json[] = [];
  for (const raw of arr(body.blocks)) {
    if (!isObj(raw)) continue;
    const { why: _why, coach_why: _coachWhy, ...b } = raw;
    if (b.kind === 'own') {
      blocks.push({ ...b, lines: {} });
    } else if (b.kind === 'stations') {
      const stations = arr(b.stations);
      const ids = arr(b.groupIds);
      const n = stations.length;
      const grid = Array.isArray(b.grid) ? (b.grid as unknown[]) : autoGridRaw(stations, ids, b.turns);
      const cols = new Set<number>();
      if (gid !== null) for (const row of grid) arr(row).forEach((cell, c) => { if (c < n && cell === gid) cols.add(c); });
      const cutGrid = grid.map((row) => arr(row).flatMap((cell, c) => (cols.has(c) ? [cell === gid ? cell : ''] : [])));
      blocks.push({ ...b, stations: stations.filter((_, c) => cols.has(c)), grid: cutGrid, groupIds: gid !== null && ids.includes(gid) ? [gid] : [] });
    } else if (b.kind === 'course' && Array.isArray(b.pairings)) {
      blocks.push({ ...b, pairings: b.pairings.map((p) => (isObj(p) && hasId(p.players, playerId) ? p : { teeMin: isObj(p) ? (p.teeMin ?? null) : null, players: [] })) });
    } else {
      blocks.push(b);
    }
  }

  const { why: _why, coach_why: _coachWhy, variants: _variants, lines: _lines, ...rest } = body;
  return { ...rest, players: hasId(body.players, playerId) ? [playerId] : [], groups: cutGroups, blocks };
}

const VERSION_COLUMNS = 'plan_id, version, title, kind, event_id, team_id, body, published_at, for_player_id';

/**
 * `golf_practice_plan_player_live({ p_team_id })` or `golf_practice_plan_player_view({ p_plan_id })`, falling back to the direct
 * read while the function is missing. The fallback keeps the functions' rules that the callers don't already apply: live only,
 * the team or plan asked for, event plans and the caller's own make-ups only, newest first, at most 200, body cut for the caller.
 * A called-off practice is dropped by every caller (DF-P-09), as before.
 */
export async function readPlayerLive(sb: Sb, scope: { teamId: string } | { planId: string }, playerId: string): Promise<ReadResult> {
  const fn = 'teamId' in scope ? 'golf_practice_plan_player_live' : 'golf_practice_plan_player_view';
  const args = 'teamId' in scope ? { p_team_id: scope.teamId } : { p_plan_id: scope.planId };
  const res = await practiceRpc(sb, fn, args);
  if (!res.error || !isFunctionMissing(res.error.code)) return res;
  let q = practiceTables(sb).from('golf_practice_plan_versions').select(VERSION_COLUMNS).eq('is_live', true);
  q = 'teamId' in scope ? q.eq('team_id', scope.teamId) : q.eq('plan_id', scope.planId);
  const { data, error } = await q.order('published_at', { ascending: false }).limit(200);
  if (error) return { data: null, error };
  const rows = ((data ?? []) as Array<Json & { kind?: string | null; for_player_id?: string | null; body: unknown }>)
    .filter((r) => (r.kind ?? 'event') === 'event')
    .map(({ for_player_id: _for, ...r }) => ({ ...r, body: playerVersionBody(r.body, playerId) }));
  return { data: rows, error: null };
}
