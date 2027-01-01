import { countsTowardAverage } from './rounds-shape';
import type { ChEventEntry, ChEventKind, ChEventStatus, ChRoundEvent, ChTeamEvent, ChTeamRound } from './team-rounds-shape';
import { FORMER_MEMBER } from '../lib/person-fallback';
import { mean } from '../lib/stats-signal';
import { rebuiltHref } from '../shell/nav';
import { buildBoard, parseStatus, roundOfRow, type ChQBoard, type ChQEntrant, type ChQRound, type ChQRow } from '../screens/qualifiers/model';
import { ncaaPlayerTiebreak, placeField, type ChTourPlayerTieInput, type ChTourTiebreak } from '../screens/tournaments/standings';
import { slottedRounds } from '@/lib/coachhelm/v3/qualifying/ranking';
import { formatPlace } from '../lib/format';

/**
 * Team rounds events (RD-004): the season's rounds grouped into one board per tournament or qualifier, the player form
 * the filter shows. Pure and server-safe (no React, no server import): the
 * loader (data/team-rounds.ts) runs `buildSeason` on the server and the screen runs the same functions on the client.
 *
 * A qualifier's board is the qualifier page's own (`loadSeasonBoards`, data/qualifiers.ts): its rules, corrections and withdrawn
 * players, so the two pages show one order. Handed none (the preview), it is `buildBoard` over the listed rounds.
 * Tournament boards place with `placeField` on the same keys (to par, then strokes, as one number) and the tournament's own
 * tiebreak. WD and DQ rows sit last, unranked.
 */

/** The tournament a player-round link belongs to (golf_tournaments). */
export interface ChTourLinkTournament {
  id: string;
  name: string | null;
  start_date: string;
  end_date: string;
  rounds_count: number | null;
  event_kind?: string | null;
  tiebreak?: string | null;
}

type TourRound = { round_number: number | null; tournament_id: string; t: ChTourLinkTournament | ChTourLinkTournament[] | null };

/** One golf_tournament_player_rounds row with its round and tournament embedded, as the loader reads it. */
export interface ChTourLinkRow {
  round_id: string | null;
  player_id: string;
  /** 'ok' | 'wd' | 'dq' | 'dq_pending'. */
  status: string;
  wd_after_hole: number | null;
  /** Not used: a WD or DQ row's score comes from the player's own round. */
  entered_total?: number | null;
  tround: TourRound | TourRound[] | null;
}

/** One golf_qualifiers row. */
export interface ChQualifierRow {
  id: string;
  name: string | null;
  status: string | null;
  start_date: string;
  end_date: string | null;
  num_rounds: number | null;
  course_name?: string | null;
  /** The qualifier page's board for it, read by the loader. */
  board?: ChQBoard | null;
}

export interface ChSeasonInput {
  /** Every listed round, newest first (earlier seasons too: they are dropped here by date). */
  rounds: readonly ChTeamRound[];
  tourLinks: readonly ChTourLinkRow[];
  qualifiers: readonly ChQualifierRow[];
  /** yyyy-mm-dd: the season's first day in the team's zone (`seasonStartDate`). */
  seasonStart: string;
  /** Names for a WD or DQ player whose card has no score and so is not in `rounds`. */
  players?: ReadonlyArray<{ id: string; name: string }>;
  /** Where an event's board header opens; defaults to `eventHref`. */
  hrefFor?: (kind: ChEventKind, id: string) => string | null;
}

export interface ChTeamSeasonSections {
  /** Newest first. */
  events: ChTeamEvent[];
  /** Each season round that belongs to an event, by round id. */
  roundEvents: Map<string, ChRoundEvent>;
  /** Counted rounds with no event: the "Other counted rounds" section. Newest first. */
  other: ChTeamRound[];
  /** Practice rounds this season (rounds the averages leave out), newest first. */
  practice: ChTeamRound[];
}

const NO_COURSE = 'Course not recorded';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The event board header's link: the tournament desk or the qualifier page, only where that screen is rebuilt. */
export function eventHref(kind: ChEventKind, id: string): string | null {
  // The same paths as TOUR_ROUTES.desk / .qualifier (screens/tournaments/paths.tsx, a client module this server-safe file
  // can't import); team-events.test.ts holds the two equal.
  return rebuiltHref(kind === 'tournament' ? `/golf/dashboard/tournaments/${id}` : `/golf/dashboard/qualifiers/${id}`);
}

