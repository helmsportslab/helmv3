import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { getTeamJoinRequests } from '@/app/golf/actions/teams';
import { chLogServer } from '../lib/track-server';
import { coachTour, earliestStaleFloor, loadCoachHelmGate, loadVisible, newestRounds } from './coachhelm';
import { countReads, type ChReadCount } from './coachhelm-classify';
import { canEmailPlayerInvites } from '@/lib/golf/player-invite-email';
import { relativeAgo } from '../screens/roster/format';
import { NOTE_TABLE_MISSING_CODES, parseAvailability, type ChAvailability } from './availability';
import { loadRedshirts } from './redshirts';
import { loadWaitingInvites, type ChWaitingInvite } from './invites';
import { fromUntyped } from '@/lib/supabase/untyped';
import { readRosterLimit, type RosterExemptReason, type RosterLimit } from '@/lib/golf/roster-limit';
import {
  classYearLabel,
  displayHandicap,
  fullName,
  groupByPlayer,
  isFull18,
  loadTeamZone,
  SEASON_DEFAULT_TZ,
  mean,
  currentSeasonLabel,
  lastTenFloor,
  newestFirst,
  seasonStartDate,
  shortDate,
  summarizePlayer,
  type ChForm,
} from './season';
import { formatFixed } from '../lib/format';
import { classYearLine } from '../lib/class-year';
import { isoDay } from '../lib/dates';
import { sgBaseline, type ChSgTour } from '../lib/sg';
import { playerStrokesGained, roundsForFigures } from './figure-window';
import { sgWindowOf, type ChSgWindow } from './sg-window';
import { loadSgRounds, teamTour, TEAM_TOUR_COLUMNS } from './stats-common';
import { QUIET_DAYS, quietDaysSince, quietOf, teamQuietLine } from '../screens/home/model';
import { roundType, type ChRoundType } from './rounds-shape';

/**
 * Coach Roster (Clubhouse). Server-read, final on first paint, every section
 * with its own failure flag. Permissions are the existing ones: RLS-scoped
 * reads, and join requests through getTeamJoinRequests (coach team only).
 */

export interface ChRosterPlayer {
  id: string;
  name: string;
  firstName: string;
  /** As saved, for the list's order (lib/name-order.ts). */
  lastName?: string | null;
  classYear: string | null;
  gradYear: number | null;
  hometown: string | null;
  highSchool: string | null;
  jersey: string | null;
  handicap: number | null;
  status: 'active' | 'inactive';
  /** The month they came on to the team's GolfHelm roster ("Oct 2026"), which isn't when they joined the team itself. */
  joined: string | null;
  /** The eighteen-hole rounds this season's average reads (`roundsForFigures`, 18 holes): the early floor and the place count these. */
  rounds: number;
  /**
   * The rounds this season that count toward a score, of either length (a nine-hole round is a round): the count the page shows
   * ("Rds", "Rounds this season", "All N") and what Stats lists on This season with both lengths (DF-C-05). Optional for fixtures,
   * which then show `rounds`.
   */
  roundsAll?: number;
  avg: number | null;
  sgPerRound: number | null;
  /** Strokes gained per round by leg over the same rounds as `sgPerRound` (summarizePlayer); null for a leg with too few rounds. */
  sgLegs: { tee: number | null; approach: number | null; around: number | null; putting: number | null };
  /**
   * The rounds `sgPerRound` reads (F-0005): its last ten can reach back past the season start (QA-1), so the figure names them where it
   * is drawn ("Last 8 · Jun–Jul"). Null with no figure; absent in older fixtures.
   */
  sgWindow?: ChSgWindow | null;
  trend: number[];
  /** Each trend score's date (YYYY-MM-DD), beside `trend` (CH-11); absent in older fixtures, when the line spaces rounds evenly. */
  trendDates?: string[];
  form: ChForm;
  recent: Array<{ id: string; course: string; date: string; score: number; toPar: number | null; /** roster-07: a practice round is marked. Absent in fixtures. */ type?: ChRoundType | null }>;
  focusAreas: number | null;
  goals: number | null;
  coachNote: string | null;
  /** `warning`: a player gone quiet (no verdict on their scores); `loss`/`gain`: their scores moved the bad or the good way (CONS-20). */
  attention: { tone: 'warning' | 'loss' | 'gain'; text: string } | null;
  /**
   * What `attention` would read were the player available (the server leaves it out for an injured or away player). "Mark
   * available" restores it at once instead of leaving the Needs a look chip gone until a refresh. Absent reads as null.
   */
  attentionIfAvailable?: ChRosterPlayer['attention'];
  /** roster-02: this player's quiet spell is in the team's line (`quietLine`), so their row doesn't say it again. */
  quietInTeamLine?: true;
  /**
   * Can they play right now (golf_team_members.availability). Display only, on the coach's roster: it never changes team
   * access, which is `status` (Mark inactive). Inactive players can carry it too. The word comes from the team row; the
   * reason is `availabilityCoachNote`, from a coach-only table, because teammates can read every column of their team's
   * rows (golf_team_members_select_v5), so availability_note is never selected (docs/clubhouse/held/data/roster-availability.md).
   */
  availability: ChAvailability;
  /** When availability last changed (ISO), for "Updated 3 days ago". */
  availabilityUpdated: string | null;
  /** The coach-only reason (at most 280 characters). Null when none, or when the notes table is not there yet. */
  availabilityCoachNote?: string | null;
  /** F-05: why this player doesn't count toward the roster limit (a designated student-athlete, or medical). Null or absent: they count. */
  rosterExempt?: RosterExemptReason | null;
}

