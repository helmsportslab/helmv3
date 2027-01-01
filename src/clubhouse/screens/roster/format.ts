import type { ChAvailability, ChJoinRequest, ChRoster, ChRosterPlayer } from '../../data/roster';
import { classYearKey, classYearLineFor, type ChYearKey } from '../../lib/class-year';
import { clockFromMinutes } from '../../lib/clock-format';
import type { ChClock } from '../../lib/clock-cookie';
import { isoDay, zoneWallParts } from '../../lib/dates';
import { formatFixed, formatHcp, formatSigned, MINUS } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { byLastName } from '../../lib/name-order';
import type { ChPlayerPeek } from '../../ui/PlayerPeek';
import { plural } from '../../lib/plural';

export { MINUS };

/**
 * The parts of a coach's Roster that failed, as phrases inside a sentence, for the page's one notice (CH-1209). Season
 * stats count only with the roster in: without the players there are no averages to miss.
 */
export function rosterFailedParts(data: Pick<ChRoster, 'playersError' | 'requestsError' | 'statsError'>): string[] {
  const parts: string[] = [];
  if (data.playersError) parts.push('the roster');
  if (data.requestsError) parts.push('join requests');
  if (!data.playersError && data.statsError) parts.push('season stats');
  return parts;
}

/** "today", "yesterday", "3 days ago": a join request's age, and when a player's availability last changed. */
export function relativeAgo(iso: string, now: Date): string {
  const d = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${d} days ago`;
}

/** Availability in a word. Never the status's words: Active and Inactive are team access, these are whether they can play. */
export const AVAILABILITY_WORD: Record<ChAvailability, string> = {
  available: 'Available',
  injured: 'Injured',
  away: 'Away',
};

/** "Injured" or "Away", or null for an available player: the word that stands for them on the roster (P003, availability). */
export function availabilityLine(p: Pick<ChRosterPlayer, 'availability'>): string | null {
  const a = p.availability ?? 'available';
  return a === 'available' ? null : AVAILABILITY_WORD[a];
}

/** A player who is out this week: injured or away. Inactive is team access, not availability, and is never out (D-58). */
export const isOut = (p: Pick<ChRosterPlayer, 'availability'>): boolean => (p.availability ?? 'available') !== 'available';

/**
 * ROS-6: an injury marked this many days ago or more asks the coach whether it still holds (the profile's Availability
 * card, and the Out row's date in amber). The owner's number to change; 21 days is the option the owner picked.
 */
export const STALE_INJURY_DAYS = 21;

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** "Nov 12" from a round's date (YYYY-MM-DD), the same text on the server and in the browser. */
export function shortDate(day: string): string {
  const [, m, d] = day.slice(0, 10).split('-').map(Number) as [number, number, number];
  return `${MONTH[m - 1]} ${d}`;
}

/** Whole calendar days from `iso` to `now` in the team's zone (the product default when there is none); 0 for today. */
export function daysSince(iso: string, now: Date, tz?: string): number {
  const a = Date.parse(`${isoDay(iso, tz)}T12:00:00Z`);
  const b = Date.parse(`${isoDay(now, tz)}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/**
 * ROS-1: when an out player's availability was set, as their Out row says it: "since today", "since Mon" inside the week,
 * then "since Nov 12" (the app's en-US date, as round dates read). Null when the date isn't known.
 */
export function availabilitySince(iso: string | null | undefined, now: Date, tz?: string): string | null {
  if (!iso || !Number.isFinite(Date.parse(iso))) return null;
  const days = daysSince(iso, now, tz);
  if (days === 0) return 'since today';
  const day = isoDay(iso, tz);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  if (days < 7) return `since ${WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
  return `since ${MONTH[m - 1]} ${d}`;
}

/** ROS-6: an injury marked `STALE_INJURY_DAYS` or more ago, whose coach is asked whether it still holds. Away is never asked. */
export function isStaleInjury(p: Pick<ChRosterPlayer, 'availability' | 'availabilityUpdated'>, now: Date, tz?: string): boolean {
  if (p.availability !== 'injured' || !p.availabilityUpdated) return false;
  return daysSince(p.availabilityUpdated, now, tz) >= STALE_INJURY_DAYS;
}

/**
 * ROS-7: "Updated 4:52 PM", when the server read the roster, on the team's clock and the device's time format. Built from the
 * zone's wall parts, not a locale string, so the server and Safari draw the same text (ICU's narrow space differs). Null
 * without a read time or a zone that resolves.
 */
export function updatedAtLabel(iso: string | null | undefined, tz: string | undefined, clock: ChClock = '12'): string | null {
  const at = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(at)) return null;
  const wall = zoneWallParts(at, tz ?? 'America/New_York');
  return wall ? `Updated ${clockFromMinutes(wall.hour * 60 + wall.minute, clock)}` : null;
}

/**
 * ROS-5: who is asking to join, from their own request: "Freshman · Handicap 4.2" (either part left out when unknown), so a
 * coach can tell a name they don't know before deciding. Null with neither.
 */
export function requestFacts(r: Pick<ChJoinRequest, 'classYear' | 'handicap'>): string | null {
  const parts = [r.classYear, r.handicap != null ? `${TERMS.handicap.long} ${formatHcp(r.handicap)}` : null].filter(Boolean);
  return parts.length ? parts.join(' \u00b7 ') : null;
}

/** ROS-5: when they asked, from the request's own age ("today", "2 days ago"): "Asked 2 days ago". */
export const requestAsked = (r: Pick<ChJoinRequest, 'requested'>): string => `Asked ${r.requested}`;

const FORM_WORD: Record<ChRosterPlayer['form'], string> = {
  improving: 'Improving',
  steady: 'Steady',
  slipping: 'Slipping',
  early: 'Early read',
};

/**
 * The note under a player's name: their availability word when they are injured or away ("Injured", plain ink: no
 * colour of its own), else their "needs a look" reason when there is one (amber for a quiet spell or scores rising, green for a good run),
 * otherwise their form in a word. The form is left out when season stats didn't load, so a missing read never looks
 * like "no rounds".
 */
export function rowNote(p: ChRosterPlayer, statsError: boolean): { text: string; tone: NonNullable<ChRosterPlayer['attention']>['tone'] | null } | null {
  const away = availabilityLine(p);
  if (away) return { text: away, tone: null };
  if (p.attention) return { text: p.attention.text, tone: p.attention.tone };
  if (statsError) return null;
  if (p.form !== 'early') return { text: FORM_WORD[p.form], tone: null };
  // DF-C-05: a nine-hole round is a round this season; the early read is of the eighteens the average and form read.
  const played = p.roundsAll ?? p.rounds;
  // roster-02: said once for the team above the list, so never again on the row.
  if (played === 0) return p.quietInTeamLine ? null : { text: 'No scoring round this season', tone: null };
  const nines = played - p.rounds;
  const what = nines <= 0 ? plural(p.rounds, 'round') : p.rounds === 0 ? plural(nines, 'nine-hole round') : `${plural(p.rounds, 'round')} and ${plural(nines, 'nine')}`;
  return { text: `Early read · ${what}`, tone: null };
}

/** The rounds a player has posted this season that count, of either length: what a count of rounds shows (DF-C-05). */
export const roundsPlayed = (p: Pick<ChRosterPlayer, 'rounds' | 'roundsAll'>): number => p.roundsAll ?? p.rounds;

/** Under this many rounds a player's average is an early read: no place on the team, no strip (P003 #3). */
export const ROSTER_EARLY_FLOOR = 3;

/** "Needs 1 more" under the early floor, or null once a player is ranked. */
export function earlyNeed(rounds: number): string | null {
  return rounds >= ROSTER_EARLY_FLOOR ? null : `Needs ${ROSTER_EARLY_FLOOR - rounds} more`;
}

/** A recent round's day, with a practice round said as one: it is no part of the average or the quiet count (roster-07). */
export const roundDay = (r: ChRosterPlayer['recent'][number]): string => (r.type === 'practice' ? `${r.date} \u00b7 Practice` : r.date);

/** The player peek (P003-C1) from what the roster already holds: no reads of its own. */
export function rosterPeek(p: ChRosterPlayer): ChPlayerPeek {
  // A player row that came back without its rounds still peeks (the list's boundary contains the rest).
  const last = (p.recent ?? [])[0] ?? null;
  return {
    id: p.id,
    name: p.name,
    sub: p.classYear,
    lastRound: last ? { score: last.score, toPar: last.toPar, label: [last.course, roundDay(last)].filter(Boolean).join(' \u00b7 ') } : null,
    avg: p.avg,
    trend: p.trend,
    reason: p.attention?.tone === 'warning' ? p.attention.text : null,
  };
}

/** The team inside a sentence: its name, or "your team" when the team row didn't load and the name is the fallback. */
export function teamInSentence(data: Pick<ChRoster, 'teamName' | 'teamError'>): string {
  return data.teamError ? 'your team' : data.teamName;
}

/** A leg of strokes gained as the roster's CoachHelm caption names it. */
export const LEG_WORD: Record<keyof ChRosterPlayer['sgLegs'], string> = {
  tee: 'off the tee',
  approach: 'on approach',
  around: 'around the green',
  putting: 'putting',
};

/** The team's zone and day, on the roster's data behind the lane's flag; a fixture has none and reads the product default. */
export type RosterClock = { tz: string; day: string } | undefined;

/** A player's year key on the team's calendar: null keeps the neutral coin. */
export const yearKeyOf = (gradYear: number | null | undefined, clock: RosterClock): ChYearKey | null => classYearKey(gradYear, new Date(), clock?.tz);

/** A graduation year that is set and already past on the team's calendar (a fifth year, or a row not moved on). */
const isPastYear = (gradYear: number | null | undefined, clock: RosterClock): gradYear is number =>
  !!gradYear && !yearKeyOf(gradYear, clock) && classYearLineFor(gradYear, new Date(), clock?.tz) == null;

/**
 * "Junior · Class of 2028" on the team's calendar, a far class once, "Class of 2026" for a past year (F-0022: the year is set, so the
 * row says it rather than losing its line), null for a missing year.
 */
export const yearLineOf = (gradYear: number | null | undefined, clock: RosterClock): string | null =>
  classYearLineFor(gradYear, new Date(), clock?.tz) ?? (isPastYear(gradYear, clock) ? `Class of ${gradYear}` : null);

const YEAR_ORDER: readonly ChYearKey[] = ['sr', 'jr', 'so', 'fr'];
const YEAR_WORD: Record<ChYearKey, [one: string, many: string]> = {
  sr: ['Senior', 'Seniors'],
  jr: ['Junior', 'Juniors'],
  so: ['Sophomore', 'Sophomores'],
  fr: ['Freshman', 'Freshmen'],
};

export type ClassMixRow = { key: ChYearKey; count: number; label: string };

/** What a player with no class year reads, on every list of players (REC-C46). */
export const CLASS_NOT_SET = 'Class not set';

/** W23: the players whose class year is missing, so the mix still adds up to the roster ("1 not set"). A year that is set is never here (REC-C46). */
export function classUnset(players: ReadonlyArray<{ gradYear: number | null }>): number {
  return players.filter((p) => !p.gradYear).length;
}

/**
 * Where a class year goes in a list by class (REC-C46): the seniors first, down to the classes still in high school, then
 * the past ones (a fifth year, or a row not moved on), then nobody's.
 */
export function classRank(gradYear: number | null | undefined, clock: RosterClock): number {
  if (!gradYear) return 20_000;
  return isPastYear(gradYear, clock) ? 10_000 + gradYear : gradYear;
}

export type ClassYearRow = { year: number; count: number; label: string };

/** F-0022, REC-C46: the players whose class year is set and is none of this season's four, one row a year in `classRank`'s order ("2 Class of 2026"). */
export function classOther(players: ReadonlyArray<{ gradYear: number | null }>, clock: RosterClock): ClassYearRow[] {
  const counts = new Map<number, number>();
  for (const { gradYear } of players) if (gradYear && !yearKeyOf(gradYear, clock)) counts.set(gradYear, (counts.get(gradYear) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => classRank(a, clock) - classRank(b, clock)).map(([year, count]) => ({ year, count, label: `Class of ${year}` }));
}

/** The class mix in year order: one row per year, a year with none included (the legend shows 0, as drawn). An unknown year is not counted. */
export function classMix(players: ReadonlyArray<{ gradYear: number | null }>, clock: RosterClock): ClassMixRow[] {
  const counts: Record<ChYearKey, number> = { sr: 0, jr: 0, so: 0, fr: 0 };
  for (const p of players) {
    const k = yearKeyOf(p.gradYear, clock);
    if (k) counts[k] += 1;
  }
  return YEAR_ORDER.map((key) => ({ key, count: counts[key], label: YEAR_WORD[key][counts[key] === 1 ? 0 : 1] }));
}

export interface RosterTeamFigures {
  total: number;
  active: number;
  /** ROS-1: active players who are neither injured nor away. */
  canPlay: number;
  injured: number;
  /** ROS-1: active players marked away (the head counted injured but never away). */
  away: number;
  /** The five lowest averages among active players with 3+ counting rounds; null until five qualify (or stats failed). */
  topFive: ChRosterPlayer[] | null;
  topFiveMean: number | null;
}

/**
 * The team card's figures. Injured and away count as active (DECISIONS): they stay among the active players for the top five,
 * as for the leaders and the team average; `canPlay` is the active players who are neither (ROS-1). The top five needs five
 * players with three counting rounds.
 */
export function teamCardFigures(players: ChRosterPlayer[], statsError = false): RosterTeamFigures {
  const active = players.filter((p) => p.status === 'active');
  const ranked = statsError ? [] : active.filter((p) => p.avg != null && p.rounds >= ROSTER_EARLY_FLOOR).sort((a, b) => a.avg! - b.avg!);
  const topFive = ranked.length >= 5 ? ranked.slice(0, 5) : null;
  return {
    total: players.length,
    active: active.length,
    canPlay: active.filter((p) => !isOut(p)).length,
    injured: active.filter((p) => p.availability === 'injured').length,
    away: active.filter((p) => p.availability === 'away').length,
    topFive,
    topFiveMean: topFive ? topFive.reduce((a, p) => a + p.avg!, 0) / topFive.length : null,
  };
}

/** `tied` holds everyone who shares the figure as it is shown, the player included, in name order (REC-C39). */
export type RosterLeader = { kind: 'low' | 'heater' | 'look'; player: ChRosterPlayer; value: number; tied: ChRosterPlayer[] };

/**
 * The leader cards, in order: Lowest average (season, three or more counting rounds), Best last 3 (the mean of the last
 * three), Needs a look. Only active players with three counting rounds count, the same floor the list ranks by (sort.ts).
 * Needs a look is the lowest strokes gained among players whose scoring is worse (the loss note; a quiet spell alone is no
 * verdict on their golf, so in a quiet month it named whoever was lowest, roster-02); missing strokes gained hides
 * that card, and nobody with the note hides it too. A player takes one card at most (prod audit 2026-11-15, ROSTER-01: all
 * three cards named the same player, so one coach read "lowest average" and "needs a look" about one name): each later card
 * skips whoever another card already named (Needs a look is chosen before Best last 3). Players whose figures read the same
 * share the card in last name order (REC-C39): one of two at 74.0 was named and the other wasn't, by the order they loaded in.
 */
export function leaderPicks(players: ChRosterPlayer[], statsError = false): RosterLeader[] {
  // Display only: the caller already shows the failed notice, so no leaders is the honest card.
  const pool = statsError ? [] : players.filter((p) => p.status === 'active' && p.rounds >= ROSTER_EARLY_FLOOR);
  const out: RosterLeader[] = [];
  const taken = new Set<string>();
  const free = (p: ChRosterPlayer) => !taken.has(p.id);
  const best = (from: ChRosterPlayer[], figure: (p: ChRosterPlayer) => number, shown: (n: number) => string): Omit<RosterLeader, 'kind'> | null => {
    if (!from.length) return null;
    const value = Math.min(...from.map(figure));
    const tied = from.filter((p) => shown(figure(p)) === shown(value)).sort(byLastName);
    for (const p of tied) taken.add(p.id);
    return { player: tied[0]!, value, tied };
  };
  const low = best(pool.filter((p) => p.avg != null), (p) => p.avg!, formatFixed);
  if (low) out.push({ kind: 'low', ...low });
  // Needs a look is chosen before Best last 3, so a player who needs attention is never spent on the good-news card; the
  // cards still read in their fixed order.
  const look = best(pool.filter((p) => free(p) && p.attention?.tone === 'loss' && p.sgPerRound != null), (p) => p.sgPerRound!, formatSigned);
  const lastThree = (p: ChRosterPlayer) => p.trend.slice(-3).reduce((a, b) => a + b, 0) / 3;
  const hot = best(pool.filter((p) => free(p) && p.trend.length >= 3), lastThree, formatFixed);
  if (hot) out.push({ kind: 'heater', ...hot });
  if (look) out.push({ kind: 'look', ...look });
  return out;
}

/** True while a player is under the early floor: their average is an early read, ranked after everyone with a place. */
export const isEarlyRead = (p: Pick<ChRosterPlayer, 'rounds'>): boolean => p.rounds < ROSTER_EARLY_FLOOR;

/** The last five rounds' range on one scale for the whole list: bars draw the same five they colour (R10). */
export const lastFive = (trend: readonly number[]): readonly number[] => trend.slice(-5);

/** "2.4 HCP", "+1.2 HCP"; null when the handicap isn't known, so a row never reads "— HCP" (coach audit 13 Nov 2026, §8). */
export function hcpWords(handicap: number | null): string | null {
  return handicap == null ? null : `${formatHcp(handicap)} ${TERMS.handicap.short}`;
}

/** The desk's filter (ROS-8): Out is the active players who are injured or away, so it sits between Active and Inactive. */
export type RosterShow = 'active' | 'out' | 'inactive' | 'all';

/** ROS-8: whether a player is in the desk filter's view. Out is the active players injured or away. */
export function inShow(p: Pick<ChRosterPlayer, 'status' | 'availability'>, show: RosterShow): boolean {
  if (show === 'all') return true;
  if (show === 'out') return p.status === 'active' && isOut(p);
  return p.status === show;
}

/**
 * ROS-8: the Availability column says nothing a row doesn't already: everyone in view is available and active, or (under
 * Inactive) every row would read Inactive. Then the column goes, as the old Status column did under one status (QA-13).
 */
export function availabilityQuiet(rows: ReadonlyArray<Pick<ChRosterPlayer, 'status' | 'availability'>>, show: RosterShow): boolean {
  if (show === 'inactive') return true;
  return rows.every((p) => p.status === 'active' && !isOut(p));
}

/** "Grace Liu", "Grace Liu and Owen Park", "Grace Liu, Owen Park and Sam Reyes". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** How far a scoring average sits from another, from the two as they print: "1.7 under", "0.4 over", or null when they print level. */
export function strokesApart(avg: number, against: number): string | null {
  const by = Math.round((Number(formatFixed(against)) - Number(formatFixed(avg))) * 10) / 10;
  return by === 0 ? null : `${formatFixed(Math.abs(by))} ${by > 0 ? 'under' : 'over'}`;
}
