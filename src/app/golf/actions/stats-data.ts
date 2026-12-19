'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  calculateStatsFromShots,
  type GolfStats,
  type RawShot,
  type HoleInfo,
  type RoundInfo
} from '@/lib/utils/golf-stats-calculator-shots';
import { roundTypeFromDb } from '@/lib/golf/round-type-utils';
import { isCountableRound } from '@/lib/golf/round-countable';
import { resolvePlayerTour } from '@/lib/golf/resolve-player-tour';
import { withCanonicalRoundTotal } from '@/lib/golf/round-total';
import { resolveStatsDateRange, utcYearsAgo } from '@/lib/golf/stats-date-range';
import {
  generateStatisticalStrengthsWeaknesses,
  type StatisticalStrengthWeakness,
} from '@/lib/golf/strokes-gained';
import { rankHoleAnalyses } from '@/lib/golf/worst-hole-ranking';
import {
  getPlayerSignalSettings,
  SIGNAL_SETTINGS_FALLBACK,
} from '@/lib/golf/player-signal-settings';
import type {
  StatsFilter,
  StatsSummary,
  RoundSummary,
  SummaryStatsResponse,
  RoundTrendData,
  TrendAnalysisResponse,
  TeamComparisonStats,
  TeamComparisonResponse,
  FilterOptions,
  RoundOption,
  CourseStats,
  CourseBreakdownResponse,
  HoleAnalysis,
  WorstHoleResponse,
  SprayChartPoint,
  SprayChartResponse,
  SprayChartSector,
  SprayChartShotFamily,
  SprayChartShotGroup,
  SprayChartSummaryBand,
  SprayChartOutcomeBucket,
  StatsRoundScope,
} from './stats-data-types';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fetchAllRowsTogether } from '@/lib/supabase/fetch-all-rows-together';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { __registerGetDetailedStatsAsAdmin } from '@/lib/golf/detailed-stats-admin-bridge';
import { getStatsActionContext } from '@/lib/golf/stats-action-context';
import { holeScramble } from '@/lib/golf/stat-formulas';
import { verifyPlayerAccess as verifyCanonicalPlayerAccess } from '@/lib/auth/verify-player-access';


// ============================================================================
// AUTH GUARD
// ============================================================================

async function requireAuth(playerId?: string) {
  const shared = getStatsActionContext();
  if (shared && (!playerId || shared.requestedPlayerId === playerId)) {
    return { supabase: shared.supabase, user: shared.user };
  }

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error) {
    throw new Error('Unauthorized');
  }
  if (!user) {
    throw new Error('Unauthorized');
  }
  return { supabase, user };
}

function statsErrorContext(action: string, error: unknown) {
  const record =
    error && typeof error === 'object'
      ? (error as { code?: unknown; details?: unknown; hint?: unknown; status?: unknown })
      : null;
  return {
    action,
    errorCode: typeof record?.code === 'string' ? record.code : undefined,
    statusCode: typeof record?.status === 'number' ? record.status : undefined,
    metadata: {
      ...(typeof record?.details === 'string' ? { pg_details: record.details } : {}),
      ...(typeof record?.hint === 'string' ? { pg_hint: record.hint } : {}),
    },
  };
}

/**
 * Verify the authenticated user has access to the given player's stats.
 * Access is granted if the user IS the player, or is a coach on their team.
 */
async function verifyPlayerAccessImpl(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  playerId: string
): Promise<boolean> {
  const access = await verifyCanonicalPlayerAccess(playerId, userId, supabase);
  return access.allowed;
}

const observedVerifyPlayerAccess = withAdminObserved(
  'verifyPlayerAccess',
  { sport: 'golf', feature: 'stats_analytics' },
  verifyPlayerAccessImpl,
);

/**
 * DS-B4: this module carries a file-level `'use server'`, so this export is a
 * callable server-action endpoint and `userId` arrived fully attacker-supplied
 * on a raw POST. The coach branch resolves through `verify_coach_owns_player`,
 * a SECURITY DEFINER RPC with no `auth.uid()` gate, which turned the action
 * into a truthful "does user X coach player Y" oracle for arbitrary ids.
 *
 * The subject is therefore resolved from the SESSION and the caller-supplied
 * `_userId` is dropped on the floor. Every in-repo caller already passes its
 * own `requireAuth()` user, so this is a no-op for them. (The canonical
 * non-action helper lives at `@/lib/auth/verify-player-access`; this wrapper
 * stays exported only because `stats-leak-maps.ts` imports it.)
 */
export async function verifyPlayerAccess(
  supabase: Awaited<ReturnType<typeof createClient>>,
  _userId: string,
  playerId: string
): Promise<boolean> {
  const shared = getStatsActionContext();
  if (
    shared &&
    shared.supabase === supabase &&
    shared.requestedPlayerId === playerId
  ) {
    return shared.authorization.allowed;
  }
  const { supabase: sessionSupabase, user } = await requireAuth(playerId);
  return observedVerifyPlayerAccess(sessionSupabase, user.id, playerId);
}

/**
 * Resolve a player's display name for the stats header, gated by the SAME
 * authorization as the stats read (verifyPlayerAccess: the viewer is the player,
 * or a coach in the player's team org). Returns null when unauthorized or not
 * found. The stats cockpit shell uses this so a COACH drilling into a teammate
 * sees "<Player>'s stats" (third person) instead of the player-first "Your stats"
 * / generic "Player stats" — the name is otherwise never available client-side
 * (golfUser.name is the *coach*, and the cockpit fetches stats, not identity).
 */
async function getPlayerDisplayNameImpl(playerId: string): Promise<string | null> {
  if (!playerId) return null;
  const { supabase, user } = await requireAuth();
  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) return null;
  // Read identity on the service-role client (access already enforced above) so a
  // coach doesn't re-pay golf_players RLS — consistent with getDetailedStats.
  const admin = createAdminClient();
  const { data } = await admin
    .from('golf_players')
    .select('first_name, last_name')
    .eq('id', playerId)
    .maybeSingle();
  if (!data) return null;
  const name = `${data.first_name ?? ''} ${data.last_name ?? ''}`.trim();
  return name || null;
}

const observedGetPlayerDisplayName = withAdminObserved(
  'getPlayerDisplayName',
  { sport: 'golf', feature: 'stats_analytics' },
  getPlayerDisplayNameImpl,
);

export async function getPlayerDisplayName(playerId: string): Promise<string | null> {
  return observedGetPlayerDisplayName(playerId);
}

// ============================================================================
// TYPES (imported from stats-data-types.ts)
// ============================================================================

type DetailedStatsRoundRow = {
  id: string;
  round_date: string;
  course_name: string | null;
  round_type: string | null;
  total_score: number | null;
  score_to_par: number | null;
  holes_played?: number | null;
  total_fairways_hit?: number | null;
  total_fairways?: number | null;
  total_gir?: number | null;
  total_gir_possible?: number | null;
  total_putts?: number | null;
};

type SprayChartShotRow = {
  id: string;
  round_id: string;
  hole_id: string | null;
  hole_number: number;
  shot_number: number;
  shot_type: string | null;
  club_type: string | null;
  lie_before: string | null;
  lie_after: string | null;
  distance_to_hole_before: number | null;
  distance_unit_before: string | null;
  result: string | null;
  distance_to_hole_after: number | null;
  distance_unit_after: string | null;
  shot_distance: number | null;
  miss_direction: string | null;
  is_penalty: boolean | null;
  penalty_type: string | null;
  approach_miss_details: {
    miss_direction: string | null;
    lie_type: string | null;
    distance_from_green_yards: number | null;
  } | Array<{
    miss_direction: string | null;
    lie_type: string | null;
    distance_from_green_yards: number | null;
  }> | null;
};

// ============================================================================
// FILTER HELPERS
// ============================================================================

/**
 * Build filter conditions for a Supabase query
 * Returns an object with filter functions to apply
 */
function getFilterConditions(filter?: StatsFilter): {
  startDate: string | null;
  endDate: string | null;
  roundType: string | null;
  courseName: string | null;
} {
  if (!filter) {
    return { startDate: null, endDate: null, roundType: null, courseName: null };
  }

  // Date-based presets + season. These bounds are compared against
  // `golf_rounds.round_date`, a DATE column, so they must be calendar days —
  // not an instant sliced into one. The arithmetic lives in
  // `@/lib/golf/stats-date-range` because this file is `'use server'`, where a
  // pure helper cannot be exported to a test.
  const { startDate: startDateVal, endDate: endDateVal } = resolveStatsDateRange(filter, new Date());

  // Round type filter
  let roundType: string | null = null;
  if (filter.preset === 'tournaments') {
    roundType = 'tournament';
  } else if (filter.preset === 'practice') {
    roundType = 'practice';
  } else if (filter.roundType) {
    roundType = filter.roundType;
  }

  return {
    startDate: startDateVal,
    endDate: endDateVal,
    roundType,
    courseName: filter.courseName || null,
  };
}

function applyRoundTypeFilter<T extends { in(column: string, values: string[]): T; eq(column: string, value: string): T }>(
  query: T,
  roundType: string | null
): T {
  if (!roundType) return query;
  if (roundType === 'qualifier') {
    return query.in('round_type', ['qualifier', 'qualifying']);
  }
  return query.eq('round_type', roundType);
}

/**
 * Apply preset limit after fetching
 */
function applyPresetLimit<T>(rounds: T[], filter?: StatsFilter): T[] {
  if (!filter?.preset) return rounds;

  switch (filter.preset) {
    case 'last5':
      return rounds.slice(0, 5);
    case 'last10':
      return rounds.slice(0, 10);
    case 'last20':
      return rounds.slice(0, 20);
    default:
      return rounds;
  }
}

function serializeDetailedStats(stats: GolfStats): GolfStats {
  // Server actions cannot serialize NaN/Infinity reliably. Converting through
  // JSON normalizes those edge cases to null and keeps the payload stable.
  return JSON.parse(JSON.stringify(stats)) as GolfStats;
}

function buildFallbackDetailedStats(roundsData: DetailedStatsRoundRow[]): GolfStats {
  const fallback = calculateStatsFromShots([], [], []);

  if (roundsData.length === 0) {
    return fallback;
  }

  const completedRounds = roundsData.filter(
    (round): round is DetailedStatsRoundRow & { total_score: number } => round.total_score !== null
  );

  fallback.roundsPlayed = completedRounds.length;
  fallback.holesPlayed = completedRounds.reduce((sum, round) => sum + (round.holes_played ?? 18), 0);

  if (completedRounds.length > 0) {
    const normalizedScores = completedRounds.map((round) => {
      const holesPlayed = round.holes_played ?? 18;
      return Math.round(round.total_score * (18 / holesPlayed));
    });

    // Scoring average: 18-hole rounds only (NCAA-style)
    const rounds18 = completedRounds.filter(r => (r.holes_played ?? 18) === 18);
    if (rounds18.length > 0) {
      const totalStrokes18 = rounds18.reduce((sum, r) => sum + r.total_score, 0);
      fallback.scoringAverage = Math.round((totalStrokes18 / rounds18.length) * 100) / 100;
    }
    fallback.bestRound = normalizedScores.length > 0 ? Math.min(...normalizedScores) : null;
    fallback.worstRound = normalizedScores.length > 0 ? Math.max(...normalizedScores) : null;
  }

  // avg-to-par: 18-hole rounds only, matching scoringAverage above and the
  // canonical engine (totalScoreToPar18 / roundsPlayed18). A 9-hole round's raw
  // score_to_par must not leak into a per-18-round average.
  const roundsWithToPar18 = completedRounds.filter(
    (round): round is DetailedStatsRoundRow & { total_score: number; score_to_par: number } =>
      round.score_to_par !== null && (round.holes_played ?? 18) === 18
  );
  if (roundsWithToPar18.length > 0) {
    const totalToPar = roundsWithToPar18.reduce((sum, round) => sum + round.score_to_par, 0);
    fallback.avgScoreToPar = Math.round((totalToPar / roundsWithToPar18.length) * 100) / 100;
  }

  const roundTypeBuckets = {
    practice: [] as number[],
    qualifier: [] as number[],
    tournament: [] as number[],
  };

  for (const round of completedRounds) {
    const normalizedType = round.round_type ? roundTypeFromDb(round.round_type) : null;
    if (!normalizedType) continue;

    const holesPlayed = round.holes_played ?? 18;
    if (holesPlayed !== 18) continue;
    const normalizedScore = Math.round(round.total_score * 100) / 100;

    if (normalizedType === 'practice') roundTypeBuckets.practice.push(normalizedScore);
    if (normalizedType === 'qualifier') roundTypeBuckets.qualifier.push(normalizedScore);
    if (normalizedType === 'tournament') roundTypeBuckets.tournament.push(normalizedScore);
  }

  fallback.practiceRounds = roundTypeBuckets.practice.length;
  fallback.qualifyingRounds = roundTypeBuckets.qualifier.length;
  fallback.tournamentRounds = roundTypeBuckets.tournament.length;
  fallback.practiceScoringAvg = roundTypeBuckets.practice.length > 0
    ? Math.round((roundTypeBuckets.practice.reduce((sum, score) => sum + score, 0) / roundTypeBuckets.practice.length) * 100) / 100
    : null;
  fallback.qualifyingScoringAvg = roundTypeBuckets.qualifier.length > 0
    ? Math.round((roundTypeBuckets.qualifier.reduce((sum, score) => sum + score, 0) / roundTypeBuckets.qualifier.length) * 100) / 100
    : null;
  fallback.tournamentScoringAvg = roundTypeBuckets.tournament.length > 0
    ? Math.round((roundTypeBuckets.tournament.reduce((sum, score) => sum + score, 0) / roundTypeBuckets.tournament.length) * 100) / 100
    : null;

  let totalFairwaysHit = 0;
  let totalFairways = 0;
  let totalGir = 0;
  let totalGirPossible = 0;
  let totalPutts = 0;
  let totalPuttHoles = 0;

  for (const round of roundsData) {
    if (round.total_fairways_hit != null && round.total_fairways != null) {
      totalFairwaysHit += round.total_fairways_hit;
      totalFairways += round.total_fairways;
    }

    if (round.total_gir != null && round.total_gir_possible != null) {
      totalGir += round.total_gir;
      totalGirPossible += round.total_gir_possible;
    }

    if (round.total_putts != null) {
      totalPutts += round.total_putts;
      totalPuttHoles += round.holes_played ?? 18;
    }
  }

  fallback.fairwaysHit = totalFairwaysHit;
  fallback.fairwayOpportunities = totalFairways;
  fallback.fairwayPercentage = totalFairways > 0
    ? Math.round((totalFairwaysHit / totalFairways) * 1000) / 10
    : null;
  fallback.girTotal = totalGir;
  fallback.girOpportunities = totalGirPossible;
  fallback.girPercentage = totalGirPossible > 0
    ? Math.round((totalGir / totalGirPossible) * 1000) / 10
    : null;
  fallback.totalPutts = totalPutts;
  fallback.puttsPerRound = totalPuttHoles > 0
    ? Math.round((totalPutts / totalPuttHoles) * 18 * 100) / 100
    : null;
  fallback.puttsPerHole = fallback.holesPlayed > 0
    ? Math.round((totalPutts / fallback.holesPlayed) * 100) / 100
    : null;

  return fallback;
}

