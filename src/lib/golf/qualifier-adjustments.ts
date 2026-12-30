import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { chunkIds } from '@/lib/supabase/chunk-ids';

/**
 * What a coach changes on a qualifier's field after the players have played (qualifiers audit 2026-12-02), and the
 * staff-scoped names of entrants the roster read can't name. Three stores, all from migration 20261202090000 (applied
 * to production 2026-12-03):
 *
 * - Entry status (Q10): `golf_qualifier_entries.status` is `withdrawn` (WD) or `disqualified` (DQ) for a player out of
 *   the field; anything else is in it. The status is the team's to see, as a tournament's WD is. Its reason is the
 *   coach's (`golf_qualifier_entry_reasons`), read by the team's coaches and the player it is about. A WD/DQ on a
 *   reopened squad that drops the player's place on score comes with the held migration 20261203090200.
 * - Score corrections (Q1): `golf_qualifier_score_corrections`, one row per correction, never edited. The latest one for
 *   a player's qualifier round replaces that round's strokes and to par on the qualifier's board (or enters a round that
 *   was never posted); the round itself is untouched, so the player's own stats and history stay as they played them.
 *   Its note and who made it are read by the team's coaches and the player; the team reads the corrected totals only,
 *   through `golf_qualifier_corrected_scores`.
 * - Entrant names (Q11): `golf_qualifier_entrant_names` names, for the team's coaches, the entrants whose profile the
 *   roster read admits no longer (left the team, or inactive on it), and tells any member of the team whether each is
 *   still on it. A player sees that a teammate left, never the name the roster no longer shows them.
 *
 * Until the migration is applied each store is missing; every read here then answers "nothing", flagged `missing`,
 * so the board ranks exactly as it did before (the field as the roster names it, no corrections).
 */

export type EntryOut = 'withdrawn' | 'disqualified' | 'left';

/** The entry status values that put a player out of the field. Anything else ('entered', 'completed', null) is in it. */
export function entryOutOf(status: string | null | undefined): Extract<EntryOut, 'withdrawn' | 'disqualified'> | null {
  return status === 'withdrawn' || status === 'disqualified' ? status : null;
}

export const ENTRY_OUT_LABEL: Record<EntryOut, { short: string; label: string }> = {
  withdrawn: { short: 'WD', label: 'Withdrew' },
  disqualified: { short: 'DQ', label: 'Disqualified' },
  left: { short: 'Left', label: 'Left team' },
};

export interface ScoreCorrection {
  qualifier_id: string;
  player_id: string;
  round_number: number;
  total_score: number;
  score_to_par: number;
  corrected_at: string;
}

/** A round row as the qualifier readers hold it. */
export interface CorrectableRound {
  /** The qualifier the round was played in: a correction lays only over its own qualifier's rounds. */
  qualifier_id: string | null;
  player_id: string;
  qualifier_round_number: number | null;
  total_score: number | null;
  score_to_par: number | null;
}

/** One qualifier round of one player: the slot a correction replaces. Keyed by qualifier too, so a list read of many
 * qualifiers never lays one qualifier's correction over the same player and round number in another. */
export const correctionKey = (qualifierId: string | null, playerId: string, roundNumber: number): string => `${qualifierId}:${playerId}:${roundNumber}`;

/**
 * Lay the latest correction for each player's qualifier round over the rounds read: the round in that slot (same
 * qualifier, player and round number) takes the corrected strokes and to par (`corrected_from` keeps what it had), and a
 * slot with no round gets one made by `make`. A second round in a corrected slot is left as it is (the slot rule counts
 * the first). Rounds of many qualifiers may be passed together. Pure; the input is not mutated.
 */
export function applyScoreCorrections<R extends CorrectableRound>(
  rows: readonly R[],
  corrections: readonly ScoreCorrection[],
  make: (c: ScoreCorrection) => R,
): Array<R & { corrected_from?: number | null }> {
  const latest = latestCorrections(corrections);
  if (!latest.size) return rows.slice();
  const used = new Set<string>();
  const out: Array<R & { corrected_from?: number | null }> = rows.map((r) => {
    if (r.qualifier_round_number == null) return r;
    const key = correctionKey(r.qualifier_id, r.player_id, r.qualifier_round_number);
    const c = latest.get(key);
    if (!c || used.has(key)) return r;
    used.add(key);
    return { ...r, total_score: c.total_score, score_to_par: c.score_to_par, corrected_from: r.total_score };
  });
  for (const [key, c] of latest) if (!used.has(key)) out.push({ ...make(c), corrected_from: null });
  return out;
}