const one = <T>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

function statusOf(s: string | null | undefined): ChEventStatus {
  return s === 'wd' ? 'wd' : s === 'dq' || s === 'dq_pending' ? 'dq' : 'ok';
}

function tiebreakOf(s: string | null | undefined): ChTourTiebreak {
  return s === 'ncaa' || s === 'playoff' || s === 'card_playoff' ? s : 'ties_stand';
}

/** "Oct 5" from a yyyy-mm-dd. */
function dayLabel(d: string): string {
  const m = Number(d.slice(5, 7));
  const day = Number(d.slice(8, 10));
  return `${MONTHS[m - 1] ?? ''} ${day}`.trim();
}

const fallbackName = (kind: ChEventKind, start: string) => `${kind === 'tournament' ? 'Tournament' : 'Qualifier'} · ${dayLabel(start)}`;

/** The one course every round was played on; null when they differ or none is known. */
function sharedCourse(rounds: ReadonlyArray<Pick<ChTeamRound, 'course'>>): string | null {
  const names = new Set(rounds.map((r) => r.course).filter((c) => c && c !== NO_COURSE));
  return names.size === 1 ? [...names][0]! : null;
}

interface Member {
  playerId: string;
  round: ChTeamRound | null;
  /** The round's number in the event, when the link says. */
  n: number | null;
  status: ChEventStatus;
  wdAfterHole: number | null;
}

interface Draft {
  kind: ChEventKind;
  id: string;
  name: string;
  start: string;
  end: string;
  roundsPlanned: number | null;
  tiebreak: ChTourTiebreak | null;
  status: string | null;
  members: Member[];
  board?: ChQBoard | null;
}

const compareName = (a: string, b: string) => a.localeCompare(b);

/** Strokes and to par over a player's scored rounds; to par is null when any of them has none. */
function sumRounds(rounds: ChEventEntry['rounds']): { total: number | null; toPar: number | null } {
  if (!rounds.length) return { total: null, toPar: null };
  const total = rounds.reduce((s, r) => s + (r.score ?? 0), 0);
  const toPar = rounds.every((r) => r.toPar != null) ? rounds.reduce((s, r) => s + (r.toPar ?? 0), 0) : null;
  return { total, toPar };
}

// To par first, then strokes, as one number: placeField then orders and ties on exactly the qualifier rule's two keys.
const KEY_SCALE = 100_000;

function tournamentBoard(draft: Draft, names: ReadonlyMap<string, string>): { board: ChEventEntry[]; roundsPlayed: number } {
  const byPlayer = new Map<string, Member[]>();
  for (const m of draft.members) byPlayer.set(m.playerId, [...(byPlayer.get(m.playerId) ?? []), m]);
  const entries: ChEventEntry[] = [];
  for (const [playerId, ms] of byPlayer) {
    const rounds = ms
      .filter((m): m is Member & { round: ChTeamRound } => m.round != null)
      .map((m, i) => ({ n: m.n ?? i + 1, roundId: m.round.id, score: m.round.score as number | null, toPar: m.round.toPar, holes: m.round.holes }))
      .sort((a, b) => a.n - b.n);
    const status: ChEventStatus = ms.some((m) => m.status === 'dq') ? 'dq' : ms.some((m) => m.status === 'wd') ? 'wd' : 'ok';
    const wd = ms.find((m) => m.status === status && status !== 'ok');
    const name = ms.find((m) => m.round)?.round?.player ?? names.get(playerId) ?? 'Unnamed player';
    // A round with no score is left out of the board; a WD or DQ keeps its row even with none.
    if (status === 'ok' && !rounds.length) continue;
    entries.push({ playerId, player: name, rounds, ...sumRounds(rounds), status, wdAfterHole: wd?.wdAfterHole ?? null, position: null, tied: false });
  }

  const field = entries.filter((e) => e.status === 'ok');
  const roundsPlayed = field.reduce((m, e) => Math.max(m, e.rounds.length), 0);
  const ranked = field.filter((e) => e.toPar != null);
  const unranked = field.filter((e) => e.toPar == null).sort((a, b) => compareName(a.player, b.player));
  const complete = ranked.filter((e) => e.rounds.length >= roundsPlayed);
  const short = ranked.filter((e) => e.rounds.length < roundsPlayed);
  const tiebreak = draft.tiebreak ?? 'ties_stand';

  const place = (group: ChEventEntry[], offset: number): ChEventEntry[] => {
    const rows: ChTourPlayerTieInput[] = group.map((e) => ({
      id: e.playerId,
      total: e.toPar! * KEY_SCALE + (e.total as number),
      rounds: Array.from({ length: Math.max(0, ...e.rounds.map((r) => r.n)) }, (_, i) => e.rounds.find((r) => r.n === i + 1)?.score ?? null),
    }));
    const places = placeField(rows, tiebreak, tiebreak === 'ncaa' ? ncaaPlayerTiebreak : undefined);
    const by = new Map(group.map((e) => [e.playerId, e]));
    return places
      .map((p) => Object.assign(by.get(p.id)!, { position: (p.place as number) + offset, tied: p.tied }))
      .sort((a, b) => a.position! - b.position! || compareName(a.player, b.player));
  };

  const ordered = [...place(complete, 0), ...place(short, complete.length), ...unranked];
  // WD and DQ sit last, unranked, by name; one with no score at all goes below the ones that have a card.
  const out = entries
    .filter((e) => e.status !== 'ok')
    .sort((a, b) => Number(a.total == null) - Number(b.total == null) || compareName(a.player, b.player));
  return { board: [...ordered, ...out], roundsPlayed };
}

