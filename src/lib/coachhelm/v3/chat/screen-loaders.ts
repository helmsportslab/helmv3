/**
 * CoachHelm chat: the Clubhouse screens' loaders, as the tools see them.
 *
 * One number, one source: a figure a screen draws is read through the loader that screen calls, for the same window.
 * `src/lib` may not import `src/clubhouse`, so the route (app layer) binds the real functions and hands them in on
 * `ToolContext.loaders`. The shapes below are the parts of each loader's return value the tools read, written
 * structurally: the real return types (`ChPlayerProfile`, `ChTeamStats`, `ChRoster`, `ChTeamRounds`, `ChQList`,
 * `ChQDetailLoad`) are assignable to them, so a field renamed in a loader is a type error where the route binds it.
 *
 * What the route binds (each wrapped so a throw resolves to null: a failed read is reported as failed, never as empty):
 *
 *   playerFigures      loadPlayersFigures(sb, { timezone }, ids, window)              src/clubhouse/data/player-figures.ts
 *                        with a scope: the same calculation over `statsFilter` (route.ts), as that loader takes no filter
 *   puttBands          loadPlayerPuttBands(sb, { timezone }, id, window)              src/clubhouse/data/player-figures.ts
 *   teamStrokesGained  loadTeamStrokesGained(sb, { timezone, playerIds }, window)     src/clubhouse/data/team-sg.ts
 *   playerStats        loadPlayerProfile({ viewer, teamId, playerId, window: w === 'season' ? 'season' : 'last10',
 *                        filter: statsFilter(w, scope) })                             src/clubhouse/data/stats-player.ts
 *   teamStats          loadTeamStats({ teamId, window: w === 'season' ? 'season' : 'last10',
 *                        filter: statsFilter(w, scope) })                             src/clubhouse/data/stats-team.ts
 *                        statsFilter: `filterForFigureWindow(w)`, with the scope's kind of round and days laid over it when there is one
 *   teamDistance       loadSeasonRounds, cut as the Stats page cuts the rounds whose shots it reads (`puttScopeRounds`), then
 *                        getDetailedStats(playerId, those rounds) per active player    src/app/golf/actions/stats-data.ts
 *                        coach only
 *   roster             loadRoster({ teamId, coachId })                                src/clubhouse/data/roster.ts
 *   teamRounds         loadTeamRounds({ teamId })                                     src/clubhouse/data/team-rounds.ts
 *   myRounds           loadRoundsLibrary({ playerId, teamId })                        src/clubhouse/data/rounds.ts
 *                        a player only: their own Rounds page, bound to the signed-in player's id
 *   qualifierList      loadQualifierList({ role, teamId, playerId })     src/clubhouse/data/qualifiers.ts
 *   qualifierBoard     loadQualifierDetail({ role, teamId, playerId, qualifierId })   src/clubhouse/data/qualifiers.ts
 *   roundReview        loadRoundReview(roundId, viewer)                               src/clubhouse/data/round-review.ts
 *                        viewer: { role: 'coach', teamId } or { role: 'player', playerId, teamId }
 *   tournaments        loadTournamentsHome(await tourContext({ role: 'coach', teamId }))  src/clubhouse/data/tournaments.ts
 *                        coach only
 *
 * Not bound, and why: a course. The Course page's loader (`loadCourseHistory`) is one player's history at a course, keyed by the Rounds
 * page's course key and a window; `get_reference` topic course answers the team's scoring by hole for a course id, which no screen draws.
 *
 * `viewer` and `role` are the signed-in person's: a player's Stats page has no team column and a player's qualifier
 * board is the one a player sees, so the screen's own privacy rule travels with the loader.
 * Every loader is optional: a tool whose loader is missing says the figure could not be read.
 */
import type { GolfStats } from '@/lib/utils/golf-stats-calculator-shots';
import type { TeamSgSource } from './practice-reads';
import type { FigureWindow, PlayerFiguresSource, PuttBandsSource } from './read-tools';

/** The windows the Stats pages offer: each player's newest 5, 10 or 20 rounds that count, or this season. */
export type StatsWindow = FigureWindow;
export const STATS_WINDOWS = ['last5', 'last10', 'last20', 'season'] as const;

