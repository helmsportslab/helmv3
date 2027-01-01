import 'server-only';
import { byLastName } from '../lib/name-order';
import { createClient } from '@/lib/supabase/server';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { profilesById, readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { readQualifierBoardRounds } from '@/lib/golf/teammate-round-reads';
import { readQualifierSelectionReasons } from '@/lib/golf/qualifier-selection-reasons';
import { loadQualifyingWorkspace, placesAtClose } from '@/lib/coachhelm/v3/qualifying/loader';
import { NEW_QUALIFIER_RULES, readQualifierRules, readQualifierRulesMany, STORED_DEFAULT_RULES, type QualifierRules } from '@/lib/golf/qualifier-rules';
import { exemptAtClose, readQualifierExemptions, type QualifierExemption } from '@/lib/golf/qualifier-exemptions';
import {
  applyScoreCorrections,
  entryOutOf,
  readCorrectionRecords,
  readEntrantNames,
  readEntryReasons,
  readScoreCorrections,
  stillMember,
  type CorrectionRecord,
  type EntryOut,
} from '@/lib/golf/qualifier-adjustments';
import { tiePlaceReason } from '@/lib/coachhelm/v3/qualifying/tie-reason';
import type { QualifyingWorkspace } from '@/lib/coachhelm/v3/qualifying/types';
import { chLogServer } from '../lib/track-server';
import { loadQualifierForms } from './qualifier-form';
import { classYearLabel, currentSeasonLabel, fullName, loadTeamZone } from './season';
import {
  buildBoard,
  countsOnBoard,
  endDayFor,
  nextRoundNumber,
  parseSelectionState,
  parseStatus,
  roundOfRow,
  roundPars,
  adjustRoundPars,
  findViewer,
  movesAtClose,
  courseFact,
  otherCourseRounds,
  type ChQBoard,
  type ChQClosingMoves,
  type ChQOtherCourse,
  type ChQEntrant,
  type ChQForm,
  type ChQFormValues,
  type ChQHole,
  type ChQRound,
  type ChQRoundPar,
  type ChQRoundRow,
  type ChQRuleField,
  type ChQSelection,
  type ChQSelectionState,
  type ChQStatus,
} from '../screens/qualifiers/model';
import { briefOf, type ChQBrief } from '../screens/qualifiers/brief';

/**
 * Qualifiers (Clubhouse), coach and player. Server-read in one pass, final on
 * first paint, every section with its own failure flag. Reads go through the
 * RLS-scoped client, so a player sees only their team's qualifiers and, per
 * RLS, selections only once the coach has confirmed the squad. What players
 * don't see on top of RLS (D-30, D-33) is dropped here, before it reaches the
 * browser: teammates' scorecards and the coach's pick reasoning.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Role = 'coach' | 'player';

const Q_COLUMNS =
  'id, name, description, status, start_date, end_date, entry_deadline, course_name, rules, num_rounds, selection_slots_total, selection_slots_coach_pick, selection_state, is_test';

interface QRow {
  id: string;
  name: string;
  description: string | null;
  status: string | null;
  start_date: string;
  end_date: string | null;
  entry_deadline: string | null;
  course_name: string | null;
  rules: string | null;
  num_rounds: number;
  selection_slots_total: number;
  selection_slots_coach_pick: number;
  selection_state: string;
  is_test: boolean;
}
type PlayerCols = { id: string; first_name: string | null; last_name: string | null; graduation_year: number | null };
/** `out`: withdrew, disqualified or left the team (Q10, Q11); `inactive`: on the team, off the active roster, named by the staff read. */
type EntryRow = { qualifier_id: string; player_id: string; status?: string | null; player: PlayerCols | null; out?: EntryOut; inactive?: boolean };
/** A planned round's course, as the coach set it. */
type PlannedCourse = { round_number: number; course_id?: string | null; course_name: string | null };

type RoundRow = ChQRoundRow & { qualifier_id: string | null; created_at?: string | null };

export interface ChQListItem {
  id: string;
  name: string;
  description: string | null;
  status: ChQStatus;
  startDate: string;
  endDate: string | null;
  course: string | null;
  numRounds: number;
  squad: number;
  picks: number;
  entrants: number;
  submitted: number;
  /** Q4: the rounds the field still owes (best N when it counts); null when the standings didn't load. */
  owed?: number | null;
  /** The hero's leaders: the places on score plus the first one out. `isYou`: the signed-in player's own row. */
  leaders: Array<{ playerId: string; name: string; position: string; played: number; toPar: number | null; move: number | null; isYou?: boolean }>;
  topScore: number;
  /**
   * A player's own standing; null for a coach. `next`: the round they play next in a live qualifier (its number and course), else
   * null. `squad`: once the coach has confirmed the squad, whether they are on it; null before that or when their selection
   * didn't load (RLS shows a player the selections only once confirmed), so the line is the plain standing, never a guess.
   */
  mine: {
    entered: boolean;
    position: string | null;
    toPar: number | null;
    played: number;
    next?: { round: number; course: string | null } | null;
    squad?: boolean | null;
    /** Withdrawn, disqualified or off the team: no place, and no next round. */
    out?: EntryOut;
  } | null;
  /** The line, what is still to come, the low round, the result and the squad (brief.ts). Left out when the standings didn't load. */
  brief?: ChQBrief | null;
}

export interface ChQList {
  role: Role;
  items: ChQListItem[];
  /** The qualifiers didn't load: shown as a notice, never as "no qualifiers". */
  listError: boolean;
  /** Entries or rounds didn't load: counts and leaders are missing, not zero. */
  standingsError: boolean;
  /**
   * The entries didn't load: who is entered is unknown. Left out of a fixture, it is false.
   */
  entriesError?: boolean;
  /**
   * The day an end date is held against (`endDayFor`, P009-D3): a qualifier still live after its last day reads "Ended".
   * Stamped by the loader; left out (a fixture, a test), nothing is reconciled.
   */
  today?: string;
  /** Q15: the tie rules didn't load, so the list ranked on the default rule; the detail may order a tie differently. */
  rulesError?: boolean;
  /** The signed-in player, so a drawing can ring their own mark; left out for a coach. */
  viewerId?: string;
  /**
   * The squad and the season a player's list head opens with ("Varsity · 2026–27", as the Tournaments head): read for a player
   * only. Left out (a coach, a fixture) or null (the team's name didn't load), the head names the page instead.
   */
  teamLabel?: string | null;
}

export interface ChQRoundCourse {
  number: number;
  course: string | null;
  teeName: string | null;
  par: number | null;
}

/**
 * What a qualifier's page needs to draw its context, its standings, its facts and its squad. This is read and sent first; the courses
 * and the scorecards (`ChQDetailSecondary`) follow it down the stream (owner rule 6).
 */
export interface ChQDetailCore {
  role: Role;
  viewerPlayerId: string | null;
  id: string;
  name: string;
  description: string | null;
  status: ChQStatus;
  selectionState: ChQSelectionState;
  startDate: string;
  endDate: string | null;
  deadline: string | null;
  course: string | null;
  rules: string | null;
  numRounds: number;
  squad: number;
  picks: number;
  entrants: number;
  /** Null when the entries or the rounds didn't load: the field is never shown without its scores. */
  board: ChQBoard | null;
  entriesError: boolean;
  roundsError: boolean;
  /** The confirmed squad, or null when not confirmed or not readable (its names come from the entries, so a failed entries read is "not readable" too). */
  selections: Array<ChQSelection & { name: string }> | null;
  selectionsError: boolean;
  /** Coach only: the pick notes didn't load. The squad still shows; the notes are missing, never "no notes". Left out of a fixture, it is false. */
  reasonsError?: boolean;
  /** As `ChQList.today`: the day the end date is held against; left out, nothing is reconciled. */
  today?: string;
  /** Q9, coach only: rounds posted since the squad was confirmed (they move the board, never the squad). Left out, none. */
  lateRounds?: number;
  /** Coach only, while the standings are open: whose place on score changes if the qualifier closes now. */
  closingMoves?: ChQClosingMoves;
  /** Coach only: the round numbers with a card from another course than the one they are set for. Left out, none (or not known). */
  otherCourses?: ChQOtherCourse[];
  /** Q15: the tie rule didn't load, so the board ranks on the default rule. Left out, it loaded. */
  rulesError?: boolean;
}

/**
 * The part of the page that streams in after the standings: the course of each round with its tee and par, and the hole-by-hole cards of
 * the rounds this viewer may open. Each has its own failure flag, so one that did not load is that section's notice, never an empty.
 */
export interface ChQDetailSecondary {
  /** Scorecards by round id, for the rounds this viewer may open. */
  holes: Record<string, ChQHole[]>;
  holesError: boolean;
  roundCourses: ChQRoundCourse[];
  par: number | null;
  coursesError: boolean;
}

/** The whole page's data once both parts are in (a fixture, a test, the preview). */
export type ChQDetail = ChQDetailCore & ChQDetailSecondary;

/** What the loader returns: the core now, and the rest as a promise that never rejects (a read that fails is a flag in it). */
export type ChQDetailLoad = ChQDetailCore & { secondary: Promise<ChQDetailSecondary> };

export interface ChQFormPlayer {
  id: string;
  name: string;
  classYear: string | null;
  /** Why the player can't be taken out: a round in this qualifier (any status), or a selection row. Matches setQualifierEntrants. */
  locked: false | 'round' | 'squad';
  /** Entered but no longer on the active roster. */
  inactive: boolean;
}

export interface ChQFormRoundCourse {
  number: number;
  courseId: string | null;
  courseName: string | null;
  teeId: string | null;
  teeName: string | null;
  par: number | null;
}

export interface ChQFormData {
  mode: 'create' | 'edit';
  id: string | null;
  name: string | null;
  initial: ChQFormValues;
  roundCourses: ChQFormRoundCourse[];
  players: ChQFormPlayer[];
  /** The roster (or, editing, the entrants) didn't load: players can't be chosen, so saving is blocked. */
  playersError: boolean;
  /** The per-round courses didn't load: editing them is blocked so a blank can't overwrite one. */
  coursesError: boolean;
  /** Squad size is fixed once the coach has confirmed the squad. */
  squadLocked: boolean;
  /** The highest round number with a score, which the round count can't go below. */
  minRounds: number;
  /**
   * The tie rule's store (F-04): `missing` if its table is absent (20261115240000, applied 2026-11-16) (the rule shown is the default and can't
   * be changed), `error` when it didn't load (editing it is blocked so a guess can't overwrite it).
   */
  rulesState: 'ok' | 'missing' | 'error';
  /**
   * Exemptions (F-06): `missing` if the table is absent (20261116100000, applied 2026-11-16), `error` when they didn't load, `started` once the
   * qualifier is under way (exempting is before it starts; a coach's pick gives a place after). Only `ok` can change them.
   */
  exemptState: 'ok' | 'missing' | 'error' | 'started';
  /**
   * The field and its rounds, for an edit once a round is in: the form ranks them by the saved rule and by the chosen one and says who
   * moves before the coach saves. Null with no round in; `error` when they didn't load, so the form says it can't tell.
   */
  standings: ChQRuleField | 'error' | null;
}

function entrantOf(e: Pick<EntryRow, 'out' | 'inactive'> & { player: PlayerCols }, now: Date, tz: string): ChQEntrant {
  const p = e.player;
  return {
    playerId: p.id,
    name: fullName(p),
    classYear: classYearLabel(p.graduation_year, now, tz),
    ...(e.out ? { out: e.out } : {}),
    ...(e.inactive ? { inactive: true } : {}),
  };
}

/** A player's name for a teammate the roster no longer shows them (the staff read gives names to coaches only, Q11). */
export const UNNAMED_TEAMMATE = 'Teammate';
export const FORMER_TEAMMATE = 'Former teammate';

/**
 * What the Edit form calls an entrant with no readable profile. The profile read admits active members only
 * (`user_is_coach_of_golf_player`), so an injured, redshirt or inactive entrant has no name here. They are still entered, so the form
 * lists them (not on the active roster) and keeps them in the player list it saves: left out, a save removed them silently, or was
 * refused with "N players have a round" and no names (audit F7). The board and Confirm squad still rank only entrants with a readable
 * profile (the server loader, `lib/coachhelm/v3/qualifying/loader.ts`, drops the rest), so the board is not changed here; showing
 * them there needs a staff-scoped name read, which is a migration. (CH-09224)
 */
export const INACTIVE_PLAYER = 'Inactive player';

const ENTRY_SELECT = 'qualifier_id, player_id, status';
const ROUND_SELECT = 'id, qualifier_id, player_id, qualifier_round_number, total_score, score_to_par, round_date, course_name, course_id, holes_played, status, is_test, created_at';

/** The id a round entered by a coach's correction is drawn under (it has no golf_rounds row, so no scorecard). */
const ENTERED_PREFIX = 'entered:';
export const isEnteredRound = (id: string) => id.startsWith(ENTERED_PREFIX);

/**
 * The entries of the team's qualifiers, each with its entrant's name. The names come through golf_player_profiles (the
 * team's roster, read beside the entries, so no extra round trip), not an embed: a player may no longer read a
 * teammate's golf_players row (security review S4). An entrant no longer on the roster has no readable profile (the
 * policy only ever admits active members); the board leaves them out, the Edit form lists them as INACTIVE_PLAYER.
 */
/**
 * A read started before it is known to be needed (beside the qualifier read it would otherwise wait for), which an early return may
 * never await: marked handled now, so that return cannot leave an unhandled rejection, while still throwing to whoever awaits it.
 */
function handled<T>(read: Promise<T>): Promise<T> {
  read.catch(() => {});
  return read;
}

/** The team's player profiles, the names an entry row is drawn with. Its own function so a loader can start it before the qualifier read. */
function readTeamProfiles(supabase: Supabase, teamId: string) {
  return handled(readGolfPlayerProfiles(supabase, { teamIds: [teamId] }));
}

/**
 * The entries of these qualifiers, each with its player's profile. `profilesRead` is the team's profiles read when the loader
 * already started it (it depends only on the team, so it runs beside the qualifier read rather than after it, MAC-11).
 */
async function readEntries(supabase: Supabase, qualifierIds: string[], teamId: string, surface: string, profilesRead?: ReturnType<typeof readTeamProfiles>): Promise<{ rows: EntryRow[]; error: boolean }> {
  const [entries, profiles] = await Promise.all([readEntryRows(supabase, qualifierIds, surface), profilesRead ?? readTeamProfiles(supabase, teamId)]);
  if (entries.error) return { rows: [], error: true };
  if (profiles.error) {
    chLogServer(surface, 'entrantNames', profiles.error, 'qualifiers');
    return { rows: [], error: true };
  }
  const byId = profilesById(profiles.data);
  // Entrants the roster read can't name (inactive, or left the team) are named by the staff-scoped read for a coach; a
  // player learns only whether each is still on the team (Q11). Before its migration is applied they stay unnamed, and
  // the board leaves them out as it always did. A failed read is a failed entries read: the field would be wrong.
  const unnamed = entries.rows.filter((r) => !byId.has(r.player_id));
  const staff = unnamed.length ? await readEntrantNames(supabase, [...new Set(unnamed.map((r) => r.qualifier_id))]) : null;
  if (staff?.error) {
    chLogServer(surface, 'entrantStaffNames', staff.error, 'qualifiers');
    return { rows: [], error: true };
  }
  const staffName = new Map((staff?.rows ?? []).map((n) => [`${n.qualifier_id}:${n.player_id}`, n]));
  return {
    rows: entries.rows.map((r) => {
      const out = entryOutOf(r.status);
      const profile = byId.get(r.player_id);
      if (profile) return { ...r, player: profile, ...(out ? { out } : {}) };
      const n = staffName.get(`${r.qualifier_id}:${r.player_id}`);
      if (!n) return { ...r, player: null };
      const player: PlayerCols =
        n.first_name || n.last_name
          ? { id: r.player_id, first_name: n.first_name, last_name: n.last_name, graduation_year: null }
          : { id: r.player_id, first_name: stillMember(n) ? UNNAMED_TEAMMATE : FORMER_TEAMMATE, last_name: null, graduation_year: null };
      const why: EntryOut | null = out ?? (stillMember(n) ? null : 'left');
      return { ...r, player, ...(why ? { out: why } : {}), ...(stillMember(n) ? { inactive: true } : {}) };
    }),
    error: false,
  };
}

async function readEntryRows(supabase: Supabase, qualifierIds: string[], surface: string): Promise<{ rows: Array<Omit<EntryRow, 'player'>>; error: boolean }> {
  const rows: Array<Omit<EntryRow, 'player'>> = [];
  for (const chunk of chunkIds(qualifierIds)) {
    const { data, error } = await fetchAllRowsResult<Omit<EntryRow, 'player'>>((from, to) =>
      supabase.from('golf_qualifier_entries').select(ENTRY_SELECT).in('qualifier_id', chunk).order('id', { ascending: true }).range(from, to) as unknown as PromiseLike<{
        data: Array<Omit<EntryRow, 'player'>> | null;
        error: { message: string } | null;
      }>,
    );
    if (error) {
      chLogServer(surface, 'entries', error, 'qualifiers');
      return { rows, error: true };
    }
    rows.push(...(data ?? []));
  }
  return { rows, error: false };
}

/**
 * The board's rounds. A coach reads the table; a player reads through `golf_qualifier_board_rounds` (owner decision Q6, held
 * 20261202140000): a teammate's score and place, never the rest of the row (`teammate-round-reads.ts`).
 */
async function readRounds(supabase: Supabase, qualifierIds: string[], surface: string, role: Role): Promise<{ rows: RoundRow[]; error: boolean }> {
  const rows: RoundRow[] = [];
  for (const chunk of chunkIds(qualifierIds)) {
    const { data, error } =
      role === 'player'
        ? await readQualifierBoardRounds(supabase, chunk)
        : await fetchAllRowsResult<RoundRow>((from, to) =>
            supabase
              .from('golf_rounds')
              .select(ROUND_SELECT)
              .in('qualifier_id', chunk)
              .eq('status', 'completed')
              .eq('is_test', false)
              .order('id', { ascending: true })
              .range(from, to),
          );
    if (error) {
      chLogServer(surface, 'rounds', error, 'qualifiers');
      return { rows, error: true };
    }
    // The query asks for completed, non-test rounds; the same rule is held here so the board's round set is the pure one
    // the tests and the parity check run (model.ts countsOnBoard).
    rows.push(...(data ?? []).filter(countsOnBoard));
  }
  // A coach's corrections (Q1) lay over the rounds, or enter one never posted. None before the migration is applied; a
  // failed read is a failed rounds read, never a board that quietly drops a correction.
  const fixes = await readScoreCorrections(supabase, qualifierIds);
  if (fixes.error) {
    chLogServer(surface, 'corrections', fixes.error, 'qualifiers');
    return { rows, error: true };
  }
  return {
    rows: applyScoreCorrections(rows, fixes.rows, (c) => ({
      id: `${ENTERED_PREFIX}${c.qualifier_id}:${c.player_id}:${c.round_number}`,
      qualifier_id: c.qualifier_id,
      player_id: c.player_id,
      qualifier_round_number: c.round_number,
      total_score: c.total_score,
      score_to_par: c.score_to_par,
      round_date: c.corrected_at.slice(0, 10),
      course_name: null,
      holes_played: null,
      status: 'completed',
      is_test: false,
      created_at: c.corrected_at,
    })),
    error: false,
  };
}

type TeeInfo = { tee_name: string; total_par: number | null };

/** The tees the assigned courses name. A failed read is logged and flagged, never read as "no tee". */
async function readTees(supabase: Supabase, courseRows: ReadonlyArray<{ tee_id: string | null }>): Promise<{ tees: Map<string, TeeInfo>; teesError: boolean }> {
  const teeIds = [...new Set(courseRows.map((c) => c.tee_id).filter((t): t is string => !!t))];
  if (!teeIds.length) return { tees: new Map(), teesError: false };
  // chunk-audit-bounded: tees of one qualifier's course rows
  const teeRes = await supabase.from('golf_course_tees').select('id, tee_name, total_par').in('id', teeIds);
  if (teeRes.error) {
    chLogServer('qualifiers', 'tees', teeRes.error, 'qualifiers');
    return { tees: new Map(), teesError: true };
  }
  return { tees: new Map((teeRes.data ?? []).map((t) => [t.id, { tee_name: t.tee_name, total_par: t.total_par }])), teesError: false };
}

/** The hole-by-hole cards of these rounds, by round (sorted by hole). A failed read is logged and flagged; the chunks read so far stay. */
async function readScorecards(supabase: Supabase, roundIds: string[]): Promise<{ holes: Record<string, ChQHole[]>; holesError: boolean }> {
  const holes: Record<string, ChQHole[]> = {};
  let holesError = false;
  for (const chunk of chunkIds(roundIds.filter((id) => !isEnteredRound(id)))) {
    const { data, error } = await fetchAllRowsResult<{ round_id: string; hole_number: number; par: number; score: number | null }>((from, to) =>
      supabase.from('golf_holes').select('round_id, hole_number, par, score').in('round_id', chunk).order('id', { ascending: true }).range(from, to),
    );
    if (error) {
      chLogServer('qualifiers', 'holes', error, 'qualifiers');
      holesError = true;
      break;
    }
    for (const h of data ?? []) (holes[h.round_id] ??= []).push({ n: h.hole_number, par: h.par, score: h.score });
  }
  for (const list of Object.values(holes)) list.sort((a, b) => a.n - b.n);
  return { holes, holesError };
}

/** What a board needs of its golf_qualifiers row. */
type BoardQ = Pick<QRow, 'id' | 'status' | 'num_rounds' | 'selection_state' | 'selection_slots_total' | 'selection_slots_coach_pick'>;

/** One qualifier's board from the shared reads: the list card's and Team rounds' own, so the two can't rank apart. */
function boardOf(q: BoardQ, entries: readonly EntryRow[], rounds: readonly RoundRow[], rules: QualifierRules | undefined, now: Date, tz: string) {
  const field = entries.filter((e) => e.qualifier_id === q.id && e.player);
  const { tieRule, countBest } = rules ?? STORED_DEFAULT_RULES;
  const board = buildBoard({
    entrants: field.map((e) => entrantOf(e as EntryRow & { player: PlayerCols }, now, tz)),
    rounds: rounds.filter((r) => r.qualifier_id === q.id).map(roundOfRow),
    squad: q.selection_slots_total,
    picks: q.selection_slots_coach_pick,
    status: parseStatus(q.status),
    selectionState: parseSelectionState(q.selection_state),
    selections: null,
    numRounds: q.num_rounds,
    tieRule,
    countBest,
  });
  return { board, entrants: field.length };
}

/**
 * The boards of these qualifiers for a coach's Team rounds, by id: the same entries, rounds, corrections and rules as the
 * qualifier page, so an event reads the same in both places. `error` when a read a board can't do without failed.
 */
export async function loadSeasonBoards(input: { teamId: string; qualifiers: readonly BoardQ[]; now: Date; tz: string }): Promise<{ boards: Map<string, ChQBoard>; error: boolean }> {
  const ids = input.qualifiers.map((q) => q.id);
  if (!ids.length) return { boards: new Map(), error: false };
  const supabase = await createClient();
  const [entries, rounds, rules] = await Promise.all([
    readEntries(supabase, ids, input.teamId, 'rounds.team'),
    readRounds(supabase, ids, 'rounds.team', 'coach'),
    readQualifierRulesMany(supabase, ids),
  ]);
  if (rules.error) chLogServer('rounds.team', 'rules', rules.error, 'qualifiers');
  if (entries.error || rounds.error) return { boards: new Map(), error: true };
  return { boards: new Map(input.qualifiers.map((q) => [q.id, boardOf(q, entries.rows, rounds.rows, rules.byId.get(q.id), input.now, input.tz).board])), error: false };
}

/** The team's qualifiers, newest first. `mine` keeps only the ones the player is entered in. */
export async function loadQualifierList(input: { role: Role; teamId: string; playerId: string | null }): Promise<ChQList> {
  const supabase = await createClient();
  const now = new Date();
  // The class year turns on 1 August in the team's zone (decision 9); read beside the page's other reads.
  const tzRead = loadTeamZone(supabase, input.teamId, 'qualifiers');
  // A player's head opens with the squad and the season; read beside the list, and a failed read only leaves it out.
  const labelRead = input.role === 'player' ? readTeamLabel(supabase, input.teamId, now, tzRead) : null;
  // The entrants' names depend only on the team: read beside the list instead of after it (MAC-11, time to first byte).
  const profilesRead = readTeamProfiles(supabase, input.teamId);
  const listRes = await supabase
    .from('golf_qualifiers')
    .select(Q_COLUMNS)
    .eq('team_id', input.teamId)
    .eq('is_test', false)
    .order('start_date', { ascending: false })
    .order('id', { ascending: true })
    .limit(1000);
  if (listRes.error) {
    chLogServer('qualifiers', 'list', listRes.error, 'qualifiers');
    return { role: input.role, items: [], listError: true, standingsError: false, entriesError: false, ...(labelRead ? { teamLabel: await labelRead } : {}) };
  }
  const qs = (listRes.data ?? []) as QRow[];
  const ids = qs.map((q) => q.id);
  const playerId = input.role === 'player' ? input.playerId : null;
  // A player's own squad results and the live qualifiers' round courses read beside the standings (wave 7).
  const [entries, rounds, mySquad, squads, nextCourses, rulesRead] = await Promise.all([
    ids.length ? readEntries(supabase, ids, input.teamId, 'qualifiers', profilesRead) : { rows: [], error: false },
    ids.length ? readRounds(supabase, ids, 'qualifiers', input.role) : { rows: [] as RoundRow[], error: false },
    playerId ? readOwnSelections(supabase, qs, playerId) : null,
    input.role === 'coach' ? readSquads(supabase, qs) : null,
    playerId ? readRoundCourses(supabase, qs.filter((q) => parseStatus(q.status) === 'in_progress').map((q) => q.id)) : null,
    // Each qualifier's tie rule (F-04): a failed read ranks on the default and is logged; the detail says so.
    readQualifierRulesMany(supabase, ids),
  ]);
  if (rulesRead.error) chLogServer('qualifiers', 'rules', rulesRead.error, 'qualifiers');
  const standingsError = entries.error || rounds.error;

  const tz = await tzRead;
  const items: ChQListItem[] = qs.map((q) => {
    const status = parseStatus(q.status);
    const { board, entrants } = boardOf(q, entries.rows, rounds.rows, rulesRead.byId.get(q.id), now, tz);
    const me = findViewer(board, input.playerId);
    return {
      id: q.id,
      name: q.name,
      description: q.description,
      status,
      startDate: q.start_date,
      endDate: q.end_date,
      course: q.course_name,
      numRounds: q.num_rounds,
      squad: q.selection_slots_total,
      picks: q.selection_slots_coach_pick,
      entrants,
      submitted: board.submitted,
      owed: standingsError ? null : (board.owed ?? null),
      topScore: board.topScore,
      leaders: standingsError
        ? []
        : board.rows.slice(0, board.topScore + 1).map((r) => ({
            playerId: r.playerId,
            name: r.name,
            position: (r.tied ? 'T' : '') + r.position,
            played: r.played,
            toPar: r.toPar,
            move: r.move,
            ...(r.playerId === playerId ? { isYou: true } : {}),
          })),
      mine:
        input.role === 'player'
          ? {
              entered: !!me,
              position: me?.position != null ? (me.tied ? 'T' : '') + me.position : null,
              toPar: me?.toPar ?? null,
              played: me?.played ?? 0,
              next: me && !me.out && status === 'in_progress' && !standingsError ? nextOf(me.rounds, q, nextCourses) : null,
              squad: me && parseSelectionState(q.selection_state) === 'selected' && mySquad ? mySquad.has(q.id) : null,
              ...(me?.out ? { out: me.out } : {}),
            }
          : null,
      brief: standingsError
        ? null
        : briefOf(board, {
            status,
            selectionState: parseSelectionState(q.selection_state),
            numRounds: q.num_rounds,
            coach: input.role === 'coach',
            viewerId: playerId,
            squadIds: parseSelectionState(q.selection_state) === 'selected' ? (squads?.get(q.id) ?? null) : null,
          }),
    };
  });

  // A player's own qualifiers come first within the list order (D-30): theirs is the one Qualifiers page (My qualifiers is retired).
  const ordered = input.role === 'player' ? [...items.filter((i) => i.mine?.entered), ...items.filter((i) => !i.mine?.entered)] : items;
  return {
    role: input.role,
    items: ordered,
    listError: false,
    standingsError,
    entriesError: entries.error,
    today: endDayFor(now, tz),
    ...(rulesRead.error ? { rulesError: true } : {}),
    ...(playerId ? { viewerId: playerId } : {}),
    ...(labelRead ? { teamLabel: await labelRead } : {}),
  };
}

/** "Varsity · 2026–27": the team's name and the season that is on in its zone (the one season format, F-0002). Null when the name didn't load. */
async function readTeamLabel(supabase: Supabase, teamId: string, now: Date, zone: Promise<string>): Promise<string | null> {
  const { data, error } = await supabase.from('golf_teams').select('name').eq('id', teamId).maybeSingle();
  if (error) chLogServer('qualifiers', 'team', error, 'qualifiers');
  const name = (data as { name?: string | null } | null)?.name?.trim();
  return name ? `${name} · ${currentSeasonLabel(now, await zone)}` : null;
}

/** A player's next round in a live qualifier: its number, at the course set for it (else the qualifier's). Null with every round in. */
function nextOf(rounds: ChQRound[], q: QRow, courses: Map<string, string | null> | null): { round: number; course: string | null } | null {
  const round = nextRoundNumber(rounds, q.num_rounds);
  if (round == null) return null;
  const set = courses?.get(`${q.id}:${round}`);
  return { round, course: set ?? q.course_name };
}

/**
 * The qualifiers whose confirmed squad holds this player: their own selection rows, for the qualifiers whose squad is confirmed (RLS
 * shows a player the selections only then). Null when the read failed, so no line says "not selected" on a guess.
 */
async function readOwnSelections(supabase: Supabase, qs: QRow[], playerId: string): Promise<Set<string> | null> {
  const ids = qs.filter((q) => parseSelectionState(q.selection_state) === 'selected').map((q) => q.id);
  const picked = new Set<string>();
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await supabase.from('golf_qualifier_selections').select('qualifier_id').eq('player_id', playerId).in('qualifier_id', chunk);
    if (error) {
      chLogServer('qualifiers', 'ownSelections', error, 'qualifiers');
      return null;
    }
    for (const r of data ?? []) picked.add(r.qualifier_id);
  }
  return picked;
}

