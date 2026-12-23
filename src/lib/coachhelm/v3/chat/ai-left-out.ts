/**
 * CoachHelm chat: the players whose rounds a coach's Ask does not read.
 *
 * A player who says no to CoachHelm's AI is left out of what is sent to it (owner, 2026-12-22: "leave out both", their rounds and
 * their private messages; the messages are `message-reads.ts`). `CoachChatContext.ai_left_out` names them, set once a turn by the
 * stream route. Here is the one place that acts on it: a read of figures runs with a roster and screens that do not hold them, so
 * no reader has to remember, and then says how many people are missing, so a short list or a team average is never taken as whole.
 *
 * Only figures. The full roster stays on the context, so the coach can still invite, message, schedule and pick them, and see their
 * numbers on the app's own pages, which no model reads. A player's own Ask passes straight through: they answered for themselves.
 */
import type { AiLeftOutPlayer, CoachChatContext } from './context';
import { leftOutWords } from './context';
import { isPlayerContext, type ReadTool, type ToolContext, type ToolResult } from './engine/tool';
import { notice } from './reader-kit';
import { screenLoaders, type ScreenLoaders } from './screen-loaders';

/**
 * The reads made of players' rounds, shots or figures. `get_practice` (drill outcomes) and `get_reference` (a player's standards, a
 * course's scoring by hole) hold such parts too and call `readWithout` there; `get_verified_answer` runs one of these.
 */
export const FIGURE_READS: ReadonlySet<string> = new Set([
  'get_player_stats',
  'get_distance_report',
  'get_team_stats',
  'get_rounds',
  'get_season',
  'get_qualifiers',
  'get_round',
  'get_shots',
  'get_tournaments',
  'get_coachhelm',
  'query_team_data',
  'explain_change',
  'work_out_stat',
]);

/** Tables of play. The other player tables (event replies, lineups, picks, practice logs) are the coach's own bookkeeping and keep everyone. */
const PLAY_TABLES: ReadonlySet<string> = new Set([
  'golf_rounds',
  'round_lines',
  'golf_player_standing',
  'golf_goals',
  'golf_player_focus_areas',
  'golf_focus_area_practice_sessions',
  'golf_focus_area_criteria',
  'golf_qualifier_entries',
  'golf_tournament_player_rounds',
]);

const people = (n: number) => `${n} ${n === 1 ? 'player isn’t' : 'players aren’t'} included`;

/** "1 player isn’t included: they said no to CoachHelm’s AI." The count only: a team read never names who said no. */
export function leftOutCount(out: readonly AiLeftOutPlayer[]): string | null {
  const no = out.filter((p) => !p.unread).length;
  const unread = out.length - no;
  return (
    [
      no ? `${people(no)}: they said no to CoachHelm’s AI.` : null,
      unread ? `${people(unread)}: their choice about CoachHelm’s AI couldn’t be checked.` : null,
    ]
      .filter(Boolean)
      .join(' ') || null
  );
}

/** First and last names that are also ordinary words: only the capitalised forms (Will, WILL) are taken as the name. */
const ORDINARY_WORDS: ReadonlySet<string> = new Set(
  'will may mark drew chase grace hope faith joy rose grant hunter case art bill rich frank miles pace price long short young green brown white black gray king hill wood woods field fields park parks banks rivers stone love best sharp hand day week read reading ball bunker holes do an in on so no my he to van von der den del la le de the be me we us am at as by if is it or up go new all can page'.split(' '),
);

/** Letters that have a plain spelling but don't come apart into it. */
const PLAIN_LETTERS: Readonly<Record<string, string>> = { ø: 'o', Ø: 'O', ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ß: 'ss', ẞ: 'SS', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe' };

const APOSTROPHES = "['’‘ʼʻʽ`´′＇]";
/** 's, 'll, 'd, 've, 're and 'm: the word before them stands on its own. */
const CONTRACTION = new RegExp(`${APOSTROPHES}(?=(?:s|ll|d|ve|re|m)(?!\\p{L}))`, 'giu');
const APOSTROPHE = new RegExp(APOSTROPHES, 'gu');

/** No accents, and one space for a hyphen. */
const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[øØłŁđĐßẞæÆœŒ]/g, (c) => PLAIN_LETTERS[c] ?? c)
    .replace(/[\s\p{Pd}]+/gu, ' ')
    .trim();

