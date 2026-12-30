import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { deskRows } from '../desk-model';
import { resultsCsv } from '../export';
import { candidateStats } from '../lineup-model';
import { scoreCounts } from '../scoring';
import type { ChTourEvent, ChTourPlayerRound } from '../types';
import { WhoCounted } from '../WhoCounted';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

/**
 * TRN-C14: one player with 72, then 38 in a round that was washed out, then 40 on the way to withdrawing. The player
 * finished one round, 72, and every place that adds up a player's scores says so.
 */
const desk = tourFixture('ready').desks.e33!;
const who = desk.event.entries.find((e) => e.role === 'lineup')!;
const three = [0, 1, 2].map((i) => desk.event.rounds[i] ?? desk.event.rounds[0]!).map((r, i) => ({ ...r, number: i + 1, roundEventId: `r${i + 1}`, cancelled: i === 1 ? ('washed_out' as const) : undefined }));
const like = desk.event.playerRounds.find((p) => p.playerId === who.playerId)!;
const mine = (n: number, over: Partial<ChTourPlayerRound>): ChTourPlayerRound => ({ ...like, roundNumber: n, roundEventId: `r${n}`, role: 'lineup', status: 'ok', count: 'none', ...over });
const event: ChTourEvent = {
  ...desk.event,
  status: 'complete',
  rounds: three,
  entries: [who],
  playerRounds: [mine(1, { total: 72, toPar: 0, count: 'counted' }), mine(2, { total: 38, toPar: 2 }), mine(3, { total: 40, toPar: 4, status: 'wd' })],
};

describe('a player’s own total', () => {
  it('has one rule: an ok score in a round that was not cancelled', () => {
    expect(event.playerRounds.map((p, i) => scoreCounts(p, three[i]))).toEqual([true, false, false]);
    expect(scoreCounts(null, three[0])).toBe(false);
    expect(scoreCounts({ status: 'ok', total: null }, three[0])).toBe(false);
  });

  it('is 72 over one round on the desk and in the results file', () => {
    const row = deskRows(event, desk.players)[0]!;
    expect(row.total).toBe(72);
    expect([row.counted, row.played]).toEqual([1, 2]);
    const csv = resultsCsv({ event, players: desk.players, teamName: 'Demo University' }, '2026-11-15');
    const line = csv.rows.find((r) => r[0] === 'Player')!;
    expect(line.slice(5)).toEqual([72, '38 (cancelled)', 'WD', 72, 0, '1 of 2']);
  });

  it('leaves the washed out and withdrawn scores out of the lineup builder’s form', () => {
    expect(candidateStats(who.playerId, [event], 'another', []).form.map((f) => f.toPar)).toEqual([0]);
  });

  it('still shows the washed out score, marked as not counting', () => {
    render(<WhoCounted event={event} rows={deskRows(event, desk.players)} round="all" view="team" phone={false} onOpen={() => {}} />);
    expect(screen.getByRole('button', { name: /round 2: 38, cancelled, doesn’t count/ })).toBeInTheDocument();
    expect(screen.getByText('Round 2 was cancelled, so its scores don’t count.')).toBeInTheDocument();
  });
});
