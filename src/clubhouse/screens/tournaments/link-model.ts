/**
 * The link inbox's pure half: which rows are still to do, the words for a suggestion's confidence, and the event round a
 * row starts on. No React. The match itself is `links.ts` (the loader runs it); this only reads its answer.
 */
import type { ChTourLinkCandidate, ChTourLinksData } from './types';

export const CONFIDENCE_WORDS: Record<'high' | 'medium' | 'low', { label: string; why: string }> = {
  high: { label: 'High', why: 'Same day and course' },
  medium: { label: 'Medium', why: 'Same day, a different course' },
  low: { label: 'Low', why: 'A day away' },
};

/** The rows still to do: a row linked or dismissed in this session leaves at once, before the page re-reads. */
export function openCandidates(candidates: readonly ChTourLinkCandidate[], gone: ReadonlySet<string>): ChTourLinkCandidate[] {
  return candidates.filter((c) => !gone.has(c.roundId));
}

/** Said in place of the match's own words when the coach has to choose (a 36-hole day with no start times). */
export const PICK_WORDS = 'Two rounds that day, check the order';

/** The event and round a row starts on: its suggestion when only one fits, else nothing (the coach picks). */
export function startingPick(c: ChTourLinkCandidate, events: ChTourLinksData['events']): { eventId: string; roundEventId: string } | null {
  const s = c.suggestion;
  if (!s || s.ambiguous) return null;
  const event = events.find((e) => e.id === s.eventId);
  const round = event?.rounds.find((r) => r.roundEventId === s.roundEventId) ?? event?.rounds.find((r) => r.number === s.roundNumber);
  return event && round ? { eventId: event.id, roundEventId: round.roundEventId } : null;
}

/**
 * The rows "Link 8 sure matches" takes: same day and course, only one round it can be, and not a row whose pick the
 * coach has changed. Each with the event round it goes to; everything else stays for the coach.
 */
export function sureMatches(rows: readonly ChTourLinkCandidate[], events: ChTourLinksData['events'], changed: ReadonlySet<string>): ChSureLink[] {
  return rows.flatMap((c) => {
    const start = c.suggestion?.confidence === 'high' && !changed.has(c.roundId) ? startingPick(c, events) : null;
    return start ? [{ roundId: c.roundId, playerId: c.playerId, roundEventId: start.roundEventId }] : [];
  });
}

export interface ChSureLink {
  roundId: string;
  playerId: string;
  roundEventId: string;
}

/** Says so when the picked event round is on another day than the logged round; null when the days match. */
export function dayMismatch(c: Pick<ChTourLinkCandidate, 'date'>, round: { date: string } | undefined, day: (iso: string) => string): string | null {
  return round && round.date !== c.date ? `This round was played ${day(c.date)}, and that one is ${day(round.date)}.` : null;
}

/** "R2 · Oct 6 · Oakmont CC": a round in a Select. */
export function roundOption(r: { number: number; date: string; courseName: string }, day: (iso: string) => string): string {
  return [`R${r.number}`, day(r.date), r.courseName].filter(Boolean).join(' · ');
}
