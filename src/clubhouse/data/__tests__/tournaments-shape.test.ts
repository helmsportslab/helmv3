import { describe, expect, it } from 'vitest';
import { tourFixture } from '../../preview/fixtures-tournaments';
import { teamFigure } from '../../screens/tournaments/format';
import type { ChTourEvent } from '../../screens/tournaments/types';
import { rowsOf } from '../../__tests__/tournament-rows';
import { classYear, linkedRoundOf, lineupStateOf, roundStatusOf, seasonIdOf, shapeEvent, shapeHoles } from '../tournaments-shape';

/**
 * The loaders' shaping, fed rows rebuilt from the preview fixture's events: the same scores must come back as the
 * same team math the fixture carries (Oakmont 287, 286, 285: 858, −6; Dogwood 6 count 5), so the real routes and the
 * preview agree.
 */
const ready = tourFixture('ready');
const NOW = '2026-10-14T16:00:00.000Z';

describe('shapeEvent: Oakmont (e33) from rows', () => {
  const fixture = ready.desks.e33!.event;
  const shaped = shapeEvent(rowsOf(fixture), NOW);

  it('scores 287, 286 and 285, 858 in all, 6 under, as the fixture does', () => {
    expect(shaped.team.rounds.map((r) => r.total)).toEqual([287, 286, 285]);
    expect(shaped.team.result).toMatchObject({ kind: 'complete', total: 858, toPar: -6 });
    expect(shaped.team.rounds.map((r) => r.par)).toEqual(fixture.team.rounds.map((r) => r.par));
    expect(shaped.team.result!.droppedTotal).toBe(fixture.team.result!.droppedTotal);
  });

  it('counts and drops the same players in every round, and keeps the individual out', () => {
    expect(shaped.team.rounds.map((r) => r.dropped)).toEqual(fixture.team.rounds.map((r) => r.dropped));
    expect(shaped.team.rounds.map((r) => [...r.counting].sort())).toEqual(fixture.team.rounds.map((r) => [...r.counting].sort()));
    const counts = (e: ChTourEvent) => e.playerRounds.map((p) => `${p.roundNumber}:${p.playerId}:${p.count}`).sort();
    expect(counts(shaped)).toEqual(counts(fixture));
  });

  it('places the field and adds the record the fixture shows (Bayside outside the division)', () => {
    expect(shaped.field?.teams.find((t) => t.us)).toMatchObject({ total: 858, place: '3' });
    expect(shaped.field?.teams.filter((t) => t.place === 'T6')).toHaveLength(2);
    expect(shaped.finish).toEqual(fixture.finish);
    expect(shaped.record).toEqual({ w: 10, l: 2, t: 0 });
  });

  it('reads the event as complete and official, with the lineup locked', () => {
    expect(shaped).toMatchObject({ status: 'complete', trust: 'official', mood: 'result', seasonId: '2026-27' });
    expect(shaped.rounds.every((r) => r.status === 'official')).toBe(true);
    expect(shaped.lineup.status).toBe('locked');
    expect(shaped.coverage).toEqual(fixture.coverage);
  });

  it('final without the official mark reads final, not official', () => {
    const final = shapeEvent(rowsOf(fixture, { official: false }), NOW);
    expect(final.trust).toBe('final');
    expect(final.rounds.every((r) => r.status === 'final')).toBe(true);
  });

  it('an entered score is the coach’s, with no holes or shots', () => {
    const entered = shapeEvent(rowsOf(fixture, { entered: true }), NOW);
    expect(entered.team.result?.total).toBe(858);
    expect(entered.playerRounds.every((p) => p.source === 'coach' && !p.holesKnown && !p.shotData && p.roundId === null)).toBe(true);
  });
});

