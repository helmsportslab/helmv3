/**
 * CoachHelm Ask digests: the shapes.
 *
 * After a tournament or a qualifier finishes, each coach on the team's staff gets a short digest (two to six lines) at the top of Ask.
 * Every line opens Ask with a prefilled question about its player or topic. The figures are computed server-side by the cron from the
 * screens' own loaders (`src/clubhouse/data/ask-digest.ts`, bound by the route: `src/lib` does not import Clubhouse); the model only
 * words the lines, and the template wording stands whenever it does not.
 *
 * Owner rule (memory "No division comparison"): a player is compared with their own season and the team, never with a division, a level,
 * a conference or high-school golf. Nothing here carries such a figure, and the wording check refuses a line that names one.
 */

export type DigestEventKind = 'tournament' | 'qualifier';

export type DigestLegs = { tee: number | null; approach: number | null; around: number | null; putting: number | null };

/** One window of one player's figures, as Stats computes them (`figuresOfWindow` / `playerFiguresOver`). */
export interface DigestWindowFigures {
  rounds: number;
  /** Mean score per round over the window's rounds (Stats' scoring average). */
  scoring: number | null;
  /** Strokes gained total per round, over the rounds that have it. */
  sg: number | null;
  sgRounds: number;
  legs: DigestLegs;
}

export interface DigestPlayer {
  id: string;
  /** First name, for the line ("Ava: 71.5 a round here ..."). */
  first: string;
  /** Full name, for the prefilled question (Ask finds the player by it). */
  name: string;
  event: DigestWindowFigures;
  season: DigestWindowFigures;
}

export interface DigestQualifierOutcome {
  /** 'selected' once the coach confirmed the squad. */
  confirmed: boolean;
  /** Places decided on score (squad size minus the coach's picks). */
  topScore: number;
  picks: number;
  /** Who holds the places on score, in board order. */
  inside: Array<{ playerId: string; first: string }>;
  /** The first player outside the places on score, and by how many strokes. Null when nobody is just outside or the gap is unknown. */
  bubble: { playerId: string; first: string; name: string; strokes: number } | null;
}

/** Everything a digest is built from: computed by the route's sources, never by the model. */
export interface DigestEventFigures {
  kind: DigestEventKind;
  eventId: string;
  eventName: string;
  /** ISO instant the event counted as finished (made official, the qualifier completed, or its last day). */
  finishedAt: string;
  players: DigestPlayer[];
  /** The players who played, pooled: their scoring here and over the season (same calculation as a player's). */
  team: { event: number | null; season: number | null; players: number };
  /** The event's lowest round to par, as the event's own screen has it. */
  bestRound: { playerId: string; first: string; name: string; round: number; total: number; toPar: number } | null;
  /** Tournaments: the hole that moved the team's score most over the event (the desk's story). */
  swingHole: { hole: number; toPar: number } | null;
  qualifier: DigestQualifierOutcome | null;
}

export type DigestLineKind = 'qualifier' | 'bubble' | 'above' | 'below' | 'sg' | 'round' | 'hole' | 'team';

export interface DigestLine {
  /** Stable within a digest: the model's wording comes back keyed by it. */
  id: string;
  kind: DigestLineKind;
  text: string;
  /** What the line puts in Ask's message box (never sent on its own). */
  question: string;
  playerId?: string;
  /** Every player the text names when it names more than one (the qualifier's squad line), so consent can be checked for each. */
  playerIds?: string[];
  /** Every figure the text prints, exactly as printed: the model's wording must keep each one and add no other number. */
  figures: string[];
  /** The player's first name when the line is about one player: the wording must keep it. */
  first?: string;
}

export type DigestWording = 'template' | 'pending' | 'model';

/** A stored digest, as the card reads it. */
export interface DigestRecord {
  id: string;
  teamId: string;
  coachId: string;
  eventKind: DigestEventKind;
  eventId: string;
  eventName: string;
  finishedAt: string;
  lines: DigestLine[];
  wording: DigestWording;
}

/** The fewest lines worth a digest, and the most it ever shows (owner: "4-6 lines"; a thin event gets fewer, never filler). */
export const DIGEST_MIN_LINES = 2;
export const DIGEST_MAX_LINES = 6;

/** An event that finished longer ago than this gets no digest: a first deploy does not backfill the season. */
export const DIGEST_LOOKBACK_HOURS = 72;
