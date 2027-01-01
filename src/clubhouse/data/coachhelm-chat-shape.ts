import type { UIMessage } from 'ai';
import type { PulseItem } from '@/lib/coachhelm/v3/chat/program-pulse';
import type { ChPulseMissing } from './coachhelm-shape';
import { isoDay } from '../lib/dates';
import type { AnswerRatingValue } from '@/lib/coachhelm/v3/chat/feedback';

/**
 * Ask CoachHelm's frame data (Clubhouse P013, the Ask sub-tab): the shapes the loader
 * (data/coachhelm-chat.ts) fills and the screens, the preview and the tests share, and the pure
 * steps between them (the History grouping, the openers, the findings, the composer's seeds).
 *
 * Nothing here is computed from a model: the conversation list, the restored thread, the program
 * pulse and the roster are the ones the production Ask page reads (`loadChatTab`); this file only
 * re-shapes them. It imports types from program-pulse and nothing at run time, so client screens
 * can use it.
 */

export interface ChAskPlayer {
  id: string;
  name: string;
}

/** What a finding is about, as the word over its headline ("Putting" on the board's findings). */
const CATEGORY_BY_PREFIX: ReadonlyArray<readonly [string, string]> = [
  ['signals', 'Signals'],
  ['coverage', 'Coverage'],
  ['movement', 'Scoring'],
  ['rsvp', 'Schedule'],
  ['prep', 'Schedule'],
  ['focus', 'Focus areas'],
  ['tasks', 'Tasks'],
];

export interface ChAskFinding {
  id: string;
  category: string;
  headline: string;
  evidence: string;
  tone: PulseItem['tone'];
  /** The question the finding makes worth asking. A finding without one is text, never a dead button. */
  ask: string | null;
  /** Where to look, only when that screen is rebuilt (nav.rebuiltHref). */
  link: { label: string; href: string } | null;
}

export function findingCategory(id: string): string {
  return CATEGORY_BY_PREFIX.find(([prefix]) => id.startsWith(prefix))?.[1] ?? 'Program';
}

/**
 * The pulse's items as findings: at most `limit`, each link kept only when `rebuilt` gives its screen back. The "N open signals across M
 * players" item is left out, as it is from the board's pulse: it counts every active row, which the board never draws (CH13-4).
 */
export function pulseToFindings(items: readonly PulseItem[], rebuilt: (href: string) => string | null, limit = 3): ChAskFinding[] {
  return items.filter((item) => item.id !== 'signals-open').slice(0, limit).map((item) => {
    const href = item.action ? rebuilt(item.action.href) : null;
    return {
      id: item.id,
      category: findingCategory(item.id),
      headline: item.headline,
      evidence: item.evidence,
      tone: item.tone,
      ask: item.ask?.trim() || null,
      link: item.action && href ? { label: item.action.label, href } : null,
    };
  });
}

/**
 * A question the new-chat page offers: a pill on desktop, a card on the phone.
 * `text` is what is sent; `title` and `sub` are the phone card's two lines.
 *
 * Plain data only: the suggestions are built on the server and handed to the client Ask Home as props, so a
 * function here makes the RSC render throw "Functions cannot be passed directly to Client Components" (Sentry
 * JAVASCRIPT-NEXTJS-158). `sub` carries a `{team}` token instead; `askSuggestionSub` fills it on the client.
 */
export interface ChAskSuggestion {
  id: 'brief' | 'strokes' | 'trending' | 'week' | 'my_last' | 'my_shots' | 'my_practice';
  text: string;
  title: string;
  /** The card's second line; `{team}` stands for the team's name. */
  sub: string;
}

/** The token in `ChAskSuggestion.sub` that stands for the team's name. */
export const ASK_TEAM_TOKEN = '{team}';

/** The phone card's second line for this team. */
export function askSuggestionSub(suggestion: Pick<ChAskSuggestion, 'sub'>, team: string): string {
  return suggestion.sub.split(ASK_TEAM_TOKEN).join(team);
}