describe('shapeEvent: an event with a round still missing (TRN-C15)', () => {
  const fixture = ready.desks.e33!.event;
  const last = fixture.rounds[2]!.roundEventId;
  /** Oakmont before anyone, us or the field, has a third round. */
  const early = () => {
    const raw = rowsOf(fixture, { official: false });
    raw.rounds = raw.rounds.map((r) => (r.round_event_id === last ? { ...r, status: 'upcoming' as const } : r));
    raw.playerRounds = raw.playerRounds.filter((p) => p.round_event_id !== last);
    raw.fieldScores = raw.fieldScores.filter((s) => s.round_number !== 3);
    raw.fieldTeams = raw.fieldTeams.map((f) => ({ ...f, final_total: null, final_place: null, final_place_tied: false }));
    return raw;
  };

  it('gives the total and the place on the two rounds that are in, and never as the event’s own', () => {
    const e = shapeEvent(early(), NOW);
    const two = fixture.field!.teams.filter((t) => t.rounds[0] != null && t.rounds[1] != null).map((t) => ({ us: t.us, total: t.rounds[0]! + t.rounds[1]! }));
    const better = two.filter((t) => t.total < 573).length;
    expect(e.team.result).toMatchObject({ kind: 'live', total: null, through: { rounds: 2, of: 3, total: 573, among: two.length } });
    expect(Number(e.team.result!.through!.place!.replace('T', ''))).toBe(better + 1);
    expect(e.finish).toBeNull();
    expect(e.record).toBeNull();
    expect(teamFigure(e)).toMatchObject({ total: 573, through: 'through 2 of 3 rounds' });
  });

  it('a team with only one of those rounds is not ranked, and a cancelled round is not waited for', () => {
    const raw = early();
    const them = raw.fieldTeams.find((f) => !f.is_us)!.id;
    const all = shapeEvent(raw, NOW).team.result!.through!.among;
    raw.fieldScores = raw.fieldScores.filter((s) => !(s.field_team_id === them && s.round_number === 2));
    expect(shapeEvent(raw, NOW).team.result!.through!.among).toBe(all - 1);
    raw.rounds = raw.rounds.map((r) => (r.round_event_id === last ? { ...r, cancelled: true } : r));
    expect(shapeEvent(raw, NOW).team.result).toMatchObject({ kind: 'complete', total: 573, through: null });
  });
});

describe('shapeEvent: a disqualification under review (owner rule 2026-10-28)', () => {
  const fixture = ready.desks.e33!.event;
  /** Oakmont with Theo's round-1 70, a counting score, marked as `status`. */
  const withTheo = (status: 'dq' | 'dq_pending') => {
    const raw = rowsOf(fixture);
    raw.playerRounds = raw.playerRounds.map((p) => (p.player_id === 'theo' && p.round_event_id === 'e33-r1' ? { ...p, status } : p));
    return shapeEvent(raw, NOW);
  };
  const pending = withTheo('dq_pending');
  const confirmed = withTheo('dq');

  it('leaves the provisional DQ out of the team score, so round 1 is 292 and the event 863, as if the DQ stands', () => {
    expect(pending.team.rounds.map((r) => r.total)).toEqual([292, 286, 285]);
    expect(pending.team.result).toMatchObject({ kind: 'complete', total: 863, toPar: -1 });
    expect(pending.team.rounds[0]).toMatchObject({ dropped: ['theo'], counting: ['eli', 'sofia', 'ava', 'jonah'] });
  });

  it('gives every team figure the confirmed DQ gives: rounds, result, field place and record', () => {
    expect(pending.team).toEqual(confirmed.team);
    expect(pending.field).toEqual(confirmed.field);
    expect(pending.finish).toEqual(confirmed.finish);
    expect(pending.record).toEqual(confirmed.record);
    expect(pending.field?.teams.find((t) => t.us)?.total).toBe(863);
  });

  it('keeps the round marked provisional (dq_pending), not counted', () => {
    const theo = pending.playerRounds.find((p) => p.playerId === 'theo' && p.roundNumber === 1);
    expect(theo).toMatchObject({ status: 'dq_pending', count: 'dropped' });
  });
});

