import { plural } from '../lib/plural';
import { TERMS } from '../lib/glossary';
import type { LiveNarrowing } from './scope';
import { clockText, type LiveRoundType, type LiveShare, type LiveSort } from './model';
import type { LookReason } from './insights';
import { LIVE_SHARE_FAILURE_COPY } from '@/lib/golf/live-share-copy';

/**
 * The words of the live surfaces (docs/clubhouse/catalog/tournaments.md, CH-166xx and CH-168xx). Sentence case, no emoji, no
 * exclamation marks. A code is written beside each string so the catalog check and the tests find it where it is used.
 */
export const LIVE_ROUTE = '/golf/dashboard/live';

/** A hole's score as a golfer says it: "Birdie", "Double", "4 over". */
export function holeWord(score: number, par: number): string {
  if (score === 1) return 'Hole in one';
  const d = score - par;
  return d <= -3 ? 'Albatross' : d === -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double' : d === 3 ? 'Triple' : `${d} over`;
}

export const LIVE_COPY = {
  /** CH-16600: Home card title. */
  homeTitle: (n: number) => `Live now · ${n} on the course`,
  /** CH-16606 */
  seeAll: (n: number) => `See all ${n}`,
  /** CH-16602, CH-16613 */
  finishedTitle: (n: number) => `Finished today · ${n}`,
  /** CH-16603 */
  openLive: 'Open live view',
  /** CH-16604 */
  cantRefresh: 'Can’t refresh right now',
  /** CH-16605 */
  offline: 'You’re offline',
  /** CH-16609: the restricted page's title (GAP-S-12); a coach with no team gets NoTeam's. */
  noAccess: 'Live isn’t available for this team',
  /** CH-16610 */
  viewTitle: 'Live',
  /** CH-16611 */
  filter: { all: 'All', qualifier: 'Qualifier', practice: 'Practice', tournament: 'Tournament' } as const,
  /** CH-16612 */
  onCourse: (n: number) => `On the course · ${n}`,
  /** CH-16614 */
  notHeard: (n: number) => `Not heard from · ${n}`,
  /** CH-16615 */
  sort: { to_par: 'To par', thru: 'Thru', name: 'Name', tee: 'Start time' } as Record<LiveSort, string>,
  sortLabel: (by: LiveSort) => `Sort: ${LIVE_COPY.sort[by]}`,
  /** CH-16616: the hole a player plays next. Yards are left out when unknown. */
  nextHole: (hole: number, par: number | null, yds: number | null) => [`${hole}`, par != null ? `Par ${par}` : null, yds != null ? `${yds} yds` : null].filter(Boolean).join(' · '),
  /** CH-16618 */
  everyone: 'Where everyone is',
  /** CH-16619 */
  emptyTitle: 'No one is on the course right now.',
  emptyBody: 'Qualifier and tournament rounds show here as soon as a player starts one, and practice rounds a player shares with coaches.',
  emptyAction: 'See finished rounds',
  /** CH-16607: a link narrowed the page. `name` is what it was narrowed to, null when it can't be named. */
  narrowed: (what: LiveNarrowing, name: string | null) => (what === 'type' ? `Showing ${name} rounds only` : `Showing ${name ?? `one ${what}`} only`),
  /** CH-16608: a narrowed page with nobody on it. It speaks of live rounds, not of the player: a practice round they keep to themselves isn’t shown here. */
  narrowedEmpty: (what: LiveNarrowing, name: string | null) =>
    what === 'player' ? `No live round to show for ${name ?? 'this player'}` : what === 'type' ? `No live ${name} rounds right now` : `No one from ${name ?? `this ${what}`} is on the course right now`,
  narrowedEmptyBody: 'This page is showing one part of the team. Others may be out.',
  showEveryone: 'Show everyone',
  /** CH-16620 */
  qualifierSection: (n: number) => `On the course · ${n}`,
  /** CH-16621 */
  standingsHeld: 'Standings update when your round is posted.',
  /** CH-16622 */
  qualifierLine: (round: number, n: number) => `Round ${round} live · ${n} on the course`,
  /** CH-16630 */
  bandTitle: 'Live now',
  /** CH-16640 */
  eventRow: (n: number) => `Live · ${n} on the course`,
  /** CH-16641 */
  eventAria: (n: number) => `${n} on the course`,
  /** CH-16672 */
  lastUpdate: (minutes: number) => `Last update ${minutes} min ago`,
  /** CH-16673 */
  noUpdateSince: (iso: string, hours: '12' | '24') => `No update since ${clockText(iso, hours)}`,
  /** CH-16674 */
  stopped: (thru: number) => `Stopped thru ${thru}`,
  /** CH-16675 */
  finishedNotPosted: 'Finished · not posted',
  /** CH-16623: the board's line, for two players or more. The time comes only when every player's pace is known. */
  boardLine: { together: 'To par together', birdies: (n: number) => (n === 1 ? 'Birdie or better' : 'Birdies or better'), lastIn: 'Last card in, about' },
  /** CH-16624 */
  lookTitle: 'Worth a look',
  /** CH-16624: why this player, in words. */
  lookReason: (r: LookReason, hours: '12' | '24') =>
    r.kind === 'dropping'
      ? `Dropped ${r.shots} shots over the last ${r.over} holes`
      : r.kind === 'run'
        ? `${r.shots} under over the last ${r.over} holes`
        : r.kind === 'slow'
          ? `No score for ${r.minutes} min, playing ${r.hole}`
          : r.kind === 'quiet'
            ? `No update since ${clockText(r.since, hours)}${r.hole != null ? `, playing ${r.hole}` : ''}`
            : `All ${r.holes} holes in, not posted yet`,
  /** CH-16625 */
  lookNone: 'Nobody needs you right now',
  lookNoneBody: 'This fills in when a player drops shots, stalls on a hole, goes quiet or gets on a run.',
  /** CH-16626 */
  lastTitle: 'Last scores',
  lastLine: (hole: number, score: number, par: number, toPar: string) => `${holeWord(score, par)} on ${hole}, now ${toPar}`,
  lastBatch: (n: number, hole: number, toPar: string) => `${n} holes in together, through ${hole}, now ${toPar}`,
  /** CH-16627 */
  courseTitle: 'The course right now',
  /** What the bars under the holes are, before any is read. */
  courseKey: 'Where each player is, over each hole’s average against par today.',
  courseHole: (which: 'hardest' | 'easiest', n: number) => `${which === 'hardest' ? 'Hardest' : 'Easiest'} today, hole ${n}`,
  courseAvg: (avg: string, n: number) => `${avg} on average, ${n} played it`,
  courseWait: 'Each hole’s average shows once two players have finished it.',
  courseElse: (who: string, hole: number | null, course: string | null) => `${who}${hole != null ? ` is on ${hole}` : ' is out'}${course ? ` at ${course}` : ' on another course'}.`,
  /** CH-16628: everyone's score on one hole. */
  holeTitle: (n: number) => `Hole ${n}`,
  holeNotYet: 'Not played yet',
  /** CH-16629 */
  qualifierTitle: (n: number) => (n === 1 ? 'Qualifier being played' : 'Qualifiers being played'),
  qualifierPlace: (round: number | null, course: string | null) => [round != null ? `Round ${round}` : null, course].filter(Boolean).join(' at '),
  qualifierCount: (out: number, done: number) => [out ? `${out} out` : null, done ? `${done} in` : null].filter(Boolean).join(', '),
  /** CH-16632 */
  roundTitle: 'Round so far',
  /** "3 holes under par, 8 at par, 1 over." A result nobody has made is left out. */
  roundMix: (r: { under: number; par: number; over: number }) => {
    const parts = ([['under par', r.under], ['at par', r.par], ['over par', r.over]] as const).filter(([, n]) => n > 0);
    return `${parts.map(([word, n], i) => (i ? `${n} ${word}` : `${plural(n, 'hole')} ${word}`)).join(', ')}.`;
  },
  /** CH-16633 */
  pace: (started: string, minutes: number, inAt: string | null) => `Started at ${started}, ${minutes} minutes a hole${inAt ? `. In at about ${inAt}` : ''}.`,
  /** CH-16634 */
  lastOutTitle: 'Last time out',
  /** CH-16635 */
  nextUpTitle: 'Next up',
  /** CH-16685: a tracked tournament round is shown by the tournament's own live view. */
  tournamentLive: (name: string) => `${name} · live`,
} as const;

