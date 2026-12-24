import type { PulseItem, PulseSource } from '@/lib/coachhelm/v3/chat/program-pulse';
import type { ChReadEngine } from './coachhelm-engine-shape';
import type { ChPathLine } from './coachhelm-path';
import type { ChNotEnough } from './coachhelm-firm';
import type { ChLadderAreaId } from './coachhelm-ladder-shape';
import type { ChTeamPatterns } from './coachhelm-team-pattern';
import { plural, pluralWord } from '../lib/plural';

/**
 * CoachHelm's data shapes (Clubhouse P013) and the steps the screens share,
 * kept apart from the server loader (data/coachhelm.ts) and from the mapper
 * that turns generator output into these shapes (data/coachhelm-map.ts), so
 * the client screens, the preview and the tests all use the code the page does.
 *
 * Nothing here is computed from a model or invented: every field is a real
 * column or generator output (`golf_coach_insights.evidence`, the program
 * pulse), read by the existing delivery actions and only re-shaped.
 */

/** The three priorities the board draws. The database's `urgent` is `high` here. */
export type ChHelmPri = 'high' | 'medium' | 'low';

/** The visible lifecycle states (`applyInsightVisibility`); `reactivateInsight` restores to one of them. */
export type ChHelmLifecycle = 'detected' | 'matured' | 'addressed' | 'resolved';

/** A focus area already made from this insight (`golf_player_focus_areas.from_insight_id`). */
export type ChHelmAssigned = 'proposed' | 'active';

/**
 * What a card says (data/coachhelm-classify.ts): a `finding` to close, a `strength` that is working, or a `note`, which states no
 * finding at all (the generators looked and found nothing to fix, or the card describes a standing). A note is never assigned,
 * never counted as a signal and never drawn with a number it does not stand behind.
 */
export type ChKind = 'finding' | 'strength' | 'note';

/** A read older than the player's newest completed round: the day of that round, as the card says it ("Sep 30"). */
export interface ChStale {
  newestRound: string;
}

export interface ChHelmBar {
  label: string;
  /** 0 to 100. */
  pct: number;
  /** The side the finding is about, drawn amber. */
  weak: boolean;
}

/**
 * The read's number against its comparison, as the evidence ledger's rows say it (design call D8: the gauge and its track are cut;
 * the ledger states every number in words, so nothing is carried by a position or a colour).
 */
export interface ChHelmGauge {
  /** "23 pts" (the generator's own display). */
  you: string;
  /** "Tour 0.3" in place of a college comparison (Q-88: the Tour is the only benchmark); any other comparison keeps the generator's own label ("Your right-to-left make % (same band) 51%"). */
  cmp: string;
  /** "PGA Tour avg 0.3", when the generator carries a Tour value beside a comparison that is not a college one. */
  sec: string | null;
}

/**
 * The Tour an insight is graded against (Q-88: the Tour is the only benchmark, never a college one): the team's own tour, and
 * `golf_pga_standards.pga_tour_value` for each metric (the LPGA value on an LPGA row, so a women's team is never graded against
 * the men's). A metric the tour has no value for is not in `values`, and its college comparison is not drawn.
 */
export interface ChTourBaseline {
  tour: 'pga' | 'lpga';
  values: ReadonlyMap<string, number>;
}

/** How the ledger names the Tour. */
export const TOUR_LABEL: Record<ChTourBaseline['tour'], string> = { pga: 'Tour', lpga: 'LPGA Tour' };

export interface ChHelmEvidence {
  /** "Downhill penalty vs level putts (distance-controlled)". */
  label: string;
  bars: ChHelmBar[] | null;
  gauge: ChHelmGauge | null;
  /** "75 putts", "21 rounds". */
  sample: string;
  /** "90 days", "All rounds"; null when the generator gave no window. */
  window: string | null;
  /** "37 rounds since Feb 27": the rounds the read was made from; null (or absent) when it counts none. */
  span?: string | null;
  /** The confidence read: a level of three and its word (the canonical Solid, Early and Thin read, `lib/coachhelm/confidence-label.ts`); null when the evidence has none. Drawn as the word only. */
  read: { level: 1 | 2 | 3; word: string } | null;
  /** "As of Sep 30": the day the read was last refreshed, else the day its window ended; null when the row says neither. */
  asOf: string | null;
}