const SPRAY_SECTOR_ORDER: SprayChartSector[] = [
  'long_left',
  'long',
  'long_right',
  'left',
  'center',
  'right',
  'short_left',
  'short',
  'short_right',
];

const SPRAY_SECTOR_LABELS: Record<SprayChartSector, string> = {
  center: 'Center',
  left: 'Left',
  right: 'Right',
  short: 'Short',
  long: 'Long',
  short_left: 'Short Left',
  short_right: 'Short Right',
  long_left: 'Long Left',
  long_right: 'Long Right',
};

const SPRAY_VECTOR_MAP: Record<SprayChartSector, { x: number; y: number }> = {
  center: { x: 0, y: 0 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  short: { x: 0, y: -1 },
  long: { x: 0, y: 1 },
  short_left: { x: -0.72, y: -0.72 },
  short_right: { x: 0.72, y: -0.72 },
  long_left: { x: -0.72, y: 0.72 },
  long_right: { x: 0.72, y: 0.72 },
};

function normalizeDistanceToYards(value: number | null, unit: string | null | undefined): number | null {
  if (value === null || Number.isNaN(value)) return null;
  return unit === 'feet' ? Math.round((value / 3) * 10) / 10 : value;
}

function roundStat(value: number | null): number | null {
  if (value === null || Number.isNaN(value)) return null;
  return Math.round(value * 10) / 10;
}

function normalizeSpraySector(
  rawDirection: string | null | undefined,
  fallback: {
    result?: string | null;
    lieAfter?: string | null;
    isPenalty?: boolean | null;
  }
): SprayChartSector {
  const direction = rawDirection?.trim().toLowerCase().replace(/\s+/g, '_');

  if (direction === 'center' || direction === 'middle') return 'center';
  if (direction === 'left') return 'left';
  if (direction === 'right') return 'right';
  if (direction === 'short') return 'short';
  if (direction === 'long') return 'long';
  if (direction === 'short_left' || direction === 'left_short') return 'short_left';
  if (direction === 'short_right' || direction === 'right_short') return 'short_right';
  if (direction === 'long_left' || direction === 'left_long') return 'long_left';
  if (direction === 'long_right' || direction === 'right_long') return 'long_right';

  if (fallback.isPenalty || fallback.result === 'penalty') {
    return 'center';
  }

  if (fallback.result === 'fairway' || fallback.result === 'green' || fallback.result === 'hole' || fallback.lieAfter === 'fairway' || fallback.lieAfter === 'green') {
    return 'center';
  }

  return 'center';
}

function getSprayOutcomeBucket(input: {
  isPenalty?: boolean | null;
  result?: string | null;
  lieAfter?: string | null;
  approachLieType?: string | null;
}): SprayChartOutcomeBucket {
  if (input.isPenalty || input.result === 'penalty') {
    return 'penalty';
  }

  const finishLie = input.approachLieType ?? input.lieAfter;
  if (finishLie === 'rough' || finishLie === 'sand' || finishLie === 'bunker' || input.result === 'rough' || input.result === 'sand') {
    return 'trouble';
  }

  return 'playable';
}

function buildDrivingCoordinates(sector: SprayChartSector, forwardDistance: number | null): { x: number; y: number } {
  const vector = SPRAY_VECTOR_MAP[sector];
  if (!vector || forwardDistance === null) {
    return { x: 0, y: 0 };
  }

  const lateralMagnitude = Math.max(10, Math.min(forwardDistance * 0.22, 75));
  const forwardFactor = sector.startsWith('short') ? 0.82 : sector.startsWith('long') ? 1.05 : 1;

  return {
    x: roundStat(vector.x * lateralMagnitude) ?? 0,
    y: roundStat(forwardDistance * forwardFactor) ?? 0,
  };
}

function buildApproachCoordinates(
  sector: SprayChartSector,
  remainingDistance: number | null
): { x: number; y: number } {
  const vector = SPRAY_VECTOR_MAP[sector];
  if (!vector || remainingDistance === null) {
    return { x: 0, y: 0 };
  }

  const magnitude = Math.max(3, Math.min(remainingDistance, 60));
  return {
    x: roundStat(vector.x * magnitude) ?? 0,
    y: roundStat(vector.y * magnitude) ?? 0,
  };
}

function formatSprayTooltip(point: {
  family: SprayChartShotFamily;
  holeNumber: number;
  shotNumber: number;
  sector: SprayChartSector;
  outcomeBucket: SprayChartOutcomeBucket;
  shotDistance: number | null;
  distanceBefore: number | null;
  distanceAfter: number | null;
}): string {
  const segments = [
    `Hole ${point.holeNumber}, Shot ${point.shotNumber}`,
    `${point.family === 'driving' ? 'Tee' : 'Approach'}: ${SPRAY_SECTOR_LABELS[point.sector]}`,
  ];

  if (point.distanceBefore !== null) {
    segments.push(`Before: ${Math.round(point.distanceBefore)}y`);
  }
  if (point.shotDistance !== null) {
    segments.push(`Shot: ${Math.round(point.shotDistance)}y`);
  }
  if (point.distanceAfter !== null) {
    segments.push(`Remaining: ${Math.round(point.distanceAfter)}y`);
  }

  segments.push(
    point.outcomeBucket === 'penalty'
      ? 'Penalty / severe'
      : point.outcomeBucket === 'trouble'
        ? 'Rough / sand'
        : 'Playable'
  );

  return segments.join(' • ');
}

function buildSprayChartGroup(
  family: SprayChartShotFamily,
  points: SprayChartPoint[],
  totalShots: number
): SprayChartShotGroup {
  const summaryBands: SprayChartSummaryBand[] = SPRAY_SECTOR_ORDER.map((sector) => {
    const sectorPoints = points.filter((point) => point.sector === sector);
    const avgForward = sectorPoints.length > 0
      ? sectorPoints.reduce((sum, point) => sum + (point.shotDistance ?? 0), 0) / sectorPoints.filter((point) => point.shotDistance !== null).length
      : null;
    const avgRemaining = sectorPoints.length > 0
      ? sectorPoints.reduce((sum, point) => sum + (point.distanceAfter ?? 0), 0) / sectorPoints.filter((point) => point.distanceAfter !== null).length
      : null;

    return {
      sector,
      label: SPRAY_SECTOR_LABELS[sector],
      count: sectorPoints.length,
      percentage: points.length > 0 ? Math.round((sectorPoints.length / points.length) * 1000) / 10 : 0,
      avgForwardDistance: roundStat(Number.isFinite(avgForward ?? NaN) ? avgForward : null),
      avgRemainingDistance: roundStat(Number.isFinite(avgRemaining ?? NaN) ? avgRemaining : null),
    };
  });

  const dominantSector = summaryBands
    .filter((band) => band.count > 0)
    .sort((a, b) => b.count - a.count)[0]?.sector ?? null;

  const forwardValues = points.map((point) => point.shotDistance).filter((value): value is number => value !== null);
  const remainingValues = points.map((point) => point.distanceAfter).filter((value): value is number => value !== null);

  return {
    family,
    totalShots,
    plottedShots: points.length,
    averageForwardDistance: forwardValues.length > 0 ? roundStat(forwardValues.reduce((sum, value) => sum + value, 0) / forwardValues.length) : null,
    averageRemainingDistance: remainingValues.length > 0 ? roundStat(remainingValues.reduce((sum, value) => sum + value, 0) / remainingValues.length) : null,
    playableCount: points.filter((point) => point.outcomeBucket === 'playable').length,
    troubleCount: points.filter((point) => point.outcomeBucket === 'trouble').length,
    penaltyCount: points.filter((point) => point.outcomeBucket === 'penalty').length,
    dominantSector,
    points,
    summaryBands,
  };
}

// ============================================================================
// FAST INITIAL LOAD - Summary stats only (no shot data)
// ============================================================================

/**
 * Get lightweight summary stats for a player
 * This uses pre-aggregated data from rounds table - no shot queries
 * Typically 10-50ms vs 500-2000ms for full shot analysis
 */
async function getStatsSummaryImpl(
  playerId: string,
  filter?: StatsFilter
): Promise<SummaryStatsResponse> {
  const { supabase, user } = await requireAuth();

  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
    return {
      summary: {
        roundsPlayed: 0,
        holesPlayed: 0,
        scoringAverage: null,
        bestRound: null,
        worstRound: null,
        girPercentage: null,
        fairwayPercentage: null,
        puttsPerRound: null,
        scramblingPercentage: null,
      },
      rounds: [],
    };
  }

  const conditions = getFilterConditions(filter);

  // Build query with filters
  let query = supabase
    .from('golf_rounds')
    .select(`
      id,
      round_date,
      course_name,
      round_type,
      total_score,
      score_to_par,
      total_fairways_hit,
      total_fairways,
      total_gir,
      total_gir_possible,
      total_putts,
      holes_played,
      front_nine,
      back_nine
    `)
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .not('total_score', 'is', null);

  // Apply filter conditions
  if (conditions.startDate) {
    query = query.gte('round_date', conditions.startDate);
  }
  if (conditions.endDate) {
    query = query.lte('round_date', conditions.endDate);
  }
  query = applyRoundTypeFilter(query, conditions.roundType);
  if (conditions.courseName) {
    query = query.eq('course_name', conditions.courseName);
  }

  query = query.order('round_date', { ascending: false });

  const { data: roundsData, error } = await query;

  // Countable rounds only (src/lib/golf/round-countable.ts): partial,
  // hole-less and implausible rounds never reach an average or a best. The
  // preset limit ("last 5") then applies to rounds that count.
  const filteredRounds = applyPresetLimit(
    (roundsData || []).map(withCanonicalRoundTotal).filter(isCountableRound),
    filter,
  );

  if (error || filteredRounds.length === 0) {
    return {
      summary: {
        roundsPlayed: 0,
        holesPlayed: 0,
        scoringAverage: null,
        bestRound: null,
        worstRound: null,
        girPercentage: null,
        fairwayPercentage: null,
        puttsPerRound: null,
        scramblingPercentage: null,
      },
      rounds: [],
    };
  }

  // Scrambling from golf_holes on the DB trigger's rule (holeScramble): a
  // chance is a missed green or a greenside-bunker visit; made is par or
  // better after the miss, or a sand save.
  const roundIds = filteredRounds.map(r => r.id);
  const { data: holesWithScrambling, error: holesWithScramblingError } = await fetchAllRowsResult((from, to) => supabase
    .from('golf_holes')
    .select('score, par, gir, sand_save')
    .in('round_id', roundIds)
    .not('score', 'is', null)
    .or('gir.eq.false,sand_save.not.is.null')
    .order('id', { ascending: true })
    .range(from, to), undefined, { table: 'golf_holes', action: 'getStatsSummary', feature: 'stats_analytics', sport: 'golf' }); // paginate past PostgREST 1000-row cap
  if (holesWithScramblingError) {
    await logServerError(
      `[getStatsSummary] scrambling read failed — scramblingPercentage will read null instead of its real value: ${describeError(holesWithScramblingError)}`,
      { action: 'statsData.scrambling', featureArea: 'stats_analytics' },
    );
  }

  let scramblingAttempts = 0;
  let scramblingMade = 0;
  if (holesWithScrambling) {
    for (const hole of holesWithScrambling) {
      const scramble = holeScramble({ missedGreen: hole.gir === false, score: hole.score, par: hole.par, sandSave: hole.sand_save });
      if (scramble.attempt) scramblingAttempts++;
      if (scramble.made) {
        scramblingMade++;
      }
    }
  }

  // Calculate summary stats from filtered rounds
  // Build score data with holes_played for normalization
  const roundScores = filteredRounds
    .filter((r): r is typeof r & { total_score: number } => r.total_score !== null)
    .map(r => ({
      score: r.total_score,
      holesPlayed: r.holes_played ?? 18,
    }));
  const roundsPlayed = roundScores.length;

  // Calculate aggregates
  let totalFairwaysHit = 0;
  let totalFairwayOpp = 0;
  let totalGir = 0;
  let totalGirOpp = 0;
  let totalPutts = 0;
  let totalPuttsHoles = 0;

  for (const round of filteredRounds) {
    if (round.total_fairways_hit !== null && round.total_fairways !== null) {
      totalFairwaysHit += round.total_fairways_hit;
      totalFairwayOpp += round.total_fairways;
    }
    if (round.total_gir !== null && round.total_gir_possible !== null) {
      totalGir += round.total_gir;
      totalGirOpp += round.total_gir_possible;
    }
    if (round.total_putts !== null) {
      totalPutts += round.total_putts;
      totalPuttsHoles += (round.holes_played ?? 18);
    }
  }

  // Scoring average: 18-hole rounds only (NCAA-style)
  let scoringAverage: number | null = null;
  const rounds18 = roundScores.filter(r => r.holesPlayed === 18);
  if (rounds18.length > 0) {
    const totalStrokes18 = rounds18.reduce((sum, r) => sum + r.score, 0);
    scoringAverage = Math.round((totalStrokes18 / rounds18.length) * 100) / 100;
  }

  // For best/worst round, normalize to 18-hole equivalent
  // A 9-hole score of 38 becomes 38 * (18/9) = 76
  let bestRound: number | null = null;
  let worstRound: number | null = null;
  if (roundScores.length > 0) {
    const normalized = roundScores.map(r => Math.round(r.score * (18 / r.holesPlayed)));
    bestRound = Math.min(...normalized);
    worstRound = Math.max(...normalized);
  }

  const summary: StatsSummary = {
    roundsPlayed,
    holesPlayed: filteredRounds.reduce((sum, r) => sum + (r.holes_played ?? 18), 0),
    scoringAverage,
    bestRound,
    worstRound,
    girPercentage: totalGirOpp > 0
      ? Math.round((totalGir / totalGirOpp) * 1000) / 10
      : null,
    fairwayPercentage: totalFairwayOpp > 0
      ? Math.round((totalFairwaysHit / totalFairwayOpp) * 1000) / 10
      : null,
    // Normalize putts to per-18-holes to handle mixed 9/18-hole rounds
    puttsPerRound: totalPuttsHoles > 0
      ? Math.round((totalPutts / totalPuttsHoles) * 18 * 10) / 10
      : null,
    scramblingPercentage: scramblingAttempts > 0
      ? Math.round((scramblingMade / scramblingAttempts) * 1000) / 10
      : null,
  };

  const rounds: RoundSummary[] = filteredRounds.map(r => ({
    id: r.id,
    round_date: r.round_date,
    course_name: r.course_name,
    round_type: r.round_type,
    total_score: r.total_score,
    score_to_par: r.score_to_par,
  }));

  return { summary, rounds };
}

