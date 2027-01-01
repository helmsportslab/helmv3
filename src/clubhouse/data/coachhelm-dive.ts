import 'server-only';
import { getInsightsForPlayer, getThemesForCoach, getThemesForPlayer, type EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { loadActiveGoals, loadRecentlyAchievedGoals } from '@/lib/coachhelm/v3/goals/loader';
import type { Goal } from '@/lib/coachhelm/v3/goals/types';
import type { AssembledThemes } from '@/lib/coachhelm/v3/themes/types';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { dayInZone } from '../live/live-queries';
import { assignedByInsight, countCountableRounds, drillTextByInsight, newestRoundSince, handled, loadPlayerDismissed, loadPlayerVisible, newestRounds, PLAYER_FEED_LIMIT, playerTeam } from './coachhelm';
import { kindOf } from './coachhelm-classify';
import { boardMissing } from './coachhelm-shape';
import { readGame } from './coachhelm-standing';
import { diveCounts, exampleRoundIds, orderDive, roundIdsToRead, roundWindowOf, themesByCategory, toChDeepInsight, toDiveCleared, type ChDeepDive, type ChDeepInsight, type DiveFocusRow, type DiveRoundRow } from './coachhelm-dive-shape';
import { SOURCE_ROUND_IDS_CAP } from '@/lib/coachhelm/v3/engine/source-rounds';
import type { InsightEvidence } from '@/lib/coachhelm/core/insights/types';
import { readFocusVerdicts } from './coachhelm-engine';
import { readCorrections } from './coachhelm-corrections';
import { loadPlayerSeasonSg, loadPlayerTeamZone } from './season-figures';
import type { ChSgByCategory } from './season-figures-shape';
import { shapeReadsLifecycle } from './coachhelm-engine-shape';
import { toChInsight } from './coachhelm-map';
import { speak } from './coachhelm-voice';
import type { ChViewLoad } from './coachhelm-views-shape';

export type * from './coachhelm-dive-shape';

type Supabase = Awaited<ReturnType<typeof createClient>>;

const log = (what: string, err: unknown) => chLogServer('coachhelm', what, err, 'coachhelm');

/**
 * The rounds the reads name, through the session's client and for this player only: completed, not a test round. A failed read is `null`,
 * never "no rounds". `playerId` is the session's, or a coach's branded scope's (`data/coachhelm-player.ts`), never an address's.
 */
export async function readRounds(supabase: Supabase, playerId: string, ids: string[]): Promise<Map<string, DiveRoundRow> | null> {
  const out = new Map<string, DiveRoundRow>();
  for (const chunk of chunkIds([...new Set(ids)])) {
    const res = await supabase
      .from('golf_rounds')
      .select('id, round_date, course_name, total_score, score_to_par, holes_played')
      .eq('player_id', playerId)
      .eq('is_test', false)
      .eq('status', 'completed')
      .in('id', chunk);
    if (res.error) {
      log('dive.rounds', res.error);
      return null;
    }
    for (const r of res.data ?? []) out.set(r.id, r);
  }
  return out;
}

/**
 * The rounds behind the one read a page opens, when the read names none (READ-S2): rows written before the engine stamped its rounds
 * carry a window and no ids, and the same rule gives the same rounds (source-rounds.ts). `[]`: no read to look up, it names its own, or
 * it has no window. `null`: the read failed, which the card says as a failure, never as "no rounds".
 */
export async function readWindowRounds(supabase: Supabase, playerId: string, ev: InsightEvidence | undefined): Promise<DiveRoundRow[] | null> {
  if (!ev || (Array.isArray(ev.source_round_ids) && ev.source_round_ids.length > 0)) return [];
  // A read with no days of its own has no round to look up, so it asks for no zone. An open window ends on the team's today:
  // the UTC day is already tomorrow each US evening, and the window starts a day late with it.
  if (!roundWindowOf(ev, '2000-01-01')) return [];
  const window = roundWindowOf(ev, dayInZone(new Date(), await loadPlayerTeamZone(supabase, playerId, 'coachhelm.dive')));
  if (!window) return [];
  let read = supabase
    .from('golf_rounds')
    .select('id, round_date, course_name, total_score, score_to_par, holes_played')
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'completed')
    .lte('round_date', window.to);
  if (window.from) read = read.gte('round_date', window.from);
  const res = await read.order('round_date', { ascending: false }).limit(SOURCE_ROUND_IDS_CAP);
  if (res.error) {
    log('dive.window-rounds', res.error);
    return null;
  }
  return res.data ?? [];
}

