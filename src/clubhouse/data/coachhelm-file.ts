import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { buildFieldDayContext } from '@/lib/coachhelm/v3/field-day/field';
import { loadTeamFieldRounds } from '@/lib/coachhelm/v3/field-day/loader';
import { readAttributionForPlayer } from '@/lib/coachhelm/v3/effectiveness/attribution-read';
import { loadFocusAreaPracticeLogData } from '@/lib/coachhelm/focus-areas/practice-log-loader';
import { loadActiveGoals, loadRecentlyAchievedGoals } from '@/lib/coachhelm/v3/goals/loader';
import { goalsVisibleToCoach } from '@/lib/coachhelm/v3/goals/visibility';
import type { PlayerStanding } from '@/lib/coachhelm/v3/standing/types';
import type { Goal } from '@/lib/coachhelm/v3/goals/types';
import { loadPlayerHelmGate, loadProposals, playerTeam, roundsToGo, topInsights } from './coachhelm';
import { playerDiveCore } from './coachhelm-dive';
import { coachDiveCore, loadCoachPlayerStanding, type ChCoachPlayerScope } from './coachhelm-player';
import { firstName, partitionInsights, type ChHelmLifecycle } from './coachhelm-shape';
import type { ChDeepInsight } from './coachhelm-dive-shape';
import { loadPlayerStanding, readStandingRows } from './coachhelm-standing';
import { classYearLabel, lastTenFloor, loadSeasonRounds, loadTeamZone, seasonStartDate, type ChRound } from './season';
import { figureWindowRounds, lastTenRounds, playerStrokesGained, roundCount, roundsForFigures } from './figure-window';
import { loadRoundCache, sgPolicyAtSource, sgSourceFor } from './stats-common';
import { sgMixOf, type ChSgMix } from './stats-sg-mix';
import { holeRounds } from './round-scope';
import { teamLastTenStrokesGained } from './stats-team-sg';
import { readTextFor } from './coachhelm-voice';
import { V3_ENGINE_FILTER } from '@/lib/coachhelm/v3/insight-visibility';
import { fileDay, teamFigureOf, toChFileField, toChFilePlan, toChFileSgOver, toChFileTrack, type ChFileCards, type ChFileField, type ChFileIntent, type ChFilePlan, type ChFileRosterRow, type ChFileTrack, type ChFocusRow, type ChPlayerFile, type ChPlayerWeek } from './coachhelm-file-shape';
import type { ChViewLoad } from './coachhelm-views-shape';
import type { ChStanding } from './coachhelm-standing-shape';

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Through chLogServer, so the file's failures carry ui=clubhouse like every other Clubhouse read (they went out untagged).
const log = (where: string, err: unknown) => chLogServer('coachhelm.file', where, err, 'coachhelm');

