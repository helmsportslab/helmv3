import type { SupabaseClient } from '@supabase/supabase-js';
import { chReport } from '../lib/track';
import type { ChClassDay, ChClassTerm, ChMyClassDay } from '@/lib/golf/class-day-shape';
import { emptyIfNotApplied, readMyClassDay, readScheduleCoverage, readTeamClassDay, readTeamTerms, type ChScheduleCoverage, type RowsQuery } from './class-day-read';

export { isUnavailable, readMyClassDay, readTeamClassDay, type ChClassRead, type ChScheduleCoverage } from './class-day-read';

/**
 * P-10 class awareness: the client-safe reads. Nothing here imports a server-only module, so the hooks and the
 * screens run the same code the tests do.
 *
 * The migrations are held, and the generated Supabase types list neither the RPCs nor the new tables until they are
 * applied, so every call is cast (the way the Classes import calls golf_import_player_classes). A missing function or
 * table (PGRST202, 42883, 42P01), a refused call (42501) and a payload that does not parse all read as "no class
 * status": the safe direction, so shipping the app before the migrations is invisible.
 */

/** `loadTeamClassDay` and `loadMyClassDay` for callers that only want the value: null for unavailable and for an error. */
export async function loadTeamClassDay(sb: SupabaseClient, teamId: string, on?: string): Promise<ChClassDay | null> {
  const r = await readTeamClassDay(sb, teamId, on);
  return r.kind === 'ok' ? r.value : null;
}
export async function loadMyClassDay(sb: SupabaseClient, on?: string): Promise<ChMyClassDay | null> {
  const r = await readMyClassDay(sb, on);
  return r.kind === 'ok' ? r.value : null;
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

/** A read below that answers null ("could not read"): every caller is a browser component, so it is reported here, once. */
function reportUnread(surface: string, action: string, error: unknown, severity: 'low' | 'medium'): null {
  const err = error instanceof Error ? error : new Error((error as { message?: string } | null)?.message || `${action} read failed`);
  chReport(err, { surface, action, severity });
  return null;
}

/** What a failed read of a held table answers: an empty list when the table is not applied yet, otherwise null ("could not read"), so a caller keeps what it had. */
export const emptyOrUnread = <T>(error: { code?: string } | null): T[] | null => (emptyIfNotApplied(error) ? [] : null);

/** The team's terms, newest first. Empty when the table is not applied or none is saved; null when the read failed. */
export async function loadTeamTerms(sb: SupabaseClient, teamId: string): Promise<ChClassTerm[] | null> {
  const read = await readTeamTerms(sb, teamId);
  if (read.kind === 'error') return reportUnread('home.classLine', 'loadTeamTerms', read.error, 'low');
  return read.kind === 'ok' ? read.value : null;
}

export type ChTeamBreak = { id: string; startsOn: string; endsOn: string; label: string | null };

/** The team's no-class ranges that have not ended (`fromDay` onward), soonest first. Empty when the table is not applied; null when the read failed. */
export async function loadTeamBreaks(sb: SupabaseClient, teamId: string, fromDay: string): Promise<ChTeamBreak[] | null> {
  try {
    const query = (sb as unknown as { from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { is: (c: string, v: null) => { eq: (c: string, v: string) => { gte: (c: string, v: string) => { order: (c: string, o: { ascending: boolean }) => RowsQuery } } } } } } })
      .from('golf_class_exceptions')
      .select('id, starts_on, ends_on, label')
      .eq('team_id', teamId)
      .is('player_id', null)
      .eq('kind', 'off')
      .gte('ends_on', fromDay)
      .order('starts_on', { ascending: true });
    const { data, error } = await query;
    if (error) return emptyOrUnread<ChTeamBreak>(error) ?? reportUnread('classes.breaks', 'loadTeamBreaks', error, 'medium');
    if (!Array.isArray(data)) return null;
    const out: ChTeamBreak[] = [];
    for (const r of data as Record<string, unknown>[]) {
      const id = str(r.id);
      const startsOn = str(r.starts_on);
      const endsOn = str(r.ends_on);
      if (id && startsOn && endsOn) out.push({ id, startsOn, endsOn, label: str(r.label) });
    }
    return out;
  } catch (error) {
    return reportUnread('classes.breaks', 'loadTeamBreaks', error, 'medium');
  }
}

/** `readScheduleCoverage` for the browser: null when it can't be read, reported once. */
export async function loadScheduleCoverage(sb: SupabaseClient, teamId: string, playerIds: readonly string[], todayIso: string): Promise<ChScheduleCoverage | null> {
  const read = await readScheduleCoverage(sb, teamId, playerIds, todayIso);
  if (read.kind === 'error') return reportUnread('home.classLine', 'loadScheduleCoverage', read.error, 'low');
  if (read.kind !== 'ok') return null;
  if (read.value.termsError) reportUnread('home.classLine', 'loadTeamTerms', read.value.termsError, 'low');
  return read.value.coverage;
}