const observedGetStatsSummary = withAdminObserved(
  'getStatsSummary',
  { sport: 'golf', feature: 'stats_analytics' },
  getStatsSummaryImpl,
);

export async function getStatsSummary(
  playerId: string,
  filter?: StatsFilter
): Promise<SummaryStatsResponse> {
  return observedGetStatsSummary(playerId, filter);
}

// ============================================================================
// ON-DEMAND LOAD - Full shot-level stats (lazy loaded)
// ============================================================================

/**
 * Core query + shape logic shared by the user-scoped `getDetailedStats`
 * (auth-gated, called by the Stats page client) and the trusted-server
 * `getDetailedStatsAsAdmin` (called by the CoachHelm engine from contexts
 * without a user session — post-round fire-and-forget, cron, etc).
 *
 * Both public wrappers handle auth/access verification differently; once
 * they reach this helper the query shape is identical.
 */
// Perf fix (incident 3): hard cap the rounds window for detailed stats so we
// never feed hundreds of round_ids into the IN-list of the shots/holes query.
// 100 rounds covers a full college season + ample headroom. Anything beyond
// that is not actionable in stats UI today (the page filters down to season /
// last-N anyway).
const DETAILED_STATS_MAX_ROUNDS = 100;

/**
 * Server actions are directly callable, so a multi-round scope cannot trust
 * the browser to keep its selection modest. The UI prevents selecting more
 * than this same bound; this guard keeps direct action calls from expanding a
 * shot query beyond the detailed-stats performance budget.
 */
function explicitRoundIds(scope?: StatsRoundScope): string[] | null {
  if (scope == null || scope === 'overall') return null;
  const raw = Array.isArray(scope) ? scope : [scope];
  return Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.length > 0)))
    .slice(0, DETAILED_STATS_MAX_ROUNDS);
}

function presetLimitCount(filter?: StatsFilter): number | null {
  switch (filter?.preset) {
    case 'last5':
      return 5;
    case 'last10':
      return 10;
    case 'last20':
      return 20;
    default:
      return null;
  }
}