/** The desktop rail: the team's active players, each with their top read, or the class year when there is none (CP-LNS-18). Only the reads the rail draws count as shown (CT0a). */
export async function loadFileRoster(scope: ChCoachPlayerScope): Promise<ChFileRosterRow[] | null> {
  let readsFailed = false;
  try {
    const supabase = await createClient();
    const now = new Date();
    const tz = await loadTeamZone(supabase, scope.teamId, 'coachhelm');
    const { data, error } = await supabase.from('golf_team_members').select('player_id, player:golf_players(id, first_name, last_name, graduation_year)').eq('team_id', scope.teamId).eq('status', 'active');
    if (error) throw error;
    const rows: ChFileRosterRow[] = [];
    for (const r of data ?? []) {
      const p = (r as unknown as { player: { id: string; first_name: string | null; last_name: string | null; graduation_year: number | null } | null }).player;
      const memberId = (r as unknown as { player_id: string | null }).player_id;
      // A member whose profile cannot be read stays on the rail under a neutral name, not a smaller team (audit sweep 2026-12-02).
      if (!p) {
        if (memberId) rows.push({ id: memberId, name: 'Player', first: 'Player', line: '' });
        continue;
      }
      const name = [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || 'Player';
      rows.push({ id: p.id, name, first: firstName(name), line: classYearLabel(p.graduation_year, now, tz) ?? '' });
    }
    const tops = await topInsights(
      rows.map((r) => r.id),
      {
        limit: 1,
        drawnLater: (shown) => Promise.resolve([...shown.values()].flatMap((list) => list.slice(0, 1).map((i) => i.id))),
        onFail: () => {
          readsFailed = true;
        },
      },
    );
    return rows
      .map((r) => {
        const top = tops.get(r.id)?.[0];
        if (top) return { ...r, line: readTextFor(top, true).title };
        // The read did not load: the line is the class year, and the row says the top read is missing, not that the player has none.
        return readsFailed ? { ...r, readFailed: true as const } : r;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    log('roster', err);
    return null;
  }
}

/** A focus made, started or changed on or after `day` (YYYY-MM-DD): this season's, for the "current focus" reads below. */
function touchedSince(day: string): string {
  return `created_at.gte.${day},updated_at.gte.${day},started_at.gte.${day}`;
}

/** The newest focus this coach made for this player, with the first time its read was drawn on the player's own CoachHelm. Never a false tick (W-LNS-5). */
export async function loadFilePlan(scope: ChCoachPlayerScope, zone: string): Promise<ChFilePlan | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('golf_player_focus_areas')
      .select('id, title, status, created_at, started_at, updated_at, from_insight_id, drill_ids')
      .eq('player_id', scope.playerId)
      .eq('coach_id', scope.coachId)
      .in('status', ['proposed', 'active', 'in_progress', 'declined'])
      // The same season rule as the player's own week, so the coach's file and "As {first} sees it" name one focus.
      .or(touchedSince(seasonStartDate(new Date(), zone)))
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw error;
    const row = (data?.[0] ?? null) as (ChFocusRow & { drill_ids: string[] | null }) | null;
    let shownAt: string | null = null;
    if (row?.from_insight_id) {
      const seen = await supabase.from('golf_insight_exposure').select('shown_at').eq('insight_id', row.from_insight_id).eq('surface', 'player_feed').gte('shown_at', row.created_at).order('shown_at').limit(1);
      if (seen.error) throw seen.error;
      shownAt = seen.data?.[0]?.shown_at ?? null;
    }
    const [goal, practice, coach] = await Promise.all([fileGoal(scope, row), filePractice(supabase, row), coachLabel(supabase, scope.coachId)]);
    return toChFilePlan(row, shownAt, goal, practice, coach, zone);
  } catch (err) {
    log('plan', err);
    return null;
  }
}

/** A goal the coach may see: this team's, coach-made or shared (RLS `goals_coach_view`), never a player's private one (lenses PR 0) or another team's. */
async function fileGoal(scope: ChCoachPlayerScope, row: { from_insight_id: string | null } | null): Promise<Goal | null> {
  const [active, done] = await Promise.all([loadActiveGoals(scope.playerId), loadRecentlyAchievedGoals(scope.playerId)]);
  const mine = goalsVisibleToCoach([...active, ...done], scope.teamId).filter((g) => g.player_id === scope.playerId);
  return mine.find((g) => row?.from_insight_id && g.origin_insight_id === row.from_insight_id) ?? mine[0] ?? null;
}

async function filePractice(supabase: Supabase, row: { id: string; drill_ids: string[] | null } | null): Promise<ChFilePlan['practice']> {
  if (!row) return null;
  try {
    const log7 = await loadFocusAreaPracticeLogData(supabase, [row.id]);
    const sum = log7.practiceSummaryByFocusArea?.get(row.id);
    const drillId = row.drill_ids?.[0];
    let drill: string | null = null;
    if (drillId) {
      const d = await supabase.from('golf_drills').select('title').eq('id', drillId).maybeSingle();
      if (d.error) log('practice.drill', d.error);
      drill = d.error ? null : (d.data?.title ?? null);
    }
    if (!drill) return null;
    return { drill, count: sum?.count ?? 0 };
  } catch (err) {
    log('practice', err);
    return null;
  }
}

async function coachLabel(supabase: Supabase, coachId: string): Promise<string> {
  const { data, error } = await supabase.from('golf_coaches').select('full_name').eq('id', coachId).maybeSingle();
  if (error) {
    log('coach label', error);
    return 'Your coach';
  }
  const last = data?.full_name?.trim().split(/\s+/).pop();
  return last ? `Coach ${last}` : 'Your coach';
}

/** The last round against the team on the day. `undefined`: the read failed. */
export async function loadFileField(scope: { teamId: string; playerId: string; lastRound: string | null }, view: { role: 'coach'; first: string } | { role: 'player' }, zone: string): Promise<ChFileField | null | undefined> {
  if (!scope.lastRound) return null;
  try {
    const supabase = await createClient();
    const rounds = await loadTeamFieldRounds(supabase, scope.teamId, scope.lastRound.slice(0, 10));
    if (!rounds) return undefined;
    const mine = rounds.filter((r) => r.player_id === scope.playerId).pop();
    if (!mine) return null;
    const ctx = buildFieldDayContext(rounds);
    const entry = ctx.get(mine.round_id) ?? null;
    if (!entry) return null;
    const others: number[] = [];
    const day = mine.date.slice(0, 10);
    for (const r of rounds) {
      if (r.player_id === scope.playerId || r.course_id !== mine.course_id || r.date.slice(0, 10) !== day || r.score_to_par == null) continue;
      others.push((r.score_to_par * 18) / (r.holes > 0 ? r.holes : 18));
    }
    const round = await supabase.from('golf_rounds').select('total_score, course_name').eq('id', mine.round_id).maybeSingle();
    if (round.error) throw round.error;
    return toChFileField(entry, view.role === 'coach' ? others : [], view, { date: mine.date, course: round.data?.course_name ?? null, score: round.data?.total_score ?? null }, zone);
  } catch (err) {
    log('field', err);
    return undefined;
  }
}

/** The coach's own plan, as written: session client, RLS `intent_coach_only`. No row is "No plan set", never `loadIntent`'s made-up default. `undefined`: the read failed. */
export async function loadFileIntent(scope: ChCoachPlayerScope): Promise<ChFileIntent | null | undefined> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('golf_coach_player_intent').select('narrative_goal, alert_posture, highlight_categories, notes, updated_at').eq('coach_id', scope.coachId).eq('player_id', scope.playerId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return { aim: data.narrative_goal as ChFileIntent['aim'], alerts: data.alert_posture as ChFileIntent['alerts'], watching: data.highlight_categories ?? [], note: data.notes };
  } catch (err) {
    log('intent', err);
    return undefined;
  }
}