/** The players with a recent round it takes before "who is trending" is a team answer (the strokes opener's own rule). */
export const ASK_MIN_COVERED = 3;

/**
 * The openers, only those the data can answer. `openers` are the production generalOpeners (Brief
 * me, and Where is the team losing the most strokes? once enough players have a recent round);
 * trending up has the strokes opener's coverage rule; what is on this week is a schedule question
 * any roster can ask. Never advertises an answer the data cannot give.
 */
export function buildAskSuggestions(input: { openers: readonly string[]; recentCovered: number; rosterCount: number }): ChAskSuggestion[] {
  const out: ChAskSuggestion[] = [];
  const brief = input.openers.find((o) => /^brief me/i.test(o));
  const strokes = input.openers.find((o) => /losing the most strokes/i.test(o));
  if (brief) out.push({ id: 'brief', text: brief, title: 'Brief me', sub: `on ${ASK_TEAM_TOKEN}` });
  if (strokes) out.push({ id: 'strokes', text: strokes, title: 'Losing strokes', sub: 'where the team loses most' });
  if (input.recentCovered >= ASK_MIN_COVERED) out.push({ id: 'trending', text: 'Who is trending up this month?', title: 'Trending up', sub: "who’s improving this month" });
  if (input.rosterCount > 0) out.push({ id: 'week', text: "What’s on this week?", title: 'This week', sub: "what’s coming up" });
  return out.slice(0, 5);
}

/** The rounds in their figures a player needs before "what is costing me shots" has more than one good or bad day behind it. */
export const ASK_MIN_OWN_ROUNDS = 3;

/**
 * A player's openers: their own golf first, each only when they have the rounds to answer it, then the week. Never a team question.
 * `rounds` is how many completed rounds they have, of any kind; `counting` is how many of those are in their figures (practice and part
 * rounds are not), which is what the questions about their game are answered from.
 */
export function buildPlayerSuggestions(rounds: number, counting: number): ChAskSuggestion[] {
  const out: ChAskSuggestion[] = [];
  if (rounds >= 1) out.push({ id: 'my_last', text: 'How did my last round go?', title: 'My last round', sub: 'what helped and what hurt' });
  if (counting >= ASK_MIN_OWN_ROUNDS) {
    out.push({ id: 'my_shots', text: 'What is costing me the most shots?', title: 'Costing me shots', sub: 'where my strokes go' });
    out.push({ id: 'my_practice', text: 'What should I practice this week?', title: 'What to practice', sub: 'from my own rounds' });
  }
  return [...out, ...buildAskSuggestions({ openers: [], recentCovered: 0, rosterCount: 1 })];
}

export interface ChAskConversation {
  id: string;
  title: string;
  /** ISO instant of the last message. */
  updatedAt: string;
}

export function conversationTitle(title: string | null | undefined): string {
  return title?.trim() || 'Untitled chat';
}

export type ChAskGroupKey = 'today' | 'week' | 'earlier';

export interface ChAskGroup {
  key: ChAskGroupKey;
  label: string;
  items: ChAskConversation[];
}

const GROUP_LABEL: Record<ChAskGroupKey, string> = { today: 'Today', week: 'This week', earlier: 'Earlier' };

/** The calendar day of an instant in a zone, as `YYYY-MM-DD` (en-CA orders it that way). */
export function localDay(iso: string, timeZone: string): string {
  return isoDay(iso, timeZone);
}

function daysBetween(from: string, to: string): number {
  const a = Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, Number(from.slice(8, 10)));
  const b = Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 1, Number(to.slice(8, 10)));
  return Math.round((b - a) / 86_400_000);
}

/**
 * The History list in the team's zone: the same calendar day is Today, the six days before it are
 * This week, anything older is Earlier. Each group keeps the list's order (newest first); a group
 * with nobody in it is left out. `nowIso` comes from the server so the server and the browser agree.
 */
