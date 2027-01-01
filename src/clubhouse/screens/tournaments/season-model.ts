/**
 * What the season's widgets say (Events, History and a player's list), read from the events the loader already shaped. Pure
 * and client-safe. A team figure takes complete, uncancelled events only, and a round that was cancelled is never in one.
 */
import { scoreCounts } from './scoring';
import type { ChTourCandidate, ChTourEvent, ChTourLivePlayer, ChTourPlayer, ChTourPlayerData, ChTourRecord } from './types';

/** One event's place on a scoring chart: its team score against par, a round. */
export interface SeasonPoint {
  event: ChTourEvent;
  /** Team strokes to par per round (the counting scores against their par). */
  value: number;
  rounds: number;
}

const finished = (e: ChTourEvent) => e.status === 'complete' && !e.cancelled && e.team.result?.kind === 'complete';

/** The season's finished events with a whole team score, oldest first, each as strokes to par a round. */
export function seasonPoints(events: readonly ChTourEvent[], seasonId: string): SeasonPoint[] {
  return events
    .filter((e) => e.seasonId === seasonId && finished(e) && e.team.result?.toPar != null)
    .map((event) => {
      const rounds = event.team.rounds.filter((r) => r.kind === 'complete').length;
      return { event, value: (event.team.result!.toPar as number) / Math.max(rounds, 1), rounds };
    })
    .filter((p) => p.rounds > 0)
    .sort((a, b) => a.event.startDate.localeCompare(b.event.startDate));
}

/** Strokes to par a round over every round of the points, so a three-round event weighs three. Null with none. */
export function pointsAverage(points: ReadonlyArray<Pick<SeasonPoint, 'value' | 'rounds'>>): number | null {
  const rounds = points.reduce((n, p) => n + p.rounds, 0);
  return rounds ? points.reduce((s, p) => s + p.value * p.rounds, 0) / rounds : null;
}

/** The season before: "2026-27" is "2025-26". */
export function seasonBefore(id: string): string {
  const y = Number(id.slice(0, 4)) - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}

/** The season the widgets speak for: this one once it has a finished event, else the one before it, named as such. */
export function shownSeason(events: readonly ChTourEvent[], current: string): { id: string; current: boolean } | null {
  if (seasonPoints(events, current).length) return { id: current, current: true };
  const before = seasonBefore(current);
  return seasonPoints(events, before).length ? { id: before, current: false } : null;
}

export interface CarryMark {
  key: string;
  eventId: string;
  roundNumber: number;
  counted: boolean;
  total: number | null;
}
export interface CarryRow {
  player: ChTourPlayer;
  counted: number;
  played: number;
  marks: CarryMark[];
}

/** Who the team score rests on: each lineup player's finished rounds this season and whether each counted, a tie for the last score included. */
export function carryRows(events: readonly ChTourEvent[], players: readonly ChTourPlayer[], seasonId: string): CarryRow[] {
  const rows = new Map<string, CarryMark[]>();
  for (const e of events.filter((x) => x.seasonId === seasonId && finished(x)).sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    for (const p of [...e.playerRounds].sort((a, b) => a.roundNumber - b.roundNumber)) {
      if (p.role !== 'lineup' || (p.count !== 'counted' && p.count !== 'tie' && p.count !== 'dropped')) continue;
      const list = rows.get(p.playerId) ?? [];
      list.push({ key: `${e.id}:${p.roundNumber}`, eventId: e.id, roundNumber: p.roundNumber, counted: p.count !== 'dropped', total: p.total });
      rows.set(p.playerId, list);
    }
  }
  return [...rows]
    .flatMap(([id, marks]) => {
      const player = players.find((x) => x.id === id);
      return player ? [{ player, marks, counted: marks.filter((m) => m.counted).length, played: marks.length }] : [];
    })
    .sort((a, b) => b.counted - a.counted || b.counted / b.played - a.counted / a.played || a.player.name.localeCompare(b.player.name));
}