/** This coach's focuses on this player this season (not `ChTrackRecord`, which is team-wide). `undefined`: the read failed. */
export async function loadFileTrack(scope: ChCoachPlayerScope, zone: string): Promise<ChFileTrack | undefined> {
  try {
    const supabase = await createClient();
    const since = seasonStartDate(new Date(), zone);
    const { data, error } = await supabase.from('golf_player_focus_areas').select('id, title, outcome_status, completed_at, from_insight_id, created_at').eq('player_id', scope.playerId).eq('coach_id', scope.coachId).gte('created_at', since).order('created_at', { ascending: false });
    if (error) throw error;
    const attribution = await readAttributionForPlayer(supabase, scope.playerId);
    return toChFileTrack(data ?? [], attribution.ok ? attribution.rows : [], zone);
  } catch (err) {
    log('track', err);
    return undefined;
  }
}

/** How many rounds the penalty strip draws. */
const PENALTY_ROUNDS = 8;
/** How many of the newest hole rounds have their stats rows read, so a round without one never shortens the strip. */
const PENALTY_READ = 24;

/**
 * Penalty strokes for the player's last 8 rounds, oldest first (04 8 N), counted as every figure on the page counts them (DF-P-06): the
 * one figures helper's rounds (`figureWindowRounds`: completed, never a test round, practice out, countable, eighteen holes), only those
 * with their holes (a round posted as a total has no penalties to show), and each round's penalty strokes from its stats row, the
 * source My stats and Ask read. Before, the strip read `golf_rounds.total_penalties` over the last 8 rounds of any length, so a nine
 * sat beside eighteens and a total-only round showed a zero nobody recorded (prod audit PL-CH-03 had taken out test and practice).
 */