/**
 * The Stats sheet's filters laid over a window: one kind of round, and a stretch of days in place of the window. The route turns it into the
 * screen's own `ChFilter` (`withTypes`, `withRange`), so a filtered figure is the one the page shows with that filter on. A loader is
 * handed one only when something was asked (`stats-scope.ts`): with none, the call is exactly the page's default.
 */
export interface StatsScope {
  round_type?: 'practice' | 'qualifier' | 'tournament';
  /** Days, YYYY-MM-DD, both counted. */
  from?: string;
  to?: string;
}

type Legs = { tee: number | null; approach: number | null; around: number | null; putting: number | null };

/** One row of the Stats page's comparison table: the player, the team over the same window, and the Tour. */
export interface StatsComparisonRow {
  label: string;
  group: string;
  you: number | null;
  team: number | null;
  bench: number | null;
  unit: '' | '%' | ' ft';
  digits: number;
  lowerIsBetter: boolean;
  signed?: boolean;
  /** Why there is no value yet ("Needs 20 putts"). */
  floor?: string;
  early?: string;
  /** The canonical metric id (`metrics/registry.ts`) where the row has one. */
  metric?: string;
  /** What the value rests on, counted as the value was: the attempts behind a rate (`made` of `n`), the holes, shots or rounds behind an average. */
  sample?: { n: number; unit: 'rounds' | 'holes' | 'attempts' | 'shots'; noun: string; made?: number };
}

/** A count behind a rate. */
export type StatsCount = { made: number; of: number };
/** Strokes gained a round over one window, with the rounds behind it. */
export type StatsSgWindow = { total: number | null; tee: number | null; approach: number | null; around: number | null; putting: number | null; rounds: number };
export type StatsBest = { value: number; date: string; course: string } | null;

export interface StatsPuttBand {
  label: string;
  made: number;
  attempts: number;
  bench: number | null;
}

export interface StatsRoundRow {
  id: string;
  course: string;
  date: string;
  iso?: string;
  type: 'practice' | 'qualifier' | 'tournament' | null;
  holes: number;
  score: number;
  toPar: number | null;
  fairwaysPct: number | null;
  girPct: number | null;
  scramblePct: number | null;
  putts: number | null;
  sg: number | null;
  sgLegs: [number | null, number | null, number | null, number | null];
  /** The round's greens, fairways and scrambles as counts (null: none to count). Optional. */
  counts?: { gir: StatsCount | null; fairways: StatsCount | null; scrambling: StatsCount | null };
}

/** Stats, one player (`loadPlayerProfile`). */
/** The approach cells of the calculator's output the Stats page prints, and the counts behind them (`approachCells`, absent on a read made before it existed). */
export type DistanceStats = Partial<Pick<GolfStats, 'approachEff30_75' | 'approachEff75_100' | 'approachEff100_125' | 'approachEff125_150' | 'approachProx30_75' | 'approachProx75_100' | 'approachProx100_125' | 'approachProx125_150' | 'approachCells' | 'approachCellHoles' | 'approachCellRounds' | 'atgEffByDistanceLie' | 'atgCells'>>;