export interface ChHelmWeek {
  /** The attached drill's name; null when the text is the insight's own recommended action. */
  title: string | null;
  text: string | null;
  /** "12 min · intermediate". */
  meta: string | null;
}

export interface ChInsight {
  id: string;
  playerId: string;
  /** The read sheet's comparison bars: numbers, where the gauge above has only words. Team only with a pool of five or more (W-TEAM-11). */
  compare?: { own: number | null; team: number | null; tour: number | null; higherBetter: boolean; unit: string };
  /** The course a worst-holes read names (its signature `<player>:course_worst_holes:<course_id>`); null otherwise. */
  courseId?: string | null;
  /** The strokes a round at stake as a figure ("0.6"), only with an estimate (`strokesAtStake`). */
  stakes?: string | null;
  /** The team board's station: the raw category through `areaOf`; null for scoring, pressure and course management. */
  area?: ChLadderAreaId | null;
  /** "Putting", "Course management". */
  category: string;
  priority: ChHelmPri;
  /** What is working: better than the comparison the card draws, at low priority or encouraging, or a resolved insight. */
  strength: boolean;
  /** Finding, strength (`strength` above) or note. */
  kind: ChKind;
  /** Older than the player's newest completed round: drawn as out of date, never as current, and not counted as an open signal. */
  stale: ChStale | null;
  /** The coach already acknowledged it (`golf_coach_insights.status`), so it is not a fresh Priority. */
  acknowledged: boolean;
  title: string;
  /**
   * What a focus area made from this insight is saved with: the insight's own title, and its first sentence in the player's voice.
   * The focus area is the player's to read, so it never carries the coach's board's rewrite of the text ("Jonah is making").
   */
  assignAs: { title: string; description: string };
  /** The first sentence of the insight's own text. */
  lede: string;
  /** The rest of the text ("Why we think this"); null when there is none. */
  why: string | null;
  /** The generator's display of the headline number ("23 pts", "1.1"). */
  value: string;
  /** What that number counts, where the number alone does not say ("gap", "a round", "made", "of holes"); null otherwise. */
  valueUnit: string | null;
  evidence: ChHelmEvidence;
  /** The path line (design call D2, `coachhelm-path.ts`): the card's second line. Null for a note, which states no finding. */
  path: ChPathLine | null;
  week: ChHelmWeek | null;
  lifecycle: ChHelmLifecycle;
  /** The evidence's metric id, the focus area's target metric when assigned. */
  metric: string;
  /** The player's value for that metric now (`evidence.your_value`): a focus made from it starts here (CH13-22). */
  current: number | null;
  /** The focus-area type the category maps to. */
  areaType: string;
  assigned: ChHelmAssigned | null;
  /** The player declined a focus made from it and none stands now (CH13-23): Assign proposes it again, and says so. */
  declined: boolean;
  /**
   * A measured zero (`data/coachhelm-strokes.ts`): a strokes-gained baseline that came out at 0.0 strokes a round. The player's
   * Board leaves it out of its open reads and counts it among the reads in the Deep dive, which lists it. Absent is false.
   */
  measuredZero?: boolean;
  /** The support pass rated the read Not enough yet: it states nothing, so it sits in its own closed group. Set only when true. */
  learning?: boolean;
  /**
   * What the engine now knows about the read (`coachhelm-engine-shape.ts`): the claim ladder, the cause state, Cleared /
   * Contradicted / Under review, the verdict on its focus area and the audit lines. Absent on rows written before the engine wrote
   * them, so the card is exactly what it was.
   */
  engine?: ChReadEngine;
}

/** A focus area a coach proposed, waiting for this player to accept or decline it (`golf_player_focus_areas.status = 'proposed'`; Q-77). */
export interface ChProposal {
  id: string;
  title: string;
  /** The title of the insight it was made from, when that insight is on this page. */
  from: string | null;
  /** The proposing coach's user id, for "Tell coach why" after a decline; null when unknown, and then the link is not offered. */
  coachUserId?: string | null;
  /** The assigning coach's display name (`golf_coaches.full_name`); absent when the read failed, and the page says "Your coach". */
  coachName?: string;
  /** When it was proposed (ISO). */
  at?: string;
}