export type { ChAvailability };

export interface ChJoinRequest {
  id: string;
  name: string;
  /** Class, graduation year and age in one line (desktop card). */
  meta: string;
  /** The same parts apart, for the phone sheet. */
  classYear: string | null;
  gradYear: number | null;
  /** "today", "yesterday", "3 days ago". */
  requested: string;
  handicap: number | null;
}

export interface ChRoster {
  /** The team this roster is for (P-10 class lines read the team's class day). Absent in fixtures. */
  teamId?: string;
  teamName: string;
  season: string | null;
  joinCode: string | null;
  /** The team row didn't load: the name falls back and the join code is unknown, not missing. */
  teamError: boolean;
  /**
   * An invite email can leave the product right now (the owner's customer-email switch is on and a transport is set). The
   * invite sheet then offers "Email invites"; without it the sheet says email is off and keeps the code and link. Absent reads as false.
   */
  emailInvites?: boolean;
  /** Emailed invites nobody has joined from yet (roster-23). Absent or empty: nothing is listed. */
  invites?: ChWaitingInvite[];
  players: ChRosterPlayer[];
  playersError: boolean;
  /** This coach's notes didn't load: note fields are locked so a blank field can't overwrite one. */
  notesError: boolean;
  /**
   * The coach-only availability notes can be read and written (golf_player_availability_coach_notes exists and answered).
   * False until its held migration is applied, or when the read failed: the note field is then not drawn, so a blank field
   * can never overwrite a note that could not be read. Absent reads as false.
   */
  availabilityCoachNotes?: boolean;
  /**
   * A player can be marked a redshirt (golf_team_members.redshirt exists and answered). False until its held migration is
   * applied, or when the read failed: the choice is then not offered. Absent reads as false.
   */
  redshirts?: boolean;
  statsError: boolean;
  /** S10: the read that tells measured strokes gained from estimated failed, so the strokes gained column's basis is unknown. Absent: known. */
  sgBasisUnknown?: true;
  /**
   * The team's season scoring average, pooled per round (A3): every active player's 18-hole round counts once, so a player
   * with 3 rounds weighs a tenth of one with 30. The rounds the players' own averages read, and the team scoring average
   * Stats shows by default (18 holes). Null with no such round or when the season read failed.
   */
  teamAvg: number | null;
  /** roster-02: said once above the list when the team has gone quiet (`teamQuietLine`, Home's sentence); null when it hasn't. Absent in fixtures. */
  quietLine?: string | null;
  requests: ChJoinRequest[];
  requestsError: boolean;
  /**
   * What CoachHelm reads in each player's rounds (spec D build B): the current reads costing strokes and working, counted by
   * `countReads` as the Board and the coach's Game profile count them. `off`: CoachHelm is off for this coach (the block is not
   * drawn). `failed`: the gate or a read did not load (dashes, CH-3212). A player with no current read is absent from `byPlayer`.
   */
  helm: ChRosterHelm;
  /** Behind `clubhouse_classes_roster_home_v1`: the team's zone and day, for the year coins and the day and 1 August rollover. */
  clock?: { tz: string; day: string };
  /**
   * ROS-7: when the server read this roster (an ISO instant), for the phone's "Updated 4:52 PM" under the title. A pull to
   * refresh or Try again renders the page again, so it moves with every read. Absent in fixtures: no line is drawn.
   */
  renderedAt?: string;
  /** Behind the same flag: the team's baseline name for SG / round ("vs Tour"), never "vs D1". */
  sgVs?: string;
  /** The tour that baseline is, so the page can say once why a college team's strokes gained sits below zero (lib/sg.ts `whyNamed`). */
  sgTour?: ChSgTour;
  /** F-05: the roster limit. Absent in fixtures (no line is drawn). */
  rosterLimit?: ChRosterLimit;
}

