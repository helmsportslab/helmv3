import 'server-only';
import { collapseParScoring, dedupeBySubject, issueSubjectKey, mapRowToRankable, rankEvidenceInsightsScored, type RankableEvidenceInsight, type RawInsightRowForRanking } from '@/app/golf/actions/insight-delivery-ranking';
import { deliverReads, type FoldedRead, type ReadsDeliveryPlan } from '@/app/golf/actions/insight-delivery-reads';
import { readsDeliveryPlan } from '@/lib/coachhelm/delivery/player-feed';
import { applyInsightVisibility } from '@/lib/coachhelm/v3/insight-visibility';
import { loadCoachWeightsForPlayers, URGENT_SHORT_CIRCUIT, type CoachWeights } from '@/lib/coachhelm/v3/ranking/score';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { PLAYER_FEED_LIMIT } from './coachhelm';
import { isNote } from './coachhelm-classify';
import { shapeReadsLifecycle } from './coachhelm-engine-shape';
import type { ChWhatsNewReads } from './whats-new-shape';

type Read = RankableEvidenceInsight & { also?: FoldedRead[] };
type Scored = { insight: Read; score: number };

const COLUMNS = 'id, player_id, category, insight_type, title, content, signature, evidence, metadata, lifecycle_state, status, priority, acknowledged_at, resolved_at, created_at, updated_at';

/** A player's goals lift a read's score by up to this much (computeGoalBoost). */
const GOAL_LIFT = 2;

/**
 * The order in which `card` does worst against the player's goals: every read a goal could lift past it is lifted, and it loses a tie.
 * A read of the card's own subject is lifted by the same goals as the card, so it keeps its place beside it.
 */
function againstCard(ranked: readonly Scored[], card: Read): Scored[] {
  const same = issueSubjectKey(card);
  const lift = (score: number) => {
    const urgent = score >= URGENT_SHORT_CIRCUIT ? URGENT_SHORT_CIRCUIT : 0;
    return urgent + (score - urgent) * GOAL_LIFT;
  };
  const last = (r: Scored) => (issueSubjectKey(r.insight) === same ? 1 : 0);
  return ranked.map((r) => (last(r) ? r : { ...r, score: lift(r.score) })).sort((a, b) => b.score - a.score || last(a) - last(b));
}

/**
 * The reads one player's read page can open, from their visible reads in rank order: the same steps `loadCoachRead` takes
 * (`getInsightsForCoach` with the reads held back included, then data/coachhelm-player.ts), so a row never links to a read that
 * page would call closed.
 */
function openList(ranked: readonly Scored[], plan: ReadsDeliveryPlan, now: string): Read[] {
  const feed: Read[] = deliverReads(dedupeBySubject(collapseParScoring(ranked.map((r) => r.insight))), plan).slice(0, PLAYER_FEED_LIMIT);
  return shapeReadsLifecycle(feed.filter((i) => !isNote(i)), { role: 'coach', first: '' }, now).kept;
}

const isPar = (i: Read) => /^scoring_par_\d$/.test(i.evidence?.metric ?? '');

/** The open card that carries a finding: itself, or the one it was joined into (folded, a par row, a double, a contradicted pair). */
function cardFor(row: Read, open: readonly Read[]): string | null {
  const conflict = (row.evidence as { conflict?: { with_insight_id?: string } } | null)?.conflict?.with_insight_id;
  const card =
    open.find((o) => o.id === row.id) ??
    open.find((o) => o.also?.some((a) => a.id === row.id)) ??
    (isPar(row) ? open.find(isPar) : undefined) ??
    open.find((o) => issueSubjectKey(o) === issueSubjectKey(row)) ??
    open.find((o) => o.id === conflict);
  return card?.id ?? null;
}

/**
 * For each finding of the week, the read that carries it today: itself, or the card it was joined into. One with no open read is
 * left out, and its row opens the player's reads instead. Every player is read together, under the coach's own access, in a few
 * queries however many players there are (the reads themselves take one more for each 1,000). Nothing is recorded as shown to the coach. Never throws: with the reads unread every
 * row opens its player's reads.
 *
 * The read page also ranks by the player's goals, some of them private. They aren't read here: where a goal could change which of
 * two joined reads stands, that finding is left out rather than sent to a card that may not be there.
 */
export async function loadOpenReads(news: ReadonlyArray<{ playerId: string; insightId: string }>): Promise<ChWhatsNewReads> {
  const reads: ChWhatsNewReads = {};
  const players = [...new Set(news.map((n) => n.playerId))];
  if (players.length === 0) return reads;
  try {
    const supabase = await createClient();
    const [visible, weights, plan] = await Promise.all([
      fetchAllRowsResult((from, to) =>
        applyInsightVisibility(supabase.from('golf_coach_insights').select(COLUMNS).in('player_id', players).not('evidence', 'is', null))
          .order('id', { ascending: true })
          .range(from, to),
      ),
      loadCoachWeightsForPlayers(supabase, players).catch(() => new Map<string, CoachWeights>()),
      readsDeliveryPlan(supabase, players, true),
    ]);
    if (visible.error) throw visible.error;
    const byPlayer = new Map<string, Read[]>();
    for (const raw of (visible.data ?? []) as unknown as RawInsightRowForRanking[]) {
      const read = mapRowToRankable(raw);
      if (read) byPlayer.set(read.player_id, [...(byPlayer.get(read.player_id) ?? []), read]);
    }
    const now = new Date().toISOString();
    for (const playerId of players) {
      const mine = byPlayer.get(playerId) ?? [];
      const ranked: Scored[] = await rankEvidenceInsightsScored(mine, weights.get(playerId) ?? {});
      const open = openList(ranked, plan, now);
      for (const { insightId } of news.filter((n) => n.playerId === playerId)) {
        const row = mine.find((r) => r.id === insightId);
        const card = row && cardFor(row, open);
        const cardRow = mine.find((r) => r.id === card);
        // The card must stand whatever the player's goals are.
        if (row && card && cardRow && cardFor(row, openList(againstCard(ranked, cardRow), plan, now)) === card) reads[insightId] = card;
      }
    }
    return reads;
  } catch (err) {
    chLogServer('whats-new', 'open-reads', err, 'golf_coach_insights');
    return {};
  }
}