/** The sharing words (slice 2). CH-16661 and CH-16631 use version 2 of open call (a): the first level reads "Not live". */
export const SHARE_COPY = {
  /** CH-16660 */
  label: 'Show this round live to',
  /** CH-16662 */
  qualifierCaption: 'Qualifier rounds are always shown to coaches.',
  /** CH-16663 */
  helper: 'They see your score and the hole you’re on, not your location.',
  /** CH-16664, CH-16665, CH-16666: written in src/lib/golf/live-share-copy.ts, which the server action also reads. */
  ...LIVE_SHARE_FAILURE_COPY,
  /** CH-16684 */
  notLiveNote: 'Not live keeps this round off live views. Your team can still open it in Rounds.',
  /** CH-16689: the round opened, but the level setup showed couldn't be set on it. */
  startFailed: 'Couldn’t set who sees this round live',
  startHint: (level: LiveShare) => `You chose ${SHARE_LABEL[level]}. Try again, or tap Exit, then Sharing.`,
} as const;

/** The player's own cards (slices 1 and 4). */
export const OWN_COPY = {
  /** CH-16680 */
  title: 'Round in progress',
  /** CH-16681 */
  next: (hole: number, par: number | null, yds: number | null) => `Next: ${LIVE_COPY.nextHole(hole, par, yds)}`,
  /** CH-16682 */
  teammates: (n: number) => `Teammates on the course · ${n}`,
  /** CH-16683 */
  lastSaved: (minutes: number) => `Last saved ${minutes} min ago`,
  /** The primary action of the own card. */
  resume: 'Resume round',
  /** A round not posted yet (home-02), in Rounds' words: every hole in, or not. */
  ready: 'Ready to post',
  post: 'Post round',
  unfinished: 'Round not finished',
  continue: 'Continue',
  openMeta: (day: string, r: { scored: number; holes: number; failed?: boolean }) =>
    `${day}, ${r.failed ? 'scores didn’t load' : r.scored >= r.holes ? `all ${r.holes} holes scored, not posted yet` : `${r.scored} of ${r.holes} holes scored`}`,
  /** The strokes gained legs of a practice round (4.4). The plan says "Short game"; the glossary (CONS-18) says Around the green. */
  legs: { tee: 'Off the tee', approach: 'Approach', short: TERMS.sgArg.long, putting: 'Putting' },
} as const;

/** CH-16617: Moments, the news in a round. */
export const MOMENTS_TITLE = 'Moments';

/** The share levels as the player reads them (CH-16661, CH-16631). The stored value for the first is still `off`. */
export const SHARE_LABEL = { off: 'Not live', coaches: 'Coaches', team: 'Coaches and team' } as const;

export const ROUND_TYPE_FILTERS: ReadonlyArray<'all' | LiveRoundType> = ['all', 'qualifier', 'practice', 'tournament'];