export async function loadFilePenalties(supabase: Supabase, playerId: string, zone: string): Promise<Array<{ label: string; value: number }> | null> {
  const read = await loadSeasonRounds(supabase, [playerId], { surface: 'coachhelm.file.penalties', since: lastTenFloor() });
  if (read.error) return null;
  const newest = holeRounds(figureWindowRounds(read.rounds, { window: 'all', tz: zone })).slice(0, PENALTY_READ);
  if (!newest.length) return [];
  const cache = await loadRoundCache(supabase, newest.map((r) => r.id), 'coachhelm.file.penalties');
  if (cache.error) {
    log('penalties', 'stats rows read failed');
    return null;
  }
  return newest
    .flatMap((r) => {
      const value = roundCount(r, cache.byRound, 'penalties');
      return value == null ? [] : [{ label: fileDay(r.round_date, zone) ?? '', value }];
    })
    .slice(0, PENALTY_ROUNDS)
    .reverse();
}

/**
 * The rounds behind "Where the strokes go": the same read, the same year back and the same counting as CoachHelm Team and Stats' Last 10
 * (`loadSeasonRounds` from `lastTenFloor`), so the card's legs are theirs. A coach's file reads the active roster's rounds, for the
 * team's tick; a player's own page reads only their own (`teamId: null`), so no teammate's round is ever loaded for it. `null`: the
 * read failed, and the card says so.
 */
export async function loadFileSgRounds(supabase: Supabase, input: { playerId: string; teamId: string | null }): Promise<{ rounds: ChRound[]; roster: string[]; mix: ChSgMix | null } | null> {
  let roster = [input.playerId];
  if (input.teamId) {
    const members = await supabase.from('golf_team_members').select('player_id').eq('team_id', input.teamId).eq('status', 'active');
    // Without the roster the player's own legs still draw; only the team's tick is left out.
    if (members.error) log('sg.roster', members.error);
    else roster = [...new Set([input.playerId, ...(members.data ?? []).map((m) => (m as { player_id: string }).player_id)])];
  }
  const read = await loadSeasonRounds(supabase, roster, { surface: 'coachhelm.file', since: lastTenFloor() });
  if (read.error) return null;
  // Estimated strokes gained (stats-sg-mix.ts): the policy on the rounds as loaded, then the split for the player's own last ten, the
  // rounds the card's legs read. `mix` is null when that read failed, and the card then says nothing about it.
  const policy = await sgPolicyAtSource(supabase, read.rounds, 'coachhelm.file');
  const own = holeRounds(lastTenRounds(roundsForFigures(policy.rounds.filter((r) => r.player_id === input.playerId))));
  const source = await sgSourceFor(supabase, policy.early, own, 'coachhelm.file');
  return { rounds: policy.rounds, roster, mix: sgMixOf(own, source) };
}

/**
 * Reads the coach dismissed, for Undo on reload (S-FILE.undo 3). A player route never ships them. v3 rows only (V3_ENGINE_FILTER,
 * the same engine filter every visible read uses): the retired v2 writer's age sweep marked its hidden rows 'dismissed', and those
 * were never a coach's dismissal.
 */
async function loadFileDismissed(scope: ChCoachPlayerScope): Promise<ChFileCards['dismissed'] | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('golf_coach_insights').select('id, title, lifecycle_state').eq('player_id', scope.playerId).eq('status', 'dismissed').or(V3_ENGINE_FILTER).order('updated_at', { ascending: false }).limit(30);
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, title: r.title ?? '', lifecycle: (r.lifecycle_state ?? 'detected') as ChHelmLifecycle }));
  } catch (err) {
    log('dismissed', err);
    // Not an empty list: nothing was dismissed is a different thing from the dismissed reads did not load.
    return null;
  }
}