/**
 * Reads beside the cards that did not load. Present only when one failed, so a board that loaded whole is exactly what it was. The
 * cards are drawn without what the read would have said, and the screen says so (`BoardPartial`, `FocusStatusUnchecked`) instead
 * of drawing the gap as "none", "not assigned" or "not out of date".
 */
export interface ChBoardMissing {
  /** The attached drills' descriptions: "This week" has the drill's name and length, not its text. */
  drills?: true;
  /** The focus areas already made from the cards: whether one is Assigned is not known. */
  assigned?: true;
  /** The focus areas the player declined: whether Propose again is due is not known. */
  declined?: true;
  /** The day of each player's newest round: whether a read is older than it is not known. */
  newest?: true;
  /** The Tour's values, or the team they come from: the cards have no Tour comparison, and a strength may read as a finding. */
  tour?: true;
  /** The focus areas' verdicts: a card with a verdict is drawn without it, so a verdict that exists is not shown. */
  verdicts?: true;
  /** The coach's or player's own answers (Not this, Good read, Show later): the cards are drawn as unanswered, and a held read may be missing its hold. */
  corrections?: true;
}

/** The part of a board's reads that failed, or `undefined` when none did (the shape of a board that loaded whole). */
export function boardMissing(flags: { [K in keyof ChBoardMissing]: boolean } & { verdicts?: boolean; corrections?: boolean }): ChBoardMissing | undefined {
  const out: ChBoardMissing = {};
  for (const k of ['drills', 'assigned', 'declined', 'newest', 'tour', 'verdicts', 'corrections'] as const) if (flags[k]) out[k] = true;
  return Object.keys(out).length > 0 ? out : undefined;
}

export interface ChPlayerHelm {
  /** CoachHelm is turned off for this player: the coach's reason when there is one. Nothing else is read. */
  off: { reason: string | null } | null;
  /** The focus areas proposed to this player on their team. `error`: the read failed, never "nothing proposed". */
  proposals: { list: ChProposal[]; error: boolean };
  /** Ranked and deduplicated as the feed does (`getInsightsForPlayer`). `error`: the read failed, never "no insights". */
  insights: { list: ChInsight[]; error: boolean };
  /** Countable rounds posted, read only when there are no insights, so the empty state can say what to do; null when unknown. */
  rounds: number | null;
  /**
   * Rounds still to post before the pattern miner reads this player: its floor (the coach's `min_rounds_for_signal`, never under
   * the miner's own minimum) less the countable rounds in its lookback window. 0 once there are enough; null or absent when unknown.
   */
  roundsToGo?: number | null;
  /** What the cards were drawn without because a read beside them failed. */
  missing?: ChBoardMissing;
  /** Reads the recheck found cleared, one line each (04 example 5). Absent when none. */
  cleared?: string[];
  /** The player may ask for their own course plan (chs-21). Absent: not offered. */
  coursePlan?: boolean;
}

export type ChPulseIcon = 'calendar-x' | 'trending-up' | 'trending-down' | 'rsvp' | 'practice' | 'focus' | 'tasks' | 'roster' | 'flag';
export type ChPulseTone = 'warn' | 'soft' | 'good';

export interface ChPulseRow {
  id: string;
  headline: string;
  evidence: string;
  tone: ChPulseTone;
  icon: ChPulseIcon;
}

export interface ChCoachPlayer {
  id: string;
  name: string;
  /** Open signals: the player's visible insights after the feed's dedupe that are findings and current. A strength, a note and a stale read are not open signals; 0 when the top card is one of those. */
  count: number;
  /** The player's top-ranked insight: the row's line and the focus card. */
  top: ChInsight;
  /** This player's reads the recheck found cleared, one line each. Absent when none. */
  cleared?: string[];
}

/**
 * What a pulse read that failed leaves out, in the words the notice uses. The signals read is not here: neither the board nor Ask
 * draws that item (the page's subtitle says the same count), so its failure leaves no gap on screen.
 */
export type ChPulseMissing = 'rounds' | 'schedule' | 'tasks' | 'focus';