export function groupConversations(list: readonly ChAskConversation[], nowIso: string, timeZone: string): ChAskGroup[] {
  const today = localDay(nowIso, timeZone);
  const groups: Record<ChAskGroupKey, ChAskConversation[]> = { today: [], week: [], earlier: [] };
  for (const c of list) {
    const age = daysBetween(localDay(c.updatedAt, timeZone), today);
    groups[age <= 0 ? 'today' : age < 7 ? 'week' : 'earlier'].push(c);
  }
  return (['today', 'week', 'earlier'] as const).filter((k) => groups[k].length > 0).map((key) => ({ key, label: GROUP_LABEL[key], items: groups[key] }));
}

/** Search chats: a case-insensitive substring of the title. A blank query is the whole list. */
export function filterConversations(list: readonly ChAskConversation[], query: string): ChAskConversation[] {
  const q = query.trim().toLowerCase();
  return q ? list.filter((c) => c.title.toLowerCase().includes(q)) : [...list];
}

/** What a chat is called until the server names it: the first question, one line, about 60 characters. */
export function titleFromQuestion(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > 60 ? `${one.slice(0, 57).trimEnd()}...` : one || 'New chat';
}

export interface ChAskPulse {
  findings: ChAskFinding[];
  /** "6 of 8 players have a round in the last 30 days. Answers cover those 6." */
  coverage: string | null;
  /** "as of 3:05 PM", formatted in the team's zone on the server. */
  asOfLabel: string | null;
  /** A read the pulse is made from failed: the findings are what was found, and an empty list is never "nothing is flagged". Absent when every read landed. */
  missing?: ChPulseMissing[];
}

export type ChAskLegKey = 'tee' | 'approach' | 'around' | 'putting';

/** Strokes gained a round against Tour and its four parts, over the last ten rounds: Team stats' own figure, or the player's My stats one. */
export interface ChAskStrokes {
  total: number | null;
  /** `worst`: the player losing the most there, for a coach. Null where nobody is losing strokes, and always for a player. */
  legs: Array<{ key: ChAskLegKey; label: string; value: number | null; worst: { name: string; value: number } | null }>;
  /** The rounds the total rests on. */
  rounds: number;
  /** The players those rounds belong to. Null on a player's own page. */
  players: number | null;
}

/** The scoring average over the same window, and how each day (a team) or round (a player) finished against par, oldest first. */
export interface ChAskScoring {
  avg: number;
  rounds: number;
  points: Array<{ id: string; label: string; toPar: number; rounds: number }>;
}

/** A player whose last three rounds moved: to par a round against the three before, with the six rounds, oldest first. */
export interface ChAskMover {
  id: string;
  name: string;
  delta: number;
  /** The day of the first of the last three. */
  since: string;
  rounds: number[];
}

export interface ChAskNextEvent {
  id: string;
  title: string;
  /** Where it is, when the event says. */
  place: string | null;
  month: string;
  day: string;
  /** "Tue, 9:00 AM" in the team's zone; "Tue, all day". */
  when: string;
  /** "Under way", "Today", "Tomorrow", "In 5 days". */
  away: string;
  href: string;
  /** Null when it asks for no reply or the replies did not read. */
  replies: { asked: number; going: number; maybe: number; out: number } | null;
}

export interface ChAskLastRound {
  id: string;
  course: string;
  date: string;
  /** What sets it apart from a counted 18: "9 holes", "Practice round". Null for a counted one. */
  kind: string | null;
  score: number;
  toPar: number | null;
  /** The part that gained the most and the one that lost the most that day. Null with no strokes gained. */
  best: { label: string; value: number } | null;
  worst: { label: string; value: number } | null;
}

/**
 * The home's figures (Nick, 1 Jan 2027: "more widgets and detail"). Each is the same number another page shows, so Ask never disagrees with
 * it. `failed` means the rounds did not read: the home says so, and never draws that as no rounds.
 */