export interface SeasonFinish {
  event: ChTourEvent;
  place: string;
  /** The teams the place is out of: those with a score, or the whole field once the host's place is past them. */
  of: number;
  /** "of 12", or "of 4 scored" where the field is larger than the scores entered. */
  words: string;
  /** 0 is first, 1 is last. */
  at: number;
}

/** What a place is out of, for the track and for the words beside it. */
function finishScale(f: NonNullable<ChTourEvent['finish']>): { of: number; words: string } {
  // A place past the teams scored is the host's own, so it is read against the field they gave.
  if (f.placeN > f.of) {
    const of = Math.max(f.field ?? 0, f.placeN);
    return { of, words: f.field != null && f.field >= f.placeN ? `of ${of}` : '' };
  }
  return { of: f.of, words: f.field != null && f.field > f.of ? `of ${f.of} scored` : `of ${f.of}` };
}

/** The season against the field: the record over every finished event with a field, and where each one ended, oldest first. */
export function seasonField(events: readonly ChTourEvent[], seasonId: string): { record: ChTourRecord; pct: number; finishes: SeasonFinish[] } | null {
  const mine = events.filter((e) => e.seasonId === seasonId && finished(e) && e.finish && e.finish.of > 1).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const record = mine.reduce((r, e) => ({ w: r.w + (e.record?.w ?? 0), l: r.l + (e.record?.l ?? 0), t: r.t + (e.record?.t ?? 0) }), { w: 0, l: 0, t: 0 });
  const games = record.w + record.l + record.t;
  if (!games) return null;
  return {
    record,
    pct: (record.w + record.t / 2) / games,
    finishes: mine.map((event) => {
      const { place, placeN } = event.finish!;
      const { of, words } = finishScale(event.finish!);
      return { event, place, of, words, at: Math.min(1, Math.max(0, (placeN - 1) / (of - 1))) };
    }),
  };
}

/** What a hole-by-hole ledger adds up to for the rows given: how many of each result, and the average on each par. */
export function holeMix(cards: ReadonlyArray<{ holes: ReadonlyArray<{ par: number; strokes: number | null }> }>): {
  holes: number;
  under: number;
  par: number;
  bogey: number;
  worse: number;
  byPar: Array<{ par: number; holes: number; toPar: number }>;
} | null {
  const played = cards.flatMap((c) => c.holes).filter((h): h is { par: number; strokes: number } => h.strokes != null && h.par > 0);
  if (!played.length) return null;
  const at = (f: (d: number) => boolean) => played.filter((h) => f(h.strokes - h.par)).length;
  return {
    holes: played.length,
    under: at((d) => d < 0),
    par: at((d) => d === 0),
    bogey: at((d) => d === 1),
    worse: at((d) => d > 1),
    byPar: [3, 4, 5].flatMap((par) => {
      const some = played.filter((h) => h.par === par);
      return some.length ? [{ par, holes: some.length, toPar: some.reduce((s, h) => s + h.strokes - h.par, 0) / some.length }] : [];
    }),
  };
}

/** The teams to show beside ours: the winner, then the run around our own row, in place order. Every one when the field is short. */
export function fieldAround<T extends { us: boolean; placeN: number | null; total: number | null }>(teams: readonly T[], keep = 6): { rows: T[]; gapAfterFirst: boolean } | null {
  const placed = teams.filter((t) => t.placeN != null && t.total != null).sort((a, b) => a.placeN! - b.placeN!);
  const us = placed.findIndex((t) => t.us);
  if (us < 0 || placed.length < 2) return null;
  if (placed.length <= keep) return { rows: placed, gapAfterFirst: false };
  const size = keep - 1;
  const from = Math.max(1, Math.min(us - Math.floor(size / 2), placed.length - size));
  return { rows: [placed[0]!, ...placed.slice(from, from + size)], gapAfterFirst: from > 1 };
}

// ── A player's own tournament golf ─────────────────────────────────────────────────────────────────────────────

type MyRow = ChTourPlayerData['list'][number];
export interface MyRound {
  key: string;
  eventId: string;
  eventName: string;
  startDate: string;
  roundNumber: number;
  total: number;
  toPar: number;
}

