import type { BlockKind, PlanBodyV2, PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChPlayerTime } from './practice-widgets-shape';
import type { PlayerStop } from '../screens/coachhelm/plan/player/PlayerPractice';

/** What Practice draws: plain data, so a preview can hand it over without a read. */
export type ChPracticeState = 'No plan' | 'Draft' | 'Published' | 'Edits not published' | 'Done' | 'Cancelled';

export interface ChPracticeRow {
  id: string;
  day: string;
  title: string;
  time: string;
  /** PRAC-C9: what the calendar says, when the plan runs at another time: "Wed, Nov 18 · 3:00 to 5:00 PM", the time alone on the same day. */
  onCalendar?: string;
  /** The first two blocks in words, "2:00 Warm-up · 2:15 Short game". */
  line: string;
  state: ChPracticeState;
  href: string;
  /** PRAC-8: a coach row's quiet follow-up line. Coach rows only; a player's rows never carry it (R20). */
  follow?: ChPracticeFollow;
}

/**
 * PRAC-8 (owner pick A, 3 Dec 2026): who has seen a coming published plan, and on a plan that is over who did their own work. Each count is left out when it didn't read, never drawn as a zero.
 */
export interface ChPracticeFollow {
  seen?: { n: number; of: number };
  ownWork?: { done: number; of: number };
}

export interface ChPracticeEvent {
  id: string;
  /** "Thursday, Nov 5". */
  label: string;
  /** "2:00 to 5:00 PM · Lakeside". */
  detail: string;
  title: string;
  place: string;
  /** An all-day practice has no times yet: New plan asks for them and saves them with the plan (CH-13181). */
  allDay: boolean;
  /** An all-day entry over more than one day: one start and end can't stand for it, so its times are set on the calendar. */
  severalDays?: boolean;
  /** The calendar's window in minutes, when the practice has an end: what "How long" offers when CoachHelm drafts it. */
  minutes?: number | null;
  /** Its day and start on the team's wall clock (`YYYY-MM-DD`, `HH:mm`): New plan extends a practice to fit a longer plan (RULES R4). */
  date?: string;
  clock?: string;
}

export interface ChPracticeTile {
  key: string;
  day: string;
  date: string;
  today: boolean;
  /** The team is on a trip that day (EAR-C51): its name, as Team Hub calls it. */
  away?: string;
  /** `hasPlan`, `title` and `place` come on a player's tiles only: a practice with no plan yet is one of the day's, and Home names it. */
  items: Array<{ time: string; state: ChPracticeState; href: string | null; eventId: string | null; hasPlan?: boolean; title?: string; place?: string }>;
}

/** A plan that has a rain layout: which one is on, and what the switch needs (PRAC-C12). */
export interface ChPlanRain {
  planId: string;
  version: number;
  active: 'main' | 'rain';
  published: boolean;
  /** Edits not published: the switch waits for them. */
  edited: boolean;
}

