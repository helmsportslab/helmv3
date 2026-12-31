import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { frontierIndex, normalizeStartHole } from '@/lib/golf/round-session/play-order';
import { chLogServer } from '../lib/track-server';
import { homeClock } from './home';
import { seasonStartDate } from './season';
import { loadCourseNames, NO_COURSE_NAMES } from '@/lib/golf/course-same-names';
import { libraryUnderSameCourse } from './same-course';
import { courseName, pickOpenRound, roundType, seasonFrom, teeColorFor, teeLabel, toLibraryRound, type ChLibraryRound, type ChRoundListRow, type ChRoundsLibrary, type ChUnfinishedRound } from './rounds-shape';
import { isoDay } from '../lib/dates';

export type * from './rounds-shape';

/**
 * Rounds library (Clubhouse P011; design/handoff/Player - Rounds.html,
 * rounds-flow.jsx `Library`). One server read for the player's own rounds.
 *
 * Every completed round is listed. Only countable rounds (isScoreCountable:
 * every hole scored, or an 18-hole total posted without its holes, Q-123)
 * that are full 18-hole rounds set the season figures and the ribbon, the
 * same rule Home and Stats use, so the numbers agree across screens. A round
 * that doesn't count still shows, marked as not counted.
 *
 * `rounds.error`: the list didn't load, and the page says so; it is never
 * shown as "no rounds". `unfinished.error`: the in-progress read failed, and
 * only that card says so. A card whose holes read failed says the scores
 * didn't load (`holesError`), and one that is finished while the posted rounds
 * didn't load is not offered Submit (`submitUnchecked`): the card never claims
 * what it could not read.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

const LIST_COLUMNS =
  'id, course_name, tees_played, round_date, round_type, total_score, score_to_par, front_nine, back_nine, holes_played, total_putts, total_gir, total_gir_possible, total_fairways_hit, total_fairways, course_id, course_library:golf_courses(name)';

// `start_hole` is the shotgun start each autosave keeps in draft_data (lib/golf/round-session/play-order.ts), not a column.
const UNFINISHED_COLUMNS = 'id, course_name, tees_played, round_date, round_type, holes_played, current_hole, updated_at, start_hole:draft_data->startHole';

const log = (what: string, err: unknown) => chLogServer('rounds', what, err);

/** The posted rounds a finished card is checked against, so the same course and day is never posted twice. */
type PostedRounds = { list: Array<Pick<ChLibraryRound, 'course' | 'date'>>; error: boolean };

/**
 * The in-progress cards. `postedOn` answers the posted rounds of the finished cards' days: it is needed only to mark a finished card
 * as not to be submitted twice, so it is asked once the cards' own reads are in, and only when a card is finished.
 */
async function loadUnfinished(supabase: Supabase, playerId: string, postedOn: (dates: string[]) => Promise<PostedRounds>): Promise<{ list: ChUnfinishedRound[]; error: boolean }> {
  const res = await supabase
    .from('golf_rounds')
    .select(UNFINISHED_COLUMNS)
    .eq('player_id', playerId)
    .eq('is_test', false)
    .eq('status', 'in_progress')
    .order('updated_at', { ascending: false })
    .limit(20);
  if (res.error) {
    log('unfinished', res.error);
    return { list: [], error: true };
  }
  const rows = res.data ?? [];
  if (!rows.length) return { list: [], error: false };

  // Durable per-hole scores, the source continue-round reads (not draft_data, which each autosave replaces).
  const holes = await fetchAllRowsResult<{ round_id: string; hole_number: number; par: number | null; score: number | null }>(
    (from, to) =>
      supabase
        .from('golf_holes')
        .select('round_id, hole_number, par, score')
        .in(
          'round_id',
          rows.map((r) => r.id),
        )
        .order('id', { ascending: true })
        .range(from, to),
    undefined,
    { table: 'golf_holes', action: 'clubhouse.rounds', feature: 'round_tracking', sport: 'golf' },
  );
  // The card still shows the round, but it says the scores didn't load (`holesError`): an unread strip is not "no holes played".
  if (holes.error) log('unfinished-holes', holes.error);
  const byRound = new Map<string, Array<{ n: number; score: number; par: number | null }>>();
  for (const h of holes.data ?? []) {
    if (h.score == null) continue;
    const xs = byRound.get(h.round_id) ?? [];
    xs.push({ n: h.hole_number, score: h.score, par: h.par });
    byRound.set(h.round_id, xs);
  }
  // Never nudge a player to submit a second finished round onto a course and day that already has one (legacy R8). With the posted
  // rounds unread nothing can be ruled out, so a finished card is not offered Submit (`submitUnchecked`), rather than assumed new.
  const every = (r: (typeof rows)[number]) => !holes.error && (r.holes_played ?? 18) > 0 && (byRound.get(r.id)?.length ?? 0) >= (r.holes_played ?? 18);
  const days = [...new Set(rows.filter(every).map((r) => r.round_date.slice(0, 10)))];
  const posted: PostedRounds = days.length ? await postedOn(days) : { list: [], error: false };
  const taken = new Set(posted.list.map((r) => `${r.course}|${r.date}`));

  return {
    error: false,
    list: rows.map((r) => {
      const total = r.holes_played ?? 18;
      const played = (byRound.get(r.id) ?? []).sort((a, b) => a.n - b.n);
      const withPar = played.filter((h): h is { n: number; score: number; par: number } => h.par != null);
      const scored = new Set(played.map((h) => h.n));
      // The next hole to play, in play order: a round started on hole 6 continues at hole 1 once 6 to 18 are in.
      const at = frontierIndex(total, normalizeStartHole(r.start_hole, total), (i) => scored.has(i + 1));
      const next: number | null = at >= 0 ? at + 1 : null;
      const course = courseName(r.course_name);
      const date = r.round_date.slice(0, 10);
      const finished = every(r);
      return {
        id: r.id,
        course,
        tee: teeLabel(r.tees_played),
        teeColor: teeColorFor(r.tees_played),
        type: roundType(r.round_type),
        holes: total,
        date,
        played,
        toParThru: withPar.length ? withPar.reduce((a, h) => a + h.score - h.par, 0) : null,
        nextHole: holes.error ? (r.current_hole ?? null) : next,
        readyToSubmit: finished && !posted.error && !taken.has(`${course}|${date}`),
        holesError: !!holes.error,
        submitUnchecked: finished && posted.error,
        sameDayPosted: finished && !posted.error && taken.has(`${course}|${date}`),
      };
    }),
  };
}

