/** Manage selections, what its rows say: a correction reads as one line with the reason under it; level players share a place. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import type { ChQCandidate, ChQSelectionData } from '../../../data/qualifiers';
import { QualifierSelection } from '../QualifierSelection';
import type { ChQSelectionWrites } from '../writes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers/q1/selection' }));
afterEach(cleanup);

it('keeps the name, round and change of a correction on one line, with the note under it', () => {
  const bea: ChQCandidate = { playerId: 'bea', name: 'Bea Lund', rank: 1, toPar: 2, total: 146, rounds: 2, onScore: true, pick: null, selected: false };
  const data = {
    id: 'q1',
    name: 'Fall qualifier',
    status: 'in_progress',
    selectionState: 'closed',
    squad: 1,
    picks: 0,
    candidates: [bea],
    numRounds: 2,
    corrections: [{ player_id: 'bea', round_number: 1, previous_total: 75, total_score: 74, note: 'Card misread', by: 'Dana Coach', corrected_at: '2026-12-31T15:00:00Z' }],
  } as unknown as ChQSelectionData;
  render(<QualifierSelection data={data} writes={{ correct: vi.fn(), setEntryStatus: vi.fn() } as unknown as ChQSelectionWrites} />);
  const item = screen.getByText('Card misread', { exact: false }).closest('li')!;
  // The row is a column: every direct child is a line of its own, and loose text would be one too.
  expect([...item.childNodes].map((n) => n.textContent)).toEqual(['Bea Lund · R1 75 to 74', 'Card misread · Dana Coach · Dec 31']);
});

it('gives level players the place the leaderboard gives them, not a place each', () => {
  const at = (playerId: string, name: string, rank: number, place: string, pick = false): ChQCandidate => ({ playerId, name, rank, place, toPar: 2, total: 146, rounds: 2, onScore: false, pick: pick ? { reasoning: 'Course fit' } : null, selected: false });
  const data = { id: 'q1', name: 'Fall qualifier', status: 'in_progress', selectionState: 'closed', squad: 3, picks: 1, numRounds: 2, candidates: [at('ann', 'Ann Vale', 1, '1'), at('bea', 'Bea Lund', 2, 'T2'), at('cal', 'Cal Reed', 3, 'T2', true)] } as unknown as ChQSelectionData;
  render(<QualifierSelection data={data} writes={{} as unknown as ChQSelectionWrites} />);
  const row = screen.getByText('Bea Lund').closest('li')!;
  expect(within(row).getByText('T2')).toBeTruthy();
  expect(screen.getByText('T2 in the standings', { exact: false })).toBeTruthy();
});