export interface PlayerStatsScreen {
  name: string;
  win: {
    rounds: number;
    avg: number | null;
    toPar: number | null;
    sgPerRound: number | null;
    sgRounds: number;
    sgLegs: Legs;
    holeRounds: number;
    lastRoundDate: string | null;
    /** How many of `sgRounds` had shots logged; the rest are estimated from the scorecard. Optional until the Stats loader exposes it: absent, nothing is printed. */
    sgShotRounds?: number;
  };
  /** The baseline this page's strokes gained is measured against, as the loader chose it (`SgBaselineKey`). Optional: absent, the reader takes the team's default from its gender. */
  sgBaseline?: 'pga_tour' | 'womens';
  season: { rounds: number; avg: number | null; toPar: number | null };
  teamAvg: number | null;
  puttBands: StatsPuttBand[] | null;
  rounds: StatsRoundRow[];
  comparisons: StatsComparisonRow[];
  extra: {
    toughest: { holes: Array<{ hole: number; par: number; avgToPar: number; plays: number; doublePlus: number }>; belowFloor: boolean; minPlays: number } | null;
    pressure: { gap: number | null; pressureRounds: number; practiceRounds: number };
    opening: { delta: number | null; rounds: number } | null;
    approach: Array<{ label: string; value: number | null; bench: number | null; shots: number; belowFloor: boolean; greenHitPct: number | null }> | null;
    holesError: boolean;
    approachError: boolean;
    puttsError: boolean;
    truncated: boolean;
    /** Personal bests over the window's 18-hole rounds (and its 9-hole rounds, apart). */
    bests?: { score: StatsBest; toPar: StatsBest; gir: StatsBest; putts: StatsBest };
    bests9?: { score: StatsBest; toPar: StatsBest; gir: StatsBest; putts: StatsBest } | null;
    /** This window against the one before it; null where Stats has no earlier window (Season) or too few rounds. */
    compare?: { lastRounds: number; previousRounds: number; lastHoleRounds: number; previousHoleRounds: number; rows: Array<{ label: string; last: number | null; previous: number | null; unit: '' | '%'; digits: number; lowerIsBetter: boolean; se: number | null }> } | null;
    /** One point per round, oldest first: score and putts per 18, greens and fairways in percent. */
    series?: Record<'score' | 'gir' | 'fairway' | 'putts', Array<{ label: string; value: number; at?: string }>>;
    /** Strokes gained a round, total and by area, over the same two windows as `compare`. */
    sgCompare?: { last: StatsSgWindow; previous: StatsSgWindow } | null;
    /** The window's rounds by kind, practice included. */
    byType?: Array<{ type: 'tournament' | 'qualifier' | 'practice'; rounds: number; avg: number | null; toPar: number | null; sg: number | null; sgRounds: number; gir: StatsCount | null; fairways: StatsCount | null; scrambling: StatsCount | null; putts: number | null; puttRounds: number }>;
    /** Hole conversions over the window's scored holes: birdie or better on greens hit, par or better, birdie after a bogey or worse. */
    holeSplits?: { birdieConversion: StatsCount; parOrBetter: StatsCount; bounceBack: StatsCount; rounds: number } | null;
    /** How many of the window's rounds have their holes scored. */
    holeRounds?: number;
  };
  /** Of the window's rounds with strokes gained, how many were shot-tracked and how many estimated (Stats' own split). Null: the read failed or was not made. */
  sgMix?: { measured: number; estimated: number; estimatedCounted: boolean; unknown?: true } | null;
  /** The shot-level detail read: driving distance and putting by break. Null when it failed. */
  stats?: {
    drivingDistanceAvg: number | null;
    drivingDistanceShots?: number;
    puttingByBreak: Record<'left_to_right' | 'right_to_left' | 'straight' | 'multiple', { totalPutts: number; overallMakePct: number | null; makePct3_5: number | null; count3_5: number; makePct5_10: number | null; count5_10: number }>;
  } & DistanceStats | null;
  roundsError: boolean;
  statsError: boolean;
  cacheError: boolean;
}

/** One player's part of the team's strokes-to-hole-out table. */
export interface TeamDistancePart {
  player_id: string;
  /** The window's rounds scored hole by hole: the ones whose shots were read. */
  rounds: number;
  window_start: string | null;
  window_end: string | null;
  /** Null: this player's shots could not be read, which is not the same as having none. */
  stats: DistanceStats | null;
}