/** The newest correction for each qualifier, player and round, keyed by `correctionKey`. */
export function latestCorrections(corrections: readonly ScoreCorrection[]): Map<string, ScoreCorrection> {
  const latest = new Map<string, ScoreCorrection>();
  for (const c of corrections) {
    const key = correctionKey(c.qualifier_id, c.player_id, c.round_number);
    const had = latest.get(key);
    if (!had || had.corrected_at < c.corrected_at) latest.set(key, c);
  }
  return latest;
}

/** A stored correction with what tells a repeat from a new one. */
export interface StoredCorrection extends ScoreCorrection {
  id: string;
  note: string;
  corrected_by: string;
}

/**
 * The corrections of one player's round, against one a coach is sending. `repeat` when the round already stands corrected
 * exactly so by the same coach: its answer was lost and it came again, and storing it twice would change nothing on the
 * board. `after` is the correction it follows (null for the round's first), the same for a repeat as for the first send,
 * even while the first is still being stored. Pure.
 */
export function placeCorrection(
  stored: readonly StoredCorrection[],
  sent: { total_score: number; score_to_par: number; note: string; corrected_by: string },
): { latest: StoredCorrection | null; repeat: boolean; after: string | null } {
  const newest = [...stored].sort((a, b) => (a.corrected_at === b.corrected_at ? (a.id < b.id ? 1 : -1) : a.corrected_at < b.corrected_at ? 1 : -1));
  const same = (c: StoredCorrection) =>
    c.total_score === sent.total_score && c.score_to_par === sent.score_to_par && c.note === sent.note && c.corrected_by === sent.corrected_by;
  const latest = newest[0] ?? null;
  return { latest, repeat: !!latest && same(latest), after: newest.find((c) => !same(c))?.id ?? null };
}

// ── Reads ──

type Sb = SupabaseClient<Database>;
type ReadError = { code: string | null; message: string };
/** A function or table that isn't there yet (the migration is held). */
const MISSING = new Set(['42P01', 'PGRST205', 'PGRST202', '42883']);
export const isAdjustmentStoreMissing = (code: string | null | undefined): boolean => !!code && MISSING.has(code);
const loose = (sb: Sb) => sb as unknown as SupabaseClient;
const codeOf = (e: unknown) => (e as { code?: string } | null)?.code ?? null;
const messageOf = (e: unknown) => (e instanceof Error ? e.message : ((e as { message?: string } | null)?.message ?? String(e)));

function failed(e: unknown): { missing: boolean; error: ReadError | null } {
  const code = codeOf(e);
  return isAdjustmentStoreMissing(code) ? { missing: true, error: null } : { missing: false, error: { code, message: messageOf(e) } };
}

/** The two id-array functions take at most this many qualifier ids in a call and raise above it (migration 20261202090000). */
export const QUALIFIER_IDS_PER_CALL = 50;

/**
 * Calls one of the id-array functions once per slice of `QUALIFIER_IDS_PER_CALL` ids and joins the rows. A slice that
 * is missing (the migration is not applied) or fails answers for the whole read, so a board is never ranked on part of
 * its qualifiers' corrections. Never throws.
 */
async function readInSlices<R>(
  sb: Sb,
  fn: 'golf_qualifier_corrected_scores' | 'golf_qualifier_entrant_names',
  qualifierIds: readonly string[],
): Promise<{ rows: R[]; missing: boolean; error: ReadError | null }> {
  const rows: R[] = [];
  try {
    for (const slice of chunkIds([...new Set(qualifierIds)], QUALIFIER_IDS_PER_CALL)) {
      const res = await loose(sb).rpc(fn, { p_qualifier_ids: slice });
      if (res.error) return { rows: [], ...failed(res.error) };
      rows.push(...((res.data ?? []) as R[]));
    }
    return { rows, missing: false, error: null };
  } catch (e) {
    return { rows: [], missing: false, error: { code: null, message: messageOf(e) } };
  }
}