export interface ChPracticeUpNext {
  title: string;
  when: string;
  /** PRAC-C9: the calendar's day and time, when the plan runs at another. */
  onCalendar?: string;
  /** `min`: the block's length, so the card can draw the day to scale. */
  rows: Array<{ time: string; title: string; place: string; min?: number; kind?: BlockKind; /** The parts of the game its drills work on, in the bank's words; none when it names no drill. */ parts?: string[] }>;
  /** The plan's own focus line. */
  focus?: string;
  /** When players are due, "2:15 PM"; left out when the plan asks for no time before the start. */
  beThere?: string;
  /** The roster's players in the plan, of the whole roster: somebody left out is seen before the day. */
  inPlan?: { n: number; of: number };
  /** The plan's groups, by name. */
  groups?: string[];
  /** Who has opened the published plan; left out when it didn't read. */
  seen?: { n: number; of: number };
  /** The day's strip as the builder draws it: a stretch a block (a rotation's stations each their own), in its drill's kind. Left out, the card draws a stretch a row, plain. */
  day?: Array<{ id?: string; min: number; tone: 'skill' | 'random' | 'pressure' | 'plain' }>;
  /** The strip's ends, "2:00 PM" and "5:00 PM": the clock under the day. */
  from?: string;
  to?: string;
  /** Draft, Published or Edits not published; left out when the practice has no plan. */
  state?: ChPracticeState;
  /** The length of the plan drawn here: for a published plan, what players have. */
  minutes?: number;
  /** PRAC-C8: a published plan has edits players don't have yet: how long the plan is with them. The blocks above are never these. */
  draftMinutes?: number;
  /** PRAC-C33: the draft's blocks, and what the builder says is wrong with it: they choose the lead key. On a draft only. */
  blocks?: number;
  errors?: number;
  /** PRAC-C34: minutes left open between the plan's last block and the practice's end, from OPEN_FROM up. */
  openMin?: number;
  /** The live version of an edited plan didn't read: the card says so and draws no blocks, never the edits. */
  liveUnread?: boolean;
  planHref: string | null;
  editHref: string | null;
  eventId: string | null;
  /** The plan has a rain layout: the coach turns it over from here. */
  rain?: ChPlanRain;
  /**
   * PRAC-1 (owner pick A, 3 Dec 2026): a published plan inside Run's window (from 2 hours before its start) carries what Run reads,
   * so Up next becomes On now on the day. The live version only (R13), never the draft; left out otherwise, or when the live
   * version didn't read (the card is then the Up next it always was). `serverNow` is the instant this was read, so the first
   * client paint matches the server's.
   */
  run?: { body: PlanBodyV2; start: string; zone: string; serverNow: number };
}

export interface ChPracticeHome {
  /** "Thursday, Nov 5": what a phone's context line says under the title. */
  teamName: string;
  week: ChPracticeTile[];
  /** "9 h 30 of practice this week", or "4 h on the calendar this week · 3 h 20 planned"; null with none. */
  weekLine: string | null;
  /** PRAC-C9: the two totals apart, in minutes: the calendar's practices, and the blocks of the plans that run this week. */
  weekMinutes?: { calendar: number; planned: number };
  upNext: ChPracticeUpNext | null;
  drafts: ChPracticeRow[];
  published: ChPracticeRow[];
  past: ChPracticeRow[];
  /** Plans of practices the coach called off: still to come, or within two weeks after their day. Players can’t open these (PRAC-C10). */
  calledOff?: ChPracticeRow[];
  /** This and next week's practices without a plan, for New plan. */
  open: ChPracticeEvent[];
  /** Plans to copy, newest first: their bodies stay on the server until picked. Title, weekday and minutes pick and size the repeat (RULES R3 to R5). */
  copies: Array<{ id: string; label: string; title?: string; weekday?: number; minutes?: number }>;
  /** The active roster, a new plan's players, by last name: the order an even split deals them in (RULES R7). */
  roster: string[];
  firstRun: boolean;
  /** The team's zone: a practice New plan makes is on its wall clock (Q7). */
  zone: string;
  /**
   * How many of the team's plans this page read, of how many there are: Home reads the newest edits first, up to a cap, and
   * says so when there are more (audit 1 Dec 2026: lists stopped at 200 unsaid). Left out, everything was read.
   */
  plansRead?: { shown: number; total: number };
  /**
   * CoachHelm's own switch for this coach and team, as the builder's helper reads it: New plan offers CoachHelm as a start only
   * when it is on. Off when the switch can't be read; left out, off.
   */
  helperOn?: boolean;
}

export interface ChPlayerPracticeNext {
  /** The published version on screen (practice-56). */
  version?: number;
  planHref: string;
  /** PRAC-6: the plan, for the player's own work under the card; and the team's clock, for the stop's end. */
  planId?: string;
  zone?: string;
  /** When it starts, epoch ms: a score from before it is a last one (PRAC-C15). */
  startsAt?: number;
  title: string;
  when: string;
  /** PRAC-C9: the calendar's day and time, when the plan runs at another. */
  onCalendar?: string;
  /** `when` in its parts: the card leads with the start, then when to be there, then the place. */
  at?: { day: string; start: string; end: string; beThere: string; place: string };
  context: string;
  /** The plan's focus line, and the player's own group: the same two lines their plan page leads with. */
  focus?: string;
  group?: { name: string; mates: string[]; me?: string } | null;
  stops: PlayerStop[];
}
/** A practice to come on a player's list. One with no plan yet has nothing to open: its `href` is null, and its place is said. */
export type ChPlayerComingRow = Omit<ChPracticeRow, 'href'> & { href: string | null; place?: string };