/** The board over the listed rounds alone, for a caller that read none. */
function listedBoard(draft: Draft): ChQBoard {
  const entrants = new Map<string, ChQEntrant>();
  const qrounds: ChQRound[] = [];
  for (const m of draft.members) {
    if (!m.round) continue;
    entrants.set(m.playerId, { playerId: m.playerId, name: m.round.player, classYear: null });
    qrounds.push(
      roundOfRow({
        id: m.round.id,
        player_id: m.playerId,
        qualifier_round_number: m.round.qualifierRound ?? null,
        total_score: m.round.score,
        score_to_par: m.round.toPar,
        round_date: m.round.date,
        course_name: m.round.course,
        holes_played: m.round.holes,
      }),
    );
  }
  return buildBoard({
    entrants: [...entrants.values()],
    rounds: qrounds,
    squad: 0,
    picks: 0,
    status: parseStatus(draft.status),
    selectionState: 'open',
    selections: null,
    ...(draft.roundsPlanned != null ? { numRounds: draft.roundsPlanned } : {}),
  });
}

const OUT_STATUS = { withdrawn: 'wd', disqualified: 'dq' } as const;

/** `show`: the players this page lists; the rest keep their places on the qualifier page and are left off here. */
function qualifierBoard(draft: Draft, names: ReadonlyMap<string, string>, show: ReadonlySet<string> | null): { board: ChEventEntry[]; roundsPlayed: number; countBest: number | null } {
  const board = draft.board ?? listedBoard(draft);
  const holesOf = new Map(draft.members.flatMap((m) => (m.round ? [[m.round.id, m.round.holes] as const] : [])));
  const entry = (row: ChQRow): ChEventEntry => {
    // The rounds that count, in the slot each fills (the qualifier page's own rule), so a round with no stored number is not drawn twice.
    const counted = row.rounds.filter((r) => r.total != null && r.toPar != null);
    const slots = slottedRounds(counted.map((r) => ({ number: r.numbered === false ? null : r.number, total: r.total, toPar: r.toPar })), draft.roundsPlanned);
    const rounds = slots.map((s) => ({ n: s.slot, roundId: counted[s.index]!.id, score: counted[s.index]!.total, toPar: counted[s.index]!.toPar, holes: holesOf.get(counted[s.index]!.id) ?? null })).sort((a, b) => a.n - b.n);
    // The qualifier's own board still names a player who left; this page calls them "Former member" in every list.
    const player = names.get(row.playerId) === FORMER_MEMBER ? FORMER_MEMBER : row.name;
    return { playerId: row.playerId, player, rounds, total: row.total, toPar: row.toPar, status: row.out && row.out !== 'left' ? OUT_STATUS[row.out] : 'ok', wdAfterHole: null, position: row.position, tied: row.tied };
  };
  const listed = (rows: readonly ChQRow[]) => rows.filter((r) => !show || show.has(r.playerId)).map(entry);
  const field = listed(board.rows);
  // A player who withdrew, was disqualified or has left the team sits below the field with no place, as on the qualifier page. One who
  // left is here only where the page lists their rounds (RND-C37).
  const out = listed(board.out ?? []);
  return { board: [...field, ...out], roundsPlayed: (field.length ? field : out).reduce((m, e) => Math.max(m, e.rounds.length), 0), countBest: board.countBest ?? null };
}