async function queryDetailedStatsWithClient(
  supabase: Awaited<ReturnType<typeof createClient>>,
  playerId: string,
  roundId?: StatsRoundScope,
  filter?: StatsFilter,
  // When the user-scoped shot query trips the 8s statement_timeout (the per-row
  // golf_shots RLS policies — is_golf_team_coach() etc. — make a coach reading a
  // player's ~1k shots far more expensive than the same rows read as service
  // role), retry ONCE on the admin client (no RLS, no statement_timeout) instead
  // of degrading to round-level stats, which blanks SG, putting-by-distance,
  // approach, and par scoring. Safe because getDetailedStats already authorised
  // the viewer via verifyPlayerAccess before this query. false on the retry call
  // itself prevents recursion.
  allowAdminRetry: boolean = true,
  // P2-5 (stats audit 2026-12-02): the teams whose rounds a coach may read, from `detailedStatsScope`, plus the player's rounds
  // with no team (owner decision 2 Dec, S2). Null: the player's own
  // rounds, every one (the viewer is the player, or a trusted server caller). On the admin client this filter is the only
  // thing that keeps a coach to their own teams' rounds, so the retry below passes it on unchanged.
  teamScope: readonly string[] | null = null,
): Promise<GolfStats> {
  const conditions = getFilterConditions(filter);
  if (teamScope && teamScope.length === 0) return calculateStatsFromShots([], [], []);
  const requestedRoundIds = explicitRoundIds(roundId);
  if (requestedRoundIds?.length === 0) return calculateStatsFromShots([], [], []);

  const presetLimit = presetLimitCount(filter);
  // The team's SG scale needs only the player: asked for now, beside the round read, not after the shots (F-56).
  // An RPC answers with { data, error } rather than throwing; a rejected call reads as no scale (1), as before.
  const sgScaleRead = Promise.resolve(supabase.rpc('sg_scale_for_player', { p_player_id: playerId })).then(
    (res) => res.data,
    () => null,
  );

  // Read EVERY round the filters match, then apply the countable-round rule, and
  // only THEN cut to the preset ("last 5/10/20") or the DETAILED_STATS_MAX_ROUNDS
  // ceiling. A SQL `.limit()` ahead of the countable filter made "last 5" return
  // four rounds whenever a hole-less round sat among the newest five, and let
  // uncountable rounds eat into the 100. Paged, because PostgREST caps a single
  // response at 1000 rows; the (round_date, id) order keeps the page boundaries
  // stable. A round row is ~14 small columns, so reading a player's whole history
  // is cheap next to the shot read it gates.
  const { data: fetchedRounds, error: roundsError } = await fetchAllRowsResult((from, to) => {
    let query = supabase
      .from('golf_rounds')
      .select(`
        id,
        round_date,
        course_name,
        round_type,
        total_score,
        score_to_par,
        holes_played,
        total_fairways_hit,
        total_fairways,
        total_gir,
        total_gir_possible,
        total_putts,
        front_nine,
        back_nine
      `)
      .eq('player_id', playerId)
      .eq('is_test', false)
      .eq('status', 'completed');

    if (conditions.startDate) query = query.gte('round_date', conditions.startDate);
    if (conditions.endDate) query = query.lte('round_date', conditions.endDate);
    query = applyRoundTypeFilter(query, conditions.roundType);
    if (conditions.courseName) query = query.eq('course_name', conditions.courseName);
    if (requestedRoundIds) query = query.in('id', requestedRoundIds);
    // Owner decision 2026-12-02 (S2): a coach also reads the rounds the player logged with no team; a round on another team stays out.
    if (teamScope) query = query.or(`team_id.in.(${teamScope.join(',')}),team_id.is.null`);
    return query
      .order('round_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);
  }, undefined, { table: 'golf_rounds', action: 'queryDetailedStats.rounds', feature: 'stats_analytics', sport: 'golf' });
  if (roundsError) {
    await logServerError(
      `[Stats] Rounds query error: ${describeError(roundsError)}`,
      statsErrorContext('stats_data.queryDetailedStatsWithClient', roundsError),
    );
    return calculateStatsFromShots([], [], []);
  }

  // Countable rounds only (src/lib/golf/round-countable.ts). An explicit
  // round pick is the viewer's own choice and is honoured as-is.
  const roundsInScope = requestedRoundIds
    ? fetchedRounds || []
    : (fetchedRounds || []).filter((r) => isCountableRound(withCanonicalRoundTotal(r)));
  // The cap comes AFTER the filter: the preset count, else the 100-round ceiling
  // that keeps the shots/holes IN(round_ids) read from fanning out past the
  // statement budget (incident 3).
  const fetchedRoundRows = roundsInScope.slice(0, presetLimit ?? DETAILED_STATS_MAX_ROUNDS);
  // The database query above already scopes IDs, but retain this in-process
  // allow-list. It protects the downstream holes/shots reads if a mock,
  // proxy, or future query refactor returns more rows than requested.
  const roundsData = requestedRoundIds
    ? fetchedRoundRows.filter((round) => requestedRoundIds.includes(round.id))
    : fetchedRoundRows;
  if (roundsData.length === 0) return calculateStatsFromShots([], [], []);

  // Truncation flag: only meaningful for non-preset, non-explicit queries (a
  // preset cap or an explicit pick is the viewer's own request, not a silent
  // cut). It compares the COUNTABLE total against the hard cap — uncountable
  // rounds were never going to be in the window, so they cannot truncate it.
  const truncated = !requestedRoundIds && presetLimit === null
    ? roundsInScope.length > DETAILED_STATS_MAX_ROUNDS
    : false;

  const roundIds = roundsData.map(r => r.id);

  try {
    const [{ data: holesData, error: holesError }, { data: shotsData, error: shotsError }] = await Promise.all([
      fetchAllRowsTogether((from, to) => supabase
        .from('golf_holes')
        .select('id, round_id, hole_number, par, yardage, score, putts, fairway_hit, gir, sand_save, penalty_strokes')
        .in('round_id', roundIds)
        .order('id', { ascending: true })
        .range(from, to), undefined, { table: 'golf_holes', action: 'queryDetailedStats', feature: 'stats_analytics', sport: 'golf' }), // paginate past PostgREST 1000-row cap
      fetchAllRowsTogether((from, to) => supabase
        .from('golf_shots')
        .select(`
          id,
          round_id,
          hole_id,
          hole_number,
          shot_number,
          shot_type,
          club_type,
          lie_before,
          lie_after,
          distance_to_hole_before,
          distance_unit_before,
          result,
          distance_to_hole_after,
          distance_unit_after,
          shot_distance,
          miss_direction,
          putt_break,
          putt_distance_feet,
          putt_slope,
          putt_made,
          is_penalty,
          penalty_type,
          lie_after_recovery,
          putt_details(miss_tags, break_direction, estimated_break_inches, distance_feet, made),
          approach_miss_details(miss_direction, lie_type, distance_from_green_yards)
        `)
        .in('round_id', roundIds)
        .order('hole_number')
        .order('shot_number')
        .order('id', { ascending: true })
        .range(from, to), undefined, { table: 'golf_shots', action: 'queryDetailedStats', feature: 'stats_analytics', sport: 'golf' }), // paginate past PostgREST 1000-row cap
    ]);

    if (holesError) throw holesError;
    if (shotsError) throw shotsError;

    const roundsInfo: RoundInfo[] = roundsData.map(r => ({
      id: r.id,
      round_date: r.round_date,
      course_name: r.course_name || 'Unknown Course',
      round_type: r.round_type ? roundTypeFromDb(r.round_type) : null,
      // Without this the engine infers 18-vs-9 from the hole-row count, which
      // misclassifies partially-entered rounds (matches player-profile-stats).
      holes_played: r.holes_played,
    }));

    const holesInfo: HoleInfo[] = (holesData || []).map(h => ({
      id: h.id,
      round_id: h.round_id,
      hole_number: h.hole_number,
      par: h.par,
      yardage: h.yardage ?? null,
      score: h.score ?? null,
      putts: h.putts ?? null,
      fairway_hit: h.fairway_hit ?? null,
      gir: h.gir ?? null,
      sand_save: h.sand_save ?? null,
      // The one penalty count (null = 0, like the DB cache's COALESCE).
      penalty_strokes: h.penalty_strokes ?? null,
    }));

    const shots: RawShot[] = (shotsData || []).map(s => {
      let shotDistance = s.shot_distance;
      if (shotDistance === null && s.distance_to_hole_before !== null && s.distance_to_hole_after !== null) {
        const beforeYards = s.distance_unit_before === 'feet'
          ? s.distance_to_hole_before / 3
          : s.distance_to_hole_before;
        const afterYards = s.distance_unit_after === 'feet'
          ? s.distance_to_hole_after / 3
          : s.distance_to_hole_after;
        shotDistance = Math.max(0, Math.round(beforeYards - afterYards));
      }

      const puttDetails = Array.isArray(s.putt_details) ? s.putt_details[0] : s.putt_details;
      const approachMissDetails = Array.isArray(s.approach_miss_details) ? s.approach_miss_details[0] : s.approach_miss_details;

      return {
        id: s.id,
        round_id: s.round_id,
        hole_id: s.hole_id,
        hole_number: s.hole_number,
        shot_number: s.shot_number,
        shot_type: s.shot_type as 'tee' | 'approach' | 'around_green' | 'putting' | 'penalty',
        club_type: s.club_type as 'driver' | 'non_driver' | 'putter',
        lie_before: s.lie_before as 'tee' | 'fairway' | 'rough' | 'sand' | 'green' | 'other',
        lie_after: s.lie_after as 'tee' | 'fairway' | 'rough' | 'sand' | 'green' | 'other' | null,
        distance_to_hole_before: s.distance_to_hole_before,
        distance_unit_before: s.distance_unit_before as 'yards' | 'feet',
        result: s.result as 'fairway' | 'rough' | 'sand' | 'green' | 'hole' | 'other' | 'penalty',
        distance_to_hole_after: s.distance_to_hole_after,
        distance_unit_after: s.distance_unit_after as 'yards' | 'feet',
        shot_distance: shotDistance,
        miss_direction: s.miss_direction,
        putt_break: s.putt_break,
        putt_distance_feet: s.putt_distance_feet,
        putt_slope: s.putt_slope,
        putt_made: s.putt_made,
        is_penalty: s.is_penalty ?? false,
        penalty_type: s.penalty_type,
        lie_after_recovery: s.lie_after_recovery ?? null,
        putt_miss_tags: puttDetails?.miss_tags ?? null,
        putt_break_direction: puttDetails?.break_direction ?? null,
        putt_estimated_break_inches: puttDetails?.estimated_break_inches ?? null,
        approach_miss_direction: approachMissDetails?.miss_direction ?? null,
        approach_miss_lie_type: approachMissDetails?.lie_type ?? null,
        approach_miss_distance_from_green: approachMissDetails?.distance_from_green_yards ?? null,
      };
    });

    // Per-team SG baseline scale (women's 1.083, NCAA D1/D2/D3, etc.) so the
    // Stats page SG matches the DB cache, which already applies it. Resolved via
    // the same DB function the cache uses (sg_scale_for_player) = single source.
    const sgScaleRaw = await sgScaleRead;
    const sgScale = typeof sgScaleRaw === 'number' && sgScaleRaw > 0 ? sgScaleRaw : 1;

    const computed = calculateStatsFromShots(shots, holesInfo, roundsInfo, { sgScale });
    computed.truncated = truncated;
    return serializeDetailedStats(computed);
  } catch (error) {
    const described = describeError(error);
    const isStatementTimeout =
      described.includes('57014') || described.toLowerCase().includes('statement_timeout');
    if (isStatementTimeout) {
      // The user-scoped shot query hit statement_timeout (57014) — almost always
      // RLS overhead (per-row golf_shots policies) under DB load, NOT a query that
      // is genuinely too large. Re-run the SAME query on the service-role client,
      // which bypasses RLS and has no statement_timeout, so the viewer still gets
      // FULL detailed stats instead of a round-level fallback that blanks SG /
      // putting / approach / par scoring. Authorisation was already enforced by
      // getDetailedStats → verifyPlayerAccess, so this widens no data access.
      if (allowAdminRetry) {
        try {
          const admin = createAdminClient();
          const recovered = await queryDetailedStatsWithClient(
            admin as unknown as Awaited<ReturnType<typeof createClient>>,
            playerId,
            roundId,
            filter,
            false,
            teamScope,
          );
          // Keep out of Sentry (handled, recovered) but record for perf tracking.
          await logServerError(`[Stats] Recovered full stats via admin client after statement_timeout: ${described}`, { action: 'stats_data.queryDetailedStatsWithClient', skipSentry: true }, 'warning');
          return recovered;
        } catch (retryError) {
          // Admin retry also failed — fall through to the round-level fallback so
          // the user still sees headline numbers. This one IS worth a Sentry page.
          await logServerError(`[Stats] Admin retry after statement_timeout failed: ${describeError(retryError)}`, { action: 'stats_data.queryDetailedStatsWithClient' });
        }
      } else {
        // Handled degradation: the detailed-shot query hit statement_timeout (57014)
        // and we fall back to round-level stats — the user still gets data. Record it
        // for perf tracking but keep THIS specific case out of Sentry (issue 4K).
        await logServerError(`[Stats] Falling back to round-level stats: ${described}`, { action: 'stats_data.queryDetailedStatsWithClient', skipSentry: true }, 'warning');
      }
    } else {
      // Any OTHER failure (schema break, bad response shape, mapping/calc bug) is a
      // real defect that also degrades to round-level stats — it MUST still page
      // Sentry on the default path so it is not silently masked.
      await logServerError(`[Stats] Falling back to round-level stats: ${described}`, { action: 'stats_data.queryDetailedStatsWithClient' });
    }
    const fallback = buildFallbackDetailedStats(roundsData);
    fallback.truncated = truncated;
    return serializeDetailedStats(fallback);
  }
}

type DetailedStatsScope = { status: 'self' } | { status: 'coach'; teamIds: string[] } | { status: 'denied' } | { status: 'failed' };

/**
 * Who may read `getDetailedStats` for a player, and on which rounds (stats audit 2026-12-02, P2-5). The shot read runs on the
 * service-role client (see `getDetailedStatsImpl`), so this check is the whole of its scope:
 *   self   the session's own player: every round of theirs;
 *   coach  the canonical check granted a coach (`verify_coach_owns_player`: a coach staffing a team the player is a member of;
 *          active only until held migration 20261202120200 adds inactive members): only the rounds whose team_id is a team the coach
 *          staffs (`golf_current_coach_team_ids()`), the same rounds round RLS shows them (`golf_readable_round_ids`). Before this the
 *          action read every round of the player's, any team's.
 * The identity is the session's (`userId` from `requireAuth`), never the caller's. Not exported: this file is `'use server'`.
 */
async function detailedStatsScope(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  playerId: string,
): Promise<DetailedStatsScope> {
  const shared = getStatsActionContext();
  const access =
    shared && shared.supabase === supabase && shared.requestedPlayerId === playerId
      ? shared.authorization
      : await verifyCanonicalPlayerAccess(playerId, userId, supabase);
  if (!access.allowed) return { status: 'denied' };
  if (access.reason !== 'coach') return { status: 'self' };
  const teams = await supabase.rpc('golf_current_coach_team_ids');
  if (teams.error) {
    await logServerError(`[Stats] detailedStatsScope coach teams read failed: ${describeError(teams.error)}`, { action: 'stats_data.detailedStatsScope' });
    return { status: 'failed' };
  }
  const teamIds = [...new Set((Array.isArray(teams.data) ? (teams.data as unknown[]) : []).filter((t): t is string => typeof t === 'string' && t.length > 0))];
  return teamIds.length ? { status: 'coach', teamIds } : { status: 'denied' };
}

/**
 * Get detailed shot-level stats for comprehensive analysis
 * This is the expensive query - only call when user clicks a detailed tab
 */
async function getDetailedStatsImpl(
  playerId: string,
  roundId?: StatsRoundScope,
  filter?: StatsFilter
): Promise<GolfStats> {
  try {
    const { supabase, user } = await requireAuth(playerId);

    // P2-5 (stats audit 2026-12-02): who may read, and which rounds. The player reads all their own rounds; a coach the canonical
    // check grants reads the rounds on the teams they staff and the player's no-team rounds, never another team's.
    const scope = await detailedStatsScope(supabase, user.id, playerId);
    if (scope.status !== 'self' && scope.status !== 'coach') {
      return calculateStatsFromShots([], [], []);
    }

    // ROOT FIX: verifyPlayerAccess above has already authorised this read (the
    // viewer is the player, or a coach in the player's team org — the exact rule
    // the golf_shots RLS policies encode). Running the ~1k-row shot read on the
    // user-scoped client makes a COACH re-pay that rule per row via the
    // is_golf_team_coach() RLS function, which under DB load exceeds the 8s
    // statement_timeout and silently degrades to round-level stats (blank SG,
    // distance, miss bias, proximity, scrambling, 3-putts). Read on the
    // service-role client instead: identical authorisation, no per-row RLS, no
    // statement_timeout — full stats in ~100ms. Same trust model as
    // getDetailedStatsAsAdmin. The in-function admin-retry remains as a safety net.
    const trusted = createAdminClient() as unknown as Awaited<ReturnType<typeof createClient>>;
    return queryDetailedStatsWithClient(trusted, playerId, roundId, filter, true, scope.status === 'coach' ? scope.teamIds : null);
  } catch (outerError) {
    await logServerError(
      `[Stats] getDetailedStats failed: ${describeError(outerError)}`,
      statsErrorContext('stats_data.getDetailedStats', outerError),
    );
    return serializeDetailedStats(calculateStatsFromShots([], [], []));
  }
}

const observedGetDetailedStats = withAdminObserved(
  'getDetailedStats',
  { sport: 'golf', feature: 'stats_analytics' },
  getDetailedStatsImpl,
);

export async function getDetailedStats(
  playerId: string,
  roundId?: StatsRoundScope,
  filter?: StatsFilter
): Promise<GolfStats> {
  if (getStatsActionContext()?.requestedPlayerId === playerId) {
    return getDetailedStatsImpl(playerId, roundId, filter);
  }
  return observedGetDetailedStats(playerId, roundId, filter);
}

// SECURITY: intentionally NOT exported. Every exported async function in a
// 'use server' file (this file) is a public, directly-POSTable action
// regardless of client references — and this variant skips the user
// auth/access gate entirely (admin client, caller-supplied playerId).
/**
 * Trusted-server variant of `getDetailedStats` for callers that don't have a
 * user session on the request — specifically the CoachHelm engine's
 * `fetchPlayerStats` when invoked from fire-and-forget post-round triggers,
 * the safety-net cron, or the roster-sweep cron. Uses the service-role
 * admin client and skips the auth/access check (both are enforced by the
 * trusted caller that dispatched the engine run).
 *
 * Reached by trusted server-only callers via
 * `@/lib/golf/detailed-stats-admin-bridge`'s `getDetailedStatsAsAdmin`
 * (registered below), never by exporting this from a 'use server' file.
 */
async function getDetailedStatsAsAdminImpl(
  playerId: string,
  roundId?: StatsRoundScope,
  filter?: StatsFilter,
): Promise<GolfStats> {
  try {
    const admin = createAdminClient();
    return await queryDetailedStatsWithClient(
      admin as unknown as Awaited<ReturnType<typeof createClient>>,
      playerId,
      roundId,
      filter,
    );
  } catch (outerError) {
    await logServerError(
      `[Stats] getDetailedStatsAsAdmin failed: ${describeError(outerError)}`,
      { action: 'stats_data.getDetailedStatsAsAdmin' },
    );
    return serializeDetailedStats(calculateStatsFromShots([], [], []));
  }
}

const observedGetDetailedStatsAsAdmin = withAdminObserved(
  'getDetailedStatsAsAdmin',
  { sport: 'golf', feature: 'stats_analytics' },
  getDetailedStatsAsAdminImpl,
);

// Hands the observed impl above to the server-only bridge so trusted,
// non-'use server' callers (CoachHelm v2 orchestrator) can reach it without
// this file ever exporting it — see @/lib/golf/detailed-stats-admin-bridge.
__registerGetDetailedStatsAsAdmin(observedGetDetailedStatsAsAdmin);

async function getSprayChartDataImpl(
  playerId: string,
  roundId?: StatsRoundScope,
  filter?: StatsFilter
): Promise<SprayChartResponse> {
  const emptyGroup = (family: SprayChartShotFamily): SprayChartShotGroup => ({
    family,
    totalShots: 0,
    plottedShots: 0,
    averageForwardDistance: null,
    averageRemainingDistance: null,
    playableCount: 0,
    troubleCount: 0,
    penaltyCount: 0,
    dominantSector: null,
    points: [],
    summaryBands: SPRAY_SECTOR_ORDER.map((sector) => ({
      sector,
      label: SPRAY_SECTOR_LABELS[sector],
      count: 0,
      percentage: 0,
      avgForwardDistance: null,
      avgRemainingDistance: null,
    })),
  });

  const emptyResponse = (): SprayChartResponse => ({
    driving: emptyGroup('driving'),
    approach: emptyGroup('approach'),
    scope: {
      roundId: roundId ?? 'overall',
      roundsIncluded: 0,
      filterApplied: Boolean(filter),
    },
  });
  // A read that failed answers the same empty groups, flagged, so a caller can say it didn't load instead of "none logged".
  const failedResponse = (): SprayChartResponse => ({ ...emptyResponse(), failed: true });

  try {
    const { supabase, user } = await requireAuth(playerId);

    if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
      return failedResponse();
    }

    const conditions = getFilterConditions(filter);
    const requestedRoundIds = explicitRoundIds(roundId);
    if (requestedRoundIds?.length === 0) return emptyResponse();
    let query = supabase
      .from('golf_rounds')
      .select('id, round_date, course_name, round_type, total_score, score_to_par, holes_played')
      .eq('player_id', playerId)
      .eq('is_test', false)
      .eq('status', 'completed');

    if (conditions.startDate) {
      query = query.gte('round_date', conditions.startDate);
    }
    if (conditions.endDate) {
      query = query.lte('round_date', conditions.endDate);
    }
    query = applyRoundTypeFilter(query, conditions.roundType);
    if (conditions.courseName) {
      query = query.eq('course_name', conditions.courseName);
    }
    if (requestedRoundIds) query = query.in('id', requestedRoundIds);

    query = query.order('round_date', { ascending: false });

    const { data: fetchedRounds, error: roundsError } = await query;
    if (roundsError) {
      await logServerError(
        `[Stats] Spray rounds query error: ${describeError(roundsError)}`,
        statsErrorContext('stats_data.getSprayChartData', roundsError),
      );
      return failedResponse();
    }

    const fetchedRoundRows = applyPresetLimit(fetchedRounds || [], filter);
    const roundsData = requestedRoundIds
      ? fetchedRoundRows.filter((round) => requestedRoundIds.includes(round.id))
      : fetchedRoundRows;
    if (roundsData.length === 0) {
      return emptyResponse();
    }

    const roundIds = roundsData.map((round) => round.id);

    const [{ data: holesData, error: holesError }, { data: shotsData, error: shotsError }] = await Promise.all([
      fetchAllRowsResult((from, to) => supabase
        .from('golf_holes')
        .select('id, round_id, hole_number, par')
        .in('round_id', roundIds)
        .order('id', { ascending: true })
        .range(from, to), undefined, { table: 'golf_holes', action: 'getSprayChartData', feature: 'stats_analytics', sport: 'golf' }), // paginate past PostgREST 1000-row cap
      fetchAllRowsResult((from, to) => supabase
        .from('golf_shots')
        .select(`
          id,
          round_id,
          hole_id,
          hole_number,
          shot_number,
          shot_type,
          club_type,
          lie_before,
          lie_after,
          distance_to_hole_before,
          distance_unit_before,
          result,
          distance_to_hole_after,
          distance_unit_after,
          shot_distance,
          miss_direction,
          is_penalty,
          penalty_type,
          approach_miss_details(miss_direction, lie_type, distance_from_green_yards)
        `)
        .in('round_id', roundIds)
        .in('shot_type', ['tee', 'approach'])
        .order('hole_number')
        .order('shot_number')
        .order('id', { ascending: true })
        .range(from, to), undefined, { table: 'golf_shots', action: 'getSprayChartData', feature: 'stats_analytics', sport: 'golf' }), // paginate past PostgREST 1000-row cap
    ]);

    if (holesError) throw holesError;
    if (shotsError) throw shotsError;

    const holeParByKey = new Map<string, number>();
    for (const hole of holesData || []) {
      holeParByKey.set(`${hole.round_id}:${hole.hole_number}`, hole.par);
    }

    const drivingPoints: SprayChartPoint[] = [];
    const approachPoints: SprayChartPoint[] = [];
    let drivingTotalShots = 0;
    let approachTotalShots = 0;

    for (const shot of (shotsData || []) as SprayChartShotRow[]) {
      const holePar = holeParByKey.get(`${shot.round_id}:${shot.hole_number}`) ?? null;
      const approachMissDetails = Array.isArray(shot.approach_miss_details)
        ? shot.approach_miss_details[0]
        : shot.approach_miss_details;
      const distanceBefore = normalizeDistanceToYards(shot.distance_to_hole_before, shot.distance_unit_before);
      const distanceAfterFromShot = normalizeDistanceToYards(shot.distance_to_hole_after, shot.distance_unit_after);
      const shotDistance = shot.shot_distance ?? (
        distanceBefore !== null && distanceAfterFromShot !== null
          ? Math.max(0, roundStat(distanceBefore - distanceAfterFromShot) ?? 0)
          : null
      );

      if (shot.shot_type === 'tee') {
        if (holePar === 3) continue;
        drivingTotalShots += 1;

        const sector = normalizeSpraySector(shot.miss_direction, {
          result: shot.result,
          lieAfter: shot.lie_after,
          isPenalty: shot.is_penalty,
        });
        const outcomeBucket = getSprayOutcomeBucket({
          isPenalty: shot.is_penalty,
          result: shot.result,
          lieAfter: shot.lie_after,
        });
        const coords = buildDrivingCoordinates(sector, shotDistance);

        drivingPoints.push({
          id: shot.id,
          roundId: shot.round_id,
          holeNumber: shot.hole_number,
          shotNumber: shot.shot_number,
          family: 'driving',
          sector,
          x: coords.x,
          y: coords.y,
          outcomeBucket,
          shotDistance,
          distanceBefore,
          distanceAfter: distanceAfterFromShot,
          lieBefore: shot.lie_before,
          lieAfter: shot.lie_after,
          result: shot.result,
          tooltip: formatSprayTooltip({
            family: 'driving',
            holeNumber: shot.hole_number,
            shotNumber: shot.shot_number,
            sector,
            outcomeBucket,
            shotDistance,
            distanceBefore,
            distanceAfter: distanceAfterFromShot,
          }),
        });
        continue;
      }

      if (shot.shot_type !== 'approach') continue;
      approachTotalShots += 1;

      const remainingDistance = approachMissDetails?.distance_from_green_yards ?? distanceAfterFromShot;
      const sector = normalizeSpraySector(approachMissDetails?.miss_direction ?? shot.miss_direction, {
        result: shot.result,
        lieAfter: shot.lie_after,
        isPenalty: shot.is_penalty,
      });
      const outcomeBucket = getSprayOutcomeBucket({
        isPenalty: shot.is_penalty,
        result: shot.result,
        lieAfter: shot.lie_after,
        approachLieType: approachMissDetails?.lie_type,
      });
      const coords = buildApproachCoordinates(sector, remainingDistance);

      approachPoints.push({
        id: shot.id,
        roundId: shot.round_id,
        holeNumber: shot.hole_number,
        shotNumber: shot.shot_number,
        family: 'approach',
        sector,
        x: coords.x,
        y: coords.y,
        outcomeBucket,
        shotDistance,
        distanceBefore,
        distanceAfter: remainingDistance,
        lieBefore: shot.lie_before,
        lieAfter: shot.lie_after,
        result: shot.result,
        tooltip: formatSprayTooltip({
          family: 'approach',
          holeNumber: shot.hole_number,
          shotNumber: shot.shot_number,
          sector,
          outcomeBucket,
          shotDistance,
          distanceBefore,
          distanceAfter: remainingDistance,
        }),
      });
    }

    return {
      driving: buildSprayChartGroup('driving', drivingPoints, drivingTotalShots),
      approach: buildSprayChartGroup('approach', approachPoints, approachTotalShots),
      scope: {
        roundId: roundId ?? 'overall',
        roundsIncluded: roundsData.length,
        filterApplied: Boolean(filter),
      },
    };
  } catch (error) {
    // `holesError`/`shotsError` thrown above from fetchAllRowsResult are
    // plain PostgREST-shaped objects (not Error instances), so a bare
    // `String(error)` collapsed to the useless "[object Object]" in
    // telemetry — describeError() renders `code=... msg=... details=...`
    // instead. Degrades the same way either way: empty groups flagged `failed`, no throw.
    await logServerError(
      `[Stats] getSprayChartData failed: ${describeError(error)}`,
      statsErrorContext('stats_data.getSprayChartData', error),
    );
    return failedResponse();
  }
}

