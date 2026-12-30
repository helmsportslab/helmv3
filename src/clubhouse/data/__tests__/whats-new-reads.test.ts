import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * "This read is no longer open" on a row found this morning (known problem I-1). What's new lists every finding by its own id;
 * the page a row opens knows only the feed's finished list, where the three par rows are one card, a double is dropped, reads
 * that overlap are folded and a cleared read is out. `loadOpenReads` answers, for each finding, the card that carries it.
 */
const mocks = vi.hoisted(() => ({ feed: vi.fn(), rows: vi.fn(), log: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/app/golf/actions/insight-delivery', () => ({ getInsightsForCoach: mocks.feed }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({ from: () => ({ select: () => ({ in: (_c: string, ids: string[]) => mocks.rows(ids) }) }) })) }));
vi.mock('../../lib/track-server', () => ({ chLogServer: mocks.log }));

import { collapseParScoring, dedupeBySubject, type RankableEvidenceInsight } from '@/app/golf/actions/insight-delivery-ranking';
import { loadOpenReads } from '../whats-new-reads';

const row = (id: string, metric: string, over: Record<string, unknown> = {}, evidence: Record<string, unknown> = {}) => ({
  id,
  player_id: 'p1',
  category: 'scoring',
  insight_type: 'gen',
  title: `Read ${id}`,
  content: null,
  signature: null,
  metadata: null,
  lifecycle_state: 'detected',
  status: 'active',
  priority: 'medium',
  acknowledged_at: null,
  resolved_at: null,
  created_at: '2026-12-29T10:00:00Z',
  updated_at: '2026-12-29T10:00:00Z',
  evidence: { metric, strokes_impact: 0.4, confidence: 0.8, your_value: 4.2, ...evidence },
  ...over,
});
type Row = ReturnType<typeof row>;
/** The feed's own joining steps over these rows, so the test follows the real rules. */
const feedOf = (...rows: Row[]) => dedupeBySubject(collapseParScoring(rows as unknown as RankableEvidenceInsight[]));
const news = (...ids: string[]) => ids.map((insightId) => ({ playerId: 'p1', insightId }));

beforeEach(() => {
  mocks.feed.mockReset();
  mocks.log.mockReset();
  mocks.rows.mockReset().mockResolvedValue({ data: [], error: null });
});

describe('loadOpenReads', () => {
  it('a read on the player’s list opens itself, and nothing is recorded as shown', async () => {
    mocks.feed.mockResolvedValue(feedOf(row('a', 'putts_made')));
    expect(await loadOpenReads('coach-1', news('a'))).toEqual({ a: 'a' });
    const opts = mocks.feed.mock.calls[0]![1];
    // The read page's own list: the same limit and the reads held back included.
    expect(opts).toMatchObject({ player_id: 'p1', limit: 30, includeMore: true });
    expect(await opts.drawnLater([])).toEqual([]);
    expect(mocks.rows).not.toHaveBeenCalled();
  });

  it('par 3, par 4 and par 5 findings all open the one card that joins them', async () => {
    const pars = [row('p3', 'scoring_par_3'), row('p4', 'scoring_par_4'), row('p5', 'scoring_par_5')];
    mocks.feed.mockResolvedValue(feedOf(...pars));
    mocks.rows.mockResolvedValue({ data: pars.slice(1), error: null });
    expect(await loadOpenReads('coach-1', news('p3', 'p4', 'p5'))).toEqual({ p3: 'p3', p4: 'p3', p5: 'p3' });
  });

  it('a double opens the copy that stands', async () => {
    const old = row('old', 'putts_made', { updated_at: '2026-12-01T10:00:00Z' });
    const fresh = row('fresh', 'putts_made');
    mocks.feed.mockResolvedValue(feedOf(old, fresh));
    mocks.rows.mockResolvedValue({ data: [old], error: null });
    expect(await loadOpenReads('coach-1', news('old', 'fresh'))).toEqual({ old: 'fresh', fresh: 'fresh' });
  });

  it('a read folded into another opens the one that names it', async () => {
    mocks.feed.mockResolvedValue([{ ...row('lead', 'approach_left'), also: [{ id: 'folded', title: 'Folded', relation: 'overlap' }] }]);
    mocks.rows.mockResolvedValue({ data: [row('folded', 'approach_long', { category: 'approach' })], error: null });
    expect(await loadOpenReads('coach-1', news('folded'))).toEqual({ folded: 'lead' });
  });

  it('a cleared read, and one with no card at all, has no read to open', async () => {
    const recheck = { outcome: 'cleared', recent_value: 80, recent_unit: 'putts', recent_n: 10, rounds_n: 3, benchmark: 70, old_value: 50, old_n: 12, computed_at: '2026-12-28T00:00:00Z' };
    mocks.feed.mockResolvedValue([row('cleared', 'putts_made', {}, { recheck }), row('other', 'driving_left', { category: 'driving' })]);
    mocks.rows.mockResolvedValue({ data: [row('gone', 'bunker_saves', { category: 'short_game' })], error: null });
    expect(await loadOpenReads('coach-1', news('cleared', 'gone', 'other'))).toEqual({ other: 'other' });
  });

  it('a card that only describes (the read page leaves it out) has no read to open', async () => {
    const pars = [row('p3', 'scoring_par_3', {}, { feed_exempt: true }), row('p4', 'scoring_par_4', {}, { feed_exempt: true })];
    mocks.feed.mockResolvedValue(feedOf(...pars));
    expect(await loadOpenReads('coach-1', news('p3', 'p4'))).toEqual({});
  });

  it('never opens another player’s card', async () => {
    mocks.feed.mockResolvedValue([row('x', 'putts_made', { player_id: 'p2' })]);
    expect(await loadOpenReads('coach-1', news('x'))).toEqual({});
  });

  it('a list that failed leaves that player’s reads out, is logged, and keeps the others', async () => {
    mocks.feed.mockImplementation(async (_c: string, o: { player_id: string }) => {
      if (o.player_id === 'p2') throw new Error('down');
      return feedOf(row('a', 'putts_made'));
    });
    expect(await loadOpenReads('coach-1', [...news('a'), { playerId: 'p2', insightId: 'b' }])).toEqual({ a: 'a' });
    expect(mocks.log).toHaveBeenCalled();
  });

  it('asks once a player, and for nobody when the week has no insights', async () => {
    mocks.feed.mockResolvedValue(feedOf(row('a', 'putts_made'), row('b', 'driving_left', { category: 'driving' })));
    await loadOpenReads('coach-1', news('a', 'b'));
    expect(mocks.feed).toHaveBeenCalledTimes(1);
    mocks.feed.mockClear();
    expect(await loadOpenReads('coach-1', [])).toEqual({});
    expect(mocks.feed).not.toHaveBeenCalled();
  });
});