/**
 * Who is on each confirmed squad, by qualifier, for a coach's list: never a pick's reason, and never read for a player,
 * whose list asks only for their own place (`readOwnSelections`). Null when the read failed, so a squad is left out, never guessed. Read in pages: a season of squads
 * can pass the row limit.
 */
async function readSquads(supabase: Supabase, qs: QRow[]): Promise<Map<string, string[]> | null> {
  const ids = qs.filter((q) => parseSelectionState(q.selection_state) === 'selected').map((q) => q.id);
  const squads = new Map<string, string[]>();
  for (const chunk of chunkIds(ids)) {
    const { data, error } = await fetchAllRowsResult<{ qualifier_id: string; player_id: string }>((from, to) =>
      supabase.from('golf_qualifier_selections').select('qualifier_id, player_id').in('qualifier_id', chunk).order('qualifier_id').order('player_id').range(from, to),
    );
    if (error) {
      chLogServer('qualifiers', 'squads', error, 'qualifiers');
      return null;
    }
    for (const r of data ?? []) squads.set(r.qualifier_id, [...(squads.get(r.qualifier_id) ?? []), r.player_id]);
  }
  return squads;
}

/** The course set for each round of these qualifiers, keyed `qualifierId:round`. Null when the read failed (the qualifier's course stands in). */
async function readRoundCourses(supabase: Supabase, qualifierIds: string[]): Promise<Map<string, string | null> | null> {
  const byRound = new Map<string, string | null>();
  for (const chunk of chunkIds(qualifierIds)) {
    const { data, error } = await supabase.from('golf_qualifier_round_courses').select('qualifier_id, round_number, course_name').in('qualifier_id', chunk);
    if (error) {
      chLogServer('qualifiers', 'nextCourses', error, 'qualifiers');
      return null;
    }
    for (const r of data ?? []) byRound.set(`${r.qualifier_id}:${r.round_number}`, r.course_name);
  }
  return byRound;
}