export interface ChAskBoard {
  failed: boolean;
  strokes: ChAskStrokes | null;
  scoring: ChAskScoring | null;
  /** The check for estimated strokes gained did not read, so the figures may hold some: the home says so, as Home and Roster do. */
  sgBasisUnknown?: true;
  /** Coach only. Absent when the rounds did not read. */
  movers?: ChAskMover[];
  /** Coach only. Null: nothing in two weeks. Absent when the calendar did not read. */
  next?: ChAskNextEvent | null;
  /** Player only. */
  last?: ChAskLastRound | null;
}

export interface ChAskThread {
  id: string;
  title: string;
  messages: UIMessage[];
  /** Set when the chat has messages older than the ones drawn: `before` is the oldest drawn message's time, the cursor for the next page. Null: nothing older. */
  earlier?: { before: string } | null;
  /** The coach's own thumbs on this chat's answers, by message id. Empty where there are none, or the table is not there yet. */
  ratings?: Readonly<Record<string, AnswerRatingValue>>;
}

export interface ChAskData {
  /** The signed-in coach, so an unsent message is kept for this coach alone (`chat/drafts.ts`); absent in a preview, which then keeps none. */
  coachId?: string;
  teamName: string;
  timezone: string;
  /** The server's clock, so History groups the same on the server and in the browser. */
  nowIso: string;
  players: ChAskPlayer[];
  suggestions: ChAskSuggestion[];
  /** Null when the pulse did not load (the thread still works; the findings say so). */
  pulse: ChAskPulse | null;
  /** Players on the roster, and none of them has a recorded round. */
  noRounds: boolean;
  /** What the first-time card checks (option A's home): players on the roster, and whether the team has an event in the next seven
   *  days (null when the events read failed or the pulse did not load). Absent for a player. */
  setup?: { rosterCount: number; scheduledThisWeek: boolean | null };
  conversations: { list: ChAskConversation[]; error: boolean };
  /** The conversation `?c=` opened. */
  thread: ChAskThread | null;
  /** `?c=` names a conversation that is gone or not the coach's. */
  notFound: boolean;
  /** The conversation exists but its messages did not read (an existing chat is never empty). */
  threadFailed: boolean;
  /** Tone and standing facts: absent until HM2 is applied, and then neither control draws. */
  knows?: { tone: 'straight' | 'detailed' | 'team_talk'; facts: Array<{ id: string; text: string }>; teamId: string } | null;
  /** The player's Ask: their word for the week, no amount ever. */
  allowance?: AskAllowanceBucket;
  role?: 'coach' | 'player';
  /** The player's first name, for the home's greeting. */
  firstName?: string;
  /** The player's own focus lines on Ask's home. */
  /** `trend`: how it's going, when the focus area has an outcome. Left out, its dot says nothing. */
  focus?: Array<{ text: string; ask: string | null; trend?: 'up' | 'warn' }>;
  /** The coach's newest post-event digest (finished in the last week). Absent or null: no card (none yet, the table not set up, or the read failed). */
  digest?: ChAskDigest | null;
  /** The home's figures. Absent in a page that draws none. */
  board?: ChAskBoard;
  /**
   * The same figures, still being read (a coach's: a year of a whole team's rounds). The page opens without waiting for them and the cards
   * hold their places. It never rejects: rounds that did not read are a board that says so.
   */
  boardSoon?: Promise<ChAskBoard>;
}

/**
 * A post-event digest at the top of Ask's home (coach only): two to six lines computed after a tournament or qualifier finished. Each line
 * puts its question in the message box; it never sends on its own.
 */
export interface ChAskDigest {
  id: string;
  eventKind: 'tournament' | 'qualifier';
  eventName: string;
  /** "Sun, Dec 7", in the team's zone. */
  finishedLabel: string;
  lines: Array<{ id: string; text: string; question: string }>;
}

export type ChAskLoad =
  | { status: 'ready'; data: ChAskData }
  /** An active roster of nobody: the page empty, no chat. */
  | { status: 'noRoster'; teamName: string }
  /** The chat context did not load (no active team, a dropped read): nothing to ask against. */
  | { status: 'failed'; player?: true };

