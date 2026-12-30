import type { ChLatestRound } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import type { LiveFeed } from '../../live/use-live-rounds';
import type { ChForm } from '../../data/season';
import { isOut, type ChAvailability } from '../../data/availability';
import { formatWith } from '../../lib/dates';
import { chipNames, firstName } from '../../lib/names';
import { plural } from '../../lib/plural';

/**
 * Coach Home's derived copy, kept pure so it can be tested without a
 * database: the greeting subline, the agenda row details and the quiet-player
 * status. Every sentence here is built from loaded rows; when the read behind
 * it failed, the sentence is absent rather than reassuring.
 */

/** A player with no countable round (any length) for this many days reads "No rounds N days". */
export const QUIET_DAYS = 7;

/**
 * The leaderboard's order, the one Fairway's Top performers uses: an early read (fewer than three 18-hole rounds) last, then the
 * average AT THE PRECISION THE ROW PRINTS (one decimal), so two players who both read 74.8 are level and the player with more
 * rounds ranks first, then the name. Ordering on the hidden second decimal put a 20-round 74.8 behind a 19-round 74.8 for no reason
 * anyone could see (parity check, staging 2026-11-07).
 */
export function compareLeaderRows(
  a: { status: string; avg: number; rounds: number; name: string },
  b: { status: string; avg: number; rounds: number; name: string },
  /** False on All time (span.ts): Fairway has no floor, so a short sample ranks on its average like any other. */
  floor = true,
): number {
  const early = (r: { status: string }) => (floor && r.status === 'early' ? 1 : 0);
  return early(a) - early(b) || Math.round(a.avg * 10) - Math.round(b.avg * 10) || b.rounds - a.rounds || a.name.localeCompare(b.name);
}

/** Whole days from one YYYY-MM-DD to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const t = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((t(to) - t(from)) / 86400000);
}

/**
 * Whole team-local days from a player's last round (YYYY-MM-DD or an ISO timestamp) to `today` (the team's YYYY-MM-DD), never
 * negative: the one count Home and Roster both say (prod audit 2026-11-15, HOME-P-01).
 */
export function quietDaysSince(roundDate: string, today: string): number {
  return Math.max(0, daysBetween(roundDate.slice(0, 10), today));
}

/**
 * How long a player has gone without a counted round, Home's brief and Roster's Needs a look alike (DF-C-04: a player with no round
 * this season had no count, so the quietest players were never named). `last` is the player's newest counted round in the read, which
 * reaches a year back, before the season. A player with none in it is quiet since the season started, or since they joined if that is
 * later, and `none` says so: they are named as having no round this season, never with a count that reads as a date. `joined` is that
 * day when they came on this season: a coach can't read rounds posted for another team, so all the page knows of them is that there
 * are none here yet (RND-C22).
 */
export function quietOf(last: string | null, from: { seasonStart: string; joined?: string | null }, today: string): { days: number; none: boolean; joined?: string } {
  if (last) return { days: quietDaysSince(last, today), none: false };
  const joined = from.joined?.slice(0, 10) ?? null;
  if (joined && joined > from.seasonStart) return { days: quietDaysSince(joined, today), none: true, joined };
  return { days: quietDaysSince(from.seasonStart, today), none: true };
}

export { firstName };

/**
 * "Practice green · 6 players", "Green 2 · Priya, Ava". Names only for up to
 * three invitees, and not when the title already names the one invitee ("1:1
 * with Jonah"). With no invitee rows, or when the attendance read failed, only
 * the location. A number is a count without identities (a player's Home reads
 * counts, never teammates' rows): always "N players".
 */
export function inviteDetail(input: { location: string | null; title: string; invitees: string[] | number | null; names: Map<string, string> }): string | null {
  const { location, title, invitees, names } = input;
  let who: string | null = null;
  if (typeof invitees === 'number') {
    if (invitees > 0) who = `${plural(invitees, 'player')}`;
  } else if (invitees && invitees.length > 0) {
    const firsts = invitees.map((id) => names.get(id)).filter((n): n is string => !!n).map(firstName);
    if (invitees.length <= 3 && firsts.length === invitees.length) {
      const named = firsts.length === 1 && title.toLowerCase().includes(firsts[0]!.toLowerCase());
      who = named ? null : firsts.join(', ');
    } else {
      who = `${plural(invitees.length, 'player')}`;
    }
  }
  return [location, who].filter(Boolean).join(' · ') || null;
}