/** A name or a sentence both ways people type it: apart at apostrophes and dots (O Brien, J T), and together (OBrien, JT). */
const spellings = (s: string): string[] => [
  plain(s.replace(APOSTROPHE, ' ').replace(/\./g, ' ')),
  plain(
    s
      .replace(CONTRACTION, ' ')
      .replace(APOSTROPHE, '')
      .replace(/(^|[^\p{L}])(\p{L}(?:\.\p{L})+)(?!\p{L})\.?/gu, (_, before: string, initials: string) => before + initials.replace(/\./g, '')),
  ),
];

/** What a player with no name on their profile is called. It names nobody. */
const NO_NAME = 'Unnamed player';

/**
 * Whether a sentence names a left-out player: their full name, first name or last name (or half of a hyphenated one) as a word of its
 * own, however it is written (accents, apostrophes, capitals, a possessive with or without its apostrophe). It would rather leave out a
 * sentence about a teammate with the same name than send one about them. A nickname or a misspelling that isn't on the roster can't be
 * recognised.
 */
export function namesLeftOut(who: CoachChatContext, text: string): boolean {
  const sentences = spellings(text);
  const saidWord = (word: string, asWritten: boolean, half: boolean) => {
    if (word.length < 2) return false;
    const ordinary = ORDINARY_WORDS.has(word.toLowerCase()) || (half && word.length < 4);
    const forms = ordinary
      ? [`${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`, word.toUpperCase(), ...(asWritten ? [word] : [])]
      : [word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')];
    // "Blairs 82": a possessive typed without its apostrophe. Not for a name where it makes another word (Thi, this; Les, less; Green, greens).
    const s = !ordinary && word.length > 3 ? '[sS]?' : '';
    const named = new RegExp(`(^|[^\\p{L}])(?:${forms.join('|')})${s}($|[^\\p{L}])`, ordinary ? 'u' : 'iu');
    return sentences.some((sentence) => named.test(sentence));
  };
  const said = (name: string, asWritten: boolean, half = false) => spellings(name).some((word) => saidWord(word, asWritten, half));
  return (who.ai_left_out ?? []).some((p) => {
    const player = who.roster.find((r) => r.id === p.id);
    if (p.name === NO_NAME) return false;
    const whole = [player?.name, player?.first_name, player?.last_name, p.name].filter((n): n is string => !!n);
    // Half of a hyphenated name counts too. A short one is often an everyday word (Ji-Won, "we won"), so only its capitalised forms do.
    const halves = whole.flatMap((n) => n.split(/[\s\p{Pd}]+/u));
    return whole.some((n) => said(n, true)) || p.name.split(/\s+/).some((part) => said(part, false)) || halves.some((half) => said(half, false, true));
  });
}

/** What stands in for a title that names a left-out player: the row stays, and is still found by its id. */
export const TITLE_LEFT_OUT = 'Title not included';

/** What stands in for a place or a host that names one, so an answer never says that none is set. */
export const PLACE_LEFT_OUT = 'Place not included';

/**
 * Whether a sentence the app wrote about an action may be read by the model: its own words, with a title, a place or a reason a person
 * typed in it. The coach reads it whole on the card. `asked` is what the action was asked for: a player it is about may be called by
 * their full name, as the app calls them ("Maya Ortiz is not entered"), and anything else that names them is somebody's writing.
 */
export function mayTell(who: ToolContext['who'], sentence: string, asked?: unknown): boolean {
  if (isPlayerContext(who) || !who.ai_left_out?.length) return true;
  const about = asked === undefined ? '' : (JSON.stringify(asked) ?? '');
  const spared = who.ai_left_out.filter((p) => about.includes(p.id)).map((p) => who.roster.find((r) => r.id === p.id)?.name ?? p.name);
  return !namesLeftOut(who, spared.reduce((text, name) => text.split(name).join(' '), sentence));
}

/**
 * Free writing read for one answer (a message, a note, a review, a title): it can name anyone, so what names a left-out player is left
 * out whole, whoever wrote it. `said` gives the text back or null, `title` and `place` give it back or what stands in for it, and `note` says how many
 * pieces were left out, or null for none.
 */
export function freeWriting(who: CoachChatContext) {
  let unsaid = 0;
  return {
    /** `aboutThem`: the writing is about a left-out player whether or not it names them. */
    said(text: string | null | undefined, aboutThem = false): string | null {
      if (!text) return null;
      if (!aboutThem && !namesLeftOut(who, text)) return text;
      unsaid += 1;
      return null;
    },
    /** The name a person typed for a thing (a task, a trip, an event): "Maya’s 82" says as much as a note does. */
    title<T extends string | null | undefined>(text: T, aboutThem = false): T | typeof TITLE_LEFT_OUT {
      if (!text || (!aboutThem && !namesLeftOut(who, text))) return text;
      unsaid += 1;
      return TITLE_LEFT_OUT;
    },
    /** Where something is, or who hosts it: "Maya’s house" says where she lives. */
    place<T extends string | null | undefined>(text: T): T | typeof PLACE_LEFT_OUT {
      if (!text || !namesLeftOut(who, text)) return text;
      unsaid += 1;
      return PLACE_LEFT_OUT;
    },
    note(): string | null {
      if (unsaid === 0) return null;
      return `${unsaid === 1 ? '1 piece of writing isn’t included: it names' : `${unsaid} pieces of writing aren’t included: they name`} a player whose data CoachHelm’s AI doesn’t use.`;
    },
  };
}

/** Whether this is a left-out player's own full name: a recruit who has since joined the team. */
export const isLeftOutPlayer = (who: CoachChatContext, name: string): boolean => {
  const same = new Set(spellings(name.toLowerCase()));
  return (who.ai_left_out ?? []).some((p) => spellings(p.name.toLowerCase()).some((s) => same.has(s)));
};

/** A result with one more thing said about what it covers, on the envelope and in the lines the model is given. */
function withNote(result: ToolResult, note: string): ToolResult {
  const cut = result.coverage === 'complete';
  const text = result.model_text;
  return {
    ...result,
    coverage: cut ? 'partial' : result.coverage,
    coverage_note: result.coverage_note ? `${result.coverage_note} ${note}` : note,
    ...(text === undefined ? {} : { model_text: `${text}\n${cut ? 'Coverage: partial. ' : ''}${note}` }),
  };
}

/**
 * The screens' loaders with the left-out players taken from what they return. A page's pooled figure (a team average) is the
 * loader's to compute without them, which the route binds; a pooled figure that cannot be recomputed here is dropped.
 * `who`: the coach, so that a name or a reason typed on the page is left out too when it names one of them.
 */
export function leaveOut(loaders: ScreenLoaders, out: ReadonlySet<string>, who?: CoachChatContext): ScreenLoaders {
  if (out.size === 0) return loaders;
  const kept = (id: string) => !out.has(id);
  const names = (text: string | null | undefined) => !!who && !!text && namesLeftOut(who, text);
  const titled = (name: string) => (names(name) ? TITLE_LEFT_OUT : name);
  const { roster, teamRounds, teamDistance, qualifierList, qualifierBoard, tournaments } = loaders;
  return {
    ...loaders,
    ...(roster && {
      roster: async () => {
        const page = await roster();
        return page && { ...page, players: page.players.filter((p) => kept(p.id)), teamAvg: null };
      },
    }),
    ...(teamRounds && {
      teamRounds: async () => {
        const page = await teamRounds();
        return page && { ...page, rounds: { ...page.rounds, list: page.rounds.list.filter((r) => kept(r.playerId)) } };
      },
    }),
    ...(teamDistance && {
      teamDistance: async (window, scope) => (await teamDistance(window, scope))?.filter((p) => kept(p.player_id)) ?? null,
    }),
    ...(qualifierList && {
      qualifierList: async () => {
        const page = await qualifierList();
        return page && { ...page, items: page.items.map((q) => ({ ...q, name: titled(q.name), leaders: q.leaders.filter((l) => kept(l.playerId)) })) };
      },
    }),
    ...(qualifierBoard && {
      qualifierBoard: async (id) => {
        const page = await qualifierBoard(id);
        if (!page) return page;
        // Positions are the board's own and stay as they are: the place a teammate holds does not change.
        const board = page.board && { ...page.board, rows: page.board.rows.filter((r) => kept(r.playerId)), unscored: page.board.unscored.filter((r) => kept(r.playerId)) };
        const selections = page.selections?.filter((s) => kept(s.playerId)).map((s) => (names(s.reasoning) ? { ...s, reasoning: null } : s)) ?? null;
        return { ...page, name: titled(page.name), board, selections };
      },
    }),
    ...(tournaments && {
      tournaments: async () => {
        const load = await tournaments();
        if (load?.kind !== 'ready') return load;
        const events = load.data.events.map((e) => ({ ...e, name: titled(e.name), playerRounds: e.playerRounds.filter((r) => kept(r.playerId)) }));
        return { ...load, data: { ...load.data, players: load.data.players.filter((p) => kept(p.id)), events } };
      },
    }),
  };
}

/** A turn's context as a figure read sees it: no left-out player on the roster or on any screen. */
function reduced(ctx: ToolContext, who: CoachChatContext, out: readonly AiLeftOutPlayer[]): ToolContext {
  const ids = new Set(out.map((p) => p.id));
  return { ...ctx, who: { ...who, roster: who.roster.filter((p) => !ids.has(p.id)) }, loaders: leaveOut(screenLoaders(ctx), ids, who) } as ToolContext;
}

const notRead = (who: CoachChatContext, asked: readonly AiLeftOutPlayer[]): string => asked.map((p) => leftOutWords(who.roster.find((r) => r.id === p.id)?.name ?? p.name, p.unread)).join(' ');

/**
 * Run a read of figures without the players who said no. `asked`: the players the read names, if it names any.
 * All of them left out: nothing is read and the answer says so. Some: the others are read and the rest named. None named: the
 * team's read carries the count.
 */
export async function readWithout<R extends ToolResult>(ctx: ToolContext, asked: readonly string[], run: (ctx: ToolContext) => Promise<R>): Promise<R | ToolResult> {
  if (isPlayerContext(ctx.who) || !ctx.who.ai_left_out?.length) return run(ctx);
  const who = ctx.who;
  const out = ctx.who.ai_left_out;
  const named = out.filter((p) => asked.includes(p.id));
  if (named.length > 0 && named.length === new Set(asked).size) return notice(notRead(who, named));
  const result = await run(reduced(ctx, who, out));
  // A refusal or a sentence of the read's own holds no figures to qualify, and a read that failed says that instead.
  if (result.evidence === false || result.coverage === 'unavailable' || result.coverage === 'not_tracked') return result;
  const note = named.length > 0 ? notRead(who, named) : asked.length > 0 ? null : leftOutCount(out);
  return note ? withNote(result, note) : result;
}

type FigureInput = { player_id?: unknown; player_ids?: unknown; table?: unknown; round_id?: unknown; filters?: ReadonlyArray<{ column: string; value?: unknown }> };
const strings = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string');

/** The players a call names, wherever that read takes them. */
function askedIn(name: string, input: FigureInput): string[] {
  if (name === 'query_team_data') return (input.filters ?? []).filter((f) => f.column === 'player_id').flatMap((f) => strings(f.value));
  return [...strings(input.player_id), ...strings(input.player_ids)];
}

/** A round's owner is known only once the page is read: the read is stopped there when they said no. */
class LeftOutRound extends Error {}

async function roundWithout(ctx: ToolContext, who: CoachChatContext, out: readonly AiLeftOutPlayer[], run: (ctx: ToolContext) => Promise<ToolResult>): Promise<ToolResult> {
  const { roundReview } = screenLoaders(ctx);
  if (!roundReview) return run(ctx);
  // Read once here and handed to the tool as it came, so the tool never sees a round it may not describe.
  let owner: AiLeftOutPlayer | undefined;
  const checked: ScreenLoaders['roundReview'] = async (id) => {
    const load = await roundReview(id);
    owner = load?.kind === 'ok' ? out.find((p) => p.id === load.review.playerId) : undefined;
    if (owner) throw new LeftOutRound();
    return load;
  };
  const result = await run({ ...reduced(ctx, who, out), loaders: { ...leaveOut(screenLoaders(ctx), new Set(out.map((p) => p.id)), who), roundReview: checked } } as ToolContext);
  return owner ? notice(notRead(who, [owner])) : result;
}

const wrapped = new WeakMap<object, ReadTool<unknown>>();

/** A figure read that leaves out the players who said no; any other tool comes back as it is. Only `run` changes. */
export function withoutLeftOut<I>(tool: ReadTool<I>): ReadTool<I> {
  if (!FIGURE_READS.has(tool.name)) return tool;
  let made = wrapped.get(tool) as ReadTool<I> | undefined;
  if (!made) {
    made = {
      ...tool,
      run: async (ctx, input) => {
        if (isPlayerContext(ctx.who) || !ctx.who.ai_left_out?.length) return tool.run(ctx, input);
        if (tool.name === 'get_round') return roundWithout(ctx, ctx.who, ctx.who.ai_left_out, (c) => tool.run(c, input));
        const call = input as FigureInput;
        if (tool.name === 'query_team_data' && !PLAY_TABLES.has(String(call.table))) return tool.run(ctx, input);
        const asked = askedIn(tool.name, call);
        const ids = new Set(ctx.who.ai_left_out.map((p) => p.id));
        const rest = Array.isArray(call.player_ids) ? ({ ...call, player_ids: strings(call.player_ids).filter((id) => !ids.has(id)) } as I) : input;
        return readWithout(ctx, asked, (c) => tool.run(c, rest));
      },
    };
    wrapped.set(tool, made as ReadTool<unknown>);
  }
  return made;
}