/**
 * The focus areas and goals a player has, which an insight links to. Goals read through the service client, scoped by this player id, so
 * the id is the session's or a coach's branded scope's (`data/coachhelm-player.ts`), never an address's. `null`: a read failed.
 *
 * L0: the service client skips RLS, so a coach's goals are held to the rule of `goals_coach_view` here: on the coach's team, and made by
 * a coach or shared by the player. A player's private goal never reaches a coach's shape. The player keeps all of their own.
 */
export async function readPlans(
  supabase: Supabase,
  playerId: string,
  viewer: { role: 'player' } | { role: 'coach'; teamId: string },
): Promise<{ focusAreas: DiveFocusRow[]; goals: Goal[] } | null> {
  try {
    const [focus, active, achieved] = await Promise.all([
      supabase
        .from('golf_player_focus_areas')
        .select('id, title, status, from_insight_id, target_metric')
        .eq('player_id', playerId)
        .in('status', ['proposed', 'active', 'in_progress', 'paused', 'completed'])
        .order('created_at', { ascending: false }),
      loadActiveGoals(playerId),
      loadRecentlyAchievedGoals(playerId),
    ]);
    if (focus.error) throw focus.error;
    const own = [...active, ...achieved].filter((g) => g.player_id === playerId);
    const goals = viewer.role === 'coach' ? own.filter((g) => g.team_id === viewer.teamId && (g.creator_role === 'coach' || g.shared_with_coach)) : own;
    return { focusAreas: focus.data ?? [], goals };
  } catch (err) {
    log('dive.plans', err);
    return null;
  }
}

/**
 * This season's strokes gained by category for the themes (SC-01): read here, since the themes action may not import Clubhouse, and
 * never the lifetime stats cache. Null when the season did not read: the themes then grade nothing as a leak or a strength from it.
 */
async function seasonSg(playerId: string): Promise<ChSgByCategory | null> {
  return loadPlayerSeasonSg(await createClient(), playerId, { surface: 'coachhelm.themes' });
}

/**
 * The category reads. `null`: they did not load (the action answers `success: false`, or throws). A coach's go through
 * `getThemesForCoach`, which admits a coach of the player (`verifyPlayerAccess`, as the coach feed does). `sg`: this season's strokes
 * gained by category when the caller has the player's rounds already (the team board); read here otherwise.
 */
export async function readThemes(playerId: string, role: 'player' | 'coach' = 'player', sg?: ChSgByCategory | null): Promise<AssembledThemes | null> {
  try {
    const figures = sg !== undefined ? sg : await seasonSg(playerId);
    const res = role === 'coach' ? await getThemesForCoach({ player_id: playerId, sg: figures }) : await getThemesForPlayer(playerId, { sg: figures });
    if (res.success && res.data) return res.data;
    log('dive.themes', res.error ?? 'no themes');
    return null;
  } catch (err) {
    log('dive.themes', err);
    return null;
  }
}

export const EMPTY_DIVE = (rounds: number | null, tour: ChDeepDive['tour']): ChDeepDive => ({ list: [], tour, rounds, themes: {}, roundsFailed: false, plansFailed: false, themesFailed: false, counts: { insights: 0, needs: 0, working: 0, inPlan: 0 } });

/**
 * The player's Deep dive (`?view=deep-dive`), read after the route has checked CoachHelm is on for them. `playerId` is the session's,
 * never an address's, and is the only thing scoping the reads that do not go through RLS (the goals; the standing is not read here).
 *
 * The insights are the Board's: `getInsightsForPlayer`, then the same mapper (`toChInsight`), so one insight reads the same on both.
 * The delivery action answers an empty list when its read fails, so an empty feed is told from a first run the way the Board does
 * (`loadVisible`): rows the player has not dismissed that the feed could draw mean it failed. Each part beside the insights (the rounds
 * behind them, the plans they belong to, the category reads) has its own failure flag, and the page says which part is missing; none
 * of them takes the insights down.
 */
