import { createClient } from '@/lib/supabase/server';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { redirect, notFound } from 'next/navigation';
import { isUuid } from '@/lib/utils/uuid';
import { roundTypeFromDb } from '@/lib/golf/round-type-utils';
import { mapShotToRecord } from '@/lib/golf/shot-from-row';
import { CompletedRoundRedirect } from './completed-round-redirect';
import { RoundReviewSkeleton } from '@/clubhouse/screens/rounds/RoundsSkeleton';
import type { HoleStats, ShotRecord } from '@/lib/types/golf';
import { calculateHoleStats } from '@/lib/utils/shot-helpers';
import type { Tables } from '@/lib/types/database';
import type { Metadata } from 'next';
import { logServerError } from '@/lib/server-error-logger';
import { getGolfDashboardRole } from '@/lib/auth/get-golf-dashboard-role';
import { ClubhouseContinueRoundRoute } from '@/clubhouse/routes/round-continue';
import { frontierIndex, lastPlayIndex, normalizeStartHole } from '@/lib/golf/round-session/play-order';

export const metadata: Metadata = {
  title: 'Continue round',
  description: 'Resume tracking your in-progress golf round shot by shot.',
};

type GolfShot = Tables<'golf_shots'>;
// The golf_holes table schema - penalty_strokes is now part of the schema
type GolfHoleRow = Tables<'golf_holes'>;

function parsePositiveRoundNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
    ? value
    : undefined;
}