/**
 * One qualifier on this team. Returns null when it doesn't exist or isn't on
 * the viewer's team (RLS returns nothing either way). A failed read of the
 * qualifier itself throws, so the route error view offers a retry instead of
 * a false "not found".
 *
 * What the standings, the facts and the squad need (the qualifier, its entries, its rounds, the squad and the
 * pick notes) is read together and returned; the courses with their tees, and the scorecards, are read beside
 * them and come back as `secondary`, a promise that never rejects, so the page paints without them (owner rule 6).
 * The scorecards start as soon as the rounds are in and the tees as soon as the round courses are, not after the
 * whole core.
 */
/**
 * `client`: the session client by default. The Ask digest cron (no session) passes the service-role client so its figures come from this
 * same board; everything else leaves it out.
 */
export async function loadQualifierDetail(input: { role: Role; teamId: string; playerId: string | null; qualifierId: string }, client?: Supabase): Promise<ChQDetailLoad | null> {
  const supabase = client ?? (await createClient());
  const now = new Date();
  // The class year turns on 1 August in the team's zone (decision 9); read beside the page's other reads.
  const tzRead = loadTeamZone(supabase, input.teamId, 'qualifiers');
  // The page's reads of this qualifier's entries, rounds and round courses start beside the qualifier read, not after it (MAC-11,
  // time to first byte): they need only the address's id and the viewer's team, which the check below requires the row to match
  // (`q.id` is the id read, `q.team_id` must be the team), so they are the same reads. Each is started once, as a promise, because the
  // core and the secondary both wait on some of them (a query builder would read again for every `then`); a qualifier that is not
  // shown leaves them unread.
  const entriesRead = handled(readEntries(supabase, [input.qualifierId], input.teamId, 'qualifiers'));
  const roundsRead = handled(readRounds(supabase, [input.qualifierId], 'qualifiers', input.role));
  const coursesRead = handled(
    Promise.resolve(
      supabase.from('golf_qualifier_round_courses').select('round_number, course_id, course_name, tee_id').eq('qualifier_id', input.qualifierId).order('round_number', { ascending: true }),
    ),
  );
  // The tie rule (F-04) needs only the id too: it starts here. A table not there yet is the default rule; a failed read is the
  // default too, said on the page.
  const rulesStart = readQualifierRules(supabase, input.qualifierId);
  const qRes = await supabase.from('golf_qualifiers').select(`${Q_COLUMNS}, team_id`).eq('id', input.qualifierId).maybeSingle();
  if (qRes.error) {
    chLogServer('qualifiers', 'qualifier', qRes.error, 'qualifiers');
    throw new Error('Clubhouse: the qualifier read failed');
  }
  const q = qRes.data as (QRow & { team_id: string }) | null;
  // A test qualifier is hidden from the list, so a link to one is "not found" too (swap audit §11 reconciliation).
  if (!q || q.team_id !== input.teamId || q.is_test) return null;

  const status = parseStatus(q.status);
  const selectionState = parseSelectionState(q.selection_state);
  const secondary = readDetailSecondary({ supabase, input, q, roundsRead, coursesRead });
  // A saved pick, an exempt player and a settled tie are rows before the squad is confirmed: the coach's board marks them. A player
  // is shown the selections only once confirmed.
  const readPlaces = selectionState === 'selected' || (selectionState === 'closed' && input.role === 'coach');
  const [entries, rounds, selRes, reasonsRes, rulesRead, planned] = await Promise.all([
    entriesRead,
    roundsRead,
    readPlaces
      ? supabase.from('golf_qualifier_selections').select('player_id, selection_type, selected_at').eq('qualifier_id', q.id)
      : Promise.resolve({ data: [], error: null }),
    // The pick reasoning is the coach's note (D-35): only a coach asks for it, through the coach-gated reader.
    selectionState === 'selected' && input.role === 'coach'
      ? readQualifierSelectionReasons(supabase, q.id)
      : Promise.resolve({ reasons: new Map<string, string | null>(), error: null }),
    rulesStart,
    // The coach's board says when a card came from another course. A plan that didn't load leaves that unsaid (the streamed part logs it).
    // Both roles: the head names the courses the rounds are on. It started beside the rounds, so it holds nothing up.
    coursesRead.catch(() => null),
  ]);
  if (selRes.error) chLogServer('qualifiers', 'selections', selRes.error, 'qualifiers');
  if (rulesRead.error) chLogServer('qualifiers', 'rules', rulesRead.error, 'qualifiers');
  // Without the reasons the squad still shows; only the coach's notes are missing.
  if (reasonsRes.error) chLogServer('qualifiers', 'reasons', reasonsRes.error, 'qualifiers');

  const qRounds = rounds.rows.map(roundOfRow);
  const tz = await tzRead;
  const entrants = entries.rows.filter((e) => e.player).map((e) => entrantOf(e as EntryRow & { player: PlayerCols }, now, tz));
  const nameOf = new Map(entrants.map((e) => [e.playerId, e.name]));
  // The names come from the entries: with those unread the squad is "not readable", never a row of "A player".
  const selections: Array<ChQSelection & { name: string }> | null =
    selectionState === 'selected' && !selRes.error && !entries.error
      ? ((selRes.data ?? []) as Array<{ player_id: string; selection_type: string }>).map((s) => ({
          playerId: s.player_id,
          type: s.selection_type === 'coach_pick' ? 'coach_pick' : 'top_score',
          // The pick reasoning is the coach's (D-33); a player's payload never carries it.
          reasoning: input.role === 'coach' ? (reasonsRes.reasons.get(s.player_id) ?? null) : null,
          name: nameOf.get(s.player_id) ?? 'A player',
        }))
      : null;

  const drawBoard = (as: ChQStatus) =>
    entries.error || rounds.error
      ? null
      : buildBoard({
          entrants,
          rounds: qRounds,
          squad: q.selection_slots_total,
          picks: q.selection_slots_coach_pick,
          status: as,
          selectionState,
          selections,
          saved:
            selectionState === 'closed'
              ? ((selRes.data ?? []) as Array<{ player_id: string; selection_type: string }>).map((s) => ({
                  playerId: s.player_id,
                  type: s.selection_type === 'coach_pick' ? ('coach_pick' as const) : ('top_score' as const),
                }))
              : undefined,
          numRounds: q.num_rounds,
          tieRule: rulesRead.rules.tieRule,
          countBest: rulesRead.rules.countBest,
        });
  const board = drawBoard(status);
  // Closing ranks every full card first (Q3), so a place can change hands: the coach reads who before they close.
  const closed = input.role === 'coach' && board && !board.final && status !== 'completed' ? drawBoard('completed') : null;

  // Q9: rounds posted since the squad was confirmed move the board, never the squad. The confirm time is the newest
  // selection's (confirm writes the places on score then); the coach is told how many came in since.
  const confirmedAt = (selectionState !== 'selected' ? [] : (selRes.data ?? []) as Array<{ selected_at?: string | null }>).reduce<string | null>(
    (m, r) => (r.selected_at && (!m || r.selected_at > m) ? r.selected_at : m),
    null,
  );
  const entered = new Set(entrants.map((e) => e.playerId));
  const lateRounds =
    input.role === 'coach' && confirmedAt && !rounds.error
      ? rounds.rows.filter((r) => entered.has(r.player_id) && !isEnteredRound(r.id) && r.created_at && r.created_at > confirmedAt).length
      : 0;

  const plan = new Map(((planned?.data ?? []) as PlannedCourse[]).flatMap((c) => (c.course_name ? [[c.round_number, { id: c.course_id ?? null, name: c.course_name }] as const] : [])));
  const otherCourses = input.role === 'coach' && planned && !planned.error && !entries.error && !rounds.error ? otherCourseRounds(qRounds, plan, (id) => nameOf.get(id)) : [];

  return {
    role: input.role,
    viewerPlayerId: input.playerId,
    id: q.id,
    name: q.name,
    description: q.description,
    status,
    selectionState,
    startDate: q.start_date,
    endDate: q.end_date,
    deadline: q.entry_deadline,
    course: courseFact(q.course_name, q.num_rounds, plan),
    rules: q.rules,
    numRounds: q.num_rounds,
    squad: q.selection_slots_total,
    picks: q.selection_slots_coach_pick,
    entrants: entrants.length,
    board,
    entriesError: entries.error,
    roundsError: rounds.error,
    selections,
    // The page's squad notice is for a confirmed squad; before that a failed read only leaves the saved places unmarked (logged above).
    selectionsError: selectionState === 'selected' && !!selRes.error,
    reasonsError: !!reasonsRes.error,
    today: endDayFor(now, tz),
    ...(lateRounds ? { lateRounds } : {}),
    ...(board && closed ? { closingMoves: movesAtClose(board, closed) } : {}),
    ...(otherCourses.length ? { otherCourses } : {}),
    ...(rulesRead.error ? { rulesError: true } : {}),
    secondary,
  };
}