/** The player's nearest practice, when the coach hasn't published its plan (PRAC-C3): `day` "Tuesday", `date` "Tue, Nov 17". */
export interface ChPlayerPracticeWaiting {
  id: string;
  title: string;
  day: string;
  date: string;
  time: string;
  place: string;
}

export interface ChPlayerPracticeHome {
  /** The nearest practice with a published plan. */
  next: ChPlayerPracticeNext | null;
  /** The team's zone, whether or not a practice is coming. */
  zone?: string;
  /** The practice before `next` (or the only one) that has no plan yet. */
  waiting?: ChPlayerPracticeWaiting | null;
  week: ChPracticeTile[];
  upcoming: ChPlayerComingRow[];
  past: ChPracticeRow[];
  /** The player's own planned time, six weeks by week and by part of the game, from the live plans they are in. */
  time?: ChPlayerTime;
}

export type ChPracticeLoad<T> = { status: 'ready'; data: T } | { status: 'failed' } | { status: 'unavailable' };

export interface ChBankDrill {
  /** `team:<id>` or `lib:<id>`, as a plan's drill slot stores it. */
  ref: string;
  name: string;
  area: string;
  kind: 'skill' | 'random' | 'pressure';
  minutes: number;
  /** 'Archived': a team drill the plan still names after it left the bank. Its slot names it; the bank's lists never offer it (RULES R8). */
  source: 'Your bank' | 'GolfHelm' | 'Archived';
  archived?: boolean;
}

export interface ChBuilderData {
  planId: string;
  teamId: string;
  eventId: string | null;
  version: number;
  status: 'draft' | 'published';
  /** Published with edits the players haven't got. */
  edited: boolean;
  /** When the plan publishes itself (RULES F6); null when not scheduled, undefined when the database can't schedule yet. */
  publishAt?: string | null;
  /** The version players have, for What changed on Republish. Null: not published, or it wouldn't read. */
  liveBody?: PlanBodyV2 | null;
  /** This practice is one of a series: moving it says only this one moves. */
  inSeries?: boolean;
  /** The team's saved groups, for "Use saved groups" (PRAC-C40). None when they didn't read. */
  savedGroups?: Array<{ id: string; name: string; playerIds: string[] }>;
  title: string;
  /** "Thu, Nov 5 · 2:00 to 5:00 PM · Lakeside". */
  meta: string;
  /** The day word for the helper's lines: "Thursday". */
  dayWord: string;
  start: string;
  end: string | null;
  /** O-2: `start`/`end` are the plan's own time, not its calendar event's. */
  ownTime?: boolean;
  /** O-2: the plan can hold its own time (20261217200000 is applied). Until then "Move the calendar event too" Off holds Save. */
  planTimeReady?: boolean;
  zone: string;
  team: string;
  coaches: string[];
  roster: Array<{ id: string; name: string }>;
  body: PlanBodyV2;
  why: Record<string, PlanWhy>;
  step: 'blocks' | 'groups' | 'drills' | 'review';
  /** The layout players follow on the day (the coach's own switch, not this builder's): the builder opens on it. */
  activeVariant: 'main' | 'rain';
  /** The newest earlier published plan on this practice's weekday, for "Start from last {weekday}"; null when there is none. */
  repeatFrom: { id: string; title: string; weekday: string } | null;
  drills: ChBankDrill[];
  /** Part of the drill bank didn't read (GAP-S-28): the builder says so above the bank. */
  drillsFailed?: boolean;
  /** The Documents folder the draft is filed in, so a kept suggestion's save doesn't move it; null when not filed yet. */
  folder?: string | null;
  /** The helper card, Fill the draft and the suggestions. */
  helperOn: boolean;
  /** What the helper's card leads with, from this request's reads; only what was read. */
  facts: Array<{ lead: string; text: string }>;
  /**
   * The load changed the stored plan: departed players taken off, or CoachHelm's reasoning lifted out of a player-facing note
   * (audit 1 Dec 2026). The builder saves it at once, so a publish never re-checks the stored body that the save refuses.
   */
  repaired?: boolean;
}