/**
 * Whether the roster has players and not one round between them. A rounds read that failed answers false: it leaves every player
 * "without a round", and that is not a fact about the team (`ProgramPulse.failed`).
 */
export function noRoundsFrom(pulse: { active_roster: number; players_without_rounds: number; failed?: readonly string[] } | null): boolean {
  return !!pulse && !pulse.failed?.includes('rounds') && pulse.active_roster > 0 && pulse.players_without_rounds >= pulse.active_roster;
}

/**
 * The `+` menu's seven starters. Each seeds the composer and never sends, so its words say what it types: the four that ask for
 * something start "Ask for". `about` narrows a question; `for` asks CoachHelm to draft, which still waits for a Confirm.
 */
export interface ChAskStarter {
  id: 'add-player' | 'compare' | 'date-range' | 'practice' | 'focus' | 'task' | 'update';
  group: 'about' | 'for';
  label: string;
  seed: string;
}

export const ASK_STARTERS: readonly ChAskStarter[] = [
  { id: 'add-player', group: 'about', label: 'Ask about a player', seed: '' },
  { id: 'compare', group: 'about', label: 'Compare players', seed: 'Compare ' },
  { id: 'date-range', group: 'about', label: 'Choose dates', seed: '' },
  { id: 'practice', group: 'for', label: 'Ask for a weekly practice', seed: 'Create a recurring practice every ' },
  { id: 'focus', group: 'for', label: 'Ask for a focus area', seed: 'Create a focus area for ' },
  { id: 'task', group: 'for', label: 'Ask for a task', seed: 'Assign a task to ' },
  { id: 'update', group: 'for', label: 'Ask for a team update', seed: 'Draft a team update about ' },
];

/** The date choices: the sentence the date chip adds to the question, and the words the `+` menu types into it. */
export type ChAskRange = '7d' | '30d' | 'season';

export const ASK_RANGES: ReadonlyArray<{ id: ChAskRange; label: string; clause: string; seed: string }> = [
  { id: '7d', label: 'Last 7 days', clause: 'Use the last 7 days.', seed: 'Over the last 7 days, ' },
  { id: '30d', label: 'Last 30 days', clause: 'Use the last 30 days.', seed: 'Over the last 30 days, ' },
  { id: 'season', label: 'This season', clause: 'Use this season.', seed: 'This season, ' },
];

/** The text that is sent: the question, then the chosen range's sentence, so the coach reads what the model was told. */
export function withRangeClause(text: string, range: ChAskRange | null): string {
  const t = text.trim();
  const clause = ASK_RANGES.find((r) => r.id === range)?.clause;
  return clause ? `${t} ${clause}` : t;
}

/** Puts `@Name ` where the `@fragment` being typed is (or at the end), so the mention is text the coach can read and edit. */
export function insertMention(value: string, name: string): string {
  const base = /@[\w'-]*$/.test(value) ? value.replace(/@[\w'-]*$/, '') : value + (value && !/\s$/.test(value) ? ' ' : '');
  return `${base}@${name} `;
}

/** The `@fragment` the coach is typing at the end of the text, or null. */
export function mentionQuery(value: string): string | null {
  const m = /(?:^|\s)@([\w'-]*)$/.exec(value);
  return m ? (m[1] ?? '') : null;
}

/** Roster names matching the query, none already mentioned, at most `limit` (8 in the type-to-filter picker). */
export function matchPlayers(players: readonly ChAskPlayer[], query: string, mentioned: string, limit = 8): ChAskPlayer[] {
  const q = query.trim().toLowerCase();
  return players
    .filter((p) => !mentioned.includes(`@${p.name}`))
    .filter((p) => !q || p.name.toLowerCase().includes(q))
    .slice(0, limit);
}

/** Ask this week, as a word only (AK10b): the server never sends an amount. */
export type AskAllowanceBucket = 'plenty' | 'low' | 'out';