/** "5 of 6 accepted" from attendance rows, or from an invitee count; null without invitees or when the read failed. */
export function confirmedLine(invitees: string[] | number | null, accepted: number): string | null {
  const n = typeof invitees === 'number' ? invitees : (invitees?.length ?? 0);
  if (n === 0) return null;
  return `${accepted} of ${n} accepted`;
}

export interface ChSublineRow {
  name: string;
  /** golf_players id: a name the brief says becomes the way to that player (HOME-7). Absent (fixtures): plain words. */
  playerId?: string;
  status: ChForm;
  quietDays: number | null;
  /** No counted round this season or in the year before it: `quietDays` counts from the season's start or the player's joining (`quietOf`). */
  none?: boolean;
  /** With `none`: the day they joined, when that was this season (`quietOf`). */
  joined?: string;
  /** Injured or away: left out of "needs a look" and "on track" alike (the coach already knows). Absent reads as available. */
  availability?: ChAvailability;
}

/** A player the brief names (HOME-7): the words it says for them, and who they are. */
export interface ChBriefName {
  playerId: string | null;
  label: string;
  /** Their full name, for the peek's title. */
  name: string;
}

/** The brief as words and named players, in reading order (HOME-7): the page draws each name as the way to that player. */
export type ChBriefPart = string | ChBriefName;

type Parts = ChBriefPart[];

/** The brief's words alone: what `homeSubline` returns and a screen reader hears. */
export function briefText(parts: readonly ChBriefPart[]): string {
  return parts.map((p) => (typeof p === 'string' ? p : p.label)).join('');
}

/** Upper-cases the brief's first letter when it opens with words (a name already starts with a capital). */
function capital(parts: Parts): Parts {
  const [head, ...rest] = parts;
  return typeof head === 'string' && head ? [`${head.charAt(0).toUpperCase()}${head.slice(1)}`, ...rest] : parts;
}

/** How the brief says each player (HOME-12): `chipNames` over the whole roster, so two Sams read "Sam M." and "Sam L.". */
type Namer = (r: Pick<ChSublineRow, 'name' | 'playerId'>) => ChBriefName;

function namerFor(roster: readonly string[]): Namer {
  const labels = new Map<string, string>();
  const said = chipNames(roster);
  roster.forEach((full, i) => labels.set(full.trim(), said[i]!));
  return (r) => ({ playerId: r.playerId ?? null, label: labels.get(r.name.trim()) ?? firstName(r.name), name: r.name.trim() });
}

/** "Oct 12" for a calendar day. */
const dayWord = (day: string) => formatWith(Date.parse(`${day}T12:00:00Z`), { timeZone: 'UTC', month: 'short', day: 'numeric' });

function reason(r: ChSublineRow, who: Namer): Parts {
  const quiet = r.quietDays != null && r.quietDays >= QUIET_DAYS;
  const name = who(r);
  if (r.none && r.joined && quiet) return [name, `, who joined ${dayWord(r.joined)}, has no scoring round here yet`];
  if (r.none && quiet) return [name, ' hasn’t posted a scoring round this season'];
  if (r.status === 'slipping' && quiet) return [name, ` is slipping and hasn’t posted a scoring round in ${r.quietDays} days`];
  if (r.status === 'slipping') return [name, ' is slipping'];
  return [name, ` hasn’t posted a scoring round in ${r.quietDays} days`];
}

function list(items: Parts[]): Parts {
  if (items.length <= 1) return items[0] ?? [];
  return [...items.slice(0, -1).flatMap((x, i) => (i > 0 ? [', ', ...x] : x)), ' and ', ...items[items.length - 1]!];
}

/** The players' reasons in one sentence. Two who are only quiet share theirs, so it is said once (EAR-C72). */
function reasons(rows: ChSublineRow[], who: Namer): Parts {
  const [a, b] = rows;
  if (rows.length !== 2 || !a || !b || rows.some((r) => r.status === 'slipping' || !isQuiet(r) || r.joined) || !!a.none !== !!b.none) return list(rows.map((r) => reason(r, who)));
  const [x, y] = [a.quietDays ?? 0, b.quietDays ?? 0];
  const spell = a.none ? 'this season' : x === y ? `in ${x} days` : `in at least ${Math.min(x, y)} days`;
  return [who(a), ' and ', who(b), ` haven’t posted a scoring round ${spell}`];
}

const isQuiet = (r: ChSublineRow) => r.quietDays != null && r.quietDays >= QUIET_DAYS;

/** Most in need first: slipping and quiet, then slipping, then quiet; the longer quiet first within each. */
function byNeed(a: ChSublineRow, b: ChSublineRow): number {
  const rank = (r: ChSublineRow) => (r.status === 'slipping' ? 2 : 0) + (isQuiet(r) ? 1 : 0);
  return rank(b) - rank(a) || (b.quietDays ?? 0) - (a.quietDays ?? 0);
}