/**
 * F-05: the team's roster limit (NCAA DI Bylaw 17.2: 9 in golf) as the Roster header and the lineup builder state it. `from`
 * says where it came from (saved by a coach, the team's division, or nothing known: off). `missing`: its tables are not
 * there yet (held migration 20261115250000), so it can't be changed and nobody is marked. `error`: the read failed, so
 * the division default is shown and who doesn't count is unknown.
 */
export interface ChRosterLimit {
  limit: RosterLimit;
  from: 'saved' | 'division' | 'default';
  missing: boolean;
  error: boolean;
}

export type ChRosterHelm = { status: 'on'; byPlayer: Record<string, ChReadCount> } | { status: 'off' } | { status: 'failed' };

/** Whole team-local days from a round's date (YYYY-MM-DD or an ISO timestamp) to today in the team's zone: Home's own count (`quietDaysSince`). */
function quietDaysFrom(roundDate: string, now: Date, tz: string) {
  return quietDaysSince(roundDate, isoDay(now, tz));
}

/**
 * "Needs a look": deterministic, from data the coach can verify, the first that holds.
 *   slipping  - the SE-cleared form status Home's leaderboard uses (`summarizePlayer().status`): "Scoring 4.0 worse" (a rise
 *               in strokes read as worse, never "Scoring up", which read as good news; §8 #5). First: it is about their golf, and
 *               a quiet spell in front of it hid it (roster-02).
 *   quiet     - an active player with no scoring round in QUIET_DAYS+ team-local days (Home's rule and day count), whether or not the
 *               team is posting: Home flags him either way, and the two must agree (coach audit 13 Nov 2026, §8 #6). `quiet` is
 *               Home's own count (`quietOf`): from the newest counted round in the year's read, or, with none, from the season's
 *               start or the player's joining, said "No scoring round this season" (DF-C-04: a player with no round this season was
 *               never flagged, so the quietest players were never named). Without it, the season's last round is read.
 *               `practiced` is a practice round newer than that, named so the row never reads as "hasn't played" (roster-07).
 *               `inTeamLine`: the team's line already says it, so there is no note here (roster-02).
 *   hot       - the last four rounds all under their season average
 * A player who is injured, away or a redshirt is not asked about: the coach already knows why (their availability says so).
 */