const observedGetSprayChartData = withAdminObserved(
  'getSprayChartData',
  { sport: 'golf', feature: 'stats_analytics' },
  getSprayChartDataImpl,
);

export async function getSprayChartData(
  playerId: string,
  roundId?: StatsRoundScope,
  filter?: StatsFilter
): Promise<SprayChartResponse> {
  if (getStatsActionContext()?.requestedPlayerId === playerId) {
    return getSprayChartDataImpl(playerId, roundId, filter);
  }
  return observedGetSprayChartData(playerId, roundId, filter);
}

// ============================================================================
// TREND DATA - For charts and analysis
// ============================================================================

// TrendDataPoint, RoundTrendData, TrendAnalysisResponse — see stats-data-types.ts

/**
 * Get trend analysis data for visualizations
 * Includes round-by-round data, rolling averages, and period comparisons
 */
async function getTrendAnalysisImpl(playerId: string): Promise<TrendAnalysisResponse> {
  const emptyResponse: TrendAnalysisResponse = {
    rounds: [],
    trends: { score: [], gir: [], fairway: [], putts: [] },
    rollingAverages: { score5: [], score10: [], score20: [] },
    periodComparison: {
      windowDays: SIGNAL_SETTINGS_FALLBACK.statsBenchmarkWindowDays,
      last30Days: { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null },
      previous30Days: { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null },
    },
    personalBests: { bestScore: null, bestToPar: null, bestGir: null, lowestPutts: null },
  };
  try {
  const { supabase, user } = await requireAuth(playerId);

  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
    return {
      rounds: [],
      trends: { score: [], gir: [], fairway: [], putts: [] },
      rollingAverages: { score5: [], score10: [], score20: [] },
      periodComparison: {
        windowDays: SIGNAL_SETTINGS_FALLBACK.statsBenchmarkWindowDays,
        last30Days: { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null },
        previous30Days: { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null },
      },
      personalBests: { bestScore: null, bestToPar: null, bestGir: null, lowestPutts: null },
    };
  }

  // Coach-configured benchmark width. Resolved alongside the rounds query
  // rather than before it — it's a small config read and there's no reason to
  // make the page wait on it serially. Falls back to 30 on any miss.
  const [{ data: rawRoundsData, error }, signalSettings] = await Promise.all([
    // Fetch all completed rounds with stats
    supabase
      .from('golf_rounds')
      .select(`
        id,
        round_date,
        course_name,
        round_type,
        total_score,
        score_to_par,
        total_fairways_hit,
        total_fairways,
        total_gir,
        total_gir_possible,
        total_putts,
        holes_played,
        front_nine,
        back_nine
      `)
      .eq('player_id', playerId)
      .eq('is_test', false)
      .eq('status', 'completed')
      .not('total_score', 'is', null)
      .order('round_date', { ascending: true }) // Oldest first for trend charts
      .order('id', { ascending: true }), // stable same-date order
    getPlayerSignalSettings(playerId),
  ]);

  const benchmarkWindowDays = signalSettings.statsBenchmarkWindowDays;

  // One source per round: the hole-summed total (the Rounds list and round
  // detail use the same `withCanonicalRoundTotal`), and countable rounds only,
  // so the sparkline, trend chips and personal bests never read a raw,
  // drifted `total_score` or a partial/implausible round.
  const roundsData = (rawRoundsData ?? [])
    .map(withCanonicalRoundTotal)
    .filter(isCountableRound);

  if (error || roundsData.length === 0) {
    return {
      rounds: [],
      trends: { score: [], gir: [], fairway: [], putts: [] },
      rollingAverages: { score5: [], score10: [], score20: [] },
      periodComparison: {
        windowDays: SIGNAL_SETTINGS_FALLBACK.statsBenchmarkWindowDays,
        last30Days: { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null },
        previous30Days: { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null },
      },
      personalBests: { bestScore: null, bestToPar: null, bestGir: null, lowestPutts: null },
    };
  }

  // Transform rounds data — normalize 9-hole rounds to 18-hole equivalents for display
  const rounds: RoundTrendData[] = roundsData.map(r => {
    const hp = r.holes_played ?? 18;
    const normalizedScore = Math.round(r.total_score! * (18 / hp));
    const normalizedPutts = r.total_putts !== null ? Math.round(r.total_putts * (18 / hp) * 10) / 10 : null;
    // Normalize to-par to the same 18-hole basis as `score` so the trend line
    // and the to-par readout agree (a 9-hole -1 must read as -2 over 18, not -1).
    // Mirrors the score normalization above and personalBests.bestToPar below.
    const normalizedToPar = Math.round((r.score_to_par ?? 0) * (18 / hp));
    return {
      id: r.id,
      date: r.round_date,
      score: normalizedScore,
      toPar: normalizedToPar,
      courseName: r.course_name || 'Unknown Course',
      roundType: r.round_type ? roundTypeFromDb(r.round_type) : null,
      holesPlayed: hp,
      girPct: r.total_gir !== null && r.total_gir_possible !== null && r.total_gir_possible > 0
        ? Math.round((r.total_gir / r.total_gir_possible) * 1000) / 10
        : null,
      fairwayPct: r.total_fairways_hit !== null && r.total_fairways !== null && r.total_fairways > 0
        ? Math.round((r.total_fairways_hit / r.total_fairways) * 1000) / 10
        : null,
      putts: normalizedPutts,
      scrambling: null, // Scrambling data not available at round level
    };
  });

  // Build trend data points
  const trends = {
    score: rounds.map(r => ({ date: r.date, value: r.score, roundId: r.id, courseName: r.courseName })),
    gir: rounds.filter(r => r.girPct !== null).map(r => ({ date: r.date, value: r.girPct!, roundId: r.id, courseName: r.courseName })),
    fairway: rounds.filter(r => r.fairwayPct !== null).map(r => ({ date: r.date, value: r.fairwayPct!, roundId: r.id, courseName: r.courseName })),
    putts: rounds.filter(r => r.putts !== null).map(r => ({ date: r.date, value: r.putts!, roundId: r.id, courseName: r.courseName })),
  };

  // Calculate rolling averages for scores — 18-hole rounds only
  const scores18 = rounds.filter(r => r.holesPlayed === 18).map(r => r.score);
  const rollingAvg5 = calculateRollingAvg(scores18, 5);
  const rollingAvg10 = calculateRollingAvg(scores18, 10);
  const rollingAvg20 = calculateRollingAvg(scores18, 20);

  // Map rolling averages back to full rounds array (null for 9-hole rounds)
  let idx18 = 0;
  const score5: (number | null)[] = [];
  const score10: (number | null)[] = [];
  const score20: (number | null)[] = [];
  for (const r of rounds) {
    if (r.holesPlayed === 18) {
      score5.push(rollingAvg5[idx18] ?? null);
      score10.push(rollingAvg10[idx18] ?? null);
      score20.push(rollingAvg20[idx18] ?? null);
      idx18++;
    } else {
      score5.push(null);
      score10.push(null);
      score20.push(null);
    }
  }

  const rollingAverages = { score5, score10, score20 };

  // Period comparison — last N days vs the N before, where N is the coach's
  // `stats_benchmark_window_days` (default 30, which is what this was fixed at
  // before the setting existed). A shorter window makes the benchmark react
  // faster and noisier; a longer one makes it steadier and slower to move.
  const now = new Date();
  const windowStart = new Date(now);
  windowStart.setDate(windowStart.getDate() - benchmarkWindowDays);
  const priorStart = new Date(now);
  priorStart.setDate(priorStart.getDate() - benchmarkWindowDays * 2);

  const last30Raw = roundsData.filter(r => new Date(r.round_date) >= windowStart);
  const prev30Raw = roundsData.filter(r => {
    const date = new Date(r.round_date);
    return date >= priorStart && date < windowStart;
  });

  // The keys stay `last30Days`/`previous30Days` (payload shape contract across
  // ~12 call sites); `windowDays` is what any label must read.
  const periodComparison = {
    windowDays: benchmarkWindowDays,
    last30Days: calculatePeriodStats(last30Raw),
    previous30Days: calculatePeriodStats(prev30Raw),
  };

  // Personal bests
  const personalBests = {
    bestScore: findBest(rounds, 'score', true),
    // `toPar` is already 18-hole-normalized above (matching `score`), so a raw
    // -1 over 9 holes already reads as -2 and won't falsely beat E over 18.
    // Compare it directly — no second normalization (that would double-apply).
    bestToPar: findBest(rounds, 'toPar', true),
    bestGir: findBest(rounds.filter(r => r.girPct !== null) as (RoundTrendData & { girPct: number })[], 'girPct', false),
    lowestPutts: findBest(rounds.filter(r => r.putts !== null) as (RoundTrendData & { putts: number })[], 'putts', true),
  };

  return {
    rounds,
    trends,
    rollingAverages,
    periodComparison,
    personalBests,
  };
  } catch (error) {
    await logServerError(
      `[Stats] getTrendAnalysis failed: ${describeError(error)}`,
      statsErrorContext('stats_data.getTrendAnalysis', error),
    );
    return emptyResponse;
  }
}

// Helper: Calculate rolling average
function calculateRollingAvg(values: number[], window: number): (number | null)[] {
  return values.map((_, index) => {
    if (index < window - 1) return null;
    const slice = values.slice(index - window + 1, index + 1);
    return Math.round((slice.reduce((a, b) => a + b, 0) / slice.length) * 10) / 10;
  });
}

// Helper: Calculate period stats using raw numerator/denominator aggregation
// (avoids Simpson's paradox from averaging per-round percentages)
// Normalizes mixed 9-hole and 18-hole rounds to 18-hole equivalents
function calculatePeriodStats(rounds: {
  total_score: number | null;
  total_gir: number | null;
  total_gir_possible: number | null;
  total_fairways_hit: number | null;
  total_fairways: number | null;
  total_putts: number | null;
  holes_played?: number | null;
}[]) {
  if (rounds.length === 0) {
    return { roundCount: 0, scoringAvg: null, girPct: null, fairwayPct: null, puttsPerRound: null };
  }

  // Scoring average: 18-hole rounds only (NCAA-style)
  const rounds18 = rounds.filter(r => r.total_score !== null && (r.holes_played ?? 18) === 18);
  let totalStrokes18 = 0;
  for (const r of rounds18) {
    totalStrokes18 += r.total_score!;
  }

  let totalGir = 0, totalGirOpp = 0;
  let totalFairways = 0, totalFairwayOpp = 0;
  let totalPutts = 0, totalPuttsHoles = 0;

  for (const round of rounds) {
    if (round.total_gir !== null && round.total_gir_possible !== null) {
      totalGir += round.total_gir;
      totalGirOpp += round.total_gir_possible;
    }
    if (round.total_fairways_hit !== null && round.total_fairways !== null) {
      totalFairways += round.total_fairways_hit;
      totalFairwayOpp += round.total_fairways;
    }
    if (round.total_putts !== null) {
      totalPutts += round.total_putts;
      totalPuttsHoles += (round.holes_played ?? 18);
    }
  }

  return {
    roundCount: rounds.length,
    scoringAvg: rounds18.length > 0 ? Math.round((totalStrokes18 / rounds18.length) * 10) / 10 : null,
    girPct: totalGirOpp > 0 ? Math.round((totalGir / totalGirOpp) * 1000) / 10 : null,
    fairwayPct: totalFairwayOpp > 0 ? Math.round((totalFairways / totalFairwayOpp) * 1000) / 10 : null,
    puttsPerRound: totalPuttsHoles > 0 ? Math.round((totalPutts / totalPuttsHoles) * 18 * 10) / 10 : null,
  };
}