/**
 * The rest of the detail: the round courses with their tees and pars, and the scorecards. Never rejects: whatever goes wrong is logged and
 * becomes the section's own failure flag, so a stream that carries it can't end in an unhandled rejection or a blank page.
 */
async function readDetailSecondary(a: {
  supabase: Supabase;
  input: { role: Role; playerId: string | null };
  q: QRow;
  roundsRead: Promise<{ rows: RoundRow[]; error: boolean }>;
  coursesRead: Promise<{ data: unknown; error: unknown }>;
}): Promise<ChQDetailSecondary> {
  try {
    // The tees hang off the round courses and the scorecards off the rounds; each starts the moment its own input is in.
    const [courses, cards] = await Promise.all([
      (async () => {
        const res = await a.coursesRead;
        if (res.error) chLogServer('qualifiers', 'roundCourses', res.error, 'qualifiers');
        const rows = (res.data ?? []) as Array<{ round_number: number; course_name: string | null; tee_id: string | null }>;
        return { rows, error: !!res.error, ...(await readTees(a.supabase, rows)) };
      })(),
      (async () => {
        const rounds = await a.roundsRead;
        // With the rounds unread there are no cards to draw, and the tray they would sit in is not offered either.
        if (rounds.error) return { rounds: [] as ChQRound[], holes: {} as Record<string, ChQHole[]>, holesError: true };
        const all = rounds.rows.map(roundOfRow);
        // Scorecards: a coach opens every round; a player only their own (D-33).
        const openable = all.filter((r) => (a.input.role === 'coach' || r.playerId === a.input.playerId) && !isEnteredRound(r.id)).map((r) => r.id);
        return { rounds: all, ...(await readScorecards(a.supabase, openable)) };
      })(),
    ]);
    const byNumber = new Map(courses.rows.map((c) => [c.round_number, c]));
    // Par per round from the tee, else from the rounds: D-33.
    const pars = roundPars({
      numRounds: a.q.num_rounds,
      teePars: new Map(courses.rows.map((c) => [c.round_number, c.tee_id ? (courses.tees.get(c.tee_id)?.total_par ?? null) : null])),
      rounds: cards.rounds,
    });
    return {
      holes: cards.holes,
      holesError: cards.holesError,
      roundCourses: Array.from({ length: a.q.num_rounds }, (_, i) => {
        const c = byNumber.get(i + 1);
        return {
          number: i + 1,
          course: c?.course_name ?? a.q.course_name,
          teeName: c?.tee_id ? (courses.tees.get(c.tee_id)?.tee_name ?? null) : null,
          par: pars.byRound[i] ?? null,
        };
      }),
      par: courses.error || courses.teesError ? null : pars.single,
      coursesError: courses.error || courses.teesError,
    };
  } catch (err) {
    chLogServer('qualifiers', 'secondary', err, 'qualifiers');
    return { holes: {}, holesError: true, roundCourses: [], par: null, coursesError: true };
  }
}

