import { countsTowardAverage, toLibraryRound, type ChLibraryRound, type ChRoundListRow } from './rounds-shape';
import { FORMER_MEMBER } from '../lib/person-fallback';
import { mean } from '../lib/stats-signal';
import type { TourEventSuggestion } from '@/lib/golf/tournaments/suggest-event';
import type { ChUnsentRound } from './unsent-rounds';
import type { ChWaitingCorrection } from './waiting-corrections';

/**
 * The coach's Team rounds list: the data shapes and the pure steps that build them, kept apart from the server loader
 * (data/team-rounds.ts) so the preview and tests use the same code the page does. A row is the player Rounds library's
 * row (`ChLibraryRound`, one total and one season rule) with the player it belongs to.
 */

export type ChEventKind = 'tournament' | 'qualifier';
export type ChEventStatus = 'ok' | 'wd' | 'dq';

/** The event a round belongs to (RD-004): linked by the tournament player-round link or by `qualifier_id`. */
export interface ChRoundEvent {
  id: string;
  kind: ChEventKind;
  name: string;
  /** Which round of the event this was; null when the link does not say. */
  roundNumber: number | null;
  /** Rounds the event is planned for; null when unknown. */
  roundsCount: number | null;
  startDate: string;
  endDate: string;
  course: string | null;
  /** The player's standing in the event: `dq_pending` reads as `dq`. */
  status: ChEventStatus;
  wdAfterHole: number | null;
}

export interface ChTeamRound extends ChLibraryRound {
  playerId: string;
  /** The player's name as the roster shows it; "Former member" for one who left, whose name the team can no longer read. */
  player: string;
  /** The player is off the active roster (RND-C37): their round stays in the history and out of the season's figures. */
  former?: boolean;
  /** The event this round belongs to this season; null for practice and for rounds linked to none. Set once the links are read. */
  event: ChRoundEvent | null;
  /** golf_rounds.qualifier_id and qualifier_round_number: what links a round to a qualifier. Absent in older fixtures. */
  qualifierId?: string | null;
  qualifierRound?: number | null;
}

/** One round of a player's event: its number in the event, its card, and how many holes it was (nine never ranks as the best round over eighteen). */
export interface ChEventRound {
  n: number;
  roundId: string;
  score: number | null;
  toPar: number | null;
  holes: number | null;
}

/** One player's row on an event board. */
export interface ChEventEntry {
  playerId: string;
  player: string;
  /** The rounds with a score, in round order. */
  rounds: ChEventRound[];
  /** Strokes and to par over those rounds; null with no scored round (a WD with no card). */
  total: number | null;
  toPar: number | null;
  /** `dq_pending` shows as `dq`. */
  status: ChEventStatus;
  wdAfterHole: number | null;
  /** Null for a WD or DQ and for a card with no to-par. */
  position: number | null;
  tied: boolean;
}

/** One tournament or qualifier the team played this season, with its board. Events come newest first. */
export interface ChTeamEvent {
  /** 't:<tournament id>' or 'q:<qualifier id>'. */
  key: string;
  kind: ChEventKind;
  id: string;
  name: string;
  /** The one course every round was played on; null when they differ or none is known. */
  course: string | null;
  start: string;
  end: string;
  roundsPlanned: number | null;
  /** The most rounds any ranked player has in. */
  roundsPlayed: number;
  /** Where the board header opens (rebuiltHref); null renders plain text. */
  href: string | null;
  /** The tournament's tie rule (golf_tournaments.tiebreak); null on a qualifier. */
  tiebreak: 'ties_stand' | 'ncaa' | 'playoff' | 'card_playoff' | null;
  /** A qualifier that counts each player's best N rounds: a total is over those, not every plate shown. Left out, every round counts. */
  countBest?: number;
  board: ChEventEntry[];
}

export type ChTeamRoundRow = ChRoundListRow & {
  player_id: string;
  /** Which round of a qualifier this was, and when it was posted: the order of one player's rounds on one day. */
  qualifier_round_number?: number | null;
  qualifier_id?: string | null;
  created_at?: string | null;
};

export interface ChTeamSeason {
  /** 18-hole countable rounds since 1 August. */
  rounds: number;
  /** Players with at least one of them. */
  players: number;
  avg: number | null;
  /** Practice rounds among them: listed and counted here, but never in the average, under par or the low round. */
  practice: number;
  /** The rounds those figures read: `rounds` less `practice`. */
  scored: number;
  /** Rounds under par among the scored ones. */
  underPar: number;
  /** The best scored round by score to par, then by score; the lowest gross score when no round has a to-par. */
  best: { score: number; toPar: number | null; player: string; course: string; date: string } | null;
}