/** The player's own scored tournament rounds, oldest first. */
export function myRounds(rows: readonly MyRow[]): MyRound[] {
  return [...rows]
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .flatMap((x) =>
      (x.mine?.scores ?? []).flatMap((s) =>
        s.total != null && s.toPar != null ? [{ key: `${x.eventId}:${s.number}`, eventId: x.eventId, eventName: x.name, startDate: x.startDate, roundNumber: s.number, total: s.total, toPar: s.toPar }] : [],
      ),
    );
}

const avg = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** A run of rounds in figures: the average to par, the best round, and the average in each round of an event (first, second, third). */
export function myFigures(rounds: readonly MyRound[]): { average: number | null; best: MyRound | null; byRound: Array<{ round: number; average: number; n: number }> } {
  const numbers = [...new Set(rounds.map((r) => r.roundNumber))].sort((a, b) => a - b);
  return {
    average: avg(rounds.map((r) => r.toPar)),
    best: rounds.reduce<MyRound | null>((b, r) => (b == null || r.toPar < b.toPar ? r : b), null),
    byRound: numbers.map((round) => {
      const some = rounds.filter((r) => r.roundNumber === round).map((r) => r.toPar);
      return { round, average: avg(some)!, n: some.length };
    }),
  };
}

/** The scores a team round took, best first, and the first one it left out (`tie` is a score left out level with the last one in). */
export function roundSpread(event: ChTourEvent, roundNumber: number): { counted: number[]; out: number | null } {
  const round = event.rounds.find((r) => r.number === roundNumber);
  const rows = event.playerRounds.filter((p) => p.roundNumber === roundNumber && p.role === 'lineup' && scoreCounts(p, round));
  const take = (dropped: boolean) => rows.filter((p) => (p.count === 'dropped' || p.count === 'tie') === dropped && p.count !== 'none').map((p) => p.total as number).sort((a, b) => a - b);
  return { counted: take(false), out: take(true)[0] ?? null };
}

// ── A round in play ────────────────────────────────────────────────────────────────────────────────────────────

/** Where the count turns: the highest score that counts now and the lowest that doesn't, with the strokes between them. Null until both exist. */
export function countEdge(lanes: readonly ChTourLivePlayer[]): { last: ChTourLivePlayer; next: ChTourLivePlayer; gap: number } | null {
  const in_ = lanes.filter((l) => l.role === 'lineup' && l.toPar != null && (l.count === 'counted' || l.count === 'tie')).sort((a, b) => b.toPar! - a.toPar!);
  const out = lanes.filter((l) => l.role === 'lineup' && l.toPar != null && l.count === 'dropped' && l.status === 'ok').sort((a, b) => a.toPar! - b.toPar!);
  const last = in_[0];
  const next = out[0];
  return last && next ? { last, next, gap: next.toPar! - last.toPar! } : null;
}

/** Holes the lineup still has to play, out of all of its holes. Null while any card can't say how far it is: a typed total or a player with no linked round says nothing about the others. */
export function holesLeft(lanes: readonly ChTourLivePlayer[], holes: number): { left: number; of: number } | null {
  const playing = lanes.filter((l) => l.role === 'lineup' && l.status === 'ok');
  if (!playing.length || playing.some((l) => l.wrongHoles != null || l.thru == null)) return null;
  return { left: playing.reduce((n, l) => n + Math.max(0, holes - (l.thru ?? 0)), 0), of: playing.length * holes };
}

// ── A lineup being built ───────────────────────────────────────────────────────────────────────────────────────