export default async function ContinueRoundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/login');

  const { player } = session;
  if (!player) redirect('/golf/login');

  const supabase = await createClient();

  // Load the round regardless of status so a stale continue URL can redirect
  // cleanly once the round has already been completed.
  const { data: round, error: roundError } = await supabase
    .from('golf_rounds')
    .select('*')
    .eq('id', id)
    .eq('player_id', player.id)
    .maybeSingle();

  if (roundError) {
    await logServerError(`Continue round load failed: ${roundError.message}`, {
      action: 'continueRoundPage',
      source: 'server_component',
      featureArea: 'shot_tracking',
      route: `/golf/dashboard/rounds/continue/${id}`,
      roundId: id,
      playerId: player.id,
      userId: session.userId,
      errorCode: roundError.code,
      errorHint: roundError.hint,
      errorDetails: roundError.details,
    }, 'critical');
    // A failed read is not "not found": the round is there and the read didn't land. The route boundary's retry reads it again.
    throw new Error("Couldn't load this round. Nothing was changed; please try again.");
  }

  if (!round) {
    notFound();
  }

  if (round.status !== 'in_progress') {
    // Not redirect(): this render also runs inside the submit action's
    // response, where a thrown redirect becomes React #441 and the error
    // boundary. See CompletedRoundRedirect.
    return <CompletedRoundRedirect href={`/golf/dashboard/rounds/${id}`} skeleton={<RoundReviewSkeleton />} />;
  }

  // Load holes, shots, and course hole yardages in parallel
  // Note: We fetch shots separately instead of using relation query due to missing FK in types
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any;
  const [
    { data: holes, error: holesError },
    { data: allShots, error: shotsError },
    { data: courseHoles, error: courseHolesError }
  ] = await Promise.all([
    supabase
      .from('golf_holes')
      .select('*')
      .eq('round_id', id)
      .order('hole_number', { ascending: true }),
    supabase
      .from('golf_shots')
      .select('*')
      .eq('round_id', id)
      .order('hole_number', { ascending: true })
      .order('shot_number', { ascending: true }),
    round.course_id
      ? supabase
          .from('golf_course_holes')
          .select('hole_number, yardage')
          .eq('course_id', round.course_id)
          .order('hole_number', { ascending: true })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (holesError) {
    await logServerError(`Continue round hole load failed: ${holesError.message}`, {
      action: 'continueRoundPage.holes',
      source: 'server_component',
      featureArea: 'shot_tracking',
      route: `/golf/dashboard/rounds/continue/${id}`,
      roundId: id,
      playerId: player.id,
      userId: session.userId,
      errorCode: holesError.code,
      errorHint: holesError.hint,
      errorDetails: holesError.details,
    });
  }

  if (shotsError) {
    await logServerError(`Continue round shot load failed: ${shotsError.message}`, {
      action: 'continueRoundPage.shots',
      source: 'server_component',
      featureArea: 'shot_tracking',
      route: `/golf/dashboard/rounds/continue/${id}`,
      roundId: id,
      playerId: player.id,
      userId: session.userId,
      errorCode: shotsError.code,
      errorHint: shotsError.hint,
      errorDetails: shotsError.details,
    }, 'critical');
  }

  // A Continue Round session must never treat an unread scorecard as an empty
  // scorecard. Mounting the tracker with fallback arrays would let the next
  // auto-save replace durable holes/shots with that empty snapshot. Keep the
  // saved round untouched and use the route boundary's real retry instead.
  if (holesError || shotsError) {
    throw new Error("Couldn't load this round's saved scorecard. Nothing was changed; please try again.");
  }

  if (courseHolesError) {
    await logServerError(`Continue round course-hole load failed: ${courseHolesError.message}`, {
      action: 'continueRoundPage.courseHoles',
      source: 'server_component',
      featureArea: 'shot_tracking',
      route: `/golf/dashboard/rounds/continue/${id}`,
      roundId: id,
      playerId: player.id,
      userId: session.userId,
      errorCode: courseHolesError.code,
      errorHint: courseHolesError.hint,
      errorDetails: courseHolesError.details,
      extra: {
        courseId: round.course_id ?? null,
      },
    }, 'warning');
  }

  // Build yardage lookup from course config
  const courseYardageMap = new Map<number, number>();
  for (const ch of (courseHoles || [])) {
    if (ch.yardage != null) courseYardageMap.set(ch.hole_number, ch.yardage);
  }

  // Fetch putt_details and approach_miss_details for all shots in this round
  const shotIds = ((allShots || []) as GolfShot[]).map(s => s.id);
  const puttDetailsByShot = new Map<string, { miss_tags: string[] | null }>();
  const approachDetailsByShot = new Map<string, { miss_direction: string | null; lie_type: string | null; distance_from_green_yards: number | null }>();

  if (shotIds.length > 0) {
    const [puttRes, approachRes] = await Promise.all([
      sb.from('putt_details')
        .select('shot_id, miss_tags')
        .in('shot_id', shotIds),
      sb.from('approach_miss_details')
        .select('shot_id, miss_direction, lie_type, distance_from_green_yards')
        .in('shot_id', shotIds),
    ]);

    if (puttRes?.error) {
      await logServerError(`Continue round putt-detail load failed: ${puttRes.error.message}`, {
        action: 'continueRoundPage.puttDetails',
        source: 'server_component',
        featureArea: 'shot_tracking',
        route: `/golf/dashboard/rounds/continue/${id}`,
        roundId: id,
        playerId: player.id,
        userId: session.userId,
        errorCode: puttRes.error.code,
        errorHint: puttRes.error.hint,
        errorDetails: puttRes.error.details,
      }, 'warning');
    }

    if (approachRes?.error) {
      await logServerError(`Continue round approach-detail load failed: ${approachRes.error.message}`, {
        action: 'continueRoundPage.approachDetails',
        source: 'server_component',
        featureArea: 'shot_tracking',
        route: `/golf/dashboard/rounds/continue/${id}`,
        roundId: id,
        playerId: player.id,
        userId: session.userId,
        errorCode: approachRes.error.code,
        errorHint: approachRes.error.hint,
        errorDetails: approachRes.error.details,
      }, 'warning');
    }

    // Shot-detail rows are part of the authoritative round graph. A partial
    // read is unsafe because a subsequent full snapshot save could erase
    // details that this client did not receive.
    if (puttRes?.error || approachRes?.error) {
      throw new Error("Couldn't load this round's shot details. Nothing was changed; please try again.");
    }

    for (const pd of (puttRes?.data || [])) {
      puttDetailsByShot.set(pd.shot_id, { miss_tags: pd.miss_tags });
    }
    for (const ad of (approachRes?.data || [])) {
      approachDetailsByShot.set(ad.shot_id, {
        miss_direction: ad.miss_direction,
        lie_type: ad.lie_type,
        distance_from_green_yards: ad.distance_from_green_yards,
      });
    }
  }

  // Group shots by hole number for easy lookup
  const shotsByHole = new Map<number, GolfShot[]>();
  for (const shot of (allShots || []) as GolfShot[]) {
    const holeShots = shotsByHole.get(shot.hole_number) || [];
    holeShots.push(shot);
    shotsByHole.set(shot.hole_number, holeShots);
  }

  // Transform database holes to HoleStats format, indexed by hole position (0-based)
  // Each entry is placed at index (hole_number - 1) so the client component
  // can look up stats by currentHoleIndex without misalignment.
  const completedHoleStats: HoleStats[] = [];
  for (const hole of ((holes || []) as GolfHoleRow[])) {
    if (hole.score === null) continue;

    const holeShots = shotsByHole.get(hole.hole_number) || [];
    const shots = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);

    const mappedShots = shots.map(s => mapShotToRecord(s, puttDetailsByShot.get(s.id), approachDetailsByShot.get(s.id)));
    const holeConfig = {
      number: hole.hole_number,
      par: hole.par,
      yardage: courseYardageMap.get(hole.hole_number) ?? hole.yardage ?? 0,
    };

    // Re-derive full detailed stats from the shot data
    const derivedStats = calculateHoleStats(mappedShots, holeConfig);

    // Preserve DB-authoritative fields (score, putts, fairway_hit, GIR,
    // scramble, sand save) which may differ from shot-count derivation
    // (e.g., admin corrections, penalty_strokes stored separately)
    completedHoleStats[hole.hole_number - 1] = {
      ...derivedStats,
      score: hole.score!,
      putts: hole.putts || 0,
      fairwayHit: hole.fairway_hit,
      greenInRegulation: hole.gir || false,
      scrambleAttempt: hole.up_and_down !== null,
      scrambleMade: hole.up_and_down || false,
      sandSaveAttempt: hole.sand_save !== null,
      sandSaveMade: hole.sand_save || false,
      penaltyStrokes: hole.penalty_strokes ?? 0,
    };
  }

  const holeConfigMap = new Map<number, { par: number; score: number | null }>();
  for (const hole of (holes || []) as GolfHoleRow[]) {
    holeConfigMap.set(hole.hole_number, {
      par: hole.par,
      score: hole.score,
    });
  }

  // Create hole configuration for remaining holes
  // Use holes_played from the round record (set at creation), with heuristic fallback
  const maxHoleNumber = (holes || []).reduce((max: number, h: GolfHoleRow) => Math.max(max, h.hole_number), 0);
  const hasBackNineHoles = maxHoleNumber > 9;
  const isLikely18HoleRound = hasBackNineHoles || (round.back_nine !== null);
  const totalHoles = round.holes_played ?? (isLikely18HoleRound ? 18 : 9);
  // Try to load hole configs from draft_data JSONB column first, then fall back to notes (legacy)
  let draftHoleConfigs: Array<{ number: number; par: number; yardage: number }> | null = null;
  const draftData = (round as Record<string, unknown>).draft_data as Record<string, unknown> | null;
  if (draftData?.holes && Array.isArray(draftData.holes)) {
    draftHoleConfigs = draftData.holes as Array<{ number: number; par: number; yardage: number }>;
  } else if (round.notes) {
    try {
      const parsedNotes = JSON.parse(round.notes);
      if (parsedNotes?.holes && Array.isArray(parsedNotes.holes)) {
        draftHoleConfigs = parsedNotes.holes;
      }
    } catch {
      // notes field may not contain valid JSON
    }
  }

  // Some older in-progress qualifier rows predate the durable
  // qualifier_round_number field. Keep a valid number from their existing
  // server-backed draft when it is still available; otherwise give the player
  // an explicit, constrained choice at final submit. Never guess a qualifier
  // result number from a client cache.
  let qualifierRoundNumber = round.qualifier_round_number ?? undefined;
  let qualifierRoundNumberOptions: number[] = [];
  let qualifierRoundNumberUnavailableReason: string | undefined;
  if (round.qualifier_id && qualifierRoundNumber == null) {
    const [qualifierResult, playerRoundResult] = await Promise.all([
      supabase
        .from('golf_qualifiers')
        .select('num_rounds, status')
        .eq('id', round.qualifier_id)
        .maybeSingle(),
      supabase
        .from('golf_rounds')
        .select('id, status, qualifier_round_number')
        .eq('qualifier_id', round.qualifier_id)
        .eq('player_id', player.id),
    ]);

    if (qualifierResult.error || playerRoundResult.error || !qualifierResult.data) {
      qualifierRoundNumberUnavailableReason =
        'We could not verify the available qualifier rounds. Reload before submitting.';
      await logServerError('Continue round legacy qualifier number lookup failed', {
        action: 'continueRoundPage.qualifierRoundNumber',
        source: 'server_component',
        featureArea: 'qualifiers',
        route: `/golf/dashboard/rounds/continue/${id}`,
        roundId: id,
        playerId: player.id,
        userId: session.userId,
        errorCode: qualifierResult.error?.code ?? playerRoundResult.error?.code,
        errorHint: qualifierResult.error?.hint ?? playerRoundResult.error?.hint,
        errorDetails: qualifierResult.error?.details ?? playerRoundResult.error?.details,
      }, 'warning');
    } else if (qualifierResult.data.status === 'completed') {
      qualifierRoundNumberUnavailableReason =
        'This qualifier is closed. Your scorecard remains saved until a coach reopens it.';
    } else {
      const configuredRounds = parsePositiveRoundNumber(qualifierResult.data.num_rounds) ?? 1;
      const usedRoundNumbers = new Set(
        (playerRoundResult.data ?? [])
          .filter((candidate) => candidate.id !== id && candidate.status !== 'abandoned')
          .map((candidate) => parsePositiveRoundNumber(candidate.qualifier_round_number))
          .filter((candidate): candidate is number => candidate != null),
      );
      qualifierRoundNumberOptions = Array.from(
        { length: configuredRounds },
        (_, index) => index + 1,
      ).filter((candidate) => !usedRoundNumbers.has(candidate));

      const draftSetupData = draftData?.setupData;
      const draftRoundNumber = draftSetupData && typeof draftSetupData === 'object'
        ? parsePositiveRoundNumber(
          (draftSetupData as Record<string, unknown>).qualifierRoundNumber,
        )
        : undefined;
      if (draftRoundNumber && qualifierRoundNumberOptions.includes(draftRoundNumber)) {
        qualifierRoundNumber = draftRoundNumber;
      } else if (qualifierRoundNumberOptions.length === 0) {
        qualifierRoundNumberUnavailableReason =
          'Every configured qualifier round is already saved for you. Your scorecard remains safe; ask a coach to correct the qualifier setup.';
      }
    }
  }

  const allHoles = Array.from({ length: totalHoles }, (_, i) => {
    const existingHole = holeConfigMap.get(i + 1);
    const draftHole = draftHoleConfigs?.find(h => h.number === i + 1);
    return {
      number: i + 1,
      par: existingHole?.par ?? draftHole?.par ?? 4,
      yardage: draftHole?.yardage ?? courseYardageMap.get(i + 1) ?? 0,
      score: existingHole?.score ?? null,
    };
  });

  // A failed course-hole read leaves every hole the draft doesn't cover with no yardage (0), which the shot state machine clamps to a
  // 1-yard tee shot. Never start tracking on that; the route boundary's retry reads the course again. When the draft carries every
  // yardage the read was not needed (the draft wins over the course either way), so the round opens as it would have.
  if (courseHolesError && allHoles.some((h) => h.yardage === 0)) {
    throw new Error("Couldn't load this course's hole yardages. Nothing was changed; please try again.");
  }

  // Shotgun start: the hole the round started on, kept in draft_data by every autosave (`startHole`) or, from a
  // legacy draft save, in its setup. Only the play order uses it; holes stay indexed by their number.
  const draftSetup = draftData?.setupData && typeof draftData.setupData === 'object'
    ? (draftData.setupData as Record<string, unknown>)
    : null;
  const startHole = normalizeStartHole(draftData?.startHole ?? draftSetup?.startHole, totalHoles);

  // Setup data from round
  const setupData = {
    courseName: round.course_name || 'Unknown Course',
    courseId: round.course_id ?? undefined,
    teeId: round.tee_id ?? undefined,
    courseCity: round.course_city || '',
    courseState: round.course_state || '',
    courseRating: round.course_rating?.toString() || '',
    courseSlope: round.course_slope?.toString() || '',
    teesPlayed: round.tees_played || '',
    roundType: roundTypeFromDb(round.round_type || 'practice'),
    roundDate: round.round_date,
    qualifierId: round.qualifier_id || undefined,
    qualifierRoundNumber,
    startHole,
  };

  // Determine the starting hole index
  // current_hole is the hole the player was on when they exited (1-indexed)
  // We need to convert to 0-indexed for the component
  // If current_hole is not set, use the next hole after completed holes, or hole 1
  // Note: completedHoleStats may be sparse (indexed by hole_number - 1),
  // so .length returns max_index + 1, not the actual count. Find the true max.
  let maxCompletedHoleIndex = -1;
  for (let i = 0; i < completedHoleStats.length; i++) {
    if (completedHoleStats[i]) maxCompletedHoleIndex = i;
  }
  // A shotgun start picks up at the first unscored hole in play order instead (its frontier wraps past the card's
  // last hole), or its last hole when every one is scored.
  const shotgunFrontier = frontierIndex(totalHoles, startHole, (i) => !!completedHoleStats[i]);
  const startHoleIndex = round.current_hole
    ? Math.min(Math.max(0, round.current_hole - 1), totalHoles - 1)
    : startHole > 1
      ? (shotgunFrontier >= 0 ? shotgunFrontier : lastPlayIndex(totalHoles, startHole))
      : maxCompletedHoleIndex >= 0
        ? Math.min(maxCompletedHoleIndex + 1, totalHoles - 1)
        : 0;

  // Get shots for the starting hole to restore progress
  const startHoleNumber = startHoleIndex + 1;
  const startHoleShots = shotsByHole.get(startHoleNumber) || [];
  const sortedStartHoleShots = [...startHoleShots].sort((a, b) => a.shot_number - b.shot_number);

  // Calculate the current shot number (next shot to record)
  // If there are shots, the next shot is shots.length + 1
  // Otherwise, start at shot 1
  const startShotNumber = sortedStartHoleShots.length > 0 ? sortedStartHoleShots.length + 1 : 1;

  // Transform shots to ShotRecord format for the component
  const initialShots: ShotRecord[] = sortedStartHoleShots.map(s => mapShotToRecord(s, puttDetailsByShot.get(s.id), approachDetailsByShot.get(s.id)));

  // Build in-progress shots for ALL non-completed holes (not just the starting hole)
  // This prevents data loss when shots exist on multiple skipped/unfinished holes
  const allInProgressShots: Record<number, ShotRecord[]> = {};
  for (let i = 0; i < totalHoles; i++) {
    const holeNumber = i + 1;
    const holeShots = shotsByHole.get(holeNumber) || [];
    if (holeShots.length === 0) continue;
    // Skip completed holes (they're already in completedHoleStats)
    if (completedHoleStats[i]) continue;
    const sorted = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);
    allInProgressShots[i] = sorted.map(s => mapShotToRecord(s, puttDetailsByShot.get(s.id), approachDetailsByShot.get(s.id)));
  }

  // Clubhouse draws the round over the shared engine, from everything loaded above. Its round-type sheet (CH-11521)
  // reads the qualifier options in the Clubhouse route (`loadRoundTypeOptions`). The role is the dashboard layout's
  // (getGolfDashboardRole): a player row beside a coach one drawn as a coach gets the frame's not-rebuilt state.
  if ((await getGolfDashboardRole()) !== 'player') return null;
  return (
    <ClubhouseContinueRoundRoute
      roundId={id}
      playerId={player.id}
      setupData={setupData}
      holes={allHoles}
      completedHoleStats={completedHoleStats}
      startHoleIndex={startHoleIndex}
      initialShots={initialShots}
      initialShotNumber={startShotNumber}
      initialInProgressShotsByHole={allInProgressShots}
      serverDataTimestamp={round.updated_at ?? undefined}
      qualifierRoundNumberOptions={qualifierRoundNumberOptions}
      qualifierRoundNumberUnavailableReason={qualifierRoundNumberUnavailableReason}
    />
  );
}