export function attentionFor(
  s: ReturnType<typeof summarizePlayer>,
  now: Date,
  availability: ChAvailability = 'available',
  tz: string = SEASON_DEFAULT_TZ,
  quiet?: { days: number; none: boolean; joined?: string; practiced?: string | null; inTeamLine?: boolean },
): ChRosterPlayer['attention'] {
  if (availability !== 'available') return null;
  if (s.status === 'slipping' && s.formChange != null && s.formChange > 0) {
    return { tone: 'loss', text: `Scoring ${formatFixed(s.formChange, 1)} worse` };
  }
  const days = quiet ? quiet.days : s.lastRoundDate ? quietDaysFrom(s.lastRoundDate, now, tz) : 0;
  if (days >= QUIET_DAYS) {
    if (quiet?.inTeamLine) return null;
    const since = quiet?.none ? (quiet.joined ? `Joined ${shortDate(quiet.joined)}, no scoring round here yet` : 'No scoring round this season') : `No scoring round in ${days} days`;
    return { tone: 'warning', text: quiet?.practiced ? `${since}. Practiced ${shortDate(quiet.practiced)}` : since };
  }
  const last4 = s.recent.slice(0, 4).map((r) => r.total_score as number);
  if (s.avg != null && s.rounds >= 8 && last4.length === 4 && last4.every((x) => x < s.avg!)) {
    return { tone: 'gain', text: '4 rounds under average' };
  }
  return null;
}