/** Team Stats (`loadTeamStats`). `legs` and `legTotals` run off the tee, approach, around the green, putting. */
export interface TeamStatsScreen {
  teamName: string;
  activeCount: number;
  roundCount: number;
  figures: Array<{ key: string; label: string; value: number | null; unit: '' | '%'; digits: number; delta: number | null; lowerIsBetter: boolean; context: string; note?: string; sample?: { n: number; made: number; unit: 'holes' | 'attempts'; noun: string }; early?: string }>;
  team: { sgMean: number | null; scoreMean: number | null };
  /** `sgRounds`: how many of a player's rounds their strokes gained rests on (`rounds` counts every one). Optional. */
  grid: Array<{ id: string; name: string; rounds: number; sgRounds?: number; legs: Array<number | null>; total: number | null; change: number | null; avg: number | null; last?: { score: number; toPar: number | null; label: string } | null }>;
  legTotals: Array<number | null>;
  putting: { bands: StatsPuttBand[]; putts: number } | null;
  bests: Array<{ label: string; playerId: string; name: string; value: string; meta: string }>;
  sgRounds: number;
  /** As on `PlayerStatsScreen`: how many of `sgRounds` had shots logged, and the baseline the loader used. Both optional. */
  sgShotRounds?: number;
  sgBaseline?: 'pga_tour' | 'womens';
  /** Team Stats' own split of its strokes gained rounds into shot-tracked and estimated. Optional. */
  sgMix?: { measured: number; estimated: number; estimatedCounted: boolean; unknown?: true } | null;
  roundsError: boolean;
  cacheError: boolean;
  puttsError: boolean;
}

/** Roster (`loadRoster`): each player's season, by Roster's rule (full rounds that count since 1 August, practice out). */
export interface RosterScreen {
  teamName: string;
  season: string | null;
  players: Array<{ id: string; name: string; status: 'active' | 'inactive'; rounds: number; avg: number | null; sgPerRound: number | null; sgLegs: Legs; trend: number[]; form: string }>;
  playersError: boolean;
  statsError: boolean;
  teamAvg: number | null;
}

export interface TeamRoundRow {
  id: string;
  date: string;
  course: string;
  type: 'practice' | 'tournament' | 'qualifier' | null;
  holes: number;
  score: number;
  toPar: number | null;
  putts: number | null;
  countable: boolean;
  playerId: string;
  player: string;
}

/**
 * Rounds, a player's own page (`loadRoundsLibrary`): every finished round they posted, practice included, and the ones still in
 * progress (the page reads at most 20 of those). `rounds.error`: the list did not load; it is never "no rounds".
 */
export interface MyRoundsScreen {
  rounds: { list: Array<Omit<TeamRoundRow, 'playerId' | 'player'> & { totalOnly?: boolean }>; error: boolean; unscored?: number };
  unfinished: { list: Array<{ id: string; date: string; course: string; type: TeamRoundRow['type']; holes: number }>; error: boolean };
}

/** Rounds, the team's list (`loadTeamRounds`). */
export interface TeamRoundsScreen {
  seasonStart: string;
  rounds: { list: TeamRoundRow[]; error: boolean; unscored?: number };
  rosterError: boolean;
  season: { rounds: number; players: number; avg: number | null; underPar: number; best: { score: number; toPar: number | null; player: string; course: string; date: string } | null };
}

/** Qualifiers, the list (`loadQualifierList`). */
export interface QualifierListScreen {
  items: Array<{
    id: string;
    name: string;
    status: string;
    startDate: string;
    endDate: string | null;
    course: string | null;
    numRounds: number;
    squad: number;
    picks: number;
    entrants: number;
    submitted: number;
    leaders: Array<{ playerId: string; name: string; position: string; played: number; toPar: number | null; move: number | null }>;
  }>;
  listError: boolean;
  standingsError: boolean;
}

/** Qualifiers, one board (`loadQualifierDetail`): the rows in the board's own order. */
export interface QualifierBoardScreen {
  id: string;
  name: string;
  status: string;
  selectionState: string;
  startDate: string;
  endDate: string | null;
  numRounds: number;
  squad: number;
  picks: number;
  entrants: number;
  board: {
    rows: Array<{ playerId: string; name: string; position: number | null; tied: boolean; played: number; toPar: number | null; total: number | null; avg: number | null; shortRounds: number; state: string | null }>;
    unscored: Array<{ playerId: string; name: string }>;
    /** How players level on to par and strokes are separated (F-04); left out reads as `coach`. */
    tieRule?: 'coach' | 'last_round';
  } | null;
  selections: Array<{ playerId: string; name: string; type: string; reasoning: string | null }> | null;
  entriesError: boolean;
  roundsError: boolean;
}