/** The corrected totals of these qualifiers (no notes), for anyone on the team. Never throws. */
export async function readScoreCorrections(
  sb: Sb,
  qualifierIds: readonly string[],
): Promise<{ rows: ScoreCorrection[]; missing: boolean; error: ReadError | null }> {
  if (!qualifierIds.length) return { rows: [], missing: false, error: null };
  const read = await readInSlices<ScoreCorrection>(sb, 'golf_qualifier_corrected_scores', qualifierIds);
  return { ...read, rows: read.rows.filter((r) => r && typeof r.player_id === 'string') };
}

export interface EntrantName {
  qualifier_id: string;
  player_id: string;
  /** Null for a player reading it: only the team's coaches get the name. */
  first_name: string | null;
  last_name: string | null;
  /** An active member of the team. */
  on_team: boolean;
  /** Their team membership (`active`, `inactive`, `pending`, `removed`), or null with no membership row. */
  member_status?: string | null;
}

/**
 * Still on the team (Q11): active, or inactive or pending on it (injured, redshirt, awaiting approval). Only a removed
 * member, or one with no membership left, has left the team and goes out of the field as "Left team".
 */
export function stillMember(n: Pick<EntrantName, 'on_team' | 'member_status'>): boolean {
  return n.on_team || n.member_status === 'inactive' || n.member_status === 'pending';
}

/** The entrants of these qualifiers, with names for a coach and whether each is still on the team. Never throws. */
export async function readEntrantNames(
  sb: Sb,
  qualifierIds: readonly string[],
): Promise<{ rows: EntrantName[]; missing: boolean; error: ReadError | null }> {
  if (!qualifierIds.length) return { rows: [], missing: false, error: null };
  return readInSlices<EntrantName>(sb, 'golf_qualifier_entrant_names', qualifierIds);
}

export interface EntryReason {
  player_id: string;
  status: 'withdrawn' | 'disqualified';
  reason: string;
  set_at: string;
}

/** The WD and DQ reasons of one qualifier (a coach's read; RLS gives a player only their own). Never throws. */
export async function readEntryReasons(sb: Sb, qualifierId: string): Promise<{ rows: EntryReason[]; missing: boolean; error: ReadError | null }> {
  try {
    const res = await loose(sb).from('golf_qualifier_entry_reasons').select('player_id, status, reason, set_at').eq('qualifier_id', qualifierId);
    if (res.error) return { rows: [], ...failed(res.error) };
    return { rows: (res.data ?? []) as EntryReason[], missing: false, error: null };
  } catch (e) {
    return { rows: [], missing: false, error: { code: null, message: messageOf(e) } };
  }
}

export interface CorrectionRecord {
  player_id: string;
  round_number: number;
  /** Audit note only (what the board showed before, as the writer supplied it): shown in the log, never ranked on. */
  previous_total: number | null;
  total_score: number;
  score_to_par: number;
  note: string;
  corrected_by: string;
  corrected_at: string;
}

/** Every correction of one qualifier with its note, newest first (a coach's read; RLS gives a player their own). Never throws. */
export async function readCorrectionRecords(sb: Sb, qualifierId: string): Promise<{ rows: CorrectionRecord[]; missing: boolean; error: ReadError | null }> {
  try {
    const res = await loose(sb)
      .from('golf_qualifier_score_corrections')
      .select('player_id, round_number, previous_total, total_score, score_to_par, note, corrected_by, corrected_at')
      .eq('qualifier_id', qualifierId)
      .order('corrected_at', { ascending: false })
      .limit(500);
    if (res.error) return { rows: [], ...failed(res.error) };
    return { rows: (res.data ?? []) as CorrectionRecord[], missing: false, error: null };
  } catch (e) {
    return { rows: [], missing: false, error: { code: null, message: messageOf(e) } };
  }
}

/** The adjustment stores as one client, for the writes (the generated types don't carry them while the migration is held). */
export const adjustmentStore = loose;