const since = (rows: readonly ChSublineRow[]) => Math.min(...rows.map((r) => r.quietDays ?? Infinity));

/** Several quiet players in one sentence, with the longest named: what Home's brief and Roster's line above the list both say (roster-02). */
function quietSentence(rows: readonly ChSublineRow[], who: Namer): Parts {
  const ranked = [...rows].sort((a, b) => (b.quietDays ?? 0) - (a.quietDays ?? 0));
  const longest = ranked[0]!;
  const floor = since(ranked);
  // DF-C-04: players with no round this season are said as that, never as "the longest at" a count from the season's start.
  const none = ranked.filter((r) => r.none);
  if (none.length === ranked.length) return [`${ranked.length} players haven’t posted a scoring round this season.`];
  if (none.length) {
    // F-13 (audit 2026-11-19): the days are counted over the players who have posted; those who never have are the
    // second sentence, not inside the first ("8 players … 53+ days. Audit hasn't posted one" read as 8 + 1).
    const quiet = ranked.filter((r) => !r.none);
    const days = since(quiet);
    const same = quiet.every((r) => r.quietDays === days);
    const head: Parts = quiet.length === 1 ? [who(quiet[0]!), ` hasn’t posted a scoring round in ${days} days`] : [`${quiet.length} players haven’t posted a scoring round in ${days}${same ? '' : '+'} days`];
    const tail: Parts = none.length === 1 ? [who(none[0]!), none[0]!.joined ? ' hasn’t posted one here yet' : ' hasn’t posted one this season'] : [`${none.length} more haven’t posted one this season`];
    // L-067: two sentences, so a narrow line breaks at the full stop, not mid-clause on a semicolon.
    return [...head, '. ', ...tail, '.'];
  }
  // F-0016: a longest is named only when one player is strictly longest; all tied, the team's line says the one figure.
  if (longest.quietDays === floor) return [`${ranked.length} players haven’t posted a scoring round in ${floor} days.`];
  // Prod audit 2026-11-15, HOME-P-01: "Mason the longest at 50" while Roster showed four players at 50. Several at the top are
  // counted, never one of them named.
  const atTop = ranked.filter((r) => r.quietDays === longest.quietDays).length;
  if (atTop > 1) return [`${ranked.length} players haven’t posted a scoring round in ${floor}+ days, ${atTop} of them for ${longest.quietDays}.`];
  return [`${ranked.length} players haven’t posted a scoring round in ${floor}+ days, `, who(longest), ` the longest at ${longest.quietDays}.`];
}

/**
 * roster-02: the team itself has gone quiet (a winter break), so it is said once and not beside each player: four or more of the
 * players who can play are quiet, and they are two thirds of them. Home's brief and Roster read this one test.
 */
const TEAM_QUIET_MIN = 4;
function teamIsQuiet(rows: readonly Pick<ChSublineRow, 'quietDays' | 'availability'>[]): boolean {
  const here = rows.filter((r) => !isOut(r.availability));
  const quiet = here.filter((r) => r.quietDays != null && r.quietDays >= QUIET_DAYS).length;
  return quiet >= TEAM_QUIET_MIN && quiet * 3 >= here.length * 2;
}

/** The line Roster shows above its list when the team has gone quiet, in Home's own words; null when it hasn't. `rows` are the active players. */
export function teamQuietLine(rows: readonly ChSublineRow[]): string | null {
  if (!teamIsQuiet(rows)) return null;
  return briefText(quietSentence(rows.filter((r) => !isOut(r.availability) && isQuiet(r)), namerFor(rows.map((r) => r.name))));
}

/**
 * Three or more flagged (W5, owner's preview, 11 Nov 2026: "7 players need a look: Cole, Mason, Owen, Ethan, Jackson, Dylan and
 * Tyler" named seven of eight and said nothing). A team-wide quiet spell is one sentence about the team, with the longest named;
 * otherwise the two who need it most, with their reasons, and a count of the rest.
 */
function manyFlagged(flagged: ChSublineRow[], who: Namer): Parts {
  const ranked = [...flagged].sort(byNeed);
  if (ranked.every((r) => r.status !== 'slipping')) return quietSentence(ranked, who);
  const lead = list(ranked.slice(0, 2).map((r) => reason(r, who)));
  const rest = ranked.slice(2);
  const tail = rest.every((r) => r.status === 'slipping')
    ? `${rest.length} more ${rest.length === 1 ? 'is' : 'are'} slipping.`
    : rest.every((r) => r.status !== 'slipping')
      ? `${rest.length} ${rest.length === 1 ? 'other hasn’t' : 'others haven’t'} posted a scoring round in ${since(rest)}+ days.`
      : `${rest.length} more need a look.`;
  return [...capital(lead), '. ', tail];
}