/**
 * The one round Home keeps up, or null; `error`: the open rounds didn't load, which is never "no round". `held`: the finished
 * rounds that must not be offered Post, since that course and day already has a posted round or the posted ones didn't load.
 */
export async function loadOpenRound(supabase: Supabase, playerId: string): Promise<{ round: ChUnfinishedRound | null; held: string[]; error: boolean }> {
  const open = await loadUnfinished(supabase, playerId, async (dates) => {
    const res = await supabase.from('golf_rounds').select('course_name, round_date').eq('player_id', playerId).eq('is_test', false).eq('status', 'completed').not('total_score', 'is', null).in('round_date', dates).limit(100);
    if (res.error) log('open-posted', res.error);
    return { list: (res.data ?? []).map((r) => ({ course: courseName(r.course_name), date: r.round_date.slice(0, 10) })), error: !!res.error };
  });
  const round = pickOpenRound(open.list);
  // A finished round that couldn't be checked against the posted ones is a failed read, not "no round".
  const held = open.list.filter((r) => !r.holesError && r.played.length >= r.holes && !r.readyToSubmit).map((r) => r.id);
  return { round, held, error: open.error || (!round && open.list.some((r) => r.submitUnchecked)) };
}

/**
 * One stage of reads, not four in a row (perf, 2026-10-01): the team's clock, the completed rounds and the in-progress cards
 * (with their holes) depend on nothing from each other, so they start together and the page waits for the slowest. The completed
 * list reaches the cards only at the end, for the "already submitted" mark. The team is the clock's alone (the time zone that
 * decides "today"), so the route may hand it over still on its way: the rounds are read while it resolves.
 */
export async function loadRoundsLibrary(input: { playerId: string; teamId: string | null | Promise<string | null> }): Promise<ChRoundsLibrary> {
  const supabase = await createClient();
  const now = new Date();

  const namesRead = Promise.resolve(input.teamId).then((teamId) => (teamId ? loadCourseNames(supabase, teamId, (err) => log('course-names', err)) : NO_COURSE_NAMES));
  const completed = (async () => {
    const listRes = await fetchAllRowsResult<ChRoundListRow>(
      (from, to) =>
        supabase
          .from('golf_rounds')
          .select(LIST_COLUMNS)
          .eq('player_id', input.playerId)
          .eq('is_test', false)
          .eq('status', 'completed')
          .order('round_date', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to),
      undefined,
      { table: 'golf_rounds', action: 'clubhouse.rounds', feature: 'round_tracking', sport: 'golf' },
    );
    if (listRes.error) log('list', listRes.error);
    const rows = listRes.error ? [] : (listRes.data ?? []);
    // Two spellings of one course group as one; each row still reads as it was logged (RND-C23).
    const list = libraryUnderSameCourse(rows.map(toLibraryRound).filter((r): r is ChLibraryRound => r != null), (await namesRead).lines);
    // A completed round with no score at all can't be drawn as a row. It never counted (no total is never countable), but it is
    // said, not hidden.
    const unscored = rows.length - list.length;
    return { list, error: !!listRes.error, ...(unscored > 0 ? { unscored } : {}) };
  })();
  const clockOf = async () => {
    const teamId = await input.teamId;
    return teamId ? homeClock(supabase, teamId, now) : null;
  };
  const [clock, rounds, unfinished] = await Promise.all([
    clockOf(),
    completed,
    // The completed list is read beside the cards, not after them.
    loadUnfinished(supabase, input.playerId, () => completed),
  ]);
  const todayIso = isoDay(now, clock?.tz ?? 'America/New_York');

  return {
    todayIso,
    rounds,
    season: seasonFrom(rounds.list, seasonStartDate(now, clock?.tz)),
    unfinished,
  };
}