function coachCards(list: ChDeepInsight[], rows: readonly PlayerStanding[], cleared: ChFileCards['cleared']): Pick<ChFileCards, 'feat' | 'featTeam' | 'reads' | 'cleared' | 'working' | 'more'> {
  const { focus } = partitionInsights(
    list.map((d) => d.base),
    undefined,
  );
  // A read still learning never leads the file; it is in the list's own closed group.
  const feat = list.find((d) => d.base.id === focus?.id) ?? list.find((d) => !d.base.learning) ?? null;
  return { feat, featTeam: feat ? teamFigureOf(rows, feat.base.metric) : null, reads: list, cleared, working: [], more: 0 };
}

/** The Board's own caps, in the Board's order, so the lens and the player's "Your week" draw the same reads (S-FILE.lens 3). */
export function playerCards(list: ChDeepInsight[], rows: readonly PlayerStanding[]): Pick<ChFileCards, 'feat' | 'featTeam' | 'reads' | 'cleared' | 'working' | 'learning' | 'more' | 'dismissed'> {
  const by = new Map(list.map((d) => [d.base.id, d]));
  const { focus, also, working, learning, more } = partitionInsights(
    list.map((d) => d.base),
    undefined,
  );
  const pick = (ids: ReadonlyArray<{ id: string }>) => ids.map((i) => by.get(i.id)).filter((d): d is ChDeepInsight => !!d);
  const feat = focus ? (by.get(focus.id) ?? null) : null;
  return { feat, featTeam: feat ? teamFigureOf(rows, feat.base.metric) : null, reads: pick(also), cleared: [], working: pick(working), learning: pick(learning), more, dismissed: [] };
}

/** One coach's file on one player: one `coach_feed` set per view (W-LNS-3); the lens records nothing (W-LNS-4). */
export async function loadCoachPlayerFile(input: { scope: ChCoachPlayerScope }): Promise<ChViewLoad<ChPlayerFile>> {
  const { scope } = input;
  const { load, lens } = await coachDiveCore({ scope }, { exampleRounds: true, lens: true });
  if (load.status !== 'ready') return load;
  try {
    const supabase = await createClient();
    const zone = await loadTeamZone(supabase, scope.teamId, 'coachhelm');
    const first = scope.head.first;
    const [standing, rowsRead, plan, field, intent, track, dismissed, toGo, penalties, sgRounds] = await Promise.all([
      loadCoachPlayerStanding({ scope, ladder: false }),
      readStandingRows(scope.playerId),
      loadFilePlan(scope, zone),
      loadFileField(scope, { role: 'coach', first }, zone),
      loadFileIntent(scope),
      loadFileTrack(scope, zone),
      loadFileDismissed(scope),
      roundsToGo(supabase, scope.playerId),
      loadFilePenalties(supabase, scope.playerId, zone),
      loadFileSgRounds(supabase, { playerId: scope.playerId, teamId: scope.teamId }).catch((err: unknown) => (log('sg', err), null)),
    ]);
    const rows = rowsRead.ok ? rowsRead.rows : [];
    const st: ChStanding | null = standing.status === 'ready' ? standing.data : null;
    // One number, one source: the legs are the rounds' own over the player's last ten, as on the hole and in Stats; the team's tick is
    // Team stats' team figure over the roster's same window. The lens is the player's page, so it carries no team figure.
    const mine = sgRounds ? playerStrokesGained(sgRounds.rounds.filter((r) => r.player_id === scope.playerId)) : null;
    const sg = sgRounds && mine ? { ...toChFileSgOver(mine, teamLastTenStrokesGained(sgRounds.rounds, sgRounds.roster), { you: false, first }), mix: sgRounds.mix } : null;
    const lensSg = sgRounds && mine ? { ...toChFileSgOver(mine, null, { you: true, first }), mix: sgRounds.mix } : null;
    // The player's own view of the same round: no dots, no card under five (SHARED-11).
    const lensField = field === null || field === undefined ? null : await loadFileField(scope, { role: 'player' }, zone);
    // The standing rows' own window, for the two places the file still shows a standing figure: the featured read's Team cell
    // (when the read carries no team figure) and the link to the Standing page.
    const basis = rowsRead.ok ? (rowsRead.window === 'season' ? 'this season' : 'all time') : null;
    const cards: ChFileCards = { ...coachCards(load.data.list, rows, load.data.cleared ?? []), featTeamBasis: basis, dismissed: dismissed ?? [], sg: sg && st ? { ...sg, standing: st.window.label } : sg, plan, field: field ?? null, intent: intent ?? null, track: track ?? null };
    const lensCards: ChFileCards | null = lens ? { ...playerCards(lens, rows), featTeamBasis: basis, sg: lensSg, plan, field: lensField ?? null } : null;
    const failed: ChPlayerFile['failed'] = {
      ...(sgRounds === null ? { sg: true as const } : {}),
      ...(plan === null ? { plan: true as const } : {}),
      ...(field === undefined ? { field: true as const } : {}),
      ...(intent === undefined ? { intent: true as const } : {}),
      ...(track === undefined ? { track: true as const } : {}),
      ...(dismissed === null ? { dismissed: true as const } : {}),
    };
    return { status: 'ready', data: { head: scope.head, cards, lens: lensCards, failed, rounds: load.data.rounds ?? st?.rounds ?? null, roundsToGo: toGo, readOn: true, penalties } };
  } catch (err) {
    log('load', err);
    return { status: 'failed' };
  }
}