export const PULSE_MISSING_LABEL: Record<ChPulseMissing, string> = { rounds: 'rounds', schedule: 'the schedule', tasks: 'tasks', focus: 'focus areas' };

const PULSE_SOURCE_MISSING: Partial<Record<PulseSource, ChPulseMissing>> = { rounds: 'rounds', events: 'schedule', attendance: 'schedule', tasks: 'tasks', focus: 'focus' };

/** "Rounds", "Rounds and tasks", "Rounds, tasks and focus areas": what a pulse is missing, as the notices say it. */
export function pulseGapsLabel(missing: readonly ChPulseMissing[]): string {
  const words = missing.map((m) => PULSE_MISSING_LABEL[m]);
  const said = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** The gaps a pulse's failed reads leave (`ProgramPulse.failed`), each once. */
export function pulseMissing(failed: readonly PulseSource[] | undefined): ChPulseMissing[] {
  return [...new Set((failed ?? []).map((s) => PULSE_SOURCE_MISSING[s]).filter((m): m is ChPulseMissing => !!m))];
}

/** The reads each pulse item is made from: one that failed leaves the item missing, or untrue (no rounds read is "no player has a round"). */
const PULSE_ITEM_NEEDS: Array<[RegExp, PulseSource[]]> = [
  [/^coverage-/, ['rounds']],
  [/^movement-/, ['rounds']],
  [/^rsvp-/, ['events', 'attendance']],
  [/^prep-gap$/, ['events']],
  [/^focus-stalled$/, ['focus']],
  [/^tasks-overdue$/, ['tasks']],
];

/** The pulse's items without those made from a read that failed: what is left was found, never assumed. */
export function pulseItemsThatStand<T extends Pick<PulseItem, 'id'>>(items: readonly T[], failed: readonly PulseSource[] | undefined): T[] {
  if (!failed || failed.length === 0) return [...items];
  return items.filter((i) => !(PULSE_ITEM_NEEDS.find(([re]) => re.test(i.id))?.[1] ?? []).some((src) => failed.includes(src)));
}

/** The program pulse as the board draws it. `missing`: a read it is made from failed, so the rows are what was found and the board never says "nothing is flagged". */
export interface ChPulse {
  rows: ChPulseRow[];
  error: boolean;
  missing?: ChPulseMissing[];
}

/**
 * What the pulse's own read answers (it never rejects: `handled`, and a read that threw is `failed`, which the board draws as the
 * pulse not loading). The pulse is the longest chain on the page (a program-wide read of seven) and only the board's own pulse card
 * uses it, so the loader hands it over still on its way and the board draws it in its own Suspense beside the top card.
 */
export type ChPulseResult = { status: 'ok'; pulse: ChPulse } | { status: 'failed' };

export interface ChCoachHelmData {
  /** CoachHelm is turned off for this coach or team. Nothing else is read. */
  off: { by: 'user' | 'team' | 'global'; reason: string | null } | null;
  /** The team's active players. `error`: the roster read failed, never an empty team. */
  roster: { count: number; error: boolean };
  /** The loader answers the pulse still on its way (a promise, drawn in its own Suspense); a value is what the previews and tests hand the board. */
  pulse: ChPulse | Promise<ChPulseResult>;
  /** Players with at least one signal, most pressing first. */
  players: { list: ChCoachPlayer[]; error: boolean };
  /** Roster players with no insight yet. */
  withoutSignals: number;
  /** Their names, roster order (a player with no name on file is counted, not named); absent where the board cannot say. */
  withoutNames?: string[];
  /** The same players' ids, beside `withoutNames` in the same order, so each name can open that player's Standing (spec A). */
  withoutIds?: string[];
  /** What the cards were drawn without because a read beside them failed. */
  missing?: ChBoardMissing;
  /** Team pattern rows (supercharge Slice 7b); absent with nothing to show. */
  teamPatterns?: ChTeamPatterns;
  /** The coach may ask for a course plan for the chosen player. Absent: not offered. */
  coursePlan?: boolean;
  /**
   * Reads the support pass rated Not enough yet, held back from the cards into one collapsed line (`coachhelm-firm.ts`). Absent with
   * none held back. A player all of whose reads are held back has no card and is not in `withoutSignals`.
   */
  notEnough?: ChNotEnough;
}

/** Names said before the rest are counted: "A, B, C and 2 more". */
const WITHOUT_NAMED_MAX = 3;

/**
 * "Theo Marchetti has no insights yet.", "Theo Marchetti and Sam Whitfield have no insights yet.", "A, B, C and 2 more have no
 * insights yet."; with no names, the count alone. A player counted with no name on file is one of the "more".
 */
export function withoutSignalsLine(count: number, names: readonly string[] = []): string {
  return withoutSignalsRuns(count, names)
    .map((r) => (typeof r === 'number' ? names[r] : r))
    .join('');
}

/**
 * The same sentence as runs, so the board can draw each name as a link (spec A): a string is text, a number is the index of a name in
 * `names`. Joined, it is `withoutSignalsLine` exactly.
 */
export function withoutSignalsRuns(count: number, names: readonly string[] = []): Array<string | number> {
  if (count <= 0) return [''];
  const shown = names.slice(0, Math.min(WITHOUT_NAMED_MAX, count));
  if (shown.length === 0) return [`${plural(count, 'player has', 'players have')} no insights yet.`];
  const more = count - shown.length;
  const sep = (i: number) => (more > 0 ? (i === shown.length - 1 ? ` and ${more} more` : ', ') : i === shown.length - 1 ? '' : i === shown.length - 2 ? ' and ' : ', ');
  return [...shown.flatMap((_, i) => [i, sep(i)]), ` ${count === 1 ? 'has' : 'have'} no insights yet.`];
}

/**
 * The player's Board shows at most three reads that need work (the focus among them, the rest in "Also worth knowing") and one
 * that is working (supercharge 03 §2: working memory holds three to five items; production has a median of nine reads a player
 * and up to nineteen). The rest are counted and are a tap away in the Deep dive, which lists every one.
 */
export const NEEDS_MAX = 3;
export const WORKING_MAX = 1;
/** Items in the coach's "Since you were last here" line (design call D4: up to three). */
export const PULSE_MAX = 3;

export const PRI_LABEL: Record<ChHelmPri, string> = { high: 'Priority', medium: 'Worth closing', low: 'Minor' };

/** The pill a card wears: a class (colour is never the only carrier) and its word. */
export interface ChStance {
  cls: ChHelmPri | 'ok' | 'note' | 'stale' | 'done';
  word: string;
}

/**
 * Where a card stands. An out-of-date read says so first, then a note, then a strength (Working); a finding a focus area was already
 * made from, or the coach acknowledged, reads Assigned or Acknowledged, never as a fresh Priority; any other finding wears its priority.
 * `assigned` is the focus area made from it, from the board's own state (an assignment made in this visit) over what the page loaded.
 */
export function stanceOf(ins: ChInsight, assigned: ChHelmAssigned | null = ins.assigned): ChStance {
  if (ins.stale) return { cls: 'stale', word: 'Out of date' };
  if (ins.kind === 'note') return { cls: 'note', word: 'Note' };
  if (ins.kind === 'strength') return { cls: 'ok', word: 'Working' };
  if (assigned) return { cls: 'done', word: 'Assigned' };
  if (ins.acknowledged) return { cls: 'done', word: 'Acknowledged' };
  return { cls: ins.priority, word: PRI_LABEL[ins.priority] };
}

export { firstName } from '../lib/names';

const PRI_WEIGHT: Record<ChHelmPri, number> = { high: 3, medium: 2, low: 1 };

/**
 * The focus, the rest to look at, what is working, and how many reads the Board leaves to the Deep dive. The focus is the one the
 * viewer picked or, without a pick, the top-ranked insight that is not a strength (the feed's own order, never re-ranked). The
 * Board holds at most `NEEDS_MAX` findings (the focus counted when it is one) and `WORKING_MAX` strengths (a picked strength is
 * that one); the picked one leaves both lists and the one it replaced joins them. A measured zero (`ChInsight.measuredZero`) is
 * not one of the Board's open reads. `more` counts every read the Deep dive lists that the Board does not show, so the line that
 * points there is true: a note is in neither.
 */
export function partitionInsights(
  list: readonly ChInsight[],
  pickedId?: string | null,
): { focus: ChInsight | null; also: ChInsight[]; working: ChInsight[]; learning: ChInsight[]; more: number } {
  // A note states no finding, so it is neither the focus nor a row in either list.
  const stated = list.filter((i) => i.kind !== 'note');
  // A read still learning states nothing yet, so it never leads and is in neither list, picked or not.
  const learning = stated.filter((i) => i.learning && !i.measuredZero);
  const drawn = stated.filter((i) => !i.learning);
  const open = drawn.filter((i) => !i.measuredZero);
  const picked = pickedId ? open.find((i) => i.id === pickedId) : undefined;
  // A read that is out of date does not lead while a current finding exists; the feed's own order decides within each.
  const findings = [...open.filter((i) => i.kind === 'finding' && !i.stale), ...open.filter((i) => i.kind === 'finding' && i.stale)];
  const strengths = open.filter((i) => i.kind === 'strength');
  const focus = picked ?? findings[0] ?? null;
  const first = (kind: ChInsight['kind'], of: ChInsight[], max: number) => (focus?.kind === kind ? [focus, ...of.filter((i) => i.id !== focus.id)] : of).slice(0, max);
  const needs = first('finding', findings, NEEDS_MAX);
  const good = first('strength', strengths, WORKING_MAX);
  return {
    focus,
    also: needs.filter((i) => i !== focus),
    working: good.filter((i) => i !== focus),
    learning,
    more: drawn.length - needs.length - good.length,
  };
}

/** "6 more reads in the Deep dive": what the Board leaves out, said where it is. Empty when it shows every read. */
export function moreReadsLine(more: number): string {
  if (more <= 0) return '';
  return `${more} more ${pluralWord(more, 'read')} in the Deep dive`;
}

/** Most pressing first: the top insight's priority (an out-of-date read or a strength after it, a note last), then how many signals, then the name. */
export function sortCoachPlayers(list: readonly ChCoachPlayer[]): ChCoachPlayer[] {
  const weight = (p: ChCoachPlayer) => (p.top.kind === 'note' ? -1 : p.top.kind === 'strength' || p.top.stale ? 0 : PRI_WEIGHT[p.top.priority]);
  return [...list].sort((a, b) => weight(b) - weight(a) || b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * "4 players have an open signal." The board draws one card per player, so it counts players, never the rows behind them
 * ("77 open signals across 7 players" counted rows the board never draws). A player has one when a finding of theirs is open
 * (`ChCoachPlayer.count`): a strength, a note and a read that is out of date are not findings.
 */
export function playersLine(players: number): string {
  if (players <= 0) return 'No open signals.';
  return `${plural(players, 'player has', 'players have')} an open signal.`;
}

const PULSE_ICON: Array<[RegExp, ChPulseIcon]> = [
  [/^coverage-no-rounds$/, 'roster'],
  [/^coverage-stale$/, 'calendar-x'],
  [/^movement-decline$/, 'trending-up'],
  [/^movement-improve$/, 'trending-down'],
  [/^rsvp-/, 'rsvp'],
  [/^prep-gap$/, 'practice'],
  [/^focus-stalled$/, 'focus'],
  [/^tasks-overdue$/, 'tasks'],
];

/**
 * The program pulse as the board draws it (getProgramPulse's own headline and
 * evidence line, in its own order). The signals item is left out: the page's
 * subtitle says the same count. A higher score is worse, so "scoring worse"
 * (scores rising) wears the rising arrow and amber, "scoring better" the falling arrow and green.
 */
export function pulseRows(items: readonly Pick<PulseItem, 'id' | 'headline' | 'evidence' | 'tone'>[]): ChPulseRow[] {
  return items
    .filter((i) => i.id !== 'signals-open')
    .slice(0, PULSE_MAX)
    .map((i) => ({
      id: i.id,
      headline: i.headline,
      evidence: i.evidence,
      tone: i.tone === 'attention' ? 'warn' : i.tone === 'positive' ? 'good' : 'soft',
      icon: PULSE_ICON.find(([re]) => re.test(i.id))?.[1] ?? 'flag',
    }));
}