describe('shapeEvent: the other formats', () => {
  it('scores Dogwood (e32) as 6 count 5', () => {
    const fixture = ready.desks.e32!.event;
    const shaped = shapeEvent(rowsOf(fixture), NOW);
    expect(shaped.format).toMatchObject({ kind: '6c5', players: 6, counting: 5 });
    expect(shaped.team.rounds.map((r) => r.total)).toEqual(fixture.team.rounds.map((r) => r.total));
    expect(shaped.team.rounds.every((r) => r.counting.length === 5 && r.dropped.length === 1)).toBe(true);
  });

  it('an upcoming event has no team rounds, no result, and a draft lineup', () => {
    const fixture = ready.desks.e34!.event;
    const raw = rowsOf(fixture, { official: false });
    raw.t.lineup_locked_at = null;
    raw.t.lineup_published_at = null;
    raw.rounds = raw.rounds.map((r) => ({ ...r, status: 'upcoming' }));
    raw.playerRounds = [];
    raw.entries = [{ tournament_id: fixture.id, team_id: 'team', player_id: 'theo', role: 'lineup', slot: 1 }];
    const shaped = shapeEvent(raw, NOW);
    expect(shaped).toMatchObject({ status: 'upcoming', trust: 'upcoming', mood: 'prep', team: { rounds: [], result: null } });
    expect(shaped.lineup).toMatchObject({ status: 'draft', set: 1, of: 5, seen: null });
  });
});

describe('the small mappings', () => {
  it('seasons run August to July', () => {
    expect(seasonIdOf('2026-10-05')).toBe('2026-27');
    expect(seasonIdOf('2027-03-01')).toBe('2026-27');
    expect(seasonIdOf('2026-07-31')).toBe('2025-26');
  });

  it('suspended reads suspended; final is official only with the mark', () => {
    expect(roundStatusOf('suspended_weather', false)).toBe('suspended');
    expect(roundStatusOf('final', true)).toBe('official');
    expect(roundStatusOf('final', false)).toBe('final');
  });

  it('class years from the graduation year', () => {
    expect(classYear(2027, 2027)).toBe('Senior');
    expect(classYear(2029, 2027)).toBe('Sophomore');
    expect(classYear(2026, 2027)).toBe('Graduated 2026');
    expect(classYear(null, 2027)).toBe('');
  });

  it('an individual event counts everyone entered, an old lineup spot too, as the lineup page does', () => {
    const fixture = ready.desks.e33!.event;
    const raw = rowsOf(fixture, { official: false });
    const one = raw.entries.find((e) => e.role === 'lineup')!;
    const entries = [one, { ...one, player_id: 'p-solo', role: 'individual' as const }, { ...one, player_id: 'p-alt', role: 'alternate' as const }];
    expect(lineupStateOf(raw.t, raw.rounds, entries, { ...fixture.format, kind: 'individual' }, NOW)).toMatchObject({ set: 2, of: 2 });
    expect(lineupStateOf(raw.t, raw.rounds, entries, fixture.format, NOW)).toMatchObject({ set: 1, of: fixture.format.players });
  });

  it('a lineup published for later is scheduled', () => {
    const fixture = ready.desks.e34!.event;
    const raw = rowsOf(fixture, { official: false });
    raw.t.lineup_locked_at = null;
    raw.t.lineup_published_at = '2026-10-16T22:00:00.000Z';
    expect(lineupStateOf(raw.t, raw.rounds, [], fixture.format, NOW)).toMatchObject({ status: 'scheduled', publishAt: '2026-10-16T22:00:00.000Z', publishedAt: null });
  });

  it('holes come from the linked cards; a totals-only round is listed apart', () => {
    const fixture = ready.desks.e33!.event;
    const shaped = shapeEvent(rowsOf(fixture), NOW);
    const first = shaped.playerRounds[0]!;
    const holes = Array.from({ length: 18 }, (_, i) => ({ round_id: first.roundId!, hole_number: i + 1, par: 4, score: i === 0 ? first.total! - 17 * 4 : 4 }));
    const ledger = shapeHoles(shaped, holes);
    expect(ledger.cards).toHaveLength(1);
    expect(ledger.cards[0]!.holes.reduce((s, h) => s + (h.strokes ?? 0), 0)).toBe(first.total);
    expect(ledger.totalsOnly.length).toBe(shaped.playerRounds.filter((p) => p.total != null).length - 1);
  });
});

