import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { isTourSchemaMissing } from '@/lib/golf/tournament-refusals';
import { tourTable } from '@/lib/golf/tournaments/db';
import { suggestTourEvent } from '@/lib/golf/tournaments/suggest-event';
import type { TourLinkCandidateRow } from '@/lib/golf/tournaments-tables';
import { chLogServer } from '../lib/track-server';
import { fullName, loadTeamZone, seasonStartDate } from './season';
import { loadSeasonBoards } from './qualifiers';
import { FORMER_MEMBER } from '../lib/person-fallback';
import { buildSeason, type ChQualifierRow, type ChTourLinkRow } from './team-events';
import { type ChEventSuggestion, teamSeasonFrom, toTeamRounds, type ChTeamRoundRow, type ChTeamRounds } from './team-rounds-shape';
import { readUnsentRows, toUnsentRounds } from './unsent-rounds';
import { readWaitingCorrections, toWaitingCorrections } from './waiting-corrections';

export type * from './team-rounds-shape';

/**
 * Team rounds (Clubhouse P011; the coach's side of the Rounds page): every completed round the active players on the
 * coach's team have posted, and (RND-C37) the ones players who left posted for this team, newest first, in one server read. The Fairway page lists the same rounds
 * (`/dashboard/rounds`, coach); Clubhouse had aliased it to Team stats until now.
 *
 * Every posted round is listed, the same as the player's own library. Only countable 18-hole rounds since 1 August set the
 * season figures (`teamSeasonFrom`), so the numbers agree with Rounds, Home and Stats; a round that doesn't count still
 * shows, marked as not counted. A failed read is flagged, never shown as an empty team (`rounds.error`, `rosterError`).
 */

const LIST_COLUMNS =
  'id, player_id, course_name, tees_played, round_date, round_type, total_score, score_to_par, front_nine, back_nine, holes_played, total_putts, total_gir, total_gir_possible, total_fairways_hit, total_fairways, qualifier_id, qualifier_round_number, created_at';

/**
 * The tournament each season round belongs to (golf_tournament_player_rounds, one row a linked round), with its round and tournament.
 * `tiebreak` is the tournament's own tie rule. The embedded read is typed loosely: the held-table client doesn't know the joins.
 */
const TOUR_LINK_COLUMNS =
  'round_id, player_id, status, wd_after_hole, entered_total, tround:golf_tournament_rounds(round_number, tournament_id, t:golf_tournaments(id, name, start_date, end_date, rounds_count, event_kind, tiebreak))';
const QUALIFIER_COLUMNS = 'id, name, status, start_date, end_date, num_rounds, course_name, selection_state, selection_slots_total, selection_slots_coach_pick';

/** The longest roster sent as a "not these players" list. */
const FORMER_FILTER_MAX = 200;

const log = (what: string, err: unknown) => chLogServer('rounds.team', what, err, 'teams');