// Helper: Find best value
function findBest<T extends { date: string; courseName: string }>(
  rounds: T[],
  key: keyof T,
  lowerIsBetter: boolean
): { value: number; date: string; course: string } | null {
  if (rounds.length === 0) return null;

  const sorted = [...rounds].sort((a, b) => {
    const aVal = a[key] as number;
    const bVal = b[key] as number;
    return lowerIsBetter ? aVal - bVal : bVal - aVal;
  });

  const best = sorted[0];
  if (!best) return null;

  return {
    value: best[key] as number,
    date: best.date,
    course: best.courseName,
  };
}

const observedGetTrendAnalysis = withAdminObserved(
  'getTrendAnalysis',
  { sport: 'golf', feature: 'stats_analytics' },
  getTrendAnalysisImpl,
);

export async function getTrendAnalysis(playerId: string): Promise<TrendAnalysisResponse> {
  if (getStatsActionContext()?.requestedPlayerId === playerId) {
    return getTrendAnalysisImpl(playerId);
  }
  return observedGetTrendAnalysis(playerId);
}

// ============================================================================
// TEAM COMPARISON DATA
// ============================================================================

// TeamComparisonStats, TeamComparisonResponse — see stats-data-types.ts

/**
 * Get team comparison data for a player
 */
async function getTeamComparisonImpl(
  playerId: string,
  teamId: string
): Promise<TeamComparisonResponse> {
  const { supabase, user } = await requireAuth();

  // Verify caller is a member of this team OR a coach of this team
  const emptyResponse: TeamComparisonResponse = {
    playerStats: { playerId, playerName: '', roundCount: 0, scoringAverage: null, bestRound: null, girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null },
    teamStats: [],
    teamAverages: { scoringAverage: null, girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null },
    playerRankings: { scoringRank: null, girRank: null, fairwayRank: null, puttsRank: null },
  };

  // Check 1: Is user a player on this team?
  const { data: playerRecord } = await supabase
    .from('golf_players')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();

  let isTeamMember = false;
  if (playerRecord) {
    const { data: membership } = await supabase
      .from('golf_team_members')
      .select('id')
      .eq('team_id', teamId)
      .eq('player_id', playerRecord.id)
      .eq('status', 'active')
      .maybeSingle();
    isTeamMember = !!membership;
  }

  // Check 2: Is user a coach of this team (via organization)?
  let isTeamCoach = false;
  if (!isTeamMember) {
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (coach?.organization_id) {
      const { data: team } = await supabase
        .from('golf_teams')
        .select('id')
        .eq('id', teamId)
        .eq('organization_id', coach.organization_id)
        .maybeSingle();
      isTeamCoach = !!team;
    }
  }

  if (!isTeamMember && !isTeamCoach) {
    return emptyResponse;
  }

  // Get all team members
  const { data: teamMembers } = await supabase
    .from('golf_team_members')
    .select('player_id')
    .eq('team_id', teamId)
    .eq('status', 'active');

  if (!teamMembers || teamMembers.length === 0) {
    return {
      playerStats: { playerId, playerName: '', roundCount: 0, scoringAverage: null, bestRound: null, girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null },
      teamStats: [],
      teamAverages: { scoringAverage: null, girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null },
      playerRankings: { scoringRank: null, girRank: null, fairwayRank: null, puttsRank: null },
    };
  }

  const playerIds = teamMembers.map(tm => tm.player_id);

  // Get player details: names through golf_player_profiles, because a player
  // comparing themselves with the team may no longer read a teammate's
  // golf_players row (security review S4). A failed read leaves playersData
  // null, as before, and the comparison comes back empty.
  const { data: playersData } = await readGolfPlayerProfiles(supabase, { playerIds });

  // Get rounds for team members — bounded to current season (last 12 months)
  // to prevent unbounded queries on teams with years of historical data
  // Was the same local-constructor/UTC-consumer shape as the filter bounds
  // above, but LATENT rather than live: this is a query bound that exists to
  // cap the row count, so a one-day shift changed no displayed number. Built
  // from UTC parts now, so the window no longer depends on the runtime zone.
  const seasonStartDate = utcYearsAgo(new Date(), 1);

  // Paginate past the PostgREST 1000-row hard cap. A full roster across
  // tournament + qualifier + practice rounds over a 12-month window can exceed
  // 1000 completed rounds; an unpaginated `.in(...)` silently truncates at 1000,
  // which corrupts the team scoring average, every per-stat ranking, AND caps
  // teamRoundIds — which would in turn defeat the paginated golf_holes scrambling
  // query below. `.order('id')` gives stable page boundaries (P445).
  const { data: roundsData, error: roundsDataError } = await fetchAllRowsResult((from, to) => supabase
    .from('golf_rounds')
    .select(`
      id,
      player_id,
      total_score,
      score_to_par,
      total_fairways_hit,
      total_fairways,
      total_gir,
      total_gir_possible,
      total_putts,
      holes_played
    `)
    .in('player_id', playerIds)
    .eq('is_test', false)
    .eq('status', 'completed')
    .not('total_score', 'is', null)
    .gte('round_date', seasonStartDate)
    .order('id', { ascending: true })
    .range(from, to), undefined, { table: 'golf_rounds', action: 'getTeamComparison', feature: 'stats_analytics', sport: 'golf' });
  if (roundsDataError) {
    await logServerError(
      `[getTeamComparison] rounds read failed — team comparison will show the empty state instead of real data: ${describeError(roundsDataError)}`,
      { action: 'statsData.teamComparison.rounds', featureArea: 'stats_analytics' },
    );
  }

  if (!roundsData || roundsData.length === 0 || !playersData) {
    return {
      playerStats: { playerId, playerName: '', roundCount: 0, scoringAverage: null, bestRound: null, girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null },
      teamStats: [],
      teamAverages: { scoringAverage: null, girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null },
      playerRankings: { scoringRank: null, girRank: null, fairwayRank: null, puttsRank: null },
    };
  }

  // Scrambling from golf_holes on the DB trigger's rule (holeScramble): a
  // chance is a missed green or a greenside-bunker visit; made is par or
  // better after the miss, or a sand save.
  const teamRoundIds = roundsData.map(r => r.id);
  const { data: teamScramblingData, error: teamScramblingError } = await fetchAllRowsResult((from, to) => supabase
    .from('golf_holes')
    .select('round_id, score, par, gir, sand_save')
    .in('round_id', teamRoundIds)
    .not('score', 'is', null)
    .or('gir.eq.false,sand_save.not.is.null')
    .order('id', { ascending: true })
    .range(from, to), undefined, { table: 'golf_holes', action: 'getTeamComparison', feature: 'stats_analytics', sport: 'golf' }); // paginate past PostgREST 1000-row cap
  if (teamScramblingError) {
    await logServerError(
      `[getTeamComparison] scrambling read failed — every player's scramblingPct will read null instead of its real value: ${describeError(teamScramblingError)}`,
      { action: 'statsData.teamComparison.scrambling', featureArea: 'stats_analytics' },
    );
  }

  // Build a map of round_id -> player_id for scrambling aggregation
  const roundToPlayer = new Map<string, string>();
  for (const round of roundsData) {
    roundToPlayer.set(round.id, round.player_id);
  }

  // Aggregate scrambling per player
  const playerScramblingMap = new Map<string, { attempts: number; made: number }>();
  playerIds.forEach(id => playerScramblingMap.set(id, { attempts: 0, made: 0 }));
  if (teamScramblingData) {
    for (const hole of teamScramblingData) {
      const pId = roundToPlayer.get(hole.round_id);
      if (pId) {
        const scrambling = playerScramblingMap.get(pId)!;
        const scramble = holeScramble({ missedGreen: hole.gir === false, score: hole.score, par: hole.par, sandSave: hole.sand_save });
        if (scramble.attempt) scrambling.attempts++;
        if (scramble.made) scrambling.made++;
      }
    }
  }

  // Calculate stats per player — track 18-hole scoring separately
  const playerStatsMap = new Map<string, {
    totalStrokes18: number;
    roundCount18: number;
    roundCount: number;
    normalizedScores: number[];
    girs: number[];
    girOpps: number[];
    fairways: number[];
    fairwayOpps: number[];
    totalPutts: number;
    totalPuttsHoles: number;
  }>();

  // Initialize map
  playerIds.forEach(id => {
    playerStatsMap.set(id, {
      totalStrokes18: 0, roundCount18: 0, roundCount: 0, normalizedScores: [],
      girs: [], girOpps: [], fairways: [], fairwayOpps: [],
      totalPutts: 0, totalPuttsHoles: 0,
    });
  });

  // Aggregate stats — scoring average uses 18-hole rounds only
  roundsData.forEach(round => {
    const stats = playerStatsMap.get(round.player_id);
    if (!stats) return;
    const hp = round.holes_played ?? 18;

    if (round.total_score !== null) {
      stats.roundCount++;
      stats.normalizedScores.push(Math.round(round.total_score * (18 / hp)));
      if (hp === 18) {
        stats.totalStrokes18 += round.total_score;
        stats.roundCount18++;
      }
    }
    // Only push GIR/fairway pairs together to prevent array misalignment
    if (round.total_gir !== null && round.total_gir_possible !== null) {
      stats.girs.push(round.total_gir);
      stats.girOpps.push(round.total_gir_possible);
    }
    if (round.total_fairways_hit !== null && round.total_fairways !== null) {
      stats.fairways.push(round.total_fairways_hit);
      stats.fairwayOpps.push(round.total_fairways);
    }
    if (round.total_putts !== null) {
      stats.totalPutts += round.total_putts;
      stats.totalPuttsHoles += hp;
    }
  });

  // Build team stats
  const teamStats: TeamComparisonStats[] = playerIds.map(id => {
    const player = playersData.find(p => p.id === id);
    const stats = playerStatsMap.get(id)!;

    const totalGirs = stats.girs.reduce((a, b) => a + b, 0);
    const totalGirOpps = stats.girOpps.reduce((a, b) => a + b, 0);
    const totalFairways = stats.fairways.reduce((a, b) => a + b, 0);
    const totalFairwayOpps = stats.fairwayOpps.reduce((a, b) => a + b, 0);

    return {
      playerId: id,
      playerName: player ? `${player.first_name} ${player.last_name}` : 'Unknown',
      roundCount: stats.roundCount,
      scoringAverage: stats.roundCount18 > 0
        ? Math.round((stats.totalStrokes18 / stats.roundCount18) * 10) / 10
        : null,
      bestRound: stats.normalizedScores.length > 0 ? Math.min(...stats.normalizedScores) : null,
      girPct: totalGirOpps > 0 ? Math.round((totalGirs / totalGirOpps) * 1000) / 10 : null,
      fairwayPct: totalFairwayOpps > 0 ? Math.round((totalFairways / totalFairwayOpps) * 1000) / 10 : null,
      puttsPerRound: stats.totalPuttsHoles > 0
        ? Math.round((stats.totalPutts / stats.totalPuttsHoles) * 18 * 10) / 10
        : null,
      scramblingPct: (() => {
        const scrambling = playerScramblingMap.get(id);
        return scrambling && scrambling.attempts > 0
          ? Math.round((scrambling.made / scrambling.attempts) * 1000) / 10
          : null;
      })(),
    };
  }).filter(s => s.roundCount > 0);

  // Calculate team averages weighted by rounds played (avoids Simpson's paradox)
  // Aggregate raw numerators/denominators across all players instead of averaging per-player averages
  let teamTotalStrokes18 = 0, teamRoundCount18 = 0;
  let teamTotalGirs = 0, teamTotalGirOpps = 0;
  let teamTotalFairways = 0, teamTotalFairwayOpps = 0;
  let teamTotalPutts = 0, teamTotalPuttsHoles = 0;
  let teamScramblingAttempts = 0, teamScramblingMade = 0;

  for (const id of playerIds) {
    const stats = playerStatsMap.get(id);
    if (!stats || stats.roundCount === 0) continue;

    teamTotalStrokes18 += stats.totalStrokes18;
    teamRoundCount18 += stats.roundCount18;
    teamTotalGirs += stats.girs.reduce((a, b) => a + b, 0);
    teamTotalGirOpps += stats.girOpps.reduce((a, b) => a + b, 0);
    teamTotalFairways += stats.fairways.reduce((a, b) => a + b, 0);
    teamTotalFairwayOpps += stats.fairwayOpps.reduce((a, b) => a + b, 0);
    teamTotalPutts += stats.totalPutts;
    teamTotalPuttsHoles += stats.totalPuttsHoles;

    const scrambling = playerScramblingMap.get(id);
    if (scrambling) {
      teamScramblingAttempts += scrambling.attempts;
      teamScramblingMade += scrambling.made;
    }
  }

  const teamAverages = {
    scoringAverage: teamRoundCount18 > 0
      ? Math.round((teamTotalStrokes18 / teamRoundCount18) * 10) / 10
      : null,
    girPct: teamTotalGirOpps > 0
      ? Math.round((teamTotalGirs / teamTotalGirOpps) * 1000) / 10
      : null,
    fairwayPct: teamTotalFairwayOpps > 0
      ? Math.round((teamTotalFairways / teamTotalFairwayOpps) * 1000) / 10
      : null,
    puttsPerRound: teamTotalPuttsHoles > 0
      ? Math.round((teamTotalPutts / teamTotalPuttsHoles) * 18 * 10) / 10
      : null,
    scramblingPct: teamScramblingAttempts > 0
      ? Math.round((teamScramblingMade / teamScramblingAttempts) * 1000) / 10
      : null,
  };

  // Calculate player rankings
  const playerStats = teamStats.find(s => s.playerId === playerId) || {
    playerId, playerName: '', roundCount: 0, scoringAverage: null, bestRound: null,
    girPct: null, fairwayPct: null, puttsPerRound: null, scramblingPct: null
  };

  const scoringRanked = [...teamStats].filter(s => s.scoringAverage !== null).sort((a, b) => a.scoringAverage! - b.scoringAverage!);
  const girRanked = [...teamStats].filter(s => s.girPct !== null).sort((a, b) => b.girPct! - a.girPct!);
  const fairwayRanked = [...teamStats].filter(s => s.fairwayPct !== null).sort((a, b) => b.fairwayPct! - a.fairwayPct!);
  const puttsRanked = [...teamStats].filter(s => s.puttsPerRound !== null).sort((a, b) => a.puttsPerRound! - b.puttsPerRound!);

  const playerRankings = {
    scoringRank: scoringRanked.findIndex(s => s.playerId === playerId) + 1 || null,
    girRank: girRanked.findIndex(s => s.playerId === playerId) + 1 || null,
    fairwayRank: fairwayRanked.findIndex(s => s.playerId === playerId) + 1 || null,
    puttsRank: puttsRanked.findIndex(s => s.playerId === playerId) + 1 || null,
  };

  return {
    playerStats,
    teamStats,
    teamAverages,
    playerRankings,
  };
}