export async function loadRoster(input: { teamId: string; coachId: string; }): Promise<ChRoster> {
  const supabase = await createClient();
  const now = new Date();

  const [teamRes, membersRes, requestsRes, tz, redshirts] = await Promise.all([
    supabase.from('golf_teams').select(`name, join_code, ${TEAM_TOUR_COLUMNS}`).eq('id', input.teamId).maybeSingle(),
    supabase
      .from('golf_team_members')
      .select('status, jersey_number, joined_at, availability, availability_updated_at, player:golf_players(id, first_name, last_name, graduation_year, hometown, state, high_school_name, handicap, handicap_index, is_test)')
      .eq('team_id', input.teamId)
      .in('status', ['active', 'inactive']),
    getTeamJoinRequests().catch((e: unknown) => ({ success: false as const, error: e instanceof Error ? e.message : String(e), data: undefined })),
    loadTeamZone(supabase, input.teamId, 'roster'),
    loadRedshirts(supabase, input.teamId, 'roster'),
  ]);

  if (teamRes.error) chLogServer('roster', 'team', teamRes.error, 'teams');
  if (membersRes.error) chLogServer('roster', 'members', membersRes.error, 'teams');
  if (!requestsRes.success) chLogServer('roster', 'joinRequests', requestsRes.error ?? 'unknown', 'teams');

  type P = {
    id: string;
    first_name: string | null;
    last_name: string | null;
    graduation_year: number | null;
    hometown: string | null;
    state: string | null;
    high_school_name: string | null;
    handicap: number | null;
    handicap_index: number | null;
    is_test?: boolean | null;
  };
  type M = {
    status: string | null;
    jersey_number: string | number | null;
    joined_at: string | null;
    availability: string | null;
    availability_updated_at: string | null;
    player: P | null;
  };
  const members = ((membersRes.data ?? []) as M[])
    // EAR-C54: a test account is on no list of the team, as on Calendar and Home.
    .filter((m): m is typeof m & { player: P } => m.player !== null && m.player.is_test !== true);
  const ids = members.map((m) => m.player.id);

  // Rounds, focus areas, goals, this coach's notes and CoachHelm's counts, in parallel.
  const [wide, focus, goals, notes, helm, availNotes, limitRead, invites] = await Promise.all([
    // Strokes gained follows the one estimate policy (stats-sg-mix.ts, S2), applied as the rounds load, so a player's figure is Stats'.
    ids.length
      ? loadSgRounds(supabase, ids, { surface: 'roster', since: lastTenFloor(now) /* the legs' last ten can start before the season */ })
      : Promise.resolve({ rounds: [], error: false, sgEarly: null, sgUnknown: false }),
    // Open focus areas are `active` or `in_progress`, as Fairway's roster counts them (wiring audit, 2026-10-17).
    countBy('golf_player_focus_areas', ids, (chunk) =>
      supabase.from('golf_player_focus_areas').select('player_id').in('player_id', chunk).in('status', ['active', 'in_progress']),
    ),
    countBy('golf_goals', ids, (chunk) => supabase.from('golf_goals').select('player_id').in('player_id', chunk).eq('state', 'active')),
    loadNotes(supabase, input.coachId, ids),
    loadHelm(supabase, input, ids),
    loadAvailabilityNotes(supabase, input.teamId),
    readRosterLimit(supabase, input.teamId, { withExemptions: true }),
    loadWaitingInvites(supabase, { teamId: input.teamId, playerIds: ids, now, tz }),
  ]);
  if (limitRead.error) chLogServer('roster', 'rosterLimit', 'roster limit read failed', 'teams');
  // The season turns in the team's zone (owner decision 9); strokes gained reads the last ten across it (QA-1).
  const seasonFrom = seasonStartDate(now, tz);
  const season = { ...wide, rounds: wide.rounds.filter((r) => r.round_date.slice(0, 10) >= seasonFrom) };
  const wideByPlayer = groupByPlayer(wide.rounds);
  const counted = roundsForFigures(season.rounds);
  const byPlayer = groupByPlayer(counted);
  // Averages, form and the floors read the cut rounds' eighteens; the round count reads the cut rounds of either length (DF-C-05); Recent
  // rounds lists every round the player posted (SHARED: Latest rounds lists every round).
  const everyRound = groupByPlayer(season.rounds);
  // Days since a round: Home's count, from the year's counted rounds (DF-C-04; `quietOf`).
  const lastCounted = new Map<string, string>();
  for (const r of roundsForFigures(wide.rounds)) {
    const d = r.round_date.slice(0, 10);
    if (!lastCounted.has(r.player_id) || d > lastCounted.get(r.player_id)!) lastCounted.set(r.player_id, d);
  }
  // The newest round of any kind: a practice round after the last scoring one is said beside the quiet days (roster-07).
  const lastPractice = new Map<string, string>();
  for (const r of wide.rounds) {
    const d = r.round_date.slice(0, 10);
    if (roundType(r.round_type) === 'practice' && d > (lastPractice.get(r.player_id) ?? '')) lastPractice.set(r.player_id, d);
  }
  const today = isoDay(now, tz);
  const quietFor = (m: (typeof members)[number]) => quietOf(lastCounted.get(m.player.id) ?? null, { seasonStart: seasonFrom, joined: m.joined_at }, today);
  const quietLine = season.error
    ? null
    : teamQuietLine(
        members
          .filter((m) => m.status !== 'inactive')
          .map((m) => {
            const quiet = quietFor(m);
            return { name: fullName(m.player), status: 'early' as const, quietDays: quiet.days, none: quiet.none, joined: quiet.joined, availability: parseAvailability(m.availability, redshirts.ids.has(m.player.id)) };
          }),
      );

  const players: ChRosterPlayer[] = members.map((m) => {
    const p = m.player;
    const mine = byPlayer.get(p.id) ?? [];
    const s = summarizePlayer(mine);
    // Newest first, either length: a nine-hole round yesterday is the latest round (DF-C-05), and says it is a nine.
    const latest = [...(everyRound.get(p.id) ?? [])].sort(newestFirst);
    const sg = playerStrokesGained(wideByPlayer.get(p.id) ?? []);
    const status = m.status === 'inactive' ? 'inactive' : 'active';
    const availability: ChAvailability = parseAvailability(m.availability, redshirts.ids.has(p.id));
    const practice = lastPractice.get(p.id) ?? null;
    // The team's line counts only players who can play, so only they leave their own note to it.
    const inTeamLine = quietLine != null && availability === 'available';
    const quiet = { ...quietFor(m), practiced: practice && practice > (lastCounted.get(p.id) ?? '') ? practice : null, inTeamLine };
    return {
      id: p.id,
      name: fullName(p),
      firstName: p.first_name?.trim() || fullName(p),
      lastName: p.last_name,
      classYear: classYearLabel(p.graduation_year, now, tz),
      gradYear: p.graduation_year,
      hometown: [p.hometown, p.state].filter(Boolean).join(', ') || null,
      highSchool: p.high_school_name,
      jersey: m.jersey_number != null && `${m.jersey_number}` !== '' ? `${m.jersey_number}` : null,
      handicap: displayHandicap(p),
      status,
      joined: m.joined_at
        ? new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(m.joined_at))
        : null,
      rounds: s.rounds,
      roundsAll: mine.length,
      avg: s.avg,
      sgPerRound: sg.total,
      sgLegs: sg.legs,
      sgWindow: sg.total == null ? null : sgWindowOf(wideByPlayer.get(p.id) ?? []),
      trend: s.trend,
      trendDates: s.trendDates,
      form: s.status,
      recent: latest.slice(0, 3).map((r) => ({
        id: r.id,
        course: r.course_name ?? 'Course not recorded',
        date: (r.holes_played ?? 18) === 9 ? `${shortDate(r.round_date)} \u00b7 9 holes` : shortDate(r.round_date),
        score: r.total_score as number,
        toPar: r.score_to_par,
        type: roundType(r.round_type),
      })),
      focusAreas: focus.error ? null : (focus.counts.get(p.id) ?? 0),
      goals: goals.error ? null : (goals.counts.get(p.id) ?? 0),
      coachNote: notes.notes.get(p.id) ?? null,
      attention: status === 'active' && !season.error ? attentionFor(s, now, availability, tz, quiet) : null,
      attentionIfAvailable: status === 'active' && !season.error ? attentionFor(s, now, 'available', tz, quiet) : null,
      ...(inTeamLine && status === 'active' && quiet.days >= QUIET_DAYS ? { quietInTeamLine: true as const } : {}),
      availability,
      availabilityUpdated: m.availability_updated_at,
      availabilityCoachNote: availNotes.notes.get(p.id) ?? null,
      rosterExempt: limitRead.exemptions[p.id]?.reason ?? null,
    };
  });

  const activeIds = new Set(players.filter((p) => p.status === 'active').map((p) => p.id));
  const teamAvg = season.error ? null : mean(counted.filter((r) => activeIds.has(r.player_id) && isFull18(r)).map((r) => r.total_score as number));

  const pendingRequests = (requestsRes.success ? (requestsRes.data ?? []) : []).filter((r) => r.status === 'pending');
  // A request's player carries only the typed `handicap`; the roster shows `handicap_index` first (displayHandicap), so a request
  // reads the same number it will show after approval. A failed read falls back to the typed value.
  const indexByPlayer = new Map<string, number | null>();
  if (pendingRequests.length) {
    const { data: hcp, error: hcpError } = await supabase.from('golf_players').select('id, handicap_index').in('id', pendingRequests.map((r) => r.player_id));
    if (hcpError) chLogServer('roster', 'requestHandicaps', hcpError, 'teams');
    for (const h of hcp ?? []) indexByPlayer.set(h.id, h.handicap_index);
  }
  const requests: ChJoinRequest[] = pendingRequests
    .map((r) => {
      const gradYear = r.player?.graduation_year ?? null;
      const classYear = classYearLabel(gradYear, now, tz);
      const requested = relativeAgo(r.created_at, now);
      return {
        id: r.id,
        name: r.player ? fullName(r.player) : 'A player',
        meta: [classYearLine(classYear, gradYear), `requested ${requested}`].filter(Boolean).join(' · '),
        classYear,
        gradYear,
        requested,
        handicap: r.player ? displayHandicap({ handicap_index: indexByPlayer.get(r.player_id) ?? null, handicap: r.player.handicap ?? null }) : null,
      };
    });

  return {
    teamId: input.teamId,
    teamName: teamRes.data?.name ?? 'Your team',
    // Computed from 1 August in the team's zone, never the stored free text (F-0002).
    season: currentSeasonLabel(now, tz),
    joinCode: teamRes.data?.join_code ?? null,
    teamError: !!teamRes.error,
    emailInvites: canEmailPlayerInvites(),
    invites,
    players,
    playersError: !!membersRes.error,
    notesError: notes.error,
    availabilityCoachNotes: availNotes.ready,
    redshirts: redshirts.ready,
    statsError: season.error,
    ...(wide.sgUnknown ? { sgBasisUnknown: true as const } : {}),
    teamAvg,
    quietLine,
    requests,
    requestsError: !requestsRes.success,
    helm,
    clock: { tz, day: isoDay(now, tz) },
    renderedAt: now.toISOString(),
    sgVs: sgBaseline(teamTour(teamRes.data)).vs,
    sgTour: teamTour(teamRes.data),
    rosterLimit: { limit: limitRead.limit, from: limitRead.from, missing: limitRead.missing, error: limitRead.error },
  };
}