/** The Round page (`loadRoundReview`): one round as the review draws it. */
export interface RoundReviewScreen {
  /** The baseline this round's strokes gained is measured against, as the loader chose it. Optional. */
  sgBaseline?: 'pga_tour' | 'womens';
  id: string;
  playerId: string;
  playerName: string | null;
  date: string;
  course: string;
  type: string | null;
  holesPlayed: number;
  score: number | null;
  toPar: number | null;
  front: { score: number | null; toPar: number | null };
  back: { score: number | null; toPar: number | null };
  putts: number | null;
  fairways: { hit: number; of: number } | null;
  greens: { hit: number; of: number } | null;
  strokesGained: { total: number | null; tee: number | null; approach: number | null; around: number | null; putting: number | null } | null;
  recap: string | null;
  notes: string | null;
  coachNote: string | null;
  holes: Array<{ n: number; par: number | null; yards: number | null; score: number | null; putts: number | null; fairway: boolean | null; gir: boolean | null; penalties: number }>;
  holesError: boolean;
}
export type RoundReviewLoad = { kind: 'ok'; review: RoundReviewScreen } | { kind: 'notFound' } | { kind: 'inProgress' } | { kind: 'error' };

/** The Tournaments season home (`loadTournamentsHome`): every event of the seasons shown, oldest first. */
export interface TournamentsScreen {
  players: Array<{ id: string; name: string }>;
  events: Array<{
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    /** As the screen holds it: how many play, how many count, over how many holes (`TourFormat`). */
    format: { kind: string; players: number; counting: number; holes: number };
    kind: string;
    status: string;
    cancelled?: boolean;
    legacy: boolean;
    rounds: Array<{ number: number; date: string; status: string; par: number }>;
    playerRounds: Array<{ roundNumber: number; playerId: string; total: number | null; toPar: number | null; status: string }>;
    finish: { place: string; placeN: number; of: number } | null;
    lineup: { status: string; set: number; of: number };
  }>;
  errors: { events?: true };
}
export type TournamentsLoad = { kind: 'ready'; data: TournamentsScreen } | { kind: 'not_set_up' } | { kind: 'missing' } | { kind: 'failed' };

export interface ScreenLoaders {
  /** Stats' per-player figures for a window, with the team's pooled figures beside them. */
  playerFigures?: PlayerFiguresSource;
  /** Stats' six putting bands for one player and window. */
  puttBands?: PuttBandsSource;
  /** Team Stats' strokes gained for a window. */
  teamStrokesGained?: TeamSgSource;
  /** The Stats page of one player for a window. Null: it could not be read, or the player is not on the team. */
  playerStats?: (playerId: string, window: StatsWindow, scope?: StatsScope) => Promise<PlayerStatsScreen | null>;
  /** The Team Stats page for a window. */
  teamStats?: (window: StatsWindow, scope?: StatsScope) => Promise<TeamStatsScreen | null>;
  /**
   * The strokes-to-hole-out cells of every active player for a window, each from the calculator run the Stats page makes over the same
   * rounds. Null: the rounds could not be read. A coach's surfaces only: a player's loaders never carry it.
   */
  teamDistance?: (window: StatsWindow, scope?: StatsScope) => Promise<TeamDistancePart[] | null>;
  /** The Roster page: each player's season. */
  roster?: () => Promise<RosterScreen | null>;
  /** The Rounds page's team list. */
  teamRounds?: () => Promise<TeamRoundsScreen | null>;
  /** The signed-in player's own Rounds page. Bound for a player only. */
  myRounds?: () => Promise<MyRoundsScreen | null>;
  /** The Qualifiers list. */
  qualifierList?: () => Promise<QualifierListScreen | null>;
  /** One qualifier's board. */
  qualifierBoard?: (qualifierId: string) => Promise<QualifierBoardScreen | null>;
  /** One round as the Round page draws it, for the signed-in viewer. */
  roundReview?: (roundId: string) => Promise<RoundReviewLoad | null>;
  /** The Tournaments season home. */
  tournaments?: () => Promise<TournamentsLoad | null>;
}

/** The loaders on a tool context, whatever the engine's own (narrower) declaration of them says. */
export const screenLoaders = (ctx: { loaders: unknown }): ScreenLoaders => (ctx.loaders ?? {}) as ScreenLoaders;