const observedGetTeamComparison = withAdminObserved(
  'getTeamComparison',
  { sport: 'golf', feature: 'stats_analytics' },
  getTeamComparisonImpl,
);

export async function getTeamComparison(
  playerId: string,
  teamId: string
): Promise<TeamComparisonResponse> {
  return observedGetTeamComparison(playerId, teamId);
}

// ============================================================================
// FILTER OPTIONS DATA
// ============================================================================

// FilterOptions — see stats-data-types.ts

/**
 * Get available filter options for a player
 */
async function getFilterOptionsImpl(playerId: string): Promise<FilterOptions> {
  try {
  const { supabase, user } = await requireAuth();

  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
    return { courses: [], seasons: [], roundTypes: [] };
  }

  const { data: roundsData } = await supabase
    .from('golf_rounds')
    .select('course_name, round_date, round_type')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed');

  if (!roundsData || roundsData.length === 0) {
    return { courses: [], seasons: [], roundTypes: [] };
  }

  // Extract unique courses
  const courses = [...new Set(
    roundsData
      .map(r => r.course_name)
      .filter((c): c is string => c !== null)
  )].sort();

  // Extract unique seasons (years)
  const seasons = [...new Set(
    roundsData
      .map(r => new Date(r.round_date).getFullYear())
  )].sort((a, b) => b - a);

  // Extract unique round types
  const roundTypes: string[] = [...new Set(
    roundsData
      .map(r => r.round_type ? roundTypeFromDb(r.round_type) : null)
      .filter((t): t is 'practice' | 'tournament' | 'qualifier' => t !== null)
  )].sort();

  return { courses, seasons, roundTypes };
  } catch (error) {
    await logServerError(`[Stats] getFilterOptions failed: ${describeError(error)}`, { action: 'stats_data.getFilterOptions' });
    return { courses: [], seasons: [], roundTypes: [] };
  }
}

const observedGetFilterOptions = withAdminObserved(
  'getFilterOptions',
  { sport: 'golf', feature: 'stats_analytics' },
  getFilterOptionsImpl,
);

export async function getFilterOptions(playerId: string): Promise<FilterOptions> {
  return observedGetFilterOptions(playerId);
}

/**
 * List a player's completed rounds so the stats panel can scope to one.
 *
 * Newest first, and capped: `getDetailedStats` recomputes strokes-gained from
 * raw shots, so this feeds a picker, not a report. A player two seasons in has
 * 80–150 rounds and the whole list is still one small query.
 *
 * Returns `null` when the list could not be READ, and `[]` only when the player
 * genuinely has no completed rounds. Those are different answers and the caller
 * renders them differently — `[]` hides the picker (there is nothing to pick),
 * while `null` has to say so. Collapsing them was the first version of this
 * function, and the repo's own fail-open ratchet caught it: an outage would
 * have silently removed the control instead of reporting a failure.
 */
async function getPlayerRoundOptionsImpl(playerId: string): Promise<RoundOption[] | null> {
  try {
    const { supabase, user } = await requireAuth();

    // Denied access is NOT a failed read — the caller is simply not allowed to
    // see this player, and an empty list is the honest answer.
    if (!(await verifyPlayerAccess(supabase, user.id, playerId))) return [];

    const { data, error } = await supabase
      .from('golf_rounds')
      .select(`
        id,
        round_date,
        course_name,
        total_score,
        round_type,
        qualifier_id,
        qualifier_round_number,
        qualifier:golf_qualifiers(name)
      `)
      .eq('player_id', playerId)
      .eq('is_test', false)
      .eq('status', 'completed')
      .order('round_date', { ascending: false })
      .limit(200);

    if (error) {
      await logServerError(
        `[Stats] getPlayerRoundOptions read failed: ${describeError(error)}`,
        { action: 'stats_data.getPlayerRoundOptions', playerId },
      );
      return null;
    }

    return (data ?? []).map((r) => {
      const qualifier = Array.isArray(r.qualifier) ? r.qualifier[0] : r.qualifier;
      return {
        id: r.id,
        date: r.round_date,
        courseName: r.course_name,
        totalScore: r.total_score,
        roundType: r.round_type ? roundTypeFromDb(r.round_type) : null,
        qualifierId: r.qualifier_id ?? null,
        qualifierName: qualifier?.name ?? null,
        qualifierRoundNumber: r.qualifier_round_number ?? null,
      };
    });
  } catch (error) {
    await logServerError(
      `[Stats] getPlayerRoundOptions failed: ${describeError(error)}`,
      { action: 'stats_data.getPlayerRoundOptions' },
    );
    return null;
  }
}

const observedGetPlayerRoundOptions = withAdminObserved(
  'getPlayerRoundOptions',
  { sport: 'golf', feature: 'stats_analytics' },
  getPlayerRoundOptionsImpl,
);

export async function getPlayerRoundOptions(playerId: string): Promise<RoundOption[] | null> {
  return observedGetPlayerRoundOptions(playerId);
}

// ============================================================================
// COURSE-SPECIFIC BREAKDOWN
// ============================================================================

// CourseStats, CourseBreakdownResponse — see stats-data-types.ts

/**
 * Get stats broken down by course
 */
async function getCourseBreakdownImpl(playerId: string): Promise<CourseBreakdownResponse> {
  try {
  const { supabase, user } = await requireAuth();

  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
    return { courses: [], bestCourse: null, worstCourse: null };
  }

  const { data: roundsData } = await supabase
    .from('golf_rounds')
    .select(`
      course_name,
      round_date,
      total_score,
      total_fairways_hit,
      total_fairways,
      total_gir,
      total_gir_possible,
      total_putts,
      holes_played
    `)
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .not('total_score', 'is', null)
    .not('course_name', 'is', null)
    .order('round_date', { ascending: false });

  if (!roundsData || roundsData.length === 0) {
    return { courses: [], bestCourse: null, worstCourse: null };
  }

  // Group by course
  const courseMap = new Map<string, typeof roundsData>();
  for (const round of roundsData) {
    if (!round.course_name) continue;
    const existing = courseMap.get(round.course_name) || [];
    existing.push(round);
    courseMap.set(round.course_name, existing);
  }

  // Calculate stats per course — scoring average uses 18-hole rounds only
  const courses: CourseStats[] = [];
  for (const [courseName, rounds] of courseMap) {
    let totalGir = 0, totalGirOpp = 0;
    let totalFairways = 0, totalFairwayOpp = 0;
    let totalPutts = 0, totalPuttsHoles = 0;
    let totalStrokes18 = 0, roundCount18 = 0;
    const normalizedScores: number[] = [];

    for (const round of rounds) {
      const hp = round.holes_played ?? 18;
      if (round.total_score !== null) {
        normalizedScores.push(Math.round(round.total_score * (18 / hp)));
        if (hp === 18) {
          totalStrokes18 += round.total_score;
          roundCount18++;
        }
      }
      if (round.total_gir !== null && round.total_gir_possible !== null) {
        totalGir += round.total_gir;
        totalGirOpp += round.total_gir_possible;
      }
      if (round.total_fairways_hit !== null && round.total_fairways !== null) {
        totalFairways += round.total_fairways_hit;
        totalFairwayOpp += round.total_fairways;
      }
      if (round.total_putts !== null) {
        totalPutts += round.total_putts;
        totalPuttsHoles += hp;
      }
    }

    courses.push({
      courseName,
      roundCount: rounds.length,
      scoringAverage: roundCount18 > 0
        ? Math.round((totalStrokes18 / roundCount18) * 10) / 10
        : null,
      bestRound: normalizedScores.length > 0 ? Math.min(...normalizedScores) : null,
      girPct: totalGirOpp > 0 ? Math.round((totalGir / totalGirOpp) * 1000) / 10 : null,
      fairwayPct: totalFairwayOpp > 0 ? Math.round((totalFairways / totalFairwayOpp) * 1000) / 10 : null,
      puttsPerRound: totalPuttsHoles > 0
        ? Math.round((totalPutts / totalPuttsHoles) * 18 * 10) / 10
        : null,
      lastPlayed: rounds[0]?.round_date || '',
    });
  }

  // Sort by scoring average
  courses.sort((a, b) => {
    if (a.scoringAverage === null) return 1;
    if (b.scoringAverage === null) return -1;
    return a.scoringAverage - b.scoringAverage;
  });

  const coursesWithScores = courses.filter(c => c.scoringAverage !== null);
  const bestCourse = coursesWithScores[0]?.courseName || null;
  const worstCourse = coursesWithScores[coursesWithScores.length - 1]?.courseName || null;

  return { courses, bestCourse, worstCourse };
  } catch (error) {
    await logServerError(`[Stats] getCourseBreakdown failed: ${describeError(error)}`, { action: 'stats_data.getCourseBreakdown' });
    return { courses: [], bestCourse: null, worstCourse: null };
  }
}

const observedGetCourseBreakdown = withAdminObserved(
  'getCourseBreakdown',
  { sport: 'golf', feature: 'stats_analytics' },
  getCourseBreakdownImpl,
);

export async function getCourseBreakdown(playerId: string): Promise<CourseBreakdownResponse> {
  return observedGetCourseBreakdown(playerId);
}

// ============================================================================
// WORST HOLE ANALYSIS
// ============================================================================

// HoleAnalysis, WorstHoleResponse — see stats-data-types.ts

/** Round ids per golf_holes `in.(...)` read; bounds the request URL. */
const WORST_HOLE_ROUND_CHUNK = 100;

/**
 * Get worst hole analysis
 */
