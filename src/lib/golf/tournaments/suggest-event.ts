import type { TourLinkCandidateRow } from '../tournaments-tables';

/** Tournament rounds several players posted at one course on the same or back to back days, linked to no tournament (RND-C36). */
export interface TourEventSuggestion {
  /** Stable while the group holds the same rounds: what a "Not one event" answer is kept under. */
  key: string;
  course: string;
  start: string;
  end: string;
  playerIds: string[];
  roundIds: string[];
}

/** One round of the event to make: its day and the rounds played in it, at most one a player. */
export interface TourEventPlanRound {
  date: string;
  rounds: Array<{ playerId: string; roundId: string }>;
}

/** "Several players": two on one course can be a match or a pairing, three is a team's event. */
export const SUGGEST_MIN_PLAYERS = 3;
/** The event's own limits (golf_tournament_create: one to six rounds; entries: twenty players). */
const MAX_ROUNDS = 6;
const MAX_PLAYERS = 20;

type Candidate = Pick<TourLinkCandidateRow, 'round_id' | 'player_id' | 'round_date' | 'course_name' | 'holes_played'>;
type Span = { start_date: string; end_date: string };

const dayOf = (d: string) => d.slice(0, 10);
const dayNumber = (d: string) => Date.parse(`${dayOf(d)}T00:00:00Z`) / 86_400_000;
const courseKey = (c: Candidate) => c.course_name?.trim().replace(/\s+/g, ' ').toLowerCase() ?? '';

/**
 * The event's rounds in order. A player with two cards on one day played two rounds of it, so that day holds two; `order` settles which
 * came first (the order the rounds were started in). Null when the group is more than an event can hold,
 * or mixes nines and eighteens: every round of an event has the same holes, so a nine would stand as a full card in it.
 */
export function planTourEvent(rounds: readonly Candidate[], order: ReadonlyMap<string, string> = new Map()): TourEventPlanRound[] | null {
  if (new Set(rounds.map((r) => r.holes_played ?? 18)).size > 1) return null;
  const plan: TourEventPlanRound[] = [];
  for (const date of [...new Set(rounds.map((r) => dayOf(r.round_date)))].sort()) {
    const slots: TourEventPlanRound[] = [];
    const taken = new Map<string, number>();
    const onDay = rounds
      .filter((r) => dayOf(r.round_date) === date)
      .sort((a, b) => (order.get(a.round_id) ?? '').localeCompare(order.get(b.round_id) ?? '') || a.round_id.localeCompare(b.round_id));
    for (const r of onDay) {
      const n = taken.get(r.player_id) ?? 0;
      taken.set(r.player_id, n + 1);
      (slots[n] ??= { date, rounds: [] }).rounds.push({ playerId: r.player_id, roundId: r.round_id });
    }
    plan.push(...slots);
  }
  return plan.length > 0 && plan.length <= MAX_ROUNDS && new Set(rounds.map((r) => r.player_id)).size <= MAX_PLAYERS ? plan : null;
}

/**
 * The newest group worth asking about, or null. Rounds with no course name are never grouped (nothing says they were played together),
 * 9 and 18 hole cards never share an event, and a group that meets a tournament already on the calendar is left to Link rounds.
 */
export function suggestTourEvent(candidates: readonly Candidate[], input: { since: string; tournaments: readonly Span[] }): TourEventSuggestion | null {
  const groups = new Map<string, Candidate[]>();
  for (const c of candidates) {
    if (!courseKey(c) || dayOf(c.round_date) < input.since) continue;
    const key = `${courseKey(c)}|${c.holes_played ?? 18}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const found: TourEventSuggestion[] = [];
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => dayOf(a.round_date).localeCompare(dayOf(b.round_date)) || a.round_id.localeCompare(b.round_id));
    let run: Candidate[] = [];
    const close = () => {
      const playerIds = [...new Set(run.map((r) => r.player_id))];
      if (playerIds.length < SUGGEST_MIN_PLAYERS || !planTourEvent(run)) return;
      const start = dayOf(run[0]!.round_date);
      const end = dayOf(run.at(-1)!.round_date);
      if (input.tournaments.some((t) => dayOf(t.start_date) <= end && dayOf(t.end_date) >= start)) return;
      const roundIds = run.map((r) => r.round_id);
      found.push({ key: [...roundIds].sort().join(','), course: run[0]!.course_name!.trim(), start, end, playerIds, roundIds });
    };
    for (const c of sorted) {
      const last = run.at(-1);
      if (last && dayNumber(c.round_date) - dayNumber(last.round_date) > 1) {
        close();
        run = [];
      }
      run.push(c);
    }
    close();
  }
  return found.sort((a, b) => b.end.localeCompare(a.end) || a.key.localeCompare(b.key))[0] ?? null;
}