export interface ChTeamRounds {
  /** The team's name, for the page head; null when it did not load. */
  teamName: string | null;
  /** The season the figures cover starts here (yyyy-mm-dd). */
  seasonStart: string;
  /** `unscored`: completed rounds with no score at all, which the list can't draw and says so. Absent when none. */
  rounds: { list: ChTeamRound[]; error: boolean; unscored?: number };
  /** The roster read failed: the names (and so the list) are not trusted, and the page says so. */
  rosterError: boolean;
  /** Active players on the team, A to Z, for the filter. `graduationYear` is the class ("Class of 2027"); null when not set. */
  players: Array<{ id: string; name: string; graduationYear?: number | null }>;
  season: ChTeamSeason;
  /** This season's tournaments and qualifiers with their boards, newest first (RD-004). Empty when `eventsError`. */
  events: ChTeamEvent[];
  /** The events read failed: `events` is not "none played", and the Events tab says so and points to All. */
  eventsError: boolean;
  /** Qualifier and tournament rounds started and never posted (RND-C19); null when that read failed. Absent in older fixtures: none. */
  unsent?: ChUnsentRound[] | null;
  /** Changes to posted event rounds waiting for the coach (RND-C18); null when that read failed. Absent in older fixtures: none. */
  corrections?: ChWaitingCorrection[] | null;
  /** Unlinked tournament rounds that look like one event (RND-C36), with who played them; absent when there are none. */
  suggestion?: ChEventSuggestion | null;
}

export type ChEventSuggestion = TourEventSuggestion & { players: string[] };

/** Newest first, as the loader reads them. `names` is the active roster: a round of a player not on it is a former member's. */
export function toTeamRounds(rows: readonly ChTeamRoundRow[], names: ReadonlyMap<string, string>): { list: ChTeamRound[]; unscored: number } {
  const list: ChTeamRound[] = [];
  const raw = new Map(rows.map((row) => [row.id, row]));
  let unscored = 0;
  for (const row of rows) {
    const round = toLibraryRound(row);
    if (!round) {
      unscored += 1;
      continue;
    }
    list.push({
      ...round,
      playerId: row.player_id,
      player: names.get(row.player_id) ?? FORMER_MEMBER,
      ...(names.has(row.player_id) ? {} : { former: true }),
      // The links are read after the rounds (data/team-rounds.ts), which then fills this in.
      event: null,
      qualifierId: row.qualifier_id ?? null,
      qualifierRound: row.qualifier_round_number ?? null,
    });
  }
  // Newest day first. Inside a day, one player's rounds stay together, in the order they were played: round 1 above round 2.
  const played = (r: ChTeamRound) => raw.get(r.id)?.qualifier_round_number ?? Number.MAX_SAFE_INTEGER;
  const posted = (r: ChTeamRound) => raw.get(r.id)?.created_at ?? '';
  list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.player.localeCompare(b.player) || a.playerId.localeCompare(b.playerId) || played(a) - played(b) || posted(a).localeCompare(posted(b)) || a.id.localeCompare(b.id)));
  return { list, unscored };
}


/** The team's season figures from the listed rounds: countable, 18 holes, since `since` (the rule the player's Rounds season uses). */
export function teamSeasonFrom(list: readonly ChTeamRound[], since: string): ChTeamSeason {
  // The current team's figures, as on Home, Stats and Roster: a former member's rounds are history, not this season's average.
  const s = list.filter((r) => !r.former && r.countable && r.holes === 18 && r.date >= since);
  // Practice stays out of the figures, as on Roster, Home and Stats (`countsForScoring`) and on the player's own Rounds (`seasonFrom`).
  const scored = s.filter(countsTowardAverage);
  const withPar = scored.filter((r): r is ChTeamRound & { toPar: number } => r.toPar != null);
  // The low round is by score to par; a season with no to-par at all falls back to the lowest gross score, so the tile isn't blank.
  const best: ChTeamRound | null = withPar.length
    ? withPar.reduce((m, r) => (r.toPar < m.toPar || (r.toPar === m.toPar && r.score < m.score) ? r : m))
    : scored.length
      ? scored.reduce((m, r) => (r.score < m.score ? r : m))
      : null;
  return {
    rounds: s.length,
    players: new Set(s.map((r) => r.playerId)).size,
    avg: mean(scored.map((r) => r.score)),
    practice: s.length - scored.length,
    scored: scored.length,
    underPar: withPar.filter((r) => r.toPar < 0).length,
    best: best ? { score: best.score, toPar: best.toPar ?? null, player: best.player, course: best.course, date: best.date } : null,
  };
}
