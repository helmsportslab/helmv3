import type { ActionProposal, ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { ChartLayout } from './chart-layout';
import type { HoleStripBlock, MissPatternBlock, PuttProfileBlock, SeasonCompareBlock } from '@/lib/coachhelm/v3/chat/visuals/composition';
import type { Few } from '../../../../lib/few-sample';
import type { StudioKindName } from '@/lib/coachhelm/v3/chat/visuals/studio-kinds';
import type { AskBriefData, AskEvidence, AskHandoffData, AskRankRow, AskTable, AskTeamTable } from '../../../../data/coachhelm-chat-thread';
import type { PlanPartData } from '../../plan/PlanCard';
import type { AppLink, CoachNote } from '../cards/answers';
import type { DocDraft } from '../cards/drafts';
import type { CardPerson, CardPhase } from '../cards/types';

/**
 * The studio (CAPABILITIES.md, "The studio"): the fixed set of things CoachHelm can put on screen. The assistant never
 * invents interface: it fills a typed schema, the server fills every figure from a read, and one of these components
 * draws it. The names are `STUDIO_KINDS` (src/lib/coachhelm/v3/chat/visuals/studio-kinds.ts), the list the schema side
 * is tested against too.
 *
 * A component takes what it draws already in the app's words: a figure as printed, a sample in words ("over 4 rounds"),
 * a day as "Thu, Nov 12". Turning a read or a composition block into that is `from.ts`; nothing here computes a figure.
 */

/** `full` in the thread on a desk; `compact` in the quick chat and on a phone, where a row must hold in 320px. */
export type StudioSize = 'full' | 'compact';

/**
 * What a tap on an element asks about: the read it came from and which element of it, so the question the composer is
 * filled with can be answered from the same figures. `words` is what the coach sees in the composer; they can edit it
 * before sending, and nothing is sent by the tap.
 */
export interface StudioAsk {
  kind: StudioKindName;
  /** The read (`evidence_ref`) or the artifact the element came from; null when the part did not say. */
  read: string | null;
  /** The element inside it: a player id, `hole:7`, a band's label, a metric id. */
  key: string;
  words: string;
}

export type StudioTone = 'gain' | 'loss' | 'plain';

export interface StudioFigure {
  key: string;
  label: string;
  /** The label, and the line under it, as a question says them (ask-words.ts). */
  said?: string;
  saidSub?: string;
  /** As printed: "+0.42", "31.8", "58%". */
  value: string;
  /** The window and the sample, in words: "over 4 rounds". */
  sub: string | null;
  tone: StudioTone;
  /** What it is set against, in words: "Team average 30.4". */
  refs?: readonly string[];
  /** The tone in words ("Loses to the baseline", "Behind the team average"; never a division's average, owner rule 11 Dec 2026): the figure says it by its colour, a screen reader by these. */
  verdict?: string | null;
  /** The screen that shows it. */
  href?: string | null;
}

export interface StudioLeg {
  key: string;
  label: string;
  value: number;
  display: string;
  /** The sample in words ("over 8 rounds"), when the leg carries its own. */
  sample?: string | null;
  /** It rests on too few to read: its mark is hollow and its sample is printed beside it. */
  few?: Few | null;
}

export interface StudioHole {
  n: number;
  par: number | null;
  score: number | null;
  /** When the scorecard was not read but the result was: strokes against par. */
  toPar?: number | null;
}

export interface StudioEvent {
  id: string;
  title: string;
  /** "3 to 5:30 PM"; null for an all-day entry. */
  time: string | null;
  kind: 'practice' | 'qualifier' | 'tournament' | 'travel' | 'class' | 'other';
  /** The calendar's own word for it, when it is none of the kinds above ("Team meeting"). */
  kindLabel?: string | null;
  place?: string | null;
  /** Replies in, when the event asks for them. */
  replies?: { going: number; out: number; waiting: number; maybe?: number } | null;
  /** Players with a class at that time. */
  conflicts?: number;
  href?: string | null;
}

/** A practice plan as it is saved, read only: its blocks in order, each with its clock time when the practice has one. */
export interface StudioRunSheet {
  title: string;
  /** "Draft · 90 minutes". */
  status: string;
  blocks: Array<{ id: string; starts: string | null; minutes: number; title: string; detail: string }>;
  href?: string | null;
}

export interface StudioDay {
  /** ISO day. */
  date: string;
  events: StudioEvent[];
}

export interface StudioBoardRow {
  id: string;
  name: string;
  /** Each round as printed ("71"), a dash for one not played. */
  rounds: string[];
  /** Null when the read has no total yet: drawn as <NoData />. */
  total: string | null;
  /** "-3", "E", "+4"; null when there is no total. */
  toPar: string | null;
  href?: string | null;
}

/** One printed cell of the strokes-to-finish table: the figure as the Stats page prints it, and its shots in words. Null value: nothing was logged. */
export interface StudioMatrixCell {
  value: string | null;
  sample: string;
  /** Where the figure sits between 0 and the longest in its column, for a bar under it (0 to 1). Absent: no bar. A length, never a verdict. */
  bar?: number | null;
  /** True when fewer than five shots stand behind the figure: it is set quieter, and its count is beside it. Absent otherwise. */
  few?: true;
  /** Where the figure sits on the table's own scale, 0 (the least) to 1 (the most): the heat behind it. Absent: none. */
  heat?: number | null;
}

/** The Stats page's "Strokes to hole out" table: a row per starting distance, a column per lie, and the finish on green hits where the row has one. */
export interface StudioMatrix {
  title: string;
  /** What the figures are, in the head's aside: "Strokes to finish · fewer is better". */
  aside: string;
  rows: Array<{ id: string; label: string; lies: [StudioMatrixCell, StudioMatrixCell, StudioMatrixCell]; finish: StudioMatrixCell | null }>;
  /** The short-game rows (around the green), only those with a logged shot. */
  short: Array<{ id: string; label: string; lies: [StudioMatrixCell, StudioMatrixCell, StudioMatrixCell] }>;
  /** What moved since last season, only the cells with enough shots in both to compare, the firmest first. Absent: last season was not asked for. */
  changes?: Array<{ id: string; where: string; change: string; detail: string }>;
  /** What the table does and does not count, in the answer's own words. */
  notes: string[];
  /** The window the figures cover, in words ("last 10 rounds"): carried into a tapped cell's question so it asks about the same rounds. */
  scope?: string;
}

/** What each kind draws. One kind, one component; a kind with more than one `form` is still one component. */
export interface StudioData {
  figure: { title: string | null; figures: StudioFigure[] };
  comparison: { label: string; team: AskTeamTable; hrefs?: Readonly<Record<string, string>> };
  ranking: {
    label: string;
    rows: AskRankRow[];
    signed: boolean;
    highlight: string | null;
    hrefs?: Readonly<Record<string, string>>;
    /** A share of something (made, hit, saved), drawn on its whole 0 to 100 scale. Decided from the measure's unit and domain, never
     *  from the text a value is shown with: a percent change is a percent too, and is not a rate. Absent: not a rate. */
    rate?: boolean;
  };
  trend: { form: 'rounds'; trend: Extract<AskEvidence, { kind: 'trend' }> } | { form: 'seasons'; seasons: SeasonCompareBlock };
  round: { title: string | null; holes: StudioHole[]; href?: string | null } | { title: string | null; strip: HoleStripBlock; href?: string | null };
  strokes_gained: { title: string | null; legs: StudioLeg[]; takeaway: string | null; /** The leg the answer is about (its `key`): its name is set stronger. */ highlight?: string | null };
  distance_profile: { form: 'bands'; bands: Extract<AskEvidence, { kind: 'bars' }> } | { form: 'putts'; putts: PuttProfileBlock } | { form: 'misses'; misses: MissPatternBlock } | { form: 'matrix'; matrix: StudioMatrix };
  schedule: { title: string | null; days: StudioDay[]; href?: string | null };
  qualifier_board: { title: string; rows: StudioBoardRow[]; /** Seats: the cut is drawn under this row. Null when the qualifier has none. */ cut: number | null; roundLabels: string[]; status: string | null; href?: string | null };
  practice_plan: { form: 'plan'; plan: PlanPartData } | { form: 'saved'; sheet: StudioRunSheet } | { form: 'brief'; brief: AskBriefData };
  document: { form: 'document'; doc: DocDraft } | { form: 'handoff'; handoff: AskHandoffData };
  app_link: { link: AppLink };
  note: { form: 'visual'; claim: 'measured' | 'association' | 'hypothesis'; text: string } | { form: 'kept'; note: CoachNote };
  on_record: { title: string; rows: ReadonlyArray<{ label: string; value: string }> };
  /** One object from proposed to saved or undone (the engine's list, studio-kinds.ts): with a `receipt` it is drawn in the receipt's tense, without one in `phase` (proposed when left out). */
  action: { tool: string; proposal: ActionProposal; receipt?: ActionReceipt | null; phase?: CardPhase };
  table: { table: AskTable; /** The block's own name, when it is not the table's caption. */ title?: string | null };
  /** A chart the model designed for the question, laid out (chart-layout.ts). */
  chart: { chart: ChartLayout };
}

export type StudioPart = { [K in StudioKindName]: { kind: K; data: StudioData[K] } }[StudioKindName];

export interface StudioProps<K extends StudioKindName = StudioKindName> {
  data: StudioData[K];
  size: StudioSize;
  /** The read or artifact the part came from, carried on every ask. */
  read: string | null;
  /** Absent: nothing is tappable to ask (a restored thread a player may not continue, a printed answer). */
  onAsk?: (ask: StudioAsk) => void;
  roster?: readonly CardPerson[];
  team?: string;
  /** A live answer's trend draws its line once as it arrives (CoachComposition decides, at mount, never under reduced motion). */
  drawIn?: boolean;
}