type SublineOpts = {
  roundsError: boolean;
  nextCompetition: { title: string; when: string } | null;
  /**
   * Active players with no 18-hole round this season: no leaderboard row, so never "on track" either. One quiet for QUIET_DAYS or more
   * is named like any quiet player (DF-C-04, launch readiness 2026-11-15, which revisits HOME-S5's "never a sentence of their own"):
   * by their days since a counted round (a nine, or one before the season), or as having none this season. Without a count, as in
   * HOME-S5's own case, they are not named.
   */
  unposted?: Array<Pick<ChSublineRow, 'name' | 'availability' | 'playerId'> & Partial<Pick<ChSublineRow, 'quietDays' | 'none' | 'joined'>>>;
  /**
   * Every player's full name on the roster, out players included (HOME-12): a first name two of them share is said with the
   * last initial ("Sam M."). Absent: the rows and `unposted` stand for the roster.
   */
  roster?: readonly string[];
};

/**
 * The line under the greeting, in parts (HOME-7): who needs a look (slipping form, or no scoring round in QUIET_DAYS; a team gone quiet is one sentence, roster-02), then the
 * week's next competition, then the rest. Early-read players are never counted as on track. Each player it names is a
 * part of its own, with their id, so the page can open them; `briefText` joins the parts into `homeSubline`'s words. Null
 * when the rounds read failed.
 */
export function homeBrief(allRows: ChSublineRow[], opts: SublineOpts): ChBriefPart[] | null {
  if (opts.roundsError) return null;
  const who = namerFor(opts.roster ?? [...allRows.map((r) => r.name), ...(opts.unposted ?? []).map((r) => r.name)]);
  // A player who is out is neither flagged for a quiet stretch nor counted on track (same rule as the roster's Needs a look).
  const rows = allRows.filter((r) => !isOut(r.availability));
  const unposted = (opts.unposted ?? []).filter((r) => !isOut(r.availability));
  const quietUnposted: ChSublineRow[] = unposted.flatMap((r) => (r.quietDays != null && r.quietDays >= QUIET_DAYS ? [{ ...r, status: 'early' as const, quietDays: r.quietDays }] : []));
  const flagged = [...rows.filter((r) => r.status === 'slipping' || isQuiet(r)), ...quietUnposted];
  const onTrack = rows.filter((r) => !flagged.includes(r) && r.status !== 'early');
  const early = rows.filter((r) => !flagged.includes(r) && r.status === 'early');
  const out: Parts[] = [];
  // Not everyone has a read: say "with enough rounds", never "the team".
  const partial = early.length > 0 || unposted.length > 0;

  if (teamIsQuiet([...rows, ...unposted.map((r) => ({ ...r, quietDays: r.quietDays ?? null }))])) {
    // roster-02: the team's quiet spell once, as Roster says it, then who is slipping (said without repeating the days).
    out.push(quietSentence(flagged.filter(isQuiet), who));
    const slipping = flagged.filter((r) => r.status === 'slipping').sort(byNeed).map((r) => ({ ...r, quietDays: null }));
    if (slipping.length > 0 && slipping.length <= 2) out.push([...list(slipping.map((r) => reason(r, who))), '.']);
    else if (slipping.length > 2) out.push(manyFlagged(slipping, who));
  } else if (flagged.length === 0) {
    if (onTrack.length > 0) out.push([partial ? 'Everyone with enough rounds is on track.' : 'The team is on track.']);
  } else if (flagged.length <= 2) {
    out.push([...capital(reasons(flagged, who)), '.']);
  } else {
    out.push(manyFlagged(flagged, who));
  }
  // A no-break space ahead of a title's dot keeps "· Pinehurst No. 2" from opening a line.
  if (opts.nextCompetition) out.push([`${opts.nextCompetition.title.replace(/ · /g, '\u00a0· ')} is ${opts.nextCompetition.when}.`]);
  if (flagged.length > 0 && onTrack.length > 0) out.push([partial ? 'The others with enough rounds are on track.' : 'The rest of the team is on track.']);
  if (!out.length) return null;
  // Neighbouring words join into one part, so a brief with no names is one string.
  const parts: Parts = [];
  out.forEach((sentence, i) => {
    for (const p of i > 0 ? [' ', ...sentence] : sentence) {
      const last = parts[parts.length - 1];
      if (typeof p === 'string' && typeof last === 'string') parts[parts.length - 1] = last + p;
      else parts.push(p);
    }
  });
  return parts;
}