async function getWorstHoleAnalysisImpl(playerId: string): Promise<WorstHoleResponse> {
  try {
  const { supabase, user } = await requireAuth(playerId);

  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
    return { holes: [], worstHoles: [], bestHoles: [], par3Average: null, par4Average: null, par5Average: null, closingHolesAverage: null };
  }

  // Two indexed reads instead of one embedded join. The old read embedded
  // `golf_rounds!inner(...)` and filtered on it. PostgREST renders that embed as
  // a LATERAL subquery carrying its own LIMIT/OFFSET, which Postgres cannot
  // flatten — so the planner walked EVERY golf_holes row on the platform in
  // (round_id, hole_number) order, ran the golf_holes RLS EXISTS per row, and
  // only then probed golf_rounds for this player. Measured 2026-10-05 against
  // production as a player reading their own stats: 2,049 ms with 12,310 RLS
  // probes for 234 returned holes, vs 142 ms for the same rows read through
  // the player's round ids. Under dashboard concurrency it hit the 8 s
  // `authenticated` statement_timeout (57014; Bridge b99a5da6, Sentry Z0/XP),
  // and it grew with every hole any team recorded.
  //
  // Step 1: this player's countable rounds. Test rounds (QA/demo data, OD-03)
  // never feed a player's worst/best holes.
  const { data: roundRows, error: roundsError } = await fetchAllRowsResult<{ id: string; round_date: string | null }>((from, to) => supabase
    .from('golf_rounds')
    .select('id, round_date')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .order('id', { ascending: true })
    .range(from, to), undefined, { table: 'golf_rounds', action: 'getWorstHoleAnalysis', feature: 'stats_analytics', sport: 'golf' });

  if (roundsError) {
    throw new Error(`worst-hole round read failed for player ${playerId}: ${roundsError.message}`);
  }

  const roundDateById = new Map<string, string | null>();
  for (const r of roundRows ?? []) roundDateById.set(r.id, r.round_date);
  // Sorted so the chunked reads below concatenate in the same (round_id,
  // hole_number, id) order the single read returned — the per-hole trend
  // compares the first five plays against the last five in this order.
  const roundIds = [...roundDateById.keys()].sort();

  // Step 2: those rounds' holes, through the (round_id, hole_number) index.
  // Chunked so a long career cannot build an unbounded `in.(...)` URL.
  const holesData: Array<{ id: string; round_id: string; hole_number: number; par: number; score: number | null; golf_rounds: { round_date?: string } }> = [];
  for (let i = 0; i < roundIds.length; i += WORST_HOLE_ROUND_CHUNK) {
    const chunk = roundIds.slice(i, i + WORST_HOLE_ROUND_CHUNK);
    const { data: chunkHoles, error: holesError } = await fetchAllRowsResult<{ id: string; round_id: string; hole_number: number; par: number; score: number | null }>((from, to) => supabase
      .from('golf_holes')
      .select('id, round_id, hole_number, par, score')
      .in('round_id', chunk)
      .not('score', 'is', null)
      .order('round_id')
      .order('hole_number')
      .order('id', { ascending: true })
      .range(from, to), undefined, { table: 'golf_holes', action: 'getWorstHoleAnalysis', feature: 'stats_analytics', sport: 'golf' }); // paginate past PostgREST 1000-row cap

    // The `error` is READ. Discarded, a failed hole read fell through to an empty
    // analysis — and the catch below returns that SAME empty shape — so the screen
    // told a player they have no worst holes, i.e. nothing to work on.
    if (holesError) {
      throw new Error(`worst-hole read failed for player ${playerId}: ${holesError.message}`);
    }
    for (const h of chunkHoles ?? []) {
      const roundDate = roundDateById.get(h.round_id);
      holesData.push({ ...h, golf_rounds: roundDate ? { round_date: roundDate } : {} });
    }
  }

  if (!holesData || holesData.length === 0) {
    return {
      holes: [],
      worstHoles: [],
      bestHoles: [],
      par3Average: null,
      par4Average: null,
      par5Average: null,
      closingHolesAverage: null,
    };
  }

  // Group by hole_number, but KEEP EACH PLAY'S OWN PAR. A given hole_number is a
  // different hole (and often a different par) at each course, so freezing par to
  // the first-seen round mis-baselines avg-to-par AND mis-buckets par-3/4/5
  // (e.g. a hole_number frozen to par-3 whose plays were mostly par-4/5 inflated
  // "Par 3 avg" ~2.7x). Bucket every play by its ACTUAL par.
  const holeMap = new Map<number, { entries: { score: number; par: number }[]; dates: string[] }>();
  const toParByParType: Record<number, number[]> = { 3: [], 4: [], 5: [] }; // (score - par) per play
  const closingToPar: number[] = []; // holes 16-18, (score - par) per play

  for (const hole of holesData) {
    if (hole.score === null) continue;
    const existing = holeMap.get(hole.hole_number) || { entries: [], dates: [] };
    existing.entries.push({ score: hole.score, par: hole.par });
    const roundData = hole.golf_rounds as { round_date?: string } | undefined;
    if (roundData?.round_date) existing.dates.push(roundData.round_date);
    holeMap.set(hole.hole_number, existing);
    if (toParByParType[hole.par]) toParByParType[hole.par]!.push(hole.score - hole.par);
    if (hole.hole_number >= 16) closingToPar.push(hole.score - hole.par);
  }

  // Calculate analysis per hole
  const holes: HoleAnalysis[] = [];

  for (let holeNum = 1; holeNum <= 18; holeNum++) {
    const data = holeMap.get(holeNum);
    if (!data || data.entries.length === 0) continue;

    const scores = data.entries.map(e => e.score);
    const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
    // avg-to-par = mean of each play's own (score - par), not avgScore - frozenPar.
    const avgToPar = data.entries.reduce((a, e) => a + (e.score - e.par), 0) / data.entries.length;

    // Score distribution — grade each play against ITS OWN par.
    let birdieOrBetter = 0, pars = 0, bogeys = 0, doublePlus = 0;
    for (const e of data.entries) {
      const toPar = e.score - e.par;
      if (toPar <= -1) birdieOrBetter++;
      else if (toPar === 0) pars++;
      else if (toPar === 1) bogeys++;
      else doublePlus++;
    }

    // Simple trend calculation (last 5 vs first 5)
    let trend: 'improving' | 'declining' | 'stable' = 'stable';
    if (scores.length >= 10) {
      const first5 = scores.slice(0, 5).reduce((a, b) => a + b, 0) / 5;
      const last5 = scores.slice(-5).reduce((a, b) => a + b, 0) / 5;
      if (last5 < first5 - 0.2) trend = 'improving';
      else if (last5 > first5 + 0.2) trend = 'declining';
    }

    // Display par = the most common par this hole_number was played at.
    const parCounts = new Map<number, number>();
    for (const e of data.entries) parCounts.set(e.par, (parCounts.get(e.par) ?? 0) + 1);
    const displayPar = [...parCounts.entries()].sort((a, b) => b[1] - a[1])[0]![0];

    holes.push({
      holeNumber: holeNum,
      par: displayPar,
      averageScore: Math.round(avgScore * 100) / 100,
      averageToPar: Math.round(avgToPar * 100) / 100,
      timesPlayed: scores.length,
      birdieOrBetter,
      pars,
      bogeys,
      doublePlus,
      trend,
    });
  }

  // Rank worst/best with a per-hole sample floor — a hole played once/twice
  // can't be crowned "toughest" or "easiest" off one blow-up or one birdie.
  // The floor is the coach's `min_hole_plays_for_ranking` (default 3, which is
  // the constant this replaced): raise it and the lists get shorter but each
  // entry is better evidenced.
  const { minHolePlaysForRanking } = await getPlayerSignalSettings(playerId);
  const { worstHoles, bestHoles } = rankHoleAnalyses(holes, minHolePlaysForRanking);

  // Par-specific + closing averages: mean of per-play (score - par) bucketed by
  // each play's ACTUAL par (NOT an average of per-hole-number averages, which the
  // frozen par corrupted).
  const meanOrNull = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : null;

  return {
    holes,
    worstHoles,
    bestHoles,
    par3Average: meanOrNull(toParByParType[3]!),
    par4Average: meanOrNull(toParByParType[4]!),
    par5Average: meanOrNull(toParByParType[5]!),
    closingHolesAverage: meanOrNull(closingToPar),
  };
  } catch (error) {
    await logServerError(
      `[Stats] getWorstHoleAnalysis failed: ${describeError(error)}`,
      statsErrorContext('stats_data.getWorstHoleAnalysis', error),
    );
    // Rethrown, not swallowed into the empty shape. Returning the same response
    // a player with no holes gets made a failure indistinguishable from "nothing
    // to work on". stats-dashboard.ts wraps this call in settleWithin(), which
    // turns a rejection into { ok: false, reason: 'failed' } and already has a
    // failed-section shape for it — the honest state existed and was never fed.
    throw error;
  }
}

const observedGetWorstHoleAnalysis = withAdminObserved(
  'getWorstHoleAnalysis',
  { sport: 'golf', feature: 'stats_analytics' },
  getWorstHoleAnalysisImpl,
);

export async function getWorstHoleAnalysis(playerId: string): Promise<WorstHoleResponse> {
  if (getStatsActionContext()?.requestedPlayerId === playerId) {
    return getWorstHoleAnalysisImpl(playerId);
  }
  return observedGetWorstHoleAnalysis(playerId);
}

// ============================================================================
// STATISTICAL STRENGTHS & WEAKNESSES
// ============================================================================

/**
 * Get rich, statistically-backed strengths and weaknesses for a player.
 * Analyzes 30+ metrics across distance, shot type, and lie categories.
 *
 * Returns top 3 strengths and top 3 weaknesses with stroke impact,
 * benchmarks, and coaching recommendations.
 */
async function getPlayerStrengthsWeaknessesImpl(
  playerId: string,
  filter?: StatsFilter
): Promise<{
  strengths: StatisticalStrengthWeakness[];
  weaknesses: StatisticalStrengthWeakness[];
} | null> {
  try {
  const { supabase, user } = await requireAuth(playerId);

  if (!(await verifyPlayerAccess(supabase, user.id, playerId))) {
    return null;
  }

  const stats = await getDetailedStats(playerId, 'overall', filter);

  if (stats.roundsPlayed < 3) {
    return null;
  }

  // The Tour the player is compared with (owner decision Q-93): LPGA for a
  // women's team, PGA otherwise. GolfStats carries no gender.
  return generateStatisticalStrengthsWeaknesses(stats, await resolvePlayerTour(supabase, playerId));
  } catch (error) {
    await logServerError(
      `[Stats] getPlayerStrengthsWeaknesses failed: ${describeError(error)}`,
      statsErrorContext('stats_data.getPlayerStrengthsWeaknesses', error),
    );
    return null;
  }
}

const observedGetPlayerStrengthsWeaknesses = withAdminObserved(
  'getPlayerStrengthsWeaknesses',
  { sport: 'golf', feature: 'stats_analytics' },
  getPlayerStrengthsWeaknessesImpl,
);

export async function getPlayerStrengthsWeaknesses(
  playerId: string,
  filter?: StatsFilter
): Promise<{
  strengths: StatisticalStrengthWeakness[];
  weaknesses: StatisticalStrengthWeakness[];
} | null> {
  if (getStatsActionContext()?.requestedPlayerId === playerId) {
    return getPlayerStrengthsWeaknessesImpl(playerId, filter);
  }
  return observedGetPlayerStrengthsWeaknesses(playerId, filter);
}

// ============================================================================
// COACH ROSTER STATS
// ============================================================================

export interface CoachRosterPlayer {
  id: string;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  graduation_year: number | null;
  handicap: number | null;
  stats?: {
    rounds_played: number;
    scoring_average: number | null;
    best_round: number | null;
    recent_scores?: number[];
    trend?: 'up' | 'down' | 'stable';
    last_played?: string;
    equivalent_rounds_all?: number;
    rounds_played_18: number;
    rounds_played_9: number;
    scoring_average_18: number | null;
    scoring_average_9: number | null;
    best_round_18: number | null;
    best_round_9: number | null;
  };
}

/**
 * Server action to fetch coach roster with player stats.
 * Uses server-side Supabase client (bypasses RLS restrictions that may block
 * client-side reads of golf_team_members for coaches).
 */
async function getCoachRosterStatsImpl(teamId: string): Promise<CoachRosterPlayer[]> {
  if (!teamId) return [];

  const supabase = await createClient();

  // Auth guard (S1): require a session. Team-scoping is already enforced by RLS
  // on golf_team_members/golf_players/golf_rounds, so we deliberately do NOT add a
  // coach-of-team throw here — that would risk locking out active demo accounts.
  // RLS returns [] for non-members.
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data: teamMembers, error: teamMembersError } = await supabase
    .from('golf_team_members')
    .select('player_id')
    .eq('team_id', teamId)
    .eq('status', 'active');

  // This function's return type is a bare array, so `[]` is the only thing it
  // can say — and it means both "this team has no active players" and "the
  // roster read failed". The coach's roster-stats view then renders an empty
  // squad as a finding about their team.
  //
  // Throwing is right here rather than degrading: unlike a side panel, this IS
  // the page's content, and the caller has an error boundary that offers a
  // retry. An empty roster offers nothing.
  if (teamMembersError) {
    await logServerError(
      `coach roster stats: roster read failed for team ${teamId}: ${describeError(teamMembersError)}`,
      { action: 'stats.getCoachRosterStats', featureArea: 'stats' },
      'error',
    );
    throw new Error("Couldn't load your roster's stats. Please try again.");
  }

  const playerIds = teamMembers?.map(tm => tm.player_id) || [];
  if (playerIds.length === 0) return [];

  const [{ data: teamPlayers }, { data: allRounds }] = await Promise.all([
    supabase
      .from('golf_players')
      .select('id, first_name, last_name, avatar_url, graduation_year, handicap')
      .in('id', playerIds)
      .order('last_name'),
    // A full roster's season history easily exceeds the PostgREST hard
    // 1000-row cap — unpaginated, later players silently lost ALL rounds.
    // The id tiebreaker keeps page boundaries stable within a date.
    fetchAllRowsResult((from, to) => supabase
      .from('golf_rounds')
      .select('id, player_id, total_score, round_date, holes_played')
      .in('player_id', playerIds)
      .eq('is_test', false)
      .eq('status', 'completed')
      .not('total_score', 'is', null)
      .order('round_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to), undefined, { table: 'golf_rounds', action: 'getCoachRosterStats', feature: 'stats_analytics', sport: 'golf' }), // paginate past PostgREST 1000-row cap
  ]);

  if (!teamPlayers || teamPlayers.length === 0) return [];

  const roundsByPlayer = (allRounds || []).reduce((acc, round) => {
    if (!acc[round.player_id]) acc[round.player_id] = [];
    if (round.total_score !== null) {
      const hp = round.holes_played ?? 18;
      acc[round.player_id]!.push({
        score: round.total_score,
        normalizedScore: Math.round(round.total_score * (18 / hp)),
        holesPlayed: hp,
        date: round.round_date,
      });
    }
    return acc;
  }, {} as Record<string, { score: number; normalizedScore: number; holesPlayed: number; date: string }[]>);

  return teamPlayers.map(player => {
    const rounds = roundsByPlayer[player.id] || [];
    const normalizedScores = rounds.map(r => r.normalizedScore);
    const recentNormalized = normalizedScores.slice(0, 5);

    let totalStrokes = 0;
    let totalHoles = 0;
    let totalStrokes18 = 0;
    let totalStrokes9 = 0;
    let roundsPlayed18 = 0;
    let roundsPlayed9 = 0;
    const scores18: number[] = [];
    const scores9: number[] = [];
    for (const r of rounds) {
      totalStrokes += r.score;
      totalHoles += r.holesPlayed;
      if (r.holesPlayed <= 9) {
        totalStrokes9 += r.score;
        roundsPlayed9++;
        scores9.push(r.score);
      } else if (r.holesPlayed === 18) {
        // Strictly 18-hole rounds only, matching the canonical cache
        // (scoring_average = SUM/COUNT over holes_played = 18). Partial
        // rounds (10-17 holes) are excluded from the 18-hole bucket; they
        // still feed the normalized "all formats" scoring_average below.
        totalStrokes18 += r.score;
        roundsPlayed18++;
        scores18.push(r.score);
      }
    }

    let trend: 'up' | 'down' | 'stable' = 'stable';
    if (recentNormalized.length >= 3) {
      const firstHalf = recentNormalized.slice(Math.floor(recentNormalized.length / 2));
      const secondHalf = recentNormalized.slice(0, Math.floor(recentNormalized.length / 2));
      const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
      const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
      if (secondAvg < firstAvg - 1) trend = 'up';
      else if (secondAvg > firstAvg + 1) trend = 'down';
    }

    let lastPlayed = '';
    if (rounds[0]?.date) {
      const daysAgo = Math.floor((Date.now() - new Date(rounds[0].date).getTime()) / (1000 * 60 * 60 * 24));
      if (daysAgo === 0) lastPlayed = 'Today';
      else if (daysAgo === 1) lastPlayed = 'Yesterday';
      else lastPlayed = `${daysAgo} days ago`;
    }

    return {
      ...player,
      stats: {
        rounds_played: rounds.length,
        scoring_average: totalHoles > 0 ? (totalStrokes / totalHoles) * 18 : null,
        best_round: normalizedScores.length > 0 ? Math.min(...normalizedScores) : null,
        recent_scores: [...recentNormalized].reverse(),
        trend,
        last_played: lastPlayed,
        equivalent_rounds_all: totalHoles / 18,
        rounds_played_18: roundsPlayed18,
        rounds_played_9: roundsPlayed9,
        scoring_average_18: roundsPlayed18 > 0 ? totalStrokes18 / roundsPlayed18 : null,
        scoring_average_9: roundsPlayed9 > 0 ? totalStrokes9 / roundsPlayed9 : null,
        best_round_18: scores18.length > 0 ? Math.min(...scores18) : null,
        best_round_9: scores9.length > 0 ? Math.min(...scores9) : null,
      },
    };
  });
}

const observedGetCoachRosterStats = withAdminObserved(
  'getCoachRosterStats',
  { sport: 'golf', feature: 'stats_analytics' },
  getCoachRosterStatsImpl,
);

export async function getCoachRosterStats(teamId: string): Promise<CoachRosterPlayer[]> {
  return observedGetCoachRosterStats(teamId);
}