const EMPTY_FORM: ChQFormValues = {
  name: '',
  description: '',
  startDate: '',
  endDate: '',
  rounds: '3',
  oneRoundAck: false,
  course: '',
  rules: '',
  squad: '5',
  picks: '1',
  playerIds: [],
  tieRule: NEW_QUALIFIER_RULES.tieRule,
  countBest: NEW_QUALIFIER_RULES.countBest,
  exempt: [],
};

/**
 * The create and edit form. Create: the active roster, every player ticked.
 * Edit: the qualifier's values, its round courses and entrants, with players
 * who have a round in it locked in. Returns null when editing a qualifier that
 * isn't on this team.
 */
export async function loadQualifierForm(input: { teamId: string; qualifierId: string | null }): Promise<ChQFormData | null> {
  const supabase = await createClient();
  const now = new Date();
  // The class year turns on 1 August in the team's zone (decision 9); read beside the page's other reads.
  const tzRead = loadTeamZone(supabase, input.teamId, 'qualifiers');
  // The roster is the team's, and the qualifier is read by its id: neither waits on the other.
  const [rosterRes, qRes, rulesRead, exemptRead] = await Promise.all([
    supabase.from('golf_team_members').select('player:golf_players(id, first_name, last_name, graduation_year)').eq('team_id', input.teamId).eq('status', 'active'),
    input.qualifierId ? supabase.from('golf_qualifiers').select(`${Q_COLUMNS}, team_id`).eq('id', input.qualifierId).maybeSingle() : Promise.resolve(null),
    // The tie rule (F-04). Creating, the read of no row still says whether the table is there yet.
    readQualifierRules(supabase, input.qualifierId ?? '00000000-0000-0000-0000-000000000000'),
    // Exemptions (F-06), coach-only; the same read of no row says whether the table is there yet.
    readQualifierExemptions(supabase, input.qualifierId ?? '00000000-0000-0000-0000-000000000000'),
  ]);
  if (exemptRead.error) chLogServer('qualifiers', 'exemptions', exemptRead.error, 'qualifiers');
  const exemptStore: ChQFormData['exemptState'] = exemptRead.missing ? 'missing' : exemptRead.error ? 'error' : 'ok';
  if (rulesRead.error) chLogServer('qualifiers', 'rules', rulesRead.error, 'qualifiers');
  const rulesState: ChQFormData['rulesState'] = rulesRead.missing ? 'missing' : rulesRead.error ? 'error' : 'ok';
  if (rosterRes.error) chLogServer('qualifiers', 'roster', rosterRes.error, 'qualifiers');
  const roster = ((rosterRes.data ?? []) as Array<{ player: PlayerCols | null }>).map((m) => m.player).filter((p): p is PlayerCols => !!p);

  const byLast = (a: PlayerCols, b: PlayerCols) => byLastName({ name: fullName(a), lastName: a.last_name }, { name: fullName(b), lastName: b.last_name });

  const tz = await tzRead;
  if (!input.qualifierId || !qRes) {
    const players = [...roster].sort(byLast).map((p) => ({ id: p.id, name: fullName(p), classYear: classYearLabel(p.graduation_year, now, tz), locked: false as const, inactive: false }));
    return {
      mode: 'create',
      id: null,
      name: null,
      // Without the store a new qualifier ranks as every qualifier did before F-04, and the form says so.
      initial: { ...EMPTY_FORM, playerIds: players.map((p) => p.id), tieRule: rulesState === 'ok' ? NEW_QUALIFIER_RULES.tieRule : STORED_DEFAULT_RULES.tieRule },
      roundCourses: [],
      players,
      playersError: !!rosterRes.error,
      coursesError: false,
      squadLocked: false,
      minRounds: 1,
      rulesState,
      exemptState: exemptStore,
      standings: null,
    };
  }

  if (qRes.error) {
    chLogServer('qualifiers', 'qualifier', qRes.error, 'qualifiers');
    throw new Error('Clubhouse: the qualifier read failed');
  }
  const q = qRes.data as (QRow & { team_id: string }) | null;
  // A test qualifier is hidden from the list, so a link to one is "not found" too (swap audit §11 reconciliation).
  if (!q || q.team_id !== input.teamId || q.is_test) return null;

  const [entries, usedRes, placedRes, coursesRes, scored] = await Promise.all([
    readEntries(supabase, [q.id], q.team_id, 'qualifiers'),
    // Any round counts, started or not: an entrant with one can't be removed (setQualifierEntrants), and its slot can't be cut.
    supabase.from('golf_rounds').select('player_id, qualifier_round_number, status').eq('qualifier_id', q.id).limit(1000),
    // So does a selection row, confirmed or not (setQualifierEntrants refuses both).
    supabase.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', q.id),
    supabase.from('golf_qualifier_round_courses').select('round_number, course_id, course_name, tee_id').eq('qualifier_id', q.id).order('round_number', { ascending: true }),
    // The rounds the board ranks, corrections included, so the form can say who a new rule moves.
    readRounds(supabase, [q.id], 'qualifiers', 'coach'),
  ]);
  if (usedRes.error) chLogServer('qualifiers', 'usedRounds', usedRes.error, 'qualifiers');
  if (placedRes.error) chLogServer('qualifiers', 'placed', placedRes.error, 'qualifiers');
  if (coursesRes.error) chLogServer('qualifiers', 'roundCourses', coursesRes.error, 'qualifiers');
  const courseRows = (coursesRes.data ?? []) as Array<{ round_number: number; course_id: string | null; course_name: string | null; tee_id: string | null }>;
  const { tees, teesError } = await readTees(supabase, courseRows);

  const used = (usedRes.data ?? []) as Array<{ player_id: string; qualifier_round_number: number | null; status?: string | null }>;
  const roundIds = new Set(used.map((u) => u.player_id));
  const placedIds = new Set(((placedRes.data ?? []) as Array<{ player_id: string }>).map((r) => r.player_id));
  const lockOf = (id: string): ChQFormPlayer['locked'] => (roundIds.has(id) ? 'round' : placedIds.has(id) ? 'squad' : false);
  // Every entrant, including one whose profile cannot be read: left out of the form they would be missing from the saved player list
  // and silently removed (or refused with "players have a round" and no names). They show as "Former player", not on the roster.
  const rosterIds = new Set(roster.map((p) => p.id));
  const entered = entries.rows.map((e) => e.player ?? { id: e.player_id, first_name: null, last_name: null, graduation_year: null, unreadable: true });
  const named = (p: PlayerCols & { unreadable?: true }) => (p.unreadable ? INACTIVE_PLAYER : fullName(p));
  const players: ChQFormPlayer[] = [
    ...roster,
    ...entered.filter((p) => !rosterIds.has(p.id)),
  ]
    .sort(byLast)
    .map((p: PlayerCols & { unreadable?: true }) => ({ id: p.id, name: named(p), classYear: p.unreadable ? null : classYearLabel(p.graduation_year, now, tz), locked: lockOf(p.id), inactive: !rosterIds.has(p.id) }));

  return {
    mode: 'edit',
    id: q.id,
    name: q.name,
    initial: {
      name: q.name,
      description: q.description ?? '',
      startDate: q.start_date,
      endDate: q.end_date ?? '',
      rounds: String(q.num_rounds),
      oneRoundAck: q.num_rounds === 1,
      course: q.course_name ?? '',
      rules: q.rules ?? '',
      squad: String(q.selection_slots_total),
      picks: String(q.selection_slots_coach_pick),
      playerIds: entered.map((p) => p.id),
      tieRule: rulesRead.rules.tieRule,
      countBest: rulesRead.rules.countBest,
      exempt: exemptRead.exemptions,
    },
    roundCourses: courseRows.map((c) => ({
      number: c.round_number,
      courseId: c.course_id,
      courseName: c.course_name,
      teeId: c.tee_id,
      teeName: c.tee_id ? (tees.get(c.tee_id)?.tee_name ?? null) : null,
      par: c.tee_id ? (tees.get(c.tee_id)?.total_par ?? null) : null,
    })),
    players,
    // Without the entrants, the rounds already played or the squad places, a save could drop a player or cut a scored round.
    playersError: !!rosterRes.error || entries.error || !!usedRes.error || !!placedRes.error,
    coursesError: !!coursesRes.error || teesError,
    squadLocked: parseSelectionState(q.selection_state) === 'selected',
    // Only a started or finished round holds a slot: the database refuses a lower count only for those (the round-cap trigger), so an
    // abandoned round at slot 3 must not stop the count going to 2 (audit F10). `used` above still holds every status for the locks.
    minRounds: Math.max(1, ...used.filter((u) => u.status === 'in_progress' || u.status === 'completed').map((u) => u.qualifier_round_number ?? 1)),
    rulesState,
    exemptState: exemptStore === 'ok' && q.status != null && q.status !== 'upcoming' ? 'started' : exemptStore,
    standings:
      entries.error || scored.error
        ? 'error'
        : scored.rows.length === 0
          ? null
          : {
              entrants: entries.rows.filter((e) => e.player).map((e) => entrantOf(e as EntryRow & { player: PlayerCols }, now, tz)),
              rounds: scored.rows.map(roundOfRow),
              status: parseStatus(q.status),
              selectionState: parseSelectionState(q.selection_state),
            },
  };
}