export async function loadTeamRounds(input: {
  teamId: string;
  /** Players to leave out of everything read here: CoachHelm's Ask passes those who said no to its AI. A page passes none. */
  excludePlayerIds?: readonly string[];
  /**
   * Read the rounds players who left posted for this team too, marked `former` (RND-C37). The page asks for them; Ask does not, as a
   * player who left can no longer be asked about CoachHelm's AI.
   */
  formerPlayers?: boolean;
  /** Look for unlinked tournament rounds that were one event (RND-C36). Only the page can act on the answer. */
  suggestEvent?: boolean;
}): Promise<ChTeamRounds> {
  const supabase = await createClient();
  const now = new Date();
  const [teamRes, membersRes, tz] = await Promise.all([
    supabase.from('golf_teams').select('name').eq('id', input.teamId).maybeSingle(),
    supabase.from('golf_team_members').select('player:golf_players(id, first_name, last_name, graduation_year)').eq('team_id', input.teamId).eq('status', 'active'),
    loadTeamZone(supabase, input.teamId, 'rounds.team'),
  ]);
  // The season turns on 1 August in the team's zone (owner decision 9), as the player's Rounds page does.
  const seasonStart = seasonStartDate(now, tz);
  if (teamRes.error) log('team', teamRes.error);
  if (membersRes.error) log('members', membersRes.error);

  type P = { id: string; first_name: string | null; last_name: string | null; graduation_year: number | null };
  const roster = ((membersRes.data ?? []) as Array<{ player: P | null }>)
    .map((m) => m.player)
    .filter((p): p is P => !!p && !input.excludePlayerIds?.includes(p.id))
    .map((p) => ({ id: p.id, name: fullName(p), graduationYear: p.graduation_year ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const names = new Map(roster.map((p) => [p.id, p.name]));

  const onRoster = new Set(roster.map((p) => p.id));
  const unsentRead = readUnsentRows(supabase, { teamId: input.teamId, now, since: seasonStart });
  const correctionsRead = readWaitingCorrections(supabase, input.teamId);
  const suggestionRead = input.suggestEvent ? readSuggestion(supabase, input.teamId, seasonStart, names) : null;
  // The qualifiers and their boards need only the team and the season: read beside the rounds.
  const qualifiersRead = readQualifiers(supabase, input.teamId, seasonStart, now, tz);
  qualifiersRead.catch(() => {});

  const rows: ChTeamRoundRow[] = [];
  let failed = false;
  // Who left but has rounds in the history: listed on the boards those rounds are part of (RND-C37).
  let left: Array<{ id: string; name: string }> = [];
  // Chunked and paged: a team's history is past PostgREST's 1,000-row cap in a few seasons, and a long id list overruns the URL.
  for (const ids of chunkIds(roster.map((p) => p.id))) {
    const res = await fetchAllRowsResult<ChTeamRoundRow>(
      (from, to) =>
        supabase
          .from('golf_rounds')
          .select(LIST_COLUMNS)
          .in('player_id', ids)
          .eq('is_test', false)
          .eq('status', 'completed')
          .order('round_date', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      undefined,
      { table: 'golf_rounds', action: 'clubhouse.rounds.team', feature: 'coach_dashboard', sport: 'golf' },
    );
    if (res.error) {
      log('list', res.error);
      failed = true;
      break;
    }
    rows.push(...(res.data ?? []));
  }
  // The history also keeps what players who left posted for this team. Without the roster nobody can be told apart, so none is read.
  if (input.formerPlayers && !failed && !membersRes.error) {
    const res = await fetchAllRowsResult<ChTeamRoundRow>(
      (from, to) => {
        let q = supabase.from('golf_rounds').select(LIST_COLUMNS).eq('team_id', input.teamId).eq('is_test', false).eq('status', 'completed');
        // One id list only, for the URL's length; a longer roster is dropped below.
        if (roster.length && roster.length <= FORMER_FILTER_MAX) q = q.not('player_id', 'in', `(${roster.map((p) => p.id).join(',')})`);
        return q.order('round_date', { ascending: false }).order('id', { ascending: false }).range(from, to);
      },
      undefined,
      { table: 'golf_rounds', action: 'clubhouse.rounds.team.former', feature: 'coach_dashboard', sport: 'golf' },
    );
    if (res.error) {
      log('former', res.error);
      failed = true;
    } else {
      const theirs = (res.data ?? []).filter((r) => !onRoster.has(r.player_id) && !input.excludePlayerIds?.includes(r.player_id));
      rows.push(...theirs);
      left = [...new Set(theirs.map((r) => r.player_id))].map((id) => ({ id, name: FORMER_MEMBER }));
    }
  }

  const { list, unscored } = failed ? { list: [], unscored: 0 } : toTeamRounds(rows, names);

  // The events: this season's rounds and the tournaments and qualifiers they belong to. A failed events read leaves every round
  // in the list with no event and flags `eventsError`; the page then points to All, where every round is still listed.
  let eventsError = false;
  let events: ChTeamRounds['events'] = [];
  let linked = list;
  let eventNames = new Map<string, string>();
  if (!failed) {
    // Every season round id, scored or not: a WD or DQ card with no score is a row of its own on the board.
    const ids = rows.filter((r) => r.round_date.slice(0, 10) >= seasonStart).map((r) => r.id);
    const [tourRes, statusRes, qualRes] = await Promise.all([
      readTourLinks(supabase, ids),
      readStatusLinks(supabase, [...new Set([...onRoster, ...rows.map((r) => r.player_id)])]),
      qualifiersRead,
    ]);
    if (tourRes.error || statusRes.error || qualRes.error) {
      eventsError = true;
      log('events', tourRes.error ?? statusRes.error ?? qualRes.error);
    } else {
      eventNames = new Map(qualRes.data.flatMap((q) => (q.name?.trim() ? [[q.id, q.name.trim()] as const] : [])));
      const season = buildSeason({ rounds: list, tourLinks: mergeLinks(tourRes.data, statusRes.data), qualifiers: qualRes.data, seasonStart, players: [...roster, ...left] });
      events = season.events;
      linked = list.map((r) => ({ ...r, event: season.roundEvents.get(r.id) ?? null }));
    }
  }

  const [unsentRes, correctionsRes] = await Promise.all([unsentRead, correctionsRead]);
  if (unsentRes.error) log('unsent', unsentRes.error);
  if (correctionsRes.error) log('corrections', correctionsRes.error);

  return {
    teamName: teamRes.error ? null : (teamRes.data?.name ?? null),
    seasonStart,
    rounds: { list: linked, error: failed, ...(unscored > 0 ? { unscored } : {}) },
    rosterError: !!membersRes.error,
    players: roster,
    season: teamSeasonFrom(list, seasonStart),
    events,
    eventsError,
    unsent: unsentRes.error ? null : toUnsentRounds(unsentRes.data, { now, names, events: eventNames, posted: rows }),
    // Without the rounds there is no player or date to name one by; the list's own failure is said above it.
    corrections: correctionsRes.error ? null : toWaitingCorrections(correctionsRes.data, linked),
    ...(suggestionRead ? { suggestion: await suggestionRead } : {}),
  };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Tournament links for these round ids. A tournament schema that isn't there is no tournaments, not a failure. */
async function readTourLinks(supabase: Supabase, ids: readonly string[]): Promise<{ data: ChTourLinkRow[]; error: unknown }> {
  const data: ChTourLinkRow[] = [];
  for (const chunk of chunkIds(ids)) {
    const res = await tourTable(supabase, 'golf_tournament_player_rounds').select(TOUR_LINK_COLUMNS).in('round_id', chunk);
    if (res.error) return isTourSchemaMissing(res.error) ? { data: [], error: null } : { data: [], error: res.error };
    data.push(...((res.data ?? []) as unknown as ChTourLinkRow[]));
  }
  return { data, error: null };
}

/**
 * Every WD and DQ link for these players, whatever round it points at. A coach-entered withdrawal has no `round_id` (or points at a
 * round that never completed), so the read by completed round ids above cannot see it; the board needs it to show the row.
 */
async function readStatusLinks(supabase: Supabase, playerIds: readonly string[]): Promise<{ data: ChTourLinkRow[]; error: unknown }> {
  const data: ChTourLinkRow[] = [];
  for (const chunk of chunkIds(playerIds)) {
    const res = await tourTable(supabase, 'golf_tournament_player_rounds').select(TOUR_LINK_COLUMNS).in('player_id', chunk).in('status', ['wd', 'dq', 'dq_pending']);
    if (res.error) return isTourSchemaMissing(res.error) ? { data: [], error: null } : { data: [], error: res.error };
    data.push(...((res.data ?? []) as unknown as ChTourLinkRow[]));
  }
  return { data, error: null };
}

/** The event the coach is asked about: rounds of players on the roster now (one who left can't be entered). A failed read asks nothing. */
async function readSuggestion(supabase: Supabase, teamId: string, seasonStart: string, names: ReadonlyMap<string, string>): Promise<ChEventSuggestion | null> {
  const [rounds, tournaments] = await Promise.all([
    supabase.rpc('golf_tournament_link_candidates' as never, { p_team_id: teamId } as never),
    tourTable(supabase, 'golf_tournaments').select('start_date, end_date').eq('team_id', teamId).gte('end_date', seasonStart),
  ]);
  const error = rounds.error ?? tournaments.error;
  if (error) {
    if (!isTourSchemaMissing(error)) log('suggestion', error);
    return null;
  }
  const candidates = ((rounds.data ?? []) as TourLinkCandidateRow[]).filter((r) => names.has(r.player_id));
  const found = suggestTourEvent(candidates, { since: seasonStart, tournaments: (tournaments.data ?? []) as Array<{ start_date: string; end_date: string }> });
  return found && { ...found, players: found.playerIds.map((id) => names.get(id)!) };
}

/** The two reads can return the same link (a WD on a completed round): keep one of each. */
function mergeLinks(a: ChTourLinkRow[], b: ChTourLinkRow[]): ChTourLinkRow[] {
  const seen = new Set<string>();
  return [...a, ...b].filter((l) => {
    const key = JSON.stringify(l);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The team's qualifiers in the season (ended on or after `seasonStart`, or with no end and started on or after it), each with its page's board. */
async function readQualifiers(supabase: Supabase, teamId: string, seasonStart: string, now: Date, tz: string): Promise<{ data: ChQualifierRow[]; error: unknown }> {
  const res = await supabase
    .from('golf_qualifiers')
    .select(QUALIFIER_COLUMNS)
    .eq('team_id', teamId)
    .or(`end_date.gte.${seasonStart},and(end_date.is.null,start_date.gte.${seasonStart})`);
  if (res.error) return { data: [], error: res.error };
  const rows = res.data ?? [];
  const { boards, error } = await loadSeasonBoards({ teamId, qualifiers: rows, now, tz });
  return error ? { data: [], error: new Error('qualifier boards') } : { data: rows.map((q) => ({ ...q, board: boards.get(q.id) ?? null })), error: null };
}