/** The brief as words (the desk, the tests, and the page's data before HOME-7): `homeBrief` joined. */
export function homeSubline(allRows: ChSublineRow[], opts: SublineOpts): string | null {
  const parts = homeBrief(allRows, opts);
  return parts ? briefText(parts) : null;
}

/**
 * A player with no round posted yet, both rounds reads answered: a failed read is never taken for "new" (CH-2312). A
 * malformed read is not "none" either; it is left to its section's boundary. "No round" is the rounds read itself
 * (`hasRounds`, nines and rounds of any length included), not the 18-hole lists drawn from it: a player with only nines
 * has posted, and gets the loaded Home with its own empty states (CH-2317), never "Welcome to the team". Without
 * `hasRounds` (fixtures) the lists decide.
 */
export function noRoundsYet(data: Pick<ChPlayerHome, 'latest' | 'scoring' | 'hasRounds'>): boolean {
  const { latest, scoring } = data;
  if (latest.error || scoring.error || !Array.isArray(scoring.points) || !Array.isArray(latest.rounds)) return false;
  if (data.hasRounds !== undefined) return !data.hasRounds;
  return scoring.points.length === 0 && latest.rounds.length === 0;
}

/**
 * A live card's read failed (Home's Live now, own round and teammates; Team rounds' band; a qualifier's On the course):
 * the server's first read came back failed and no poll has answered since, or the latest poll failed. A frozen card
 * (preview, tests) never polls, so its first read stands. A card never answers a failed read with no card at all: it says
 * so (CH-2222), or keeps what it has with "Can’t refresh right now" (CH-16604).
 */
export function liveReadFailed(live: { feed: LiveFeed; snapshot: { error: boolean } }, frozen: boolean): boolean {
  return live.feed === 'paused' || (live.snapshot.error && (frozen || live.feed !== 'live'));
}

/** One row of the desk's Latest rounds: a round, or one player's rounds of one event, folded (W4). */
export interface ChLatestRow {
  key: string;
  playerId: string;
  playerName: string;
  meta: string;
  /** The round's score, or the event's total when the row folds two or more rounds. */
  score: number;
  toPar: number | null;
  /** The folded rounds' scores, oldest first; null for a single round. */
  scores: number[] | null;
}

/** An event's rounds sit within three days of each other. */
const EVENT_SPAN_DAYS = 2;
const dayIndex = (d: string | undefined) => (d ? Date.parse(`${d}T12:00:00Z`) / 86_400_000 : Number.NaN);

/**
 * The desk's Latest rounds, newest first, at most `max` rows. One player's tournament (or qualifier) rounds at one course
 * within three days are one event and one row: "Springfield CC · Wed 21 Oct · Rounds 74, 77, 73" over the total (W4, owner's preview, 11 Nov 2026: three
 * rows that read the same). A round with no course or date stands alone.
 */
export function latestRows(rounds: ChLatestRound[], max: number): ChLatestRow[] {
  const groups: ChLatestRound[][] = [];
  for (const r of rounds) {
    // Only an event's rounds fold: two practice rounds at the home course on Tuesday and Wednesday are two rounds, not a total.
    const isEvent = r.kind === 'tournament' || r.kind === 'qualifier';
    const g = isEvent ? groups.find(([h]) => h!.kind === r.kind && h!.playerId === r.playerId && !!h!.course && h!.course === r.course && Math.abs(dayIndex(h!.date) - dayIndex(r.date)) <= EVENT_SPAN_DAYS) : undefined;
    if (g) g.push(r);
    else groups.push([r]);
  }
  return groups.slice(0, max).map((g) => {
    const newest = g[0]!;
    if (g.length === 1) return { key: newest.id, playerId: newest.playerId, playerName: newest.playerName, meta: newest.meta, score: newest.score, toPar: newest.toPar, scores: null };
    const oldest = g[g.length - 1]!;
    const scores = [...g].reverse().map((r) => r.score);
    const days = oldest.day === newest.day ? newest.day : `${oldest.day}–${newest.day}`;
    return {
      key: g.map((r) => r.id).join('+'),
      playerId: newest.playerId,
      playerName: newest.playerName,
      meta: [newest.course, days, `Rounds ${scores.join(', ')}`].filter(Boolean).join(' · '),
      score: scores.reduce((a, b) => a + b, 0),
      toPar: g.every((r) => r.toPar != null) ? g.reduce((a, r) => a + r.toPar!, 0) : null,
      scores,
    };
  });
}
