import { describe, expect, it } from 'vitest';
import { lineupAudience, publishedSeats, type LineupSeat } from '../lineup-audience';

const NOW = Date.parse('2026-12-23T12:00:00Z');
const seat = (player_id: string, slot: number | null = 1, role = 'lineup'): LineupSeat => ({ player_id, role, slot });
const prior = (lineup_published_at: string | null, lineup_published_entries: unknown = null) => ({ lineup_published_at, lineup_published_entries });

describe('lineupAudience', () => {
  it('is everyone while players have not seen a lineup: never published, or a reveal still ahead', () => {
    expect(lineupAudience(prior(null), [seat('a')], NOW)).toEqual({ first: true, changed: null });
    expect(lineupAudience(prior('2026-12-24T00:00:00Z', [seat('a')]), [seat('a')], NOW)).toEqual({ first: true, changed: null });
  });

  it('is only the players added, taken off or moved once they have', () => {
    const was = prior('2026-12-20T00:00:00Z', [seat('a', 1), seat('b', 2), seat('c', 3)]);
    expect(lineupAudience(was, [seat('a', 1), seat('b', 3), seat('d', 4)], NOW)).toEqual({ first: false, changed: ['b', 'c', 'd'] });
    expect(lineupAudience(was, [seat('c', 3), seat('a', 1), seat('b', 2)], NOW)).toEqual({ first: false, changed: [] });
    expect(lineupAudience(was, [seat('a', 1), seat('b', 2), seat('c', null, 'alternate')], NOW).changed).toEqual(['c']);
  });

  it('is everyone when what they saw was not stored, or cannot be read', () => {
    for (const stored of [null, 'x', [{ player_id: 'a' }], [null]]) expect(lineupAudience(prior('2026-12-20T00:00:00Z', stored), [seat('a')], NOW)).toEqual({ first: false, changed: null });
    expect(publishedSeats([{ player_id: 'a', role: 'alternate' }])).toEqual([seat('a', null, 'alternate')]);
  });
});