/** The players picked so far, each with the average of their last team rounds, and what they have played at this course together. */
export function lineupForm(ids: readonly string[], candidates: ReadonlyMap<string, ChTourCandidate>): { rows: Array<{ playerId: string; average: number; rounds: number }>; average: number | null; course: { players: number; rounds: number; average: number | null } } {
  const picked = ids.flatMap((id) => candidates.get(id) ?? []);
  const rows = picked.flatMap((c) => {
    const scores = c.form.flatMap((f) => (f.toPar == null ? [] : [f.toPar]));
    return scores.length ? [{ playerId: c.playerId, average: avg(scores)!, rounds: scores.length }] : [];
  });
  const here = picked.filter((c) => c.course.rounds > 0);
  const scored = here.filter((c) => c.course.avgToPar != null);
  const weight = scored.reduce((n, c) => n + c.course.rounds, 0);
  return {
    rows,
    average: avg(rows.map((r) => r.average)),
    course: { players: here.length, rounds: here.reduce((n, c) => n + c.course.rounds, 0), average: weight ? scored.reduce((n, c) => n + c.course.avgToPar! * c.course.rounds, 0) / weight : null },
  };
}

// ── Seasons side by side ───────────────────────────────────────────────────────────────────────────────────────

/** A season in one line: its average, its record against other teams, and its best finish. Newest first, seasons with nothing finished left out. */
export function seasonLines(events: readonly ChTourEvent[], seasonIds: readonly string[]): Array<{ id: string; events: number; average: number; field: ReturnType<typeof seasonField>; best: SeasonFinish | null }> {
  return seasonIds.flatMap((id) => {
    const points = seasonPoints(events, id);
    const average = pointsAverage(points);
    if (average == null) return [];
    const field = seasonField(events, id);
    const best = field?.finishes.reduce<SeasonFinish | null>((b, f) => (b == null || f.at < b.at ? f : b), null) ?? null;
    return [{ id, events: points.length, average, field, best }];
  });
}

// ── An event, in the scores that made it ───────────────────────────────────────────────────────────────────────

export interface EventFact {
  key: 'low-round' | 'low-total' | 'spread' | 'close';
  /** Whose score it is; null where it is the team's. */
  playerId: string | null;
  value: number;
  /** The round it is about; null for the whole event. */
  round: number | null;
  /** Players level on it. */
  n: number;
}

/** What a finished event's scores say by themselves: the low round, the low total, the round with the widest counting scores and the closest count. */
export function eventFacts(event: ChTourEvent): EventFact[] {
  const on = (p: ChTourEvent['playerRounds'][number]) => scoreCounts(p, event.rounds.find((r) => r.number === p.roundNumber));
  const scores = event.playerRounds.filter((p) => on(p) && p.total != null);
  const out: EventFact[] = [];
  const low = scores.reduce<(typeof scores)[number] | null>((b, p) => (b == null || p.total! < b.total! ? p : b), null);
  if (low) out.push({ key: 'low-round', playerId: low.playerId, value: low.total!, round: low.roundNumber, n: scores.filter((p) => p.total === low.total).length });
  const played = event.rounds.filter((r) => !r.cancelled).length;
  const totals = [...new Set(scores.map((p) => p.playerId))]
    .map((id) => scores.filter((p) => p.playerId === id))
    .filter((xs) => xs.length === played && played > 1)
    .map((xs) => ({ id: xs[0]!.playerId, total: xs.reduce((n, p) => n + p.total!, 0) }))
    .sort((a, b) => a.total - b.total);
  const best = totals[0];
  if (best) out.push({ key: 'low-total', playerId: best.id, value: best.total, round: null, n: totals.filter((t) => t.total === best.total).length });
  const rounds = event.rounds.filter((r) => !r.cancelled).map((r) => ({ round: r.number, ...roundSpread(event, r.number) }));
  const wide = rounds.filter((r) => r.counted.length > 1).map((r) => ({ round: r.round, gap: r.counted[r.counted.length - 1]! - r.counted[0]! })).sort((a, b) => b.gap - a.gap)[0];
  if (wide && wide.gap > 0) out.push({ key: 'spread', playerId: null, value: wide.gap, round: wide.round, n: 1 });
  const close = rounds.filter((r) => r.out != null && r.counted.length).map((r) => ({ round: r.round, gap: r.out! - r.counted[r.counted.length - 1]! })).sort((a, b) => a.gap - b.gap)[0];
  if (close) out.push({ key: 'close', playerId: null, value: close.gap, round: close.round, n: 1 });
  return out;
}
