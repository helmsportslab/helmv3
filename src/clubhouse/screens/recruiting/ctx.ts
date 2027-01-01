import type { ChCalendarLine, ChDivision, ChProgramGender } from '../../data/recruiting-calendar';
import type { ChDraftField, ChProspect, ChSort, ChStage } from '../../data/recruiting-shape';
import type { ChRecruitingWrites } from './writes';

/**
 * What `RecruitingView` holds and hands to the desktop and the phone layouts: the list as the page has it, what the
 * coach has narrowed it to, the open prospect, and every intent. Both layouts are the same screen with the same
 * data, writes and catalog; only the structure differs (the phone's detail is a pushed screen, not a panel).
 */
export interface RecCtx {
  writes: ChRecruitingWrites;
  /** C1: the next-step columns exist. False hides the column, the panel field, the row plate, the sort and the head count. */
  nextStep: boolean;
  /** The next step can be edited: the columns exist and the writes store them (`ChRecruitingWrites.nextStepWrites`). */
  nextStepEditable: boolean;
  /** The sorts on offer (Next step due only with `nextStep`). */
  sorts: ReadonlyArray<{ value: ChSort; label: string }>;
  /** "2 visits this month · 1 decision due", or null. */
  nextSummary: string | null;
  /** C2: the recruiting-calendar line for today, the division it reads, and whether the team set it or the coach picks it here. */
  calendar: { line: ChCalendarLine | null; division: ChDivision | null; gender: ChProgramGender | null; fromTeam: boolean; setDivision: (d: ChDivision) => void };
  /** A non-blocking hint for Email and Call (Division I's June 15 start), or null. */
  contactHint: (p: ChProspect) => string | null;
  /** B1: the one Committed moment waiting to play, for this prospect, until `endCommitBeat` consumes it. */
  commitBeat: { id: string; n: number } | null;
  endCommitBeat: (n: number) => void;
  prospects: ChProspect[];
  /** The rows after the stage filter, the search and the sort. */
  rows: ChProspect[];
  counts: Record<ChStage, number>;
  shares: Record<ChStage, number> | null;
  total: number;
  query: string;
  setQuery: (q: string) => void;
  stage: ChStage | null;
  setStage: (s: ChStage | null) => void;
  /** One class year the list is narrowed to, from the Classes card; null shows every class. */
  classYear: number | null;
  setClassYear: (y: number | null) => void;
  /** A press on the Classes card: narrows the list, and on the phone goes to it. */
  showClass: (y: number | null) => void;
  /** How many active players finish in each year; absent when the roster could not be read. */
  leaving: Record<number, number> | undefined;
  /** Counts the stage changes the coach makes (not the kept stage coming back as the page opens): the list swaps on it (CH-14603). */
  stageTurn: number;
  sort: ChSort;
  setSort: (s: ChSort) => void;
  /** The prospect whose panel (desktop) or detail (phone) is open. */
  open: ChProspect | null;
  select: (id: string) => void;
  /** Opens a prospect from a card over the list: as `select`, and on the desk their panel comes into view. */
  reveal: (id: string) => void;
  /** Every next step: the whole list, soonest first. */
  showSteps: () => void;
  /** Phone: closes the pushed detail. */
  closeDetail: () => void;
  now: Date;
  tz: string | undefined;
  /** A stage picked: saved at once, rolled back with a Retry if it doesn't land (CH-14003). */
  moveStage: (p: ChProspect, to: ChStage) => void;
  startAdd: () => void;
  startEdit: (p: ChProspect, focus?: ChDraftField) => void;
  askDelete: (p: ChProspect) => void;
  /** REC-C4: adding a note to the open prospect. What is typed is kept per prospect until it is saved or cancelled. */
  note: RecNote;
  error: boolean;
  /** Preview and tests only: the upload dialog opens on this file when a prospect's documents draw. */
  initialUpload?: RecInitialUpload;
}

export interface RecNote {
  /** What is typed for this prospect, or null while nothing is being added. */
  draft: (p: ChProspect) => string | null;
  /** Opens the note box on these words (none by default), with the cursor in it. */
  open: (p: ChProspect, text?: string) => void;
  /** Whether this prospect's box was just opened by hand; asking answers once. */
  takeFocus: (p: ChProspect) => boolean;
  /** Changes what is typed. */
  type: (p: ChProspect, text: string) => void;
  cancel: (p: ChProspect) => void;
  save: (p: ChProspect) => void;
  saving: boolean;
  /** How this prospect was just reached from here, so the page can offer to log it; null before that. */
  reached: (p: ChProspect) => 'call' | 'email' | null;
  reach: (p: ChProspect, how: 'call' | 'email') => void;
}

/** A chosen file to open the upload dialog on: its name and size, and whether Storage is to have refused it already. */
export interface RecInitialUpload {
  name: string;
  size: number;
  refused?: 'size' | 'type';
}