/**
 * CoachHelm's counts for the roster: the coach's gate, then one visible-rows read for every member (the Board's own read, which
 * records nothing as shown), the team's Tour and each player's newest round, counted per player by `countReads`. The ids are this
 * coach's own team membership rows, read through the session's client (RLS as for the Board). Never throws.
 */
async function loadHelm(supabase: Supabase, input: { teamId: string; coachId: string }, ids: string[]): Promise<ChRosterHelm> {
  try {
    const gate = await loadCoachHelmGate(input.coachId, input.teamId);
    if (gate.status === 'failed') return { status: 'failed' };
    if (gate.status === 'off') return { status: 'off' };
    if (ids.length === 0) return { status: 'on', byPlayer: {} };
    const [visible, tour] = await Promise.all([loadVisible(supabase, ids), coachTour(supabase, input.teamId)]);
    // A missing Tour reads cohort comparisons as findings, so the counts would be wrong: fail rather than count (as the Board does).
    if (visible.error || tour.error) return { status: 'failed' };
    const members = new Set(ids);
    const rows = visible.rows.filter((r) => members.has(r.player_id));
    const newest = await newestRounds(supabase, ids, earliestStaleFloor(rows));
    if (newest.error) return { status: 'failed' };
    const byPlayer: Record<string, ChReadCount> = {};
    for (const id of ids) {
      const count = countReads(
        rows.filter((r) => r.player_id === id),
        tour.baseline,
        newest.days.get(id) ?? null,
      );
      if (count.costing + count.working > 0) byPlayer[id] = count;
    }
    return { status: 'on', byPlayer };
  } catch (err) {
    chLogServer('roster', 'coachhelm', err, 'coachhelm');
    return { status: 'failed' };
  }
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function countBy(
  table: string,
  ids: string[],
  query: (chunk: string[]) => PromiseLike<{ data: Array<{ player_id: string }> | null; error: unknown }>,
): Promise<{ counts: Map<string, number>; error: boolean }> {
  const counts = new Map<string, number>();
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await query(chunk);
    if (error) {
      chLogServer('roster', table, error);
      return { counts, error: true };
    }
    for (const row of data ?? []) counts.set(row.player_id, (counts.get(row.player_id) ?? 0) + 1);
  }
  return { counts, error: false };
}