describe('linkedRoundOf (a tournament scored hole by hole)', () => {
  const r = (over: Partial<{ status: string | null; total_score: number | null; holes_played: number | null }> = {}) => ({ status: 'in_progress', total_score: null, strokes_gained_total: null, holes_played: 18, ...over });

  it('a round in progress with every hole scored is a finished card: its total is the holes’ sum', () => {
    expect(linkedRoundOf(r(), { n: 18, sum: 74 }, true)).toEqual({ total: 74, completed: true, submitted: false, holes: true, shots: false });
  });

  it('a round with holes still to play has no total yet', () => {
    expect(linkedRoundOf(r(), { n: 11, sum: 40 }, true)).toMatchObject({ total: null, completed: false });
    expect(linkedRoundOf(r(), undefined, false)).toMatchObject({ total: null, completed: false, holes: false });
  });

  it('a nine-hole round is full at nine', () => {
    expect(linkedRoundOf(r({ holes_played: 9 }), { n: 9, sum: 38 }, true)).toMatchObject({ total: 38, completed: true });
  });

  it('a completed round keeps its own total, whatever the holes add to', () => {
    expect(linkedRoundOf(r({ status: 'completed', total_score: 71 }), { n: 18, sum: 99 }, true)).toMatchObject({ total: 71, completed: true });
  });

  it('a posted nine never counts in an eighteen-hole event, and says how many holes it has', () => {
    const nine = r({ status: 'completed', total_score: 38, holes_played: 9 });
    expect(linkedRoundOf(nine, { n: 9, sum: 38 }, true, 18)).toEqual({ total: null, completed: false, submitted: true, holes: true, shots: false, wrongHoles: 9 });
    expect(linkedRoundOf(nine, { n: 9, sum: 38 }, true, 9)).toMatchObject({ total: 38, completed: true });
  });

  it('a posted eighteen never counts in a nine-hole event', () => {
    expect(linkedRoundOf(r({ status: 'completed', total_score: 74 }), { n: 18, sum: 74 }, true, 9)).toMatchObject({ total: null, completed: false, wrongHoles: 18 });
  });

  it('an open card is finished at the event’s holes, not at the round’s own', () => {
    expect(linkedRoundOf(r({ holes_played: 9 }), { n: 9, sum: 38 }, true, 18)).toMatchObject({ total: null, completed: false });
    expect(linkedRoundOf(r({ holes_played: 9 }), { n: 18, sum: 76 }, true, 18)).toMatchObject({ total: 76, completed: true });
  });

  it('a round that doesn’t say how many holes it has keeps its total', () => {
    expect(linkedRoundOf(r({ status: 'completed', total_score: 71, holes_played: null }), undefined, false, 18)).toMatchObject({ total: 71, completed: true });
  });
});

describe('shapeEvent: a nine linked to an eighteen-hole round', () => {
  it('leaves the nine out of the team score and says why, rather than counting 38 as a round', () => {
    const raw = rowsOf(ready.desks.e33!.event);
    const theo = raw.playerRounds.find((p) => p.player_id === 'theo' && p.round_event_id === 'e33-r1')!;
    raw.linked = { ...raw.linked, [theo.round_id!]: linkedRoundOf({ status: 'completed', total_score: 38, strokes_gained_total: null, holes_played: 9 }, { n: 9, sum: 38 }, true, 18) };
    const shaped = shapeEvent(raw, NOW);
    // As a disqualified 70 does: the next score counts instead.
    expect(shaped.team.rounds[0]!.total).toBe(292);
    expect(shaped.playerRounds.find((p) => p.playerId === 'theo' && p.roundNumber === 1)).toMatchObject({ total: null, toPar: null, wrongHoles: 9 });
  });
});