/**
 * The season's rounds sorted into events, Other counted rounds and Practice (build order step 1). A round with a tournament link goes to that
 * tournament; one with `qualifier_id` to that qualifier; if it has both, the tournament wins and the round is not counted under
 * the qualifier. Practice rounds (the ones the averages leave out) never join an event. A qualifier is in the season when
 * its end (else start) date is on or after `seasonStart`.
 */
export function buildSeason(input: ChSeasonInput): ChTeamSeasonSections {
  const { seasonStart } = input;
  const hrefFor = input.hrefFor ?? eventHref;
  const all = new Map(input.rounds.map((r) => [r.id, r]));
  const season = input.rounds.filter((r) => r.date >= seasonStart);
  const names = new Map<string, string>([...(input.players ?? []).map((p) => [p.id, p.name] as const), ...input.rounds.map((r) => [r.playerId, r.player] as const)]);

  const drafts = new Map<string, Draft>();
  const linked = new Set<string>();

  for (const link of input.tourLinks) {
    const tr = one(link.tround);
    const t = tr ? one(tr.t) : null;
    if (!tr || !t) continue;
    const round = link.round_id ? (all.get(link.round_id) ?? null) : null;
    if (link.round_id && round && round.date < seasonStart) continue;
    // A link with no round in the list (a WD entered by the coach) is in the season when its tournament is.
    if (!round && (t.end_date ?? t.start_date) && String(t.end_date ?? t.start_date).slice(0, 10) < seasonStart) continue;
    // A card with no score isn't in the list: only a WD or DQ keeps a row for it.
    const status = statusOf(link.status);
    if (!round && status === 'ok') continue;
    if (round && !countsTowardAverage(round)) continue;
    const key = `t:${t.id}`;
    const draft =
      drafts.get(key) ??
      ({
        kind: 'tournament',
        id: t.id,
        name: t.name?.trim() || fallbackName('tournament', t.start_date),
        start: t.start_date,
        end: t.end_date,
        roundsPlanned: t.rounds_count,
        tiebreak: tiebreakOf(t.tiebreak),
        status: null,
        members: [],
      } satisfies Draft);
    draft.members.push({ playerId: link.player_id, round, n: tr.round_number, status, wdAfterHole: link.wd_after_hole });
    drafts.set(key, draft);
    if (round) linked.add(round.id);
  }

  const qualifiers = new Map(
    input.qualifiers.filter((q) => (q.end_date ?? q.start_date) >= seasonStart).map((q) => [q.id, q] as const),
  );
  for (const r of season) {
    if (linked.has(r.id) || !r.qualifierId || !countsTowardAverage(r)) continue;
    const q = qualifiers.get(r.qualifierId);
    if (!q) continue;
    const key = `q:${q.id}`;
    const draft =
      drafts.get(key) ??
      ({
        kind: 'qualifier',
        id: q.id,
        name: q.name?.trim() || fallbackName('qualifier', q.start_date),
        start: q.start_date,
        end: q.end_date ?? q.start_date,
        roundsPlanned: q.num_rounds,
        tiebreak: null,
        status: q.status,
        members: [],
        board: q.board,
      } satisfies Draft);
    draft.members.push({ playerId: r.playerId, round: r, n: r.qualifierRound ?? null, status: 'ok', wdAfterHole: null });
    drafts.set(key, draft);
    linked.add(r.id);
  }

  const events: ChTeamEvent[] = [];
  const roundEvents = new Map<string, ChRoundEvent>();
  const show = input.players ? new Set(input.players.map((p) => p.id)) : null;
  for (const draft of drafts.values()) {
    const { board, roundsPlayed, countBest } = draft.kind === 'tournament' ? { ...tournamentBoard(draft, names), countBest: null } : qualifierBoard(draft, names, show);
    if (!board.length) continue;
    const course = sharedCourse(draft.members.flatMap((m) => (m.round ? [m.round] : [])));
    events.push({
      key: `${draft.kind === 'tournament' ? 't' : 'q'}:${draft.id}`,
      kind: draft.kind,
      id: draft.id,
      name: draft.name,
      course,
      start: draft.start,
      end: draft.end,
      roundsPlanned: draft.roundsPlanned,
      roundsPlayed,
      href: hrefFor(draft.kind, draft.id),
      tiebreak: draft.tiebreak,
      ...(countBest != null ? { countBest } : {}),
      board,
    });
    for (const m of draft.members) {
      if (!m.round) continue;
      roundEvents.set(m.round.id, {
        id: draft.id,
        kind: draft.kind,
        name: draft.name,
        roundNumber: m.n,
        roundsCount: draft.roundsPlanned,
        startDate: draft.start,
        endDate: draft.end,
        course,
        status: m.status,
        wdAfterHole: m.wdAfterHole,
      });
    }
  }
  events.sort((a, b) => (a.end < b.end ? 1 : a.end > b.end ? -1 : a.start < b.start ? 1 : a.start > b.start ? -1 : compareName(a.name, b.name)));

  const practice = season.filter((r) => !countsTowardAverage(r));
  const other = season.filter((r) => countsTowardAverage(r) && r.countable && !roundEvents.has(r.id));
  return { events, roundEvents, other, practice };
}