/** A player's own "Your week": the real feed (the exposure it records is the real Shown), only what it draws counted, with no handshake and nobody else's name or figure (S-BOARD 7, 8). */
export async function loadPlayerYourWeek(input: { playerId: string }): Promise<{ load: ChViewLoad<ChPlayerWeek> }> {
  const { playerId } = input;
  const gate = await loadPlayerHelmGate(playerId);
  if (gate.status === 'off') return { load: { status: 'off', reason: gate.reason } };
  if (gate.status === 'failed') return { load: { status: 'failed' } };
  // The Board's partition reads the feed's own order, never the Deep dive's: the lens and this page draw the same reads (S-FILE.lens 3).
  const byFeed = (list: readonly ChDeepInsight[], ids: readonly string[]) => {
    const at = new Map(ids.map((id, i) => [id, i]));
    return [...list].sort((a, b) => (at.get(a.base.id) ?? 0) - (at.get(b.base.id) ?? 0));
  };
  // Everything that needs only the player, not the feed's list, starts now and runs beside the feed instead of after it: the team and its
  // zone, then the standings, the field, the penalties, the focus and the rounds together. Only the proposals need the list (their
  // titles). A feed that comes back not ready leaves these unawaited (marked handled here); awaiting one still throws, as it always did.
  const base = (async () => {
    const supabase = await createClient();
    const team = await playerTeam(supabase, playerId);
    // A team read that failed is not "no team": proposals say they did not load (never "none"), and the zone falls back knowingly.
    if (team.error) log('team', new Error('the player\'s team could not be read'));
    const teamId = team?.teamId ?? null;
    const zone = teamId ? await loadTeamZone(supabase, teamId, 'coachhelm') : 'America/New_York';
    return { supabase, teamId, zone, teamFailed: team.error };
  })();
  const rest = base.then(async ({ supabase, teamId, zone }) => {
    const [rowsRead, standing, field, toGo, penalties, last, sgRounds] = await Promise.all([
      readStandingRows(playerId),
      loadPlayerStanding({ playerId, ladder: false }),
      // A failed newest-day read is the field failing (undefined), never "no round to put in context" (PL-CH-04).
      newestDay(supabase, playerId).then((d) => (d === undefined ? undefined : teamId && d ? loadFileField({ teamId, playerId, lastRound: d }, { role: 'player' }, zone) : null)),
      roundsToGo(supabase, playerId),
      loadFilePenalties(supabase, playerId, zone),
      latestFocus(supabase, playerId, seasonStartDate(new Date(), zone)),
      // Their own rounds only: no teammate's round is read for a player's page.
      loadFileSgRounds(supabase, { playerId, teamId: null }).catch((err: unknown) => (log('sg', err), null)),
    ]);
    return { rowsRead, standing, field, toGo, penalties, last, sgRounds };
  });
  base.catch(() => {});
  rest.catch(() => {});
  const { load, raw } = await playerDiveCore(
    { playerId },
    {
      drawn: (list, ids) => {
        const { focus, also, working } = partitionInsights(byFeed(list, ids).map((d) => d.base));
        return [focus, ...also, ...working].filter((i): i is NonNullable<typeof i> => !!i).map((i) => i.id);
      },
    },
  );
  if (load.status !== 'ready') return { load };
  try {
    const list = byFeed(load.data.list, [...raw.keys()]);
    const { supabase, teamId, zone, teamFailed } = await base;
    const [proposals, { rowsRead, standing, field, toGo, penalties, last, sgRounds }] = await Promise.all([
      teamFailed ? Promise.resolve({ list: [], error: true }) : loadProposals(supabase, playerId, teamId, list.map((d) => ({ id: d.base.id, title: d.base.title })), true),
      rest,
    ]);
    const rows = rowsRead.ok ? rowsRead.rows : [];
    const st = standing.status === 'ready' ? standing.data : null;
    const sg = sgRounds ? { ...toChFileSgOver(playerStrokesGained(sgRounds.rounds.filter((r) => r.player_id === playerId)), null, { you: true, first: '' }), mix: sgRounds.mix } : null;
    // The coach who made this plan, from the plan's own row: with two coaches the first proposal in the list can be the other one's.
    const coach = last?.coach_id ? await coachLabel(supabase, last.coach_id) : 'Your coach';
    const plan = toChFilePlan(last ?? null, null, null, null, coach, zone);
    const cards: ChFileCards = { ...playerCards(list, rows), sg, plan, field: field ?? null };
    // The standing rows' own window, said under a Team cell that comes from them.
    cards.featTeamBasis = rowsRead.ok ? (rowsRead.window === 'season' ? 'this season' : 'all time') : null;
    return { load: { status: 'ready', data: { cards, proposals, rounds: load.data.rounds ?? st?.rounds ?? null, roundsToGo: toGo, readOn: true, penalties, refreshed: st?.refreshed ?? null, failed: { ...(sgRounds ? {} : { sg: true as const }), ...(field === undefined ? { field: true as const } : {}), ...(last === undefined ? { plan: true as const } : {}) } } } };
  } catch (err) {
    log('week', err);
    return { load: { status: 'failed' } };
  }
}

