import type { SupabaseClient } from '@supabase/supabase-js';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { inferTermForImport } from '@/lib/golf/semester';
import { termToOffer } from '@/lib/golf/term-offer';
import { toClassDay, toMyClassDay, type ChClassDay, type ChClassTerm, type ChMyClassDay } from '@/lib/golf/class-day-shape';

/**
 * P-10 class awareness: the reads the server and the browser share (HOME-C16: Coach Home reads its class line with the
 * rest of the page). Nothing here reports an error: it answers one, and the caller reports it on its own side
 * (class-day.ts in the browser, home-class-line.ts on the server).
 */

type Failure = { code?: string; message?: string } | null;
type Rpc = (fn: string, args: object) => PromiseLike<{ data: unknown; error: Failure }>;
export type RowsQuery = PromiseLike<{ data: unknown; error: Failure }>;

/** Not applied yet, or not allowed: neither is an error worth showing, and neither is a failed read. */
export const isUnavailable = (error: Failure) => !!error && (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01' || error.code === '42501' || error.code === 'PGRST205');

const rpcOf = (sb: SupabaseClient): Rpc => (sb as unknown as { rpc: Rpc }).rpc.bind(sb);

export type ChClassRead<T> = { kind: 'ok'; value: T } | { kind: 'unavailable' } | { kind: 'error'; error: unknown };

/** The coach's payload for a team and a date (the class zone's today when omitted). */
export async function readTeamClassDay(sb: SupabaseClient, teamId: string, on?: string, fetchedAt: number = Date.now()): Promise<ChClassRead<ChClassDay>> {
  try {
    const { data, error } = await rpcOf(sb)('golf_team_class_day', { p_team_id: teamId, p_on: on ?? null });
    if (isUnavailable(error)) return { kind: 'unavailable' };
    if (error) return { kind: 'error', error };
    const day = toClassDay(data, fetchedAt);
    return day ? { kind: 'ok', value: day } : { kind: 'unavailable' };
  } catch (error) {
    return { kind: 'error', error };
  }
}

/** The player's own payload. */
export async function readMyClassDay(sb: SupabaseClient, on?: string, fetchedAt: number = Date.now()): Promise<ChClassRead<ChMyClassDay>> {
  try {
    const { data, error } = await rpcOf(sb)('golf_my_class_day', { p_on: on ?? null });
    if (isUnavailable(error)) return { kind: 'unavailable' };
    if (error) return { kind: 'error', error };
    const day = toMyClassDay(data, fetchedAt);
    return day ? { kind: 'ok', value: day } : { kind: 'unavailable' };
  } catch (error) {
    return { kind: 'error', error };
  }
}

/** The table or function is not there yet (its migration is held): the answer is "none saved", not a failed read. */
const NOT_APPLIED = new Set(['42P01', 'PGRST205', 'PGRST202', '42883']);
export const emptyIfNotApplied = (error: { code?: string } | null): boolean => !!error?.code && NOT_APPLIED.has(error.code);

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** The team's terms, newest first. Empty when the table is not applied or none is saved. */
export async function readTeamTerms(sb: SupabaseClient, teamId: string): Promise<ChClassRead<ChClassTerm[]>> {
  try {
    const query = (sb as unknown as { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { order: (c: string, o: { ascending: boolean }) => RowsQuery } } } })
      .from('golf_team_terms')
      .select('id, label, classes_start, classes_end, exams_end, time_zone')
      .eq('team_id', teamId)
      .order('classes_start', { ascending: false });
    const { data, error } = await query;
    if (error) return emptyIfNotApplied(error) ? { kind: 'ok', value: [] } : { kind: 'error', error };
    if (!Array.isArray(data)) return { kind: 'unavailable' };
    const out: ChClassTerm[] = [];
    for (const r of data as Record<string, unknown>[]) {
      const id = str(r.id);
      const label = str(r.label);
      const timeZone = str(r.time_zone);
      const classesStart = str(r.classes_start);
      const classesEnd = str(r.classes_end);
      const examsEnd = str(r.exams_end);
      if (id && label && timeZone && classesStart && classesEnd && examsEnd) out.push({ id, label, classesStart, classesEnd, examsEnd, timeZone, phase: 'classes' });
    }
    return { kind: 'ok', value: out };
  } catch (error) {
    return { kind: 'error', error };
  }
}

export type ChScheduleCoverage = {
  /** Players with at least one saved class (whatever its term or the sharing switch: the schedule exists). */
  players: number;
  /** The term whose dates the coach is asked for next (`termToOffer`), or null when every one is saved or over. */
  label: string | null;
  /** Players with a class in that term, one with no term on it counted in too. */
  inLabel: number;
};

/**
 * How many of the team's players have entered any schedule, and the term they still need dates for: what the Home line
 * says when no confirmed term covers today (the payload can't: with no term nobody is tracked), and what the Term
 * sheet prefills. The team's saved terms are read beside the classes; when they can't be (`termsError`), nothing is
 * asked for. Coaches read their players' classes directly (golf_classes_select_coaches). It counts schedules, never the
 * sharing switch, so a coach can't learn who turned sharing off from it.
 */
export async function readScheduleCoverage(sb: SupabaseClient, teamId: string, playerIds: readonly string[], todayIso: string): Promise<ChClassRead<{ coverage: ChScheduleCoverage; termsError?: unknown }>> {
  if (playerIds.length === 0) return { kind: 'ok', value: { coverage: { players: 0, label: null, inLabel: 0 } } };
  try {
    const have = new Set<string>();
    const inTerm = new Map<string, { label: string; players: Set<string> }>();
    // A class with no term on it is in the one a class added today would be.
    const untagged = inferTermForImport(todayIso);
    const saved = await readTeamTerms(sb, teamId);
    for (const ids of chunkIds(playerIds)) {
      const { data, error } = await (sb.from('golf_player_classes').select('player_id, semester').in('player_id', ids).limit(1000) as unknown as RowsQuery);
      if (error) return { kind: 'error', error };
      if (!Array.isArray(data)) return { kind: 'unavailable' };
      for (const r of data as { player_id: string; semester: string | null }[]) {
        have.add(r.player_id);
        const label = r.semester?.trim().replace(/\s+/g, ' ') || untagged;
        if (!label) continue;
        const key = label.toLowerCase();
        const seen = inTerm.get(key) ?? { label, players: new Set<string>() };
        seen.players.add(r.player_id);
        inTerm.set(key, seen);
      }
    }
    const label = saved.kind === 'ok' ? termToOffer([...inTerm.values()].map((t) => t.label), saved.value, todayIso) : null;
    const coverage = { players: have.size, label, inLabel: label ? (inTerm.get(label.toLowerCase())?.players.size ?? 0) : 0 };
    return { kind: 'ok', value: saved.kind === 'error' ? { coverage, termsError: saved.error } : { coverage } };
  } catch (error) {
    return { kind: 'error', error };
  }
}