// ── Selection (Manage selections) ──

export interface ChQCandidate {
  playerId: string;
  name: string;
  /** The server's rank in the one order (ranking.ts rankStandings); null with no score in. Candidates arrive in it. */
  rank: number | null;
  /** The place as the leaderboard says it: level players share one (T2), where `rank` keeps their order. */
  place?: string;
  toPar: number | null;
  total: number | null;
  rounds: number;
  /** Inside the places decided on score, so set by the standings when the squad is confirmed. */
  onScore: boolean;
  /** A coach's pick, with the reason given. */
  pick: { reasoning: string | null } | null;
  /** On the confirmed squad (on score or a pick). */
  selected: boolean;
  /** Level with the last place on score and the player after it: the coach gives the places left (Q-114). */
  tiedAtCut?: boolean;
  /** Out of the field (Q10, Q11): withdrew, disqualified or left the team. Never a place or a pick. */
  out?: EntryOut;
  /** On the team but off the active roster: in the field as anyone. */
  inactive?: boolean;
  /** F-06: exempt from this qualifier, so a pick needs no round. */
  exempt?: true;
  /** Given a place at a tied cut: the coach's reason, when there is one. */
  tieReason?: string | null;
  /** Recent rounds, the season's average and this qualifier's courses, for choosing a pick. Left out when they weren't read. */
  form?: ChQForm;
  /** Strokes by qualifier round (index 0 for round 1), a coach's corrections included: what the correction sheet starts from. */
  slots?: Array<number | null>;
}