/**
 * The player's newest completed, non-test round day (PL-CH-03: a QA round must not date "Your week"), as `coachhelm-player.ts` reads it.
 * `undefined`: the read failed (PL-CH-04), which the page says, instead of "no round".
 */
async function newestDay(supabase: Supabase, playerId: string): Promise<string | null | undefined> {
  const { data, error } = await supabase.from('golf_rounds').select('round_date').eq('player_id', playerId).eq('status', 'completed').eq('is_test', false).order('round_date', { ascending: false }).limit(1);
  if (error) {
    log('newest-day', error);
    return undefined;
  }
  return data?.[0]?.round_date ?? null;
}

/**
 * The player's current focus: the newest one touched this season (from 1 August in the team's zone). A focus nobody has started or
 * changed since last season is last season's, not "your focus" now (prod audit 2026-11-15, N13P-16: Ask and the Board showed focus
 * areas with no age limit). The rows themselves stay as they are; closing them is a data change. `undefined`: the read failed (PL-CH-04).
 */
async function latestFocus(supabase: Supabase, playerId: string, seasonStart: string): Promise<ChFocusRow | null | undefined> {
  const { data, error } = await supabase
    .from('golf_player_focus_areas')
    .select('id, coach_id, title, status, created_at, started_at, updated_at, from_insight_id')
    .eq('player_id', playerId)
    .in('status', ['proposed', 'active', 'in_progress', 'declined'])
    .or(touchedSince(seasonStart))
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) {
    log('focus', error);
    return undefined;
  }
  return (data?.[0] ?? null) as ChFocusRow | null;
}