/**
 * The coach-only reasons beside Injured or Away. The table comes with a held migration, so "not there" is the expected answer
 * until it is applied: `ready` is false, nothing is logged, and the note field is not drawn. Any other failure is logged and
 * also leaves the field off.
 */
async function loadAvailabilityNotes(supabase: Supabase, teamId: string): Promise<{ notes: Map<string, string>; ready: boolean }> {
  const out = new Map<string, string>();
  const { data, error } = await fromUntyped(supabase, 'golf_player_availability_coach_notes').select('player_id, note').eq('team_id', teamId);
  if (error) {
    if (!NOTE_TABLE_MISSING_CODES.has(String(error.code))) chLogServer('roster', 'availabilityCoachNotes', error);
    return { notes: out, ready: false };
  }
  for (const r of (data ?? []) as Array<{ player_id: string; note: string | null }>) if (r.note) out.set(r.player_id, r.note);
  return { notes: out, ready: true };
}

async function loadNotes(supabase: Supabase, coachId: string, ids: string[]): Promise<{ notes: Map<string, string>; error: boolean }> {
  const out = new Map<string, string>();
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await supabase
      .from('golf_coach_player_intent')
      .select('player_id, notes')
      .eq('coach_id', coachId)
      .in('player_id', chunk);
    if (error) {
      chLogServer('roster', 'coachNotes', error);
      return { notes: out, error: true };
    }
    for (const r of data ?? []) if (r.notes) out.set(r.player_id, r.notes);
  }
  return { notes: out, error: false };
}