export interface ChQSelectionData {
  id: string;
  name: string;
  status: ChQStatus;
  selectionState: ChQSelectionState;
  squad: number;
  picks: number;
  candidates: ChQCandidate[];
  /** A tie at the last place on score (Q-114): places to give among the level players, and how many are given. */
  tie?: { places: number; chosen: number } | null;
  numRounds?: number;
  /** Q7: rounds the field still owes; confirming with any asks "confirm anyway". Left out, none. */
  owed?: number;
  /** Coach only: why each player out of the field is out (WD or DQ), by player. */
  reasons?: Record<string, { status: 'withdrawn' | 'disqualified'; reason: string }>;
  /** Coach only: every score correction, newest first, with its note and when (Q1). */
  corrections?: Array<Pick<CorrectionRecord, 'player_id' | 'round_number' | 'previous_total' | 'total_score' | 'note' | 'corrected_at'> & { by: string | null }>;
  /** The stores corrections and WD/DQ need are there (their migration is applied). Left out, they are. */
  adjustable?: boolean;
  /** KB-1: each round's par and where it comes from, so a correction's to par works itself out. Left out, every par is unknown. */
  roundPars?: ChQRoundPar[];
  /** Whose place on score changes when selecting starts, while it hasn't. */
  atClose?: ChQClosingMoves;
  /** The players' recent rounds didn't load, so no candidate carries `form`. */
  formError?: true;
}

export type ChQSelectionLoad = { kind: 'ok'; data: ChQSelectionData } | { kind: 'missing' } | { kind: 'error' };

/**
 * Manage selections for one qualifier, coach only. It reads through the same
 * loader the server actions use when they confirm the squad
 * (`loadQualifyingWorkspace`), so the squad shown is the squad committed. A
 * failed read is told apart from a qualifier that isn't on the team.
 *
 * In the one order the server decides (ranking.ts rankStandings, the board's;
 * owner decision A: "Match the board"): a card a round short ranks below every
 * full card, as on the board and "You vs the line". The candidates come in
 * that order with their rank; the screen draws them as given.
 */
