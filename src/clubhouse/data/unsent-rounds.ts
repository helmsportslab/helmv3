import type { createClient } from '@/lib/supabase/server';
import { GONE_AFTER_MS } from '../live/model';

/**
 * Rounds not sent in (RND-C19): a qualifier or tournament round with a score on it that nobody has saved for four hours and that was
 * never posted. Every other coach read asks for posted rounds only, and Live drops one not heard from in that time, so without this
 * a finished round a player forgot to post showed nowhere. Practice is left out (Nick, 22 Dec 2026).
 */
export interface ChUnsentRound {
  id: string;
  playerId: string;
  player: string;
  /** yyyy-mm-dd: the day it was played. */
  date: string;
  course: string | null;
  kind: 'qualifier' | 'tournament';
  /** The qualifier's name; null for a tournament round (it is linked once posted) and where the name isn't known. */
  event: string | null;
  qualifierId: string | null;
  qualifierRound: number | null;
  /** Holes with a score, of the holes the round is over. */
  scored: number;
  holes: number;
}

export interface ChUnsentRow {
  id: string;
  player_id: string;
  round_date: string;
  round_type: string | null;
  course_name: string | null;
  qualifier_id: string | null;
  qualifier_round_number: number | null;
  holes_played: number | null;
  updated_at: string | null;
  golf_holes: Array<{ hole_number: number; score: number | null }> | null;
}

const UNSENT_COLUMNS = 'id, player_id, round_date, round_type, course_name, qualifier_id, qualifier_round_number, holes_played, updated_at, golf_holes(hole_number, score)';
const EVENT_TYPES = ['qualifier', 'qualifying', 'tournament'];

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Posted = { player_id: string; qualifier_id?: string | null; qualifier_round_number?: number | null };

/** The rows a coach is told about, newest first: a score on the card, quiet for four hours, and that round not posted some other way. */
export function toUnsentRounds(
  rows: readonly ChUnsentRow[],
  o: { now: Date; names: ReadonlyMap<string, string>; events?: ReadonlyMap<string, string>; posted?: readonly Posted[] },
): ChUnsentRound[] {
  const slot = (r: Posted) => (r.qualifier_id && r.qualifier_round_number != null ? `${r.player_id}:${r.qualifier_id}:${r.qualifier_round_number}` : null);
  const sentIn = new Set((o.posted ?? []).map(slot).filter(Boolean));
  return rows
    .flatMap((r): ChUnsentRound[] => {
      const player = o.names.get(r.player_id);
      const scored = (r.golf_holes ?? []).filter((h) => h.score != null).length;
      const quiet = r.updated_at != null && o.now.getTime() - Date.parse(r.updated_at) >= GONE_AFTER_MS;
      const s = slot(r);
      if (!player || !scored || !quiet || !EVENT_TYPES.includes(r.round_type ?? '') || (s && sentIn.has(s))) return [];
      return [
        {
          id: r.id,
          playerId: r.player_id,
          player,
          date: r.round_date.slice(0, 10),
          course: r.course_name,
          kind: r.round_type === 'tournament' ? 'tournament' : 'qualifier',
          event: (r.qualifier_id && o.events?.get(r.qualifier_id)) || null,
          qualifierId: r.qualifier_id,
          qualifierRound: r.qualifier_round_number,
          scored,
          holes: Math.max(r.holes_played ?? 18, scored),
        },
      ];
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.player.localeCompare(b.player) || a.id.localeCompare(b.id)));
}

/** The team's open qualifier and tournament rounds, this season's or one qualifier's, not saved in the last four hours. */
export async function readUnsentRows(supabase: Supabase, a: { teamId: string; now: Date; since?: string; qualifierId?: string }): Promise<{ data: ChUnsentRow[]; error: unknown }> {
  let q = supabase
    .from('golf_rounds')
    .select(UNSENT_COLUMNS)
    .eq('team_id', a.teamId)
    .eq('is_test', false)
    .eq('status', 'in_progress')
    .in('round_type', EVENT_TYPES)
    .lt('updated_at', new Date(a.now.getTime() - GONE_AFTER_MS).toISOString());
  if (a.since) q = q.gte('round_date', a.since);
  if (a.qualifierId) q = q.eq('qualifier_id', a.qualifierId);
  const res = await q.order('round_date', { ascending: false }).limit(200);
  return res.error ? { data: [], error: res.error } : { data: (res.data ?? []) as unknown as ChUnsentRow[], error: null };
}