/** One board per tournament or qualifier the team played this season, newest first, each ranked. */
export function buildTeamEvents(input: ChSeasonInput): ChTeamEvent[] {
  return buildSeason(input).events;
}

/** The position column's text: "1", "T2", or "WD" / "DQ" for a row that doesn't rank. */
export function entryPosition(e: Pick<ChEventEntry, 'status' | 'position' | 'tied'>): string {
  if (e.status === 'wd') return 'WD';
  if (e.status === 'dq') return 'DQ';
  return formatPlace(e.position, e.tied);
}

/** A round the season's figures read (teamSeasonFrom's rule): countable, 18 holes, not practice. */
export const isCountedRound = (r: ChTeamRound) => r.countable && r.holes === 18 && countsTowardAverage(r);

/** Under this, the trend reads "about the same". */
export const TREND_SAME_BELOW = 0.4;
/** Counted rounds a trend needs: the newest 5 and at least one before them. */
export const TREND_MIN_ROUNDS = 6;
const TREND_WINDOW = 5;

export interface ChPlayerTrend {
  /** Earlier mean to par minus recent mean: positive means the player is better now. */
  change: number;
  direction: 'better' | 'worse' | 'same';
  /** How many rounds sit in the earlier set (5, or fewer when the player has 6 to 9). */
  earlier: number;
}

export interface ChPlayerForm {
  /** The last n counted rounds, newest first. The card draws them reversed (oldest on the left). */
  plates: ChTeamRound[];
  /** Counted rounds in the window the caller passed. */
  counted: number;
  /** Mean to par over those rounds; null with none. */
  avgToPar: number | null;
  /** Null under six counted rounds. */
  trend: ChPlayerTrend | null;
}

/** Newest first by day, and inside a day the later round (the input lists them in the order they were played). */
function newestFirst(list: readonly ChTeamRound[]): ChTeamRound[] {
  return list
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.date < b.r.date ? 1 : a.r.date > b.r.date ? -1 : b.i - a.i))
    .map((x) => x.r);
}

/**
 * A player's form from the listed rounds: the last `n` counted rounds (`isCountedRound`) from `since` on (the season's start;
 * left out, every round given), and the trend: the mean to par of the newest 5 against the mean of the up to 5 before
 * them, no overlap, with at least 6 counted rounds. A change under 0.4 is "same".
 */
export function playerForm(rounds: readonly ChTeamRound[], playerId: string, n: number, since?: string): ChPlayerForm {
  const counted = newestFirst(rounds.filter((r) => r.playerId === playerId && isCountedRound(r) && (since == null || r.date >= since)));
  const par = counted.filter((r): r is ChTeamRound & { toPar: number } => r.toPar != null);
  let trend: ChPlayerTrend | null = null;
  if (par.length >= TREND_MIN_ROUNDS) {
    const recent = mean(par.slice(0, TREND_WINDOW).map((r) => r.toPar))!;
    const before = par.slice(TREND_WINDOW, TREND_WINDOW * 2);
    const change = mean(before.map((r) => r.toPar))! - recent;
    trend = { change, direction: Math.abs(change) < TREND_SAME_BELOW ? 'same' : change > 0 ? 'better' : 'worse', earlier: before.length };
  }
  return { plates: counted.slice(0, Math.max(0, n)), counted: counted.length, avgToPar: mean(par.map((r) => r.toPar)), trend };
}
