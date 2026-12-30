/**
 * Who hears that a tournament lineup was published. One place, so the notice the publish sends
 * (`src/app/golf/actions/tournaments.ts`) and the count on CoachHelm's publish card (`publish_lineup`) are the same people.
 *
 *   - Players have not seen a lineup yet (never published, or a reveal still ahead): every active player on the event's
 *     team, on the lineup or left off it.
 *   - Published again: only the players whose place changed, which is added, taken off, or moved to another role or spot.
 *   - Published before with nothing stored of what players saw: who changed can't be told, so everyone.
 */
export interface LineupSeat {
  player_id: string;
  role: string;
  slot: number | null;
}
export interface LineupPublished {
  lineup_published_at: string | null;
  /** The lineup as players read it since then (`golf_tournament_publish` stores it). */
  lineup_published_entries: unknown;
}
/** `changed` is null when every active player is told. */
export interface LineupAudience {
  first: boolean;
  changed: string[] | null;
}

/** The published lineup's seats, or null when nothing readable is stored. */
export function publishedSeats(stored: unknown): LineupSeat[] | null {
  if (!Array.isArray(stored)) return null;
  const seats: LineupSeat[] = [];
  for (const s of stored as Array<Partial<LineupSeat> | null>) {
    if (typeof s?.player_id !== 'string' || typeof s.role !== 'string') return null;
    seats.push({ player_id: s.player_id, role: s.role, slot: typeof s.slot === 'number' ? s.slot : null });
  }
  return seats;
}

const placeOf = (s: LineupSeat) => `${s.role}:${s.slot ?? ''}`;

export function lineupAudience(prior: LineupPublished, next: readonly LineupSeat[], now: number = Date.now()): LineupAudience {
  if (prior.lineup_published_at == null || Date.parse(prior.lineup_published_at) > now) return { first: true, changed: null };
  const seen = publishedSeats(prior.lineup_published_entries);
  if (!seen) return { first: false, changed: null };
  const was = new Map(seen.map((s) => [s.player_id, placeOf(s)]));
  const is = new Map(next.map((s) => [s.player_id, placeOf(s)]));
  return { first: false, changed: [...new Set([...was.keys(), ...is.keys()])].filter((id) => was.get(id) !== is.get(id)) };
}
