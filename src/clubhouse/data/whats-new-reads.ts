import 'server-only';
import { getInsightsForCoach, type EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import { issueSubjectKey, mapRowToRankable, type RankableEvidenceInsight, type RawInsightRowForRanking } from '@/app/golf/actions/insight-delivery-ranking';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { PLAYER_FEED_LIMIT } from './coachhelm';
import { isNote } from './coachhelm-classify';
import { shapeReadsLifecycle } from './coachhelm-engine-shape';
import type { ChWhatsNewReads } from './whats-new-shape';

/** Players asked at once: a full roster's lists never land on the database in one burst. */
const AT_ONCE = 2;

/** Nothing here is drawn, so nothing is recorded as shown to the coach. */
const NOTHING_DRAWN = () => Promise.resolve([] as readonly string[]);

const COLUMNS = 'id, player_id, category, insight_type, title, content, signature, evidence, metadata, lifecycle_state, status, priority, acknowledged_at, resolved_at, created_at, updated_at';

/**
 * The reads this player's read page can open: the list `loadCoachRead` draws from (data/coachhelm-player.ts), taken through the
 * same steps, so a row never links to a read that page would call closed.
 */
async function openList(coachId: string, playerId: string): Promise<EvidenceInsight[]> {
  try {
    const feed = await getInsightsForCoach(coachId, { player_id: playerId, limit: PLAYER_FEED_LIMIT, includeMore: true, drawnLater: NOTHING_DRAWN });
    const drawn = feed.filter((i) => i.player_id === playerId && !isNote(i));
    return shapeReadsLifecycle(drawn, { role: 'coach', first: '' }, new Date().toISOString()).kept;
  } catch (err) {
    chLogServer('whats-new', 'open-reads', err, 'golf_coach_insights');
    return [];
  }
}

const isPar = (i: RankableEvidenceInsight) => /^scoring_par_\d$/.test(i.evidence?.metric ?? '');

/** The open card a finding was joined into: folded, one of the three par rows, a double of one subject, or a contradicted pair. */
function cardFor(row: RankableEvidenceInsight, open: readonly EvidenceInsight[]): string | null {
  const conflict = (row.evidence as { conflict?: { with_insight_id?: string } } | null)?.conflict?.with_insight_id;
  const card =
    open.find((o) => o.also?.some((a) => a.id === row.id)) ??
    (isPar(row) ? open.find(isPar) : undefined) ??
    open.find((o) => issueSubjectKey(o) === issueSubjectKey(row)) ??
    open.find((o) => o.id === conflict);
  return card?.id ?? null;
}

/**
 * For each finding of the week, the read that carries it today: itself, or the card it was joined into. One with no open read is
 * left out, and its row opens the player's reads instead. Never throws: a list that fails leaves only that player's out.
 */
export async function loadOpenReads(coachId: string, news: ReadonlyArray<{ playerId: string; insightId: string }>): Promise<ChWhatsNewReads> {
  const players = [...new Set(news.map((n) => n.playerId))];
  const open = new Map<string, EvidenceInsight[]>();
  for (let i = 0; i < players.length; i += AT_ONCE) {
    await Promise.all(players.slice(i, i + AT_ONCE).map(async (id) => open.set(id, await openList(coachId, id))));
  }
  const reads: ChWhatsNewReads = {};
  const joined: string[] = [];
  for (const { playerId, insightId } of news) {
    const list = open.get(playerId) ?? [];
    if (list.some((o) => o.id === insightId)) reads[insightId] = insightId;
    else if (list.length > 0) joined.push(insightId);
  }
  if (joined.length === 0) return reads;
  try {
    const supabase = await createClient();
    for (const ids of chunkIds([...new Set(joined)])) {
      const { data, error } = await supabase.from('golf_coach_insights').select(COLUMNS).in('id', ids);
      if (error) throw error;
      for (const raw of (data ?? []) as unknown as RawInsightRowForRanking[]) {
        const row = mapRowToRankable(raw);
        const card = row && cardFor(row, open.get(row.player_id) ?? []);
        if (row && card) reads[row.id] = card;
      }
    }
  } catch (err) {
    chLogServer('whats-new', 'open-reads', err, 'golf_coach_insights');
  }
  return reads;
}
