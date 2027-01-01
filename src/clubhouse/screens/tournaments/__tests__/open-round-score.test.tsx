import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { rowsOf } from '../../../__tests__/tournament-rows';
import { shapeEvent, shapeHoles, type TourHoleRow } from '../../../data/tournaments-shape';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { countsForTeam, playsRound } from '../import/plan';
import { buildLive } from '../live-model';
import { deskRows } from '../desk-model';
import { HoleGrid } from '../HoleGrid';
import type { ChTourEvent } from '../types';
import { WhoCounted, countWords } from '../WhoCounted';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

/** Oakmont's own rows (5 count 4 over three rounds, 858), changed one thing at a time. */
const desk = tourFixture('ready').desks.e33!;
const NOW = '2026-10-14T16:00:00.000Z';
const second = desk.event.rounds[1]!.roundEventId;
const lineup = desk.event.entries.filter((e) => e.role === 'lineup').map((e) => e.playerId);

function shaped(change: (raw: ReturnType<typeof rowsOf>) => void): ChTourEvent {
  const raw = rowsOf(desk.event, { official: false, entered: true });
  change(raw);
  return shapeEvent(raw, NOW);
}
const openWith = (typed: number) =>
  shaped((raw) => {
    raw.rounds = raw.rounds.map((r) => (r.round_event_id === second ? { ...r, status: 'live' as const } : r)).filter((r) => r.round_number < 3);
    const keep = new Set(lineup.slice(0, typed));
    raw.playerRounds = raw.playerRounds.filter((p) => p.round_event_id !== second || keep.has(p.player_id));
  });
const show = (event: ChTourEvent, round: 'all' | number) => render(<WhoCounted event={event} rows={deskRows(event, desk.players)} round={round} view="team" phone={false} onOpen={() => {}} />);

describe('a round still being scored', () => {
  it('has no team total with four of five in: the last player can still replace a score', () => {
    const e = openWith(4);
    expect(e.team.rounds[1]).toMatchObject({ kind: 'live', total: null, missing: [lineup[4]] });
    expect(e.team.result).toMatchObject({ kind: 'live', total: null });
    show(e, 2);
    expect(screen.getByText(/Round 2 is still open: 4 of 5 scores in\./)).toBeInTheDocument();
  });

  it('never reads “No score” beside a typed total', () => {
    const e = openWith(2);
    show(e, 2);
    expect(screen.getAllByText('Counting so far')).toHaveLength(2);
    for (const pr of e.playerRounds.filter((p) => p.roundNumber === 2 && p.total != null)) expect(countWords(pr, false, true)).not.toMatch(/no score/i);
  });

  it('keeps the closed round’s words', () => {
    show(openWith(5), 1);
    expect(screen.getAllByText('Counted')).toHaveLength(4);
  });
});

describe('a substitute', () => {
  it('has a row marked with the round played, and the counted scores add up to the team total', () => {
    const out = lineup[4]!;
    const e = shaped((raw) => {
      raw.roundLineups = lineup.map((id, i) => ({ round_event_id: second, team_id: 'team', player_id: i === 4 ? 'sub-1' : id, role: 'lineup', slot: i + 1 }) as (typeof raw.roundLineups)[number]);
      raw.playerRounds = raw.playerRounds.map((p) => (p.round_event_id === second && p.player_id === out ? { ...p, player_id: 'sub-1', entered_total: 68 } : p));
    });
    const rows = deskRows(e, [...desk.players, { ...desk.players[0]!, id: 'sub-1', name: 'Kit Rowe', first: 'Kit' }]);
    const sub = rows.find((r) => r.entry.playerId === 'sub-1')!;
    expect(sub).toMatchObject({ sub: 'Round 2 sub', total: 68, counted: 1, played: 1 });
    const counted = rows.flatMap((r) => r.cells).filter((c) => c?.count === 'counted').reduce((s, c) => s + c!.total!, 0);
    expect(counted).toBe(e.team.result!.total);
    render(<WhoCounted event={e} rows={rows} round="all" view="team" phone={false} onOpen={() => {}} />);
    expect(screen.getByText('Round 2 sub')).toBeInTheDocument();
  });
});

describe('a swap before the round starts', () => {
  it('puts the player who came in, not the one who went out, in Live, Enter holes and an import', () => {
    const out = lineup[4]!;
    const e = shaped((raw) => {
      raw.rounds = raw.rounds.map((r) => (r.round_event_id === second ? { ...r, status: 'upcoming' as const } : r));
      raw.playerRounds = raw.playerRounds.filter((p) => p.round_event_id !== second);
      raw.roundLineups = lineup.map((id, i) => ({ round_event_id: second, team_id: 'team', player_id: i === 4 ? 'sub-1' : id, role: 'lineup', slot: i + 1 }) as (typeof raw.roundLineups)[number]);
    });
    const ids = buildLive(e, e.rounds.find((r) => r.number === 2)!).lanes.map((l) => l.playerId);
    expect(ids).toContain('sub-1');
    expect(ids).not.toContain(out);
    expect([playsRound(e, 'sub-1', 2), playsRound(e, out, 2)]).toEqual([true, false]);
    expect(countsForTeam(e, out, 1)).toBe(true);
  });
});

describe('two courses in one event', () => {
  it('scores each round’s holes against its own pars', () => {
    const e = shapeEvent(rowsOf(desk.event), NOW);
    const one = (n: number) => e.playerRounds.find((p) => p.roundNumber === n && p.role === 'lineup')!;
    const card = (n: number, first: number): TourHoleRow[] => Array.from({ length: 18 }, (_, i) => ({ round_id: one(n).roundId!, hole_number: i + 1, par: i === 0 ? first : 4, score: 4 }));
    const ledger = shapeHoles(e, [...card(1, 4), ...card(2, 5)]);
    expect(ledger.parsByRound?.[1]?.[0]).toBe(4);
    expect(ledger.parsByRound?.[2]?.[0]).toBe(5);
    render(<HoleGrid event={e} players={desk.players} ledger={ledger} failed={false} round={2} onRound={() => {}} mode="to-par" onMode={() => {}} phone={false} onOpen={() => {}} onRetry={() => {}} retrying={false} />);
    expect(screen.getByRole('button', { name: /hole 1: 4, par 5/ })).toBeInTheDocument();
  });
});

describe('a round cancelled before one that was played', () => {
  it('puts each team total under its own round', () => {
    const e = shaped((raw) => {
      raw.rounds = raw.rounds.map((r) => (r.round_number === 1 ? { ...r, status: 'cancelled' as const } : r));
    });
    const { container } = show(e, 'all');
    const team = [...container.querySelectorAll('.is-team [role="cell"]')].map((c) => c.textContent);
    expect(team[2]).toBe(String(e.team.rounds.find((r) => r.roundNumber === 2)!.total));
  });
});