export async function loadPlayerDeepDive(input: { playerId: string }): Promise<ChViewLoad<ChDeepDive>> {
  const [{ load }, game] = await Promise.all([playerDiveCore(input), readGame(input.playerId)]);
  return withGame(load, game);
}

/** The page with its board's figures. A page with no read to list has no board, and a failed page stays a failed page. */
export function withGame(load: ChViewLoad<ChDeepDive>, game: ChDeepDive['game']): ChViewLoad<ChDeepDive> {
  return load.status === 'ready' && load.data.list.length > 0 && game ? { ...load, data: { ...load.data, game } } : load;
}

/** The Deep dive's one read, with the raw rows. `drawn` narrows what counts as shown: the read page records only the read it shows. */
export async function playerDiveCore(input: { playerId: string }, opts: { drawn?: (list: readonly ChDeepInsight[], feedOrder: readonly string[]) => string[]; behind?: string } = {}): Promise<{ load: ChViewLoad<ChDeepDive>; raw: ReadonlyMap<string, EvidenceInsight> }> {
  let raw: ReadonlyMap<string, EvidenceInsight> = new Map();
  const load = await playerDiveLoad(input, opts, (m) => {
    raw = m;
  });
  return { load, raw };
}

async function playerDiveLoad(input: { playerId: string }, opts: { drawn?: (list: readonly ChDeepInsight[], feedOrder: readonly string[]) => string[]; behind?: string }, keep: (raw: ReadonlyMap<string, EvidenceInsight>) => void): Promise<ChViewLoad<ChDeepDive>> {
  const { playerId } = input;
  // CH13-21: only the cards this page draws count as shown, and it knows that only once the lifecycle
  // shaping has dropped the cleared reads, the retired contradictions and a pair's second member. Every return says which ids it drew
  // (the Board's `drawnLater` pattern); a page that fails draws none.
  let drew: (ids: readonly string[]) => void = () => {};
  const drawnIds = new Promise<readonly string[]>((resolve) => {
    drew = resolve;
  });
  const done = (page: ChViewLoad<ChDeepDive>, ids: readonly string[] = []): ChViewLoad<ChDeepDive> => {
    drew(ids);
    return page;
  };
  try {
    const supabase = await createClient();
    // Everything that does not need the feed reads beside it (perf, 2026-10-01): the team (its tour), the plans the insights link to and
    // the category reads are each by the player, none of them records an insight as shown, and the two that can fail answer null
    // rather than throw, so a feed that comes back empty or fails leaves nothing hanging. The feed stays the one read that must not
    // be repeated or run ahead of the route's CoachHelm gate.
    const teamRead = handled(playerTeam(supabase, playerId));
    const plansRead = handled(readPlans(supabase, playerId, { role: 'player' }));
    const themesRead = handled(readThemes(playerId));
    let feed: EvidenceInsight[];
    try {
      // includeMore: the Deep dive lists every read, the ones past the Board's 3 + 1 included.
      feed = await getInsightsForPlayer(playerId, { limit: PLAYER_FEED_LIMIT, drawnLater: () => drawnIds, includeMore: true });
    } catch (err) {
      log('dive.feed', err);
      return done({ status: 'failed' });
    }
    const team = await teamRead;
    const tourName: ChDeepDive['tour'] = team.tour?.tour === 'lpga' ? 'LPGA Tour' : 'Tour';
    if (feed.length === 0) {
      const [visible, dismissed] = await Promise.all([loadPlayerVisible(supabase, playerId), loadPlayerDismissed(supabase, playerId)]);
      if (visible.error || dismissed.error) return done({ status: 'failed' });
      // Reads the player has not dismissed that the feed could draw: the feed failed without saying so (visible and dismissed report their own).
      const undrawn = visible.rows.filter((r) => !dismissed.ids.has(r.id)).length;
      if (undrawn > 0) {
        log('dive.feed', new Error(`the feed came back empty with ${undrawn} visible read(s)`));
        return done({ status: 'failed' });
      }
      return done({ status: 'ready', data: EMPTY_DIVE(await countCountableRounds(supabase, playerId), tourName) });
    }
    // A card that states no finding is not drawn on the Board, and is not here.
    const drawn = feed.filter((i) => kindOf(i, team.tour) !== 'note');
    if (drawn.length === 0) return done({ status: 'ready', data: EMPTY_DIVE(await countCountableRounds(supabase, playerId), tourName) });

    // The engine's states (surfaces A): the recheck shapes the list, then the verdicts and corrections are read beside it.
    const now = new Date().toISOString();
    const viewer = { role: 'player' } as const;
    const shaped = shapeReadsLifecycle(drawn, viewer, now);
    keep(new Map(drawn.map((i) => [i.id, i])));
    const readFailed = { verdicts: false, corrections: false };
    const [drills, assigned, newest, rounds, plans, themes, focus, corrections, windowRounds] = await Promise.all([
      drillTextByInsight(supabase, drawn),
      assignedByInsight(
        supabase,
        drawn.map((i) => i.id),
      ),
      newestRounds(supabase, [playerId], newestRoundSince(drawn)),
      // The rounds the reads name, and the rounds their example holes are on (chs-38), in one read.
      readRounds(supabase, playerId, drawn.flatMap((i) => [...roundIdsToRead(i.evidence), ...exampleRoundIds(i.evidence)])),
      plansRead,
      themesRead,
      readFocusVerdicts(
        supabase,
        shaped.kept.map((i) => i.id),
        () => {
          readFailed.verdicts = true;
        },
      ),
      // The player's own Not this / Good read on their reads (null with the table missing).
      readCorrections(supabase, { role: 'player', reads: shaped.kept.map((i) => ({ id: i.id, playerId })), onFail: () => { readFailed.corrections = true; } }),
      readWindowRounds(supabase, playerId, drawn.find((i) => i.id === opts.behind)?.evidence),
    ]);
    const newestRound = newest.days.get(playerId) ?? null;
    // One viewer for the card, the words and the Read: the signed-in player (a player never sees an inferred cause).
    const say = (t: string) => speak(t, viewer);
    const list = orderDive(shaped.kept.map((raw) => {
      const base = toChInsight(raw, {
        drillText: drills.texts.get(raw.id) ?? null,
        assigned: assigned.byInsight.get(raw.id) ?? null,
        tour: team.tour,
        newestRound,
        viewer,
        engine: { lifecycle: shaped.byId.get(raw.id) ?? null, focus: focus.get(raw.id) ?? null, now, corrections: corrections?.get(raw.id) ?? null },
      });
      return toChDeepInsight(raw, base, { rounds: rounds ?? new Map(), ...(raw.id === opts.behind ? { windowRounds: windowRounds ?? [] } : {}), focusAreas: plans?.focusAreas ?? [], goals: plans?.goals ?? [], themes }, say, viewer.role);
    }));
    // A failed team read (or Tour read) leaves every read without its Tour comparison: the page says so, not "no comparison".
    const missing = boardMissing({ drills: drills.error, assigned: assigned.error, newest: newest.error, tour: team.error || team.tourError, verdicts: readFailed.verdicts, corrections: readFailed.corrections });
    return done(
      {
        status: 'ready',
        data: { list, tour: tourName, rounds: null, themes: themesByCategory(themes), roundsFailed: rounds === null || windowRounds === null, plansFailed: plans === null, themesFailed: themes === null, counts: diveCounts(list), ...(missing ? { missing } : {}), ...(shaped.clearedReads.length > 0 ? { cleared: shaped.clearedReads.map((c) => toDiveCleared(c.read, c.line)) } : {}) },
      },
      opts.drawn?.(list, drawn.map((i) => i.id)) ?? list.map((i) => i.base.id),
    );
  } catch (err) {
    log('dive', err);
    return done({ status: 'failed' });
  }
}