export async function loadQualifierSelection(input: { teamId: string; qualifierId: string }): Promise<ChQSelectionLoad> {
  const supabase = await createClient();
  const own = await supabase.from('golf_qualifiers').select('id, team_id, course_name').eq('id', input.qualifierId).maybeSingle();
  if (own.error) {
    chLogServer('qualifiers', 'selection', own.error, 'qualifiers');
    return { kind: 'error' };
  }
  if (!own.data || own.data.team_id !== input.teamId) return { kind: 'missing' };
  let ws: QualifyingWorkspace | null;
  try {
    ws = await loadQualifyingWorkspace(supabase, input.qualifierId);
  } catch (err) {
    chLogServer('qualifiers', 'selection', err, 'qualifiers');
    return { kind: 'error' };
  }
  if (!ws) {
    // The qualifier was just read, so a null workspace is a failed read, not a missing qualifier.
    chLogServer('qualifiers', 'selection', new Error('the selection workspace did not load'), 'qualifiers');
    return { kind: 'error' };
  }
  const state = parseSelectionState(ws.selection_state);
  // The coach's own records beside the squad: WD/DQ reasons and the corrections with their notes. Either failing leaves
  // its part out (and is logged); neither changes who is on the squad. The round pars (KB-1) are read beside them; any
  // read failing leaves the pars unknown, and the correction sheet asks for the to par by hand.
  // Who is exempt is read too (F-06), and, while there are picks to make, each player's form.
  const entered = ws.candidates.filter((c) => !c.out);
  const [reasons, fixes, pars, exemptions, forms] = await Promise.all([
    readEntryReasons(supabase, ws.qualifier_id),
    readCorrectionRecords(supabase, ws.qualifier_id),
    readAdjustPars(supabase, ws.qualifier_id, ws.num_rounds ?? 1),
    readQualifierExemptions(supabase, ws.qualifier_id),
    ws.selection_slots_coach_pick > 0 && state !== 'selected'
      ? loadQualifierForms(supabase, { teamId: input.teamId, qualifierId: ws.qualifier_id, courseName: own.data.course_name, playerIds: entered.map((c) => c.player_id) })
      : null,
  ]);
  if (exemptions.error) chLogServer('qualifiers', 'exemptions', exemptions.error, 'qualifiers');
  const exemptIds = new Set(exemptions.exemptions.map((e) => e.playerId));
  if (reasons.error) chLogServer('qualifiers', 'entryReasons', reasons.error, 'qualifiers');
  if (fixes.error) chLogServer('qualifiers', 'corrections', fixes.error, 'qualifiers');
  const coachNames = fixes.rows.length ? await readStaffNames(supabase, input.teamId) : new Map<string, string>();
  // Once confirmed the reason kept with the squad is the record: a later round can part the two players, never the reason.
  const tieReason = (c: (typeof ws.candidates)[number]) => (state === 'selected' && c.selection?.selection_type === 'top_score' ? c.selection.coach_reasoning : null) ?? tiePlaceReason(c, ws.candidates);
  return {
    kind: 'ok',
    data: {
      id: ws.qualifier_id,
      name: ws.name,
      status: parseStatus(ws.status),
      selectionState: state,
      squad: ws.selection_slots_total,
      picks: ws.selection_slots_coach_pick,
      candidates: ws.candidates.map((c) => ({
        playerId: c.player_id,
        name: fullName({ first_name: c.player_first_name, last_name: c.player_last_name }),
        rank: c.leaderboard_rank,
        ...(c.leaderboard_position != null ? { place: `${c.leaderboard_tied ? 'T' : ''}${c.leaderboard_position}` } : {}),
        toPar: c.total_to_par,
        total: c.total_score,
        rounds: c.rounds_completed,
        onScore: c.is_top_score_slot,
        pick: c.selection?.selection_type === 'coach_pick' ? { reasoning: c.selection.coach_reasoning } : null,
        selected: state === 'selected' && c.selection != null,
        tiedAtCut: !!c.tied_at_cut,
        ...(c.out ? { out: c.out } : {}),
        ...(c.inactive ? { inactive: true } : {}),
        ...(exemptIds.has(c.player_id) ? { exempt: true as const } : {}),
        ...(tieReason(c) ? { tieReason: tieReason(c) } : {}),
        ...(forms?.forms.has(c.player_id) ? { form: forms.forms.get(c.player_id)! } : {}),
        slots: c.rounds_by_slot ?? [],
      })),
      tie: ws.tie_at_cut ?? null,
      ...(ws.num_rounds != null ? { numRounds: ws.num_rounds } : {}),
      ...(ws.rounds_owed ? { owed: ws.rounds_owed } : {}),
      reasons: Object.fromEntries(reasons.rows.map((r) => [r.player_id, { status: r.status, reason: r.reason }])),
      corrections: fixes.rows.map((r) => ({
        player_id: r.player_id,
        round_number: r.round_number,
        previous_total: r.previous_total,
        total_score: r.total_score,
        note: r.note,
        corrected_at: r.corrected_at,
        by: coachNames.get(r.corrected_by) ?? null,
      })),
      adjustable: !reasons.missing && !fixes.missing,
      roundPars: pars,
      ...((state === 'open' || state === 'scoring') && parseStatus(ws.status) !== 'completed' ? { atClose: movesWhenSelecting(ws, exemptions.exemptions) } : {}),
      ...(forms?.error ? { formError: true as const } : {}),
    },
  };
}

/** Whose place changes when the coach starts selecting, by name: worked out as the server's close does it (loader.ts placesAtClose). */
function movesWhenSelecting(ws: QualifyingWorkspace, exemptions: QualifierExemption[]): ChQClosingMoves {
  const names = new Map(ws.candidates.map((c) => [c.player_id, fullName({ first_name: c.player_first_name, last_name: c.player_last_name })]));
  const named = (ids: string[]) => ids.map((id) => names.get(id) ?? '').filter(Boolean);
  const { placed } = exemptAtClose(exemptions, {
    entered: new Set(ws.candidates.filter((c) => !c.out).map((c) => c.player_id)),
    picked: new Set(ws.candidates.filter((c) => c.selection?.selection_type === 'coach_pick').map((c) => c.player_id)),
    slots: ws.selection_slots_coach_pick,
  });
  const exempt = placed.map((e) => e.playerId);
  const moves = placesAtClose(ws.candidates, {
    tieRule: ws.tie_rule ?? 'coach',
    top_n: Math.max(0, ws.selection_slots_total - ws.selection_slots_coach_pick),
    exempt: new Set(exempt),
  });
  const field = ws.candidates.filter((c) => !c.out && c.rounds_completed > 0);
  const nine = field.some((c) => c.holes_counted == null) ? named(field.filter((c) => c.holes_counted != null).map((c) => c.player_id)) : [];
  return { gain: named(moves.gain), lose: named(moves.lose), tied: named(moves.tie), exempt: named(exempt), ...(nine.length ? { nine } : {}) };
}

/**
 * KB-1: each round's par for the correction sheet, as the qualifier's page works it out (D-33): the round courses with
 * their tees, and the rounds for the par they agree on. Never throws; a failed read is logged and makes the pars unknown
 * (or, for the rounds, leaves only the tees' pars).
 */
async function readAdjustPars(supabase: Supabase, qualifierId: string, numRounds: number): Promise<ChQRoundPar[]> {
  try {
    const [courseRes, rounds] = await Promise.all([
      supabase.from('golf_qualifier_round_courses').select('round_number, course_name, tee_id').eq('qualifier_id', qualifierId).order('round_number', { ascending: true }),
      readRounds(supabase, [qualifierId], 'qualifiers', 'coach'),
    ]);
    if (courseRes.error) chLogServer('qualifiers', 'adjustPars', courseRes.error, 'qualifiers');
    const courses = (courseRes.data ?? []) as Array<{ round_number: number; course_name: string | null; tee_id: string | null }>;
    const { tees, teesError } = courseRes.error ? { tees: new Map<string, TeeInfo>(), teesError: true } : await readTees(supabase, courses);
    return adjustRoundPars({ numRounds, courses, tees, rounds: rounds.error ? [] : rounds.rows.map(roundOfRow), unread: !!courseRes.error || teesError });
  } catch (err) {
    chLogServer('qualifiers', 'adjustPars', err, 'qualifiers');
    return adjustRoundPars({ numRounds, courses: [], tees: new Map(), rounds: [], unread: true });
  }
}

/** The team's coaches by user id, for "corrected by" (Q1). A failed read leaves the names out. */
async function readStaffNames(supabase: Supabase, teamId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('golf_team_coach_staff').select('coach:golf_coaches(user_id, full_name)').eq('team_id', teamId);
  if (error) chLogServer('qualifiers', 'staffNames', error, 'qualifiers');
  const out = new Map<string, string>();
  for (const row of (data ?? []) as Array<{ coach: { user_id: string | null; full_name: string | null } | null }>) {
    if (row.coach?.user_id && row.coach.full_name) out.set(row.coach.user_id, row.coach.full_name);
  }
  return out;
}
